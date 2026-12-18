import { randomUUID } from 'node:crypto';
import type { RuntimeMode } from '@regina/types';
import type { V2Context } from '../context.js';
import { verifyStripeWebhookSignature } from '../providers/stripe.js';
import { sha256Hex } from '../security/crypto.js';

export interface StripeWebhookEventPayload {
  id: string;
  type: string;
  livemode?: boolean;
  data: {
    object: Record<string, unknown>;
  };
}

export async function handleStripeWebhook(
  ctx: V2Context,
  rawBody: Buffer,
  signatureHeader: string | undefined,
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const runtime = await ctx.getRuntimeConfig();
  const env: RuntimeMode = runtime.mode;

  // Determine active environment webhook signing secret
  let webhookSecret = ctx.simulatedWebhookSecret;
  try {
    const activeStripeSecrets = await ctx.getActiveIntegrationSecrets('stripe', env);
    if (activeStripeSecrets?.webhook_secret) {
      webhookSecret = activeStripeSecrets.webhook_secret;
    }
  } catch {
    await ctx.createAlert({
      severity: 'critical',
      code: 'WEBHOOK_KMS_UNAVAILABLE',
      message: 'Cannot verify Stripe webhook because external KMS is unavailable.',
    });
    return { statusCode: 503, body: { error: 'KMS_UNAVAILABLE' } };
  }

  // PAY-04: Verify HMAC signature strictly over raw request body BEFORE mutating any state!
  const verified = verifyStripeWebhookSignature(rawBody, signatureHeader, webhookSecret);
  if (!verified.ok) {
    await ctx.writeAudit({
      action: 'stripe.webhook_rejected',
      outcome: 'denied',
      metadata: { reason: verified.reason || 'invalid_signature', environment: env },
    });
    return {
      statusCode: 400,
      body: { error: 'INVALID_WEBHOOK_SIGNATURE', message: 'Webhook signature verification failed.' },
    };
  }

  let event: StripeWebhookEventPayload;
  try {
    event = JSON.parse(rawBody.toString('utf8')) as StripeWebhookEventPayload;
  } catch {
    return { statusCode: 400, body: { error: 'INVALID_JSON' } };
  }

  // PAY-04: Reject livemode mismatch across environments!
  if (env === 'production' && event.livemode === false) {
    await ctx.writeAudit({
      action: 'stripe.webhook_env_mismatch',
      outcome: 'denied',
      metadata: { event_id: event.id, environment: env },
    });
    return { statusCode: 400, body: { error: 'WEBHOOK_ENVIRONMENT_MISMATCH' } };
  }
  if (env !== 'production' && event.livemode === true) {
    await ctx.writeAudit({
      action: 'stripe.webhook_env_mismatch',
      outcome: 'denied',
      metadata: { event_id: event.id, environment: env },
    });
    return { statusCode: 400, body: { error: 'WEBHOOK_ENVIRONMENT_MISMATCH' } };
  }

  const payloadHash = sha256Hex(rawBody.toString('utf8'));
  const obj = event.data?.object || {};

  // PAY-05: Deduplicate strictly on (provider, environment, provider_event_id) inside transaction!
  return ctx.db.transaction(async (tx) => {
    const insertEvent = await tx.query<{ id: string }>(
      `INSERT INTO webhook_events (id, provider, environment, provider_event_id, event_type, payload_hash, status)
       VALUES ($1,'stripe',$2,$3,$4,$5,'received')
       ON CONFLICT (provider, environment, provider_event_id) DO NOTHING
       RETURNING id`,
      [randomUUID(), env, event.id, event.type, payloadHash],
    );

    if (insertEvent.rows.length === 0) {
      return { statusCode: 200, body: { received: true, deduplicated: true } };
    }
    const webhookRowId = insertEvent.rows[0].id;

    const markProcessed = async (status: string, err?: string) => {
      await tx.query(
        `UPDATE webhook_events SET status = $1, error_sanitized = $2, processed_at = NOW() WHERE id = $3`,
        [status, err ?? null, webhookRowId],
      );
    };

    const metadata = (obj.metadata as Record<string, string> | undefined) || {};
    const orderId = metadata.order_id ? String(metadata.order_id) : null;

    if (event.type === 'invoice.paid' || event.type === 'checkout.session.completed') {
      if (!orderId) {
        await markProcessed('ignored_missing_order_id');
        return { statusCode: 200, body: { received: true, ignored: true } };
      }

      const orderRes = await tx.query<Record<string, unknown>>(
        `SELECT o.*, org.stripe_customer_id
         FROM orders o
         JOIN organizations org ON org.id = o.organization_id
         WHERE o.id = $1 FOR UPDATE`,
        [orderId],
      );
      const order = orderRes.rows[0];
      if (!order) {
        await markProcessed('order_not_found');
        return { statusCode: 200, body: { received: true, ignored: true } };
      }

      const currency = String(obj.currency || 'gbp').toUpperCase();
      const amountPaid = Number(obj.amount_paid ?? obj.amount_total ?? 0);
      const providerInvoiceId = String(obj.invoice || obj.id || `inv_${orderId}`);
      const providerSubId = String(obj.subscription || `sub_sim_${orderId.slice(0, 12)}`);
      const providerCustomerId = obj.customer ? String(obj.customer) : null;
      const paymentIntentId = String(obj.payment_intent || `pi_${providerInvoiceId}`);

      // PAY-07: Strict reconciliation validation on currency, amount, and customer!
      const customerMismatch =
        order.stripe_customer_id &&
        providerCustomerId &&
        String(order.stripe_customer_id) !== providerCustomerId;

      if (currency !== 'GBP' || amountPaid !== Number(order.total_gbp_minor) || customerMismatch) {
        await tx.query(
          `UPDATE orders SET status = 'reconciliation_hold', last_error_sanitized = $1, updated_at = NOW() WHERE id = $2`,
          [
            `Payment mismatch: expected GBP ${order.total_gbp_minor}, received ${currency} ${amountPaid}.`,
            orderId,
          ],
        );
        await tx.query(
          `INSERT INTO operational_alerts (id, severity, code, correlation_id, message, metadata)
           VALUES ($1,'critical','PAYMENT_RECONCILIATION_MISMATCH',$2,$3,$4::jsonb)`,
          [
            randomUUID(),
            String(order.correlation_id),
            `Order ${order.correlation_id} held for reconciliation due to payment discrepancy.`,
            JSON.stringify({
              expected_minor: Number(order.total_gbp_minor),
              received_minor: amountPaid,
              received_currency: currency,
            }),
          ],
        );
        await markProcessed('reconciliation_hold');
        return { statusCode: 200, body: { received: true, held: true } };
      }

      // PAY-06: Out-of-order check — consult canonical subscription state so cancelled subs are NEVER reactivated!
      const existingSubRes = await tx.query<{ status: string }>(
        'SELECT status FROM subscriptions WHERE order_id = $1 OR provider_subscription_id = $2 LIMIT 1',
        [orderId, providerSubId],
      );
      const canonical = await ctx.stripe.getCanonicalSubscriptionStatus(providerSubId);
      if (existingSubRes.rows[0]?.status === 'cancelled' || canonical === 'cancelled') {
        await markProcessed('ignored_cancelled_subscription');
        return { statusCode: 200, body: { received: true, ignored_out_of_order: true } };
      }

      // PAY-05: Deduplicate by invoice business key (handles two different events for the SAME invoice!)
      const invExists = await tx.query<{ id: string }>(
        'SELECT id FROM invoices WHERE provider_invoice_id = $1 LIMIT 1',
        [providerInvoiceId],
      );
      if (invExists.rows.length > 0) {
        await markProcessed('deduplicated_invoice');
        return { statusCode: 200, body: { received: true, deduplicated: true } };
      }

      const periodStart = new Date();
      const periodEnd = new Date(periodStart.getTime() + 30 * 86_400_000);
      const subId = randomUUID();

      const subUpsert = await tx.query<{ id: string }>(
        `INSERT INTO subscriptions (id, organization_id, order_id, provider_subscription_id, status, current_period_start, current_period_end)
         VALUES ($1,$2,$3,$4,'active',$5,$6)
         ON CONFLICT (order_id) DO UPDATE SET
           status = 'active',
           grace_until = NULL,
           current_period_start = EXCLUDED.current_period_start,
           current_period_end = EXCLUDED.current_period_end,
           updated_at = NOW()
         RETURNING id`,
        [subId, String(order.organization_id), orderId, providerSubId, periodStart.toISOString(), periodEnd.toISOString()],
      );
      const persistedSubId = subUpsert.rows[0].id;

      const invoiceId = randomUUID();
      await tx.query(
        `INSERT INTO invoices (id, organization_id, order_id, subscription_id, provider_invoice_id, amount_gbp_minor, currency, status, paid_at)
         VALUES ($1,$2,$3,$4,$5,$6,'GBP','paid',NOW())`,
        [invoiceId, String(order.organization_id), orderId, persistedSubId, providerInvoiceId, amountPaid],
      );

      await tx.query(
        `INSERT INTO payments (id, organization_id, order_id, invoice_id, provider_payment_intent_id, amount_gbp_minor, currency, status)
         VALUES ($1,$2,$3,$4,$5,$6,'GBP','succeeded')
         ON CONFLICT (invoice_id) DO NOTHING`,
        [randomUUID(), String(order.organization_id), orderId, invoiceId, paymentIntentId, amountPaid],
      );

      const isRenewal = String(order.status) === 'active';
      if (!isRenewal) {
        // PAY-08: Record paid state AND durable outbox provisioning task inside the EXACT SAME transaction!
        await tx.query(
          `UPDATE orders SET status = 'paid_provisioning_pending', stripe_subscription_id = $1, updated_at = NOW() WHERE id = $2`,
          [providerSubId, orderId],
        );
        await tx.query(
          `INSERT INTO outbox (id, topic, aggregate_id, idempotency_key, payload, status)
           VALUES ($1,'provision_server',$2,$3,$4::jsonb,'pending')
           ON CONFLICT (idempotency_key) DO NOTHING`,
          [
            randomUUID(),
            orderId,
            `outbox:provision:${orderId}`,
            JSON.stringify({ order_id: orderId, correlation_id: order.correlation_id }),
          ],
        );
      }

      await markProcessed(isRenewal ? 'renewal_processed' : 'initial_payment_queued');
      return {
        statusCode: 200,
        body: { received: true, order_id: orderId, renewal: isRenewal },
      };
    }

    if (event.type === 'invoice.payment_failed') {
      const subRef = String(obj.subscription || '');
      const graceEnd = new Date(Date.now() + 7 * 86_400_000).toISOString();
      await tx.query(
        `UPDATE subscriptions SET status = 'grace_period', grace_until = $1, updated_at = NOW()
         WHERE provider_subscription_id = $2 OR order_id::text = $3`,
        [graceEnd, subRef, orderId || ''],
      );
      await markProcessed('dunning_grace_started');
      return { statusCode: 200, body: { received: true, grace_until: graceEnd } };
    }

    if (event.type === 'customer.subscription.deleted') {
      const subRef = String(obj.id || obj.subscription || '');
      if (ctx.stripe.setCanonicalSubscriptionStatus && subRef) {
        ctx.stripe.setCanonicalSubscriptionStatus(subRef, 'cancelled');
      }
      await tx.query(
        `UPDATE subscriptions SET status = 'cancelled', cancel_at_period_end = TRUE, updated_at = NOW()
         WHERE provider_subscription_id = $1 OR order_id::text = $2`,
        [subRef, orderId || ''],
      );
      await markProcessed('subscription_cancelled');
      return { statusCode: 200, body: { received: true, cancelled: true } };
    }

    if (event.type === 'charge.dispute.created') {
      // PAY-13: Pause irreversible server deletion and alert support!
      const subRef = String(obj.subscription || '');
      const targetOrderId = orderId || '';
      const subRes = await tx.query<{ order_id: string }>(
        `UPDATE subscriptions SET status = 'disputed', dispute_active = TRUE, updated_at = NOW()
         WHERE provider_subscription_id = $1 OR order_id::text = $2
         RETURNING order_id`,
        [subRef, targetOrderId],
      );
      const disputedOrderId = subRes.rows[0]?.order_id || targetOrderId;
      if (disputedOrderId) {
        await tx.query(
          `UPDATE servers SET dispute_hold = TRUE, deletion_scheduled_at = NULL, updated_at = NOW()
           WHERE order_id = $1`,
          [disputedOrderId],
        );
      }
      await tx.query(
        `INSERT INTO operational_alerts (id, severity, code, correlation_id, message, metadata)
         VALUES ($1,'critical','DISPUTE_DELETION_PAUSED',$2,$3,$4::jsonb)`,
        [
          randomUUID(),
          disputedOrderId || event.id,
          'Active billing dispute paused scheduled deletion; support review required.',
          JSON.stringify({ order_id: disputedOrderId, event_id: event.id }),
        ],
      );
      await markProcessed('dispute_hold_applied');
      return { statusCode: 200, body: { received: true, dispute_hold: true } };
    }

    await markProcessed('ignored_unhandled_type');
    return { statusCode: 200, body: { received: true, ignored: true } };
  });
}
