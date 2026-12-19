import { randomUUID } from 'node:crypto';
import type { V2QuoteBreakdown } from '@regina/types';
import type { V2Context } from '../context.js';
import { renderHardenedCloudInit, TEMPLATE_BUNDLE_VERSION } from '../providers/templates.js';
import { sanitizeText } from '../security/crypto.js';

export async function executeRefundIdempotent(
  ctx: V2Context,
  orderId: string,
  reason: string,
  actorUserId?: string | null,
): Promise<{ refund_id: string; provider_refund_id: string; deduplicated: boolean }> {
  const existingRes = await ctx.db.query<Record<string, unknown>>(
    'SELECT id, provider_refund_id, status FROM refunds WHERE order_id = $1 AND reason = $2 LIMIT 1',
    [orderId, reason],
  );
  if (existingRes.rows[0] && existingRes.rows[0].provider_refund_id) {
    return {
      refund_id: String(existingRes.rows[0].id),
      provider_refund_id: String(existingRes.rows[0].provider_refund_id),
      deduplicated: true,
    };
  }

  const payRes = await ctx.db.query<Record<string, unknown>>(
    `SELECT p.id AS payment_id, p.organization_id, p.amount_gbp_minor, p.provider_payment_intent_id, o.correlation_id
     FROM payments p
     JOIN orders o ON o.id = p.order_id
     WHERE p.order_id = $1 AND p.status = 'succeeded'
     LIMIT 1`,
    [orderId],
  );
  const payment = payRes.rows[0];
  if (!payment) {
    throw new Error('NO_PAID_PAYMENT_FOR_REFUND');
  }

  const idemKey = `refund:${orderId}:${reason}`;
  const providerRes = await ctx.stripe.createRefund({
    order_id: orderId,
    payment_intent_id: String(payment.provider_payment_intent_id || `pi_sim_${orderId.slice(0, 8)}`),
    amount_gbp_minor: Number(payment.amount_gbp_minor),
    idempotency_key: idemKey,
    reason,
  });

  const refundId = randomUUID();
  await ctx.db.query(
    `INSERT INTO refunds (id, organization_id, order_id, payment_id, idempotency_key, provider_refund_id, amount_gbp_minor, reason, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     ON CONFLICT (order_id, reason) DO UPDATE SET provider_refund_id = EXCLUDED.provider_refund_id, status = EXCLUDED.status`,
    [
      refundId,
      String(payment.organization_id),
      orderId,
      String(payment.payment_id),
      idemKey,
      providerRes.provider_refund_id,
      Number(payment.amount_gbp_minor),
      reason,
      providerRes.status,
    ],
  );

  await ctx.db.query(
    `UPDATE orders SET status = 'refunded', quota_reserved = FALSE, updated_at = NOW() WHERE id = $1`,
    [orderId],
  );
  await ctx.db.query(
    `UPDATE subscriptions SET status = 'cancelled', cancel_at_period_end = TRUE, updated_at = NOW() WHERE order_id = $1`,
    [orderId],
  );

  await ctx.writeAudit({
    actorUserId: actorUserId ?? null,
    organizationId: String(payment.organization_id),
    action: 'billing.refund_issued',
    outcome: 'success',
    correlationId: String(payment.correlation_id),
    metadata: {
      order_id: orderId,
      provider_refund_id: providerRes.provider_refund_id,
      amount_gbp_minor: Number(payment.amount_gbp_minor),
      reason,
    },
  });

  return {
    refund_id: refundId,
    provider_refund_id: providerRes.provider_refund_id,
    deduplicated: false,
  };
}

export async function processProvisioningOrder(
  ctx: V2Context,
  orderId: string,
  options: { stopAfterStep?: string } = {},
): Promise<{ status: string; serverId: string | null }> {
  const runtime = await ctx.getRuntimeConfig();
  const orderRes = await ctx.db.query<Record<string, unknown>>(
    `SELECT o.*, q.breakdown, u.email AS user_email, k.public_key AS ssh_public_key
     FROM orders o
     JOIN quotes q ON q.id = o.quote_id
     JOIN users u ON u.id = o.user_id
     LEFT JOIN ssh_keys k ON k.id = o.ssh_key_id
     WHERE o.id = $1`,
    [orderId],
  );
  const order = orderRes.rows[0];
  if (!order) throw new Error(`Order ${orderId} not found.`);

  const correlationId = String(order.correlation_id);
  const orgId = String(order.organization_id);
  const breakdown: V2QuoteBreakdown =
    typeof order.breakdown === 'string'
      ? JSON.parse(order.breakdown)
      : (order.breakdown as V2QuoteBreakdown);

  // Guard: If order is already cancelled, refunded, or held for reconciliation, never provision!
  if (['cancelled', 'refunded', 'reconciliation_hold', 'active'].includes(String(order.status))) {
    return { status: String(order.status), serverId: null };
  }

  // ADM-05: If KMS is unavailable in non-simulation OR when an active provider secret is configured, halt with alert!
  const hasSecretRes = await ctx.db.query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt FROM integration_secrets WHERE provider = 'hetzner' AND environment = $1 AND status = 'active'`,
    [runtime.mode],
  );
  if (Number(hasSecretRes.rows[0]?.cnt || 0) > 0 && !ctx.vault.isKmsAvailable()) {
    await ctx.createAlert({
      severity: 'critical',
      code: 'KMS_UNAVAILABLE',
      correlationId,
      message: 'Provisioning halted: external KMS is unavailable and no plaintext fallback is permitted.',
      metadata: { order_id: orderId },
    });
    return { status: 'paused_kms_unavailable', serverId: null };
  }

  // Ensure a single idempotent deployment job exists for this order
  const jobIdemKey = `provision:${orderId}`;
  await ctx.db.query(
    `INSERT INTO deployment_jobs (id, order_id, organization_id, job_type, idempotency_key, status, correlation_id)
     VALUES ($1,$2,$3,'provision_server',$4,'running',$5)
     ON CONFLICT (idempotency_key) DO UPDATE SET status = 'running', attempts = deployment_jobs.attempts + 1, updated_at = NOW()`,
    [randomUUID(), orderId, orgId, jobIdemKey, correlationId],
  );

  const jobRes = await ctx.db.query<Record<string, unknown>>(
    'SELECT * FROM deployment_jobs WHERE idempotency_key = $1',
    [jobIdemKey],
  );
  const job = jobRes.rows[0];
  const checkpoints: Record<string, boolean> =
    typeof job.step_checkpoints === 'string'
      ? JSON.parse(job.step_checkpoints)
      : ((job.step_checkpoints as Record<string, boolean>) || {});

  const saveCheckpoint = async (stepName: string, serverId?: string | null) => {
    checkpoints[stepName] = true;
    await ctx.db.query(
      `UPDATE deployment_jobs SET step_checkpoints = $1::jsonb, server_id = COALESCE($2, server_id), updated_at = NOW() WHERE id = $3`,
      [JSON.stringify(checkpoints), serverId ?? null, String(job.id)],
    );
  };

  // ADM-07: Kill switch blocks NEW creations while still allowing already-created resources to reconcile
  const existingProviderServer = await ctx.hetzner.findServerByOrderRef(correlationId);
  if (runtime.kill_switch && !existingProviderServer) {
    await ctx.db.query(
      `UPDATE deployment_jobs SET status = 'paused', last_error_sanitized = 'Paused by platform emergency kill switch', updated_at = NOW() WHERE id = $1`,
      [String(job.id)],
    );
    return { status: 'paused_kill_switch', serverId: null };
  }

  const plans = await ctx.getCatalogPlans();
  const plan = plans.find((p) => p.slug === breakdown.plan_slug);
  const serverType = plan?.hetzner_server_type || 'cx23';

  // Step 1: Lookup existing server by unique order reference BEFORE creating (VPS-03!)
  let providerServer = existingProviderServer;
  if (!providerServer) {
    try {
      const accessMethod = (String(order.access_method || 'ssh_key') === 'password'
        ? 'password'
        : 'ssh_key') as 'password' | 'ssh_key';
      const cloudInit = renderHardenedCloudInit({
        server_name: String(order.server_name),
        ssh_user: 'regina',
        access_method: accessMethod,
        ssh_public_key: accessMethod === 'ssh_key' ? String(order.ssh_public_key || '') : undefined,
        server_password_crypt_hash:
          accessMethod === 'password' ? String(order.server_password_crypt_hash || '') : undefined,
        templates: breakdown.templates,
      });

      providerServer = await ctx.hetzner.createServer({
        external_order_ref: correlationId,
        name: String(order.server_name),
        server_type: serverType,
        location: breakdown.location,
        image: breakdown.image,
        ssh_public_key: accessMethod === 'ssh_key' ? String(order.ssh_public_key || '') : '',
        cloud_init_user_data: cloudInit,
        labels: {
          regina_order_ref: correlationId,
          regina_org_id: orgId,
          regina_env: runtime.mode,
          regina_access_method: accessMethod,
        },
      });
    } catch (err) {
      const error = err as Error & { transient?: boolean; code?: string; permanent?: boolean };
      const sanitized = sanitizeText(error.message || 'Provisioning failed');

      // VPS-05: Region out of stock post-payment -> NEVER silently change region!
      if (error.code === 'REGION_UNAVAILABLE') {
        await ctx.db.query(
          `UPDATE orders SET status = 'region_unavailable_action_required', last_error_sanitized = $1, updated_at = NOW() WHERE id = $2`,
          [sanitized, orderId],
        );
        await ctx.db.query(
          `UPDATE deployment_jobs SET status = 'paused', last_error_sanitized = $1, updated_at = NOW() WHERE id = $2`,
          [sanitized, String(job.id)],
        );
        await ctx.createAlert({
          severity: 'warning',
          code: 'REGION_OUT_OF_STOCK_POST_PAYMENT',
          correlationId,
          message: `Location ${breakdown.location} out of stock after payment; awaiting customer region choice or refund.`,
          metadata: { order_id: orderId, location: breakdown.location },
        });
        await ctx.captureEmail({
          to: String(order.user_email),
          subject: `Action required: ${breakdown.location} temporarily unavailable (${correlationId})`,
          body: `Payment was received for order ${correlationId}, but ${breakdown.location} is temporarily out of capacity. Please choose an alternative European region in /dashboard or request a full refund.`,
          metadata: { correlation_id: correlationId, order_id: orderId },
        });
        return { status: 'region_unavailable_action_required', serverId: null };
      }

      // VPS-04 / VPS-03: Transient rate-limit or lost response after create -> bounded retry!
      if (error.transient && Number(job.attempts) < Number(job.max_attempts)) {
        await ctx.db.query(
          `UPDATE deployment_jobs SET status = 'retrying', last_error_sanitized = $1, next_retry_at = NOW(), updated_at = NOW() WHERE id = $2`,
          [sanitized, String(job.id)],
        );
        return { status: 'retrying', serverId: null };
      }

      // VPS-07: Permanent failure -> inspect partial resources, cancel renewals, issue ONE idempotent refund!
      await ctx.db.query(
        `UPDATE orders SET status = 'failed_compensating', last_error_sanitized = $1, updated_at = NOW() WHERE id = $2`,
        [sanitized, orderId],
      );
      const partial = await ctx.hetzner.findServerByOrderRef(correlationId);
      if (partial) {
        await ctx.hetzner.deleteServer(partial.external_id);
      }
      await ctx.db.query(
        `UPDATE deployment_jobs SET status = 'failed', last_error_sanitized = $1, updated_at = NOW() WHERE id = $2`,
        [sanitized, String(job.id)],
      );
      await executeRefundIdempotent(ctx, orderId, 'provisioning_failed_permanent');
      await ctx.createAlert({
        severity: 'critical',
        code: 'PROVISIONING_FAILED_COMPENSATED',
        correlationId,
        message: `Permanent provisioning failure compensated and refunded for order ${correlationId}.`,
        metadata: { order_id: orderId },
      });
      await ctx.captureEmail({
        to: String(order.user_email),
        subject: `Order refunded after provisioning error (${correlationId})`,
        body: `We could not complete server creation for ${correlationId}. Any partial resources were cleaned up, future renewals were cancelled, and your refund has been initiated.`,
        metadata: { correlation_id: correlationId },
      });
      return { status: 'refunded', serverId: null };
    }
  }

  // Upsert local servers row (UNIQUE order_id & external_order_ref guarantees at most ONE server per order!)
  const serverId = randomUUID();
  const orderAccessMethod = String(order.access_method || 'ssh_key') === 'password' ? 'password' : 'ssh_key';
  const upsertServer = await ctx.db.query<{ id: string }>(
    `INSERT INTO servers (
       id, organization_id, order_id, external_provider, external_id, external_order_ref,
       name, plan_slug, location, image, templates, template_version, desired_state,
       observed_state, ip_address, access_method, ssh_user, ssh_host_fingerprint, monthly_price_gbp_minor, is_simulated
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,'active','installing_pending',$13,$14,'regina',$15,$16,$17)
     ON CONFLICT (order_id) DO UPDATE SET
       external_id = EXCLUDED.external_id,
       ip_address = EXCLUDED.ip_address,
       ssh_host_fingerprint = EXCLUDED.ssh_host_fingerprint,
       updated_at = NOW()
     RETURNING id`,
    [
      serverId,
      orgId,
      orderId,
      providerServer.is_simulated ? 'hetzner_simulated' : 'hetzner_cloud',
      providerServer.external_id,
      correlationId,
      String(order.server_name),
      breakdown.plan_slug,
      breakdown.location,
      breakdown.image,
      JSON.stringify(breakdown.templates),
      TEMPLATE_BUNDLE_VERSION,
      providerServer.ip_address,
      orderAccessMethod,
      providerServer.ssh_host_fingerprint,
      breakdown.total_gbp_minor,
      providerServer.is_simulated,
    ],
  );
  const persistedServerId = upsertServer.rows[0].id;
  await saveCheckpoint('create_vm', persistedServerId);

  // Step 2: Hardened firewall & template installation with resumable idempotent checkpoints (VPS-06!)
  if (!checkpoints.configure_firewall) {
    await saveCheckpoint('configure_firewall', persistedServerId);
  }
  if (options.stopAfterStep === 'configure_firewall') {
    await ctx.db.query(
      `UPDATE deployment_jobs SET status = 'retrying', updated_at = NOW() WHERE id = $1`,
      [String(job.id)],
    );
    return { status: 'retrying', serverId: persistedServerId };
  }

  for (const tpl of breakdown.templates) {
    const stepKey = `install_${tpl}`;
    if (!checkpoints[stepKey]) {
      await ctx.db.query(
        `INSERT INTO deployments (id, server_id, organization_id, template_slug, template_version, status)
         VALUES ($1,$2,$3,$4,$5,'installed')`,
        [randomUUID(), persistedServerId, orgId, tpl, TEMPLATE_BUNDLE_VERSION],
      );
      await saveCheckpoint(stepKey, persistedServerId);
    }
    if (options.stopAfterStep === stepKey) {
      await ctx.db.query(
        `UPDATE deployment_jobs SET status = 'retrying', updated_at = NOW() WHERE id = $1`,
        [String(job.id)],
      );
      return { status: 'retrying', serverId: persistedServerId };
    }
  }

  // Step 3: Post-install service & SSH fingerprint verification gate (VPS-10!)
  const verify = await ctx.hetzner.verifyTemplateServices(providerServer.external_id);
  if (!verify.ok) {
    const reason = sanitizeText(verify.reason || 'Template service healthcheck pending');
    await ctx.db.query(
      `UPDATE servers SET observed_state = 'installing_pending', last_error_sanitized = $1, updated_at = NOW() WHERE id = $2`,
      [reason, persistedServerId],
    );
    await ctx.db.query(
      `UPDATE orders SET status = 'installing', last_error_sanitized = $1, updated_at = NOW() WHERE id = $2`,
      [reason, orderId],
    );
    await ctx.db.query(
      `UPDATE deployment_jobs SET status = 'retrying', last_error_sanitized = $1, updated_at = NOW() WHERE id = $2`,
      [reason, String(job.id)],
    );
    return { status: 'installing_pending', serverId: persistedServerId };
  }

  await saveCheckpoint('verify_services', persistedServerId);

  // Step 4: Mark active & deliver access notification (zero private credentials!)
  await ctx.db.query(
    `UPDATE servers SET observed_state = 'active', last_error_sanitized = NULL, updated_at = NOW() WHERE id = $1`,
    [persistedServerId],
  );
  await ctx.db.query(
    `UPDATE orders SET status = 'active', last_error_sanitized = NULL, updated_at = NOW() WHERE id = $1`,
    [orderId],
  );
  await ctx.db.query(
    `UPDATE deployment_jobs SET status = 'completed', last_error_sanitized = NULL, updated_at = NOW() WHERE id = $1`,
    [String(job.id)],
  );

  const publicBrand = process.env.PUBLIC_BRAND_NAME?.trim() || 'Deployfin';
  const simPrefix = providerServer.is_simulated ? '[Simulation only] ' : '';
  const authNote =
    orderAccessMethod === 'password'
      ? 'Authenticate as non-root user regina with the server password set during creation (root SSH login is disabled).'
      : 'Authenticate as non-root user regina using your selected SSH public key (password login is disabled).';
  await ctx.captureEmail({
    to: String(order.user_email),
    subject: `${simPrefix}Your ${publicBrand} server is ready (${correlationId})`,
    body: `${simPrefix}Server ${String(order.server_name)} is active in ${breakdown.location}. Connect via: ssh regina@${providerServer.ip_address} (Host fingerprint: ${providerServer.ssh_host_fingerprint}). ${authNote} No private credentials or passwords are included in this message.${providerServer.is_simulated ? ' No live infrastructure was created and no real payment was charged.' : ''}`,
    metadata: {
      correlation_id: correlationId,
      server_id: persistedServerId,
      access_method: orderAccessMethod,
      is_simulated: providerServer.is_simulated,
    },
  });

  await ctx.writeAudit({
    organizationId: orgId,
    action: 'server.delivered',
    outcome: 'success',
    correlationId,
    metadata: {
      server_id: persistedServerId,
      external_id: providerServer.external_id,
      location: breakdown.location,
      is_simulated: providerServer.is_simulated,
    },
  });

  return { status: 'active', serverId: persistedServerId };
}

export async function drainOutboxAndJobs(
  ctx: V2Context,
  options: { stopAfterStep?: string } = {},
): Promise<{ processed: number; results: { orderId: string; status: string }[] }> {
  const results: { orderId: string; status: string }[] = [];

  // 1. Drain pending outbox rows (PAY-08, OPS-06 recovery after crash or Redis outage)
  const outboxRes = await ctx.db.query<Record<string, unknown>>(
    `SELECT * FROM outbox WHERE status IN ('pending', 'published') AND available_at <= NOW() ORDER BY created_at ASC LIMIT 25`,
  );

  for (const row of outboxRes.rows) {
    const payload =
      typeof row.payload === 'string'
        ? (JSON.parse(row.payload) as Record<string, unknown>)
        : (row.payload as Record<string, unknown>);
    const orderId = String(payload.order_id || row.aggregate_id);

    if (row.topic === 'provision_server') {
      const outcome = await processProvisioningOrder(ctx, orderId, options);
      results.push({ orderId, status: outcome.status });
      const finalOutboxStatus =
        outcome.status === 'active' ||
        outcome.status === 'refunded' ||
        outcome.status === 'region_unavailable_action_required'
          ? 'completed'
          : 'published';
      await ctx.db.query(
        `UPDATE outbox SET status = $1, attempts = attempts + 1, published_at = NOW() WHERE id = $2`,
        [finalOutboxStatus, String(row.id)],
      );
    }
  }

  // 2. Retry any retrying deployment_jobs not already covered above
  const retryRes = await ctx.db.query<Record<string, unknown>>(
    `SELECT order_id FROM deployment_jobs WHERE status = 'retrying' AND attempts < max_attempts ORDER BY updated_at ASC LIMIT 25`,
  );
  const alreadyProcessed = new Set(results.map((r) => r.orderId));
  for (const row of retryRes.rows) {
    const orderId = String(row.order_id);
    if (alreadyProcessed.has(orderId)) continue;
    const outcome = await processProvisioningOrder(ctx, orderId, options);
    results.push({ orderId, status: outcome.status });
  }

  return { processed: results.length, results };
}

export async function runInventoryReconciliation(ctx: V2Context): Promise<{
  orphan_provider_servers: string[];
  paid_orders_without_server: string[];
}> {
  const providerServers = await ctx.hetzner.listAllServers();
  const dbServersRes = await ctx.db.query<{ external_id: string | null; order_id: string }>(
    `SELECT external_id, order_id FROM servers WHERE observed_state != 'deleted'`,
  );
  const knownExternalIds = new Set(dbServersRes.rows.map((r) => r.external_id).filter(Boolean));
  const ordersWithServer = new Set(dbServersRes.rows.map((r) => r.order_id));

  const orphanProviderServers: string[] = [];
  for (const ps of providerServers) {
    if (!knownExternalIds.has(ps.external_id)) {
      orphanProviderServers.push(ps.external_id);
      await ctx.createAlert({
        severity: 'critical',
        code: 'ORPHAN_CLOUD_RESOURCE',
        correlationId: ps.external_order_ref || ps.external_id,
        message: `Provider server ${ps.external_id} has no matching Regina server record. Manual review required; not auto-deleted.`,
        metadata: { external_id: ps.external_id, external_order_ref: ps.external_order_ref },
      });
    }
  }

  const paidOrdersRes = await ctx.db.query<{ id: string; correlation_id: string }>(
    `SELECT id, correlation_id FROM orders WHERE status IN ('paid_provisioning_pending', 'provisioning', 'installing', 'active')`,
  );
  const paidOrdersWithoutServer: string[] = [];
  for (const ord of paidOrdersRes.rows) {
    if (!ordersWithServer.has(ord.id)) {
      paidOrdersWithoutServer.push(ord.id);
      await ctx.createAlert({
        severity: 'critical',
        code: 'PAID_ORDER_WITHOUT_SERVER',
        correlationId: ord.correlation_id,
        message: `Paid order ${ord.correlation_id} has no provisioned server record. Manual reconciliation required.`,
        metadata: { order_id: ord.id },
      });
    }
  }

  return {
    orphan_provider_servers: orphanProviderServers,
    paid_orders_without_server: paidOrdersWithoutServer,
  };
}
