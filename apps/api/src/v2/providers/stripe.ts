import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { RuntimeMode, SubscriptionStatus } from '@regina/types';
import type { ProviderTestResult } from './hetzner.js';

export interface CreateCheckoutInput {
  order_id: string;
  organization_id: string;
  customer_email: string;
  amount_gbp_minor: number;
  currency: 'GBP';
  idempotency_key: string;
  success_url: string;
  cancel_url: string;
}

export interface CheckoutSessionResult {
  session_id: string;
  checkout_url: string;
  customer_id: string;
  is_simulated: boolean;
}

export interface CreateRefundInput {
  order_id: string;
  payment_intent_id: string;
  amount_gbp_minor: number;
  idempotency_key: string;
  reason: string;
}

export interface RefundResult {
  provider_refund_id: string;
  status: 'succeeded' | 'pending';
}

export function signStripeWebhookPayload(
  rawPayload: string | Buffer,
  webhookSecret: string,
  timestampSec = Math.floor(Date.now() / 1000),
): string {
  const payloadStr = Buffer.isBuffer(rawPayload) ? rawPayload.toString('utf8') : rawPayload;
  const sig = createHmac('sha256', webhookSecret)
    .update(`${timestampSec}.${payloadStr}`)
    .digest('hex');
  return `t=${timestampSec},v1=${sig}`;
}

export function verifyStripeWebhookSignature(
  rawPayload: Buffer,
  signatureHeader: string | undefined,
  webhookSecret: string,
  toleranceSec = 300,
): { ok: boolean; reason?: string } {
  if (!signatureHeader || !webhookSecret) {
    return { ok: false, reason: 'Missing signature header or webhook signing secret.' };
  }

  const parts = new Map<string, string>();
  for (const segment of signatureHeader.split(',')) {
    const [k, v] = segment.split('=');
    if (k && v) parts.set(k.trim(), v.trim());
  }

  const tsRaw = parts.get('t');
  const v1 = parts.get('v1');
  if (!tsRaw || !v1) {
    return { ok: false, reason: 'Malformed Stripe-Signature header.' };
  }

  const ts = Number(tsRaw);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > toleranceSec) {
    return { ok: false, reason: 'Webhook signature timestamp outside allowed tolerance.' };
  }

  const expected = createHmac('sha256', webhookSecret)
    .update(`${tsRaw}.${rawPayload.toString('utf8')}`)
    .digest('hex');
  const a = Buffer.from(v1, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: 'Invalid Stripe webhook HMAC signature.' };
  }
  return { ok: true };
}

export interface StripeAdapter {
  readonly isSimulated: boolean;
  testConnection(
    secrets: Record<string, string>,
    environment: RuntimeMode,
  ): Promise<ProviderTestResult>;
  createCheckoutSession(input: CreateCheckoutInput): Promise<CheckoutSessionResult>;
  getCanonicalSubscriptionStatus(providerSubscriptionId: string): Promise<SubscriptionStatus | null>;
  setCanonicalSubscriptionStatus?(providerSubscriptionId: string, status: SubscriptionStatus): void;
  createRefund(input: CreateRefundInput): Promise<RefundResult>;
}

export class SimulatedStripeAdapter implements StripeAdapter {
  readonly isSimulated = true;
  private sessionsByIdem = new Map<string, CheckoutSessionResult>();
  private refundsByIdem = new Map<string, RefundResult>();
  private canonicalSubscriptions = new Map<string, SubscriptionStatus>();
  public loseFirstRefundResponseForKey: string | null = null;

  setCanonicalSubscriptionStatus(providerSubscriptionId: string, status: SubscriptionStatus): void {
    this.canonicalSubscriptions.set(providerSubscriptionId, status);
  }

  async testConnection(
    secrets: Record<string, string>,
    environment: RuntimeMode,
  ): Promise<ProviderTestResult> {
    const secretKey = secrets.secret_key || '';
    const publishableKey = secrets.publishable_key || '';
    const webhookSecret = secrets.webhook_secret || '';

    if (!secretKey || !publishableKey || !webhookSecret) {
      return {
        ok: false,
        summary: 'Stripe requires publishable_key, secret_key, and webhook_secret.',
        missing_permissions: ['publishable_key', 'secret_key', 'webhook_secret'],
      };
    }

    if (secretKey.startsWith('invalid') || webhookSecret.startsWith('invalid')) {
      return {
        ok: false,
        summary: 'Stripe credentials failed read-only account verification (401).',
        missing_permissions: ['account:read'],
      };
    }

    // ADM-06: Production mode strictly rejects Stripe test keys!
    if (
      environment === 'production' &&
      (!secretKey.startsWith('sk_live_') || !publishableKey.startsWith('pk_live_'))
    ) {
      return {
        ok: false,
        summary: 'Production mode rejects Stripe test keys (sk_test_/pk_test_).',
        missing_permissions: ['stripe:live_mode_keys'],
      };
    }

    return {
      ok: true,
      summary: `Simulated Stripe account check passed (environment=${environment}, webhook secret present).`,
      missing_permissions: [],
    };
  }

  async createCheckoutSession(input: CreateCheckoutInput): Promise<CheckoutSessionResult> {
    const existing = this.sessionsByIdem.get(input.idempotency_key);
    if (existing) return existing;

    const hash = createHash('sha256').update(input.idempotency_key).digest('hex').slice(0, 16);
    const result: CheckoutSessionResult = {
      session_id: `cs_sim_${hash}`,
      checkout_url: `/dashboard?tab=billing&simulated_checkout=${encodeURIComponent(input.order_id)}&session=cs_sim_${hash}`,
      customer_id: `cus_sim_${input.organization_id.slice(0, 8)}`,
      is_simulated: true,
    };
    this.sessionsByIdem.set(input.idempotency_key, result);
    return result;
  }

  async getCanonicalSubscriptionStatus(
    providerSubscriptionId: string,
  ): Promise<SubscriptionStatus | null> {
    return this.canonicalSubscriptions.get(providerSubscriptionId) ?? null;
  }

  async createRefund(input: CreateRefundInput): Promise<RefundResult> {
    const existing = this.refundsByIdem.get(input.idempotency_key);
    if (existing) return existing;

    const hash = createHash('sha256').update(input.idempotency_key).digest('hex').slice(0, 14);
    const created: RefundResult = {
      provider_refund_id: `re_sim_${hash}`,
      status: 'succeeded',
    };
    this.refundsByIdem.set(input.idempotency_key, created);

    // PAY-12: Simulate lost network response AFTER Stripe actually recorded the refund!
    if (this.loseFirstRefundResponseForKey === input.idempotency_key) {
      this.loseFirstRefundResponseForKey = null;
      throw new Error('NETWORK_TIMEOUT_AFTER_REFUND: Response lost after Stripe recorded refund.');
    }

    return created;
  }
}
