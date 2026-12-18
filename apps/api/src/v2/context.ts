import { randomUUID } from 'node:crypto';
import type { IntegrationProvider, RuntimeMode, V2CatalogPlan, V2PlatformRuntimeConfig } from '@regina/types';
import type { V2Database } from './db.js';
import { AiAssistantProvider } from './providers/ai.js';
import { SimulatedHetznerAdapter } from './providers/hetzner.js';
import { SimulatedStripeAdapter } from './providers/stripe.js';
import { sanitizeText } from './security/crypto.js';
import { ExternalKekKmsProvider, SecretVault } from './security/vault.js';

export interface V2Context {
  db: V2Database;
  kms: ExternalKekKmsProvider;
  vault: SecretVault;
  hetzner: SimulatedHetznerAdapter;
  stripe: SimulatedStripeAdapter;
  ai: AiAssistantProvider;
  simulatedWebhookSecret: string;
  now: () => Date;
  writeAudit: (entry: {
    actorUserId?: string | null;
    organizationId?: string | null;
    action: string;
    outcome: 'success' | 'denied' | 'error';
    correlationId?: string | null;
    metadata?: Record<string, unknown>;
  }) => Promise<void>;
  createAlert: (alert: {
    severity: 'warning' | 'critical';
    code: string;
    correlationId?: string | null;
    message: string;
    metadata?: Record<string, unknown>;
  }) => Promise<void>;
  captureEmail: (mail: {
    to: string;
    subject: string;
    body: string;
    metadata?: Record<string, unknown>;
  }) => Promise<void>;
  getRuntimeConfig: () => Promise<V2PlatformRuntimeConfig>;
  getCatalogPlans: () => Promise<V2CatalogPlan[]>;
  getActiveIntegrationSecrets: (
    provider: IntegrationProvider,
    environment: RuntimeMode,
  ) => Promise<Record<string, string> | null>;
}

export function createV2Context(options: {
  db: V2Database;
  kmsMasterKey: string;
  simulatedWebhookSecret?: string;
}): V2Context {
  const kms = new ExternalKekKmsProvider(options.kmsMasterKey);
  const vault = new SecretVault(kms);
  const hetzner = new SimulatedHetznerAdapter();
  const stripe = new SimulatedStripeAdapter();
  const ai = new AiAssistantProvider();
  const simulatedWebhookSecret =
    options.simulatedWebhookSecret || 'whsec_sim_regina_v2_local_deterministic_secret';

  const ctx: V2Context = {
    db: options.db,
    kms,
    vault,
    hetzner,
    stripe,
    ai,
    simulatedWebhookSecret,
    now: () => new Date(),

    async writeAudit(entry) {
      const safeMeta: Record<string, unknown> = {};
      if (entry.metadata) {
        for (const [k, v] of Object.entries(entry.metadata)) {
          safeMeta[k] = typeof v === 'string' ? sanitizeText(v) : v;
        }
      }
      await options.db.query(
        `INSERT INTO audit_logs (id, actor_user_id, organization_id, action, outcome, correlation_id, metadata)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)`,
        [
          randomUUID(),
          entry.actorUserId ?? null,
          entry.organizationId ?? null,
          entry.action,
          entry.outcome,
          entry.correlationId ?? null,
          JSON.stringify(safeMeta),
        ],
      );
    },

    async createAlert(alert) {
      await options.db.query(
        `INSERT INTO operational_alerts (id, severity, code, correlation_id, message, metadata)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
        [
          randomUUID(),
          alert.severity,
          alert.code,
          alert.correlationId ?? null,
          sanitizeText(alert.message),
          JSON.stringify(alert.metadata ?? {}),
        ],
      );
    },

    async captureEmail(mail) {
      await options.db.query(
        `INSERT INTO captured_emails (id, to_email, subject, body_text, metadata)
         VALUES ($1,$2,$3,$4,$5::jsonb)`,
        [
          randomUUID(),
          mail.to,
          sanitizeText(mail.subject),
          sanitizeText(mail.body),
          JSON.stringify(mail.metadata ?? {}),
        ],
      );
    },

    async getRuntimeConfig(): Promise<V2PlatformRuntimeConfig> {
      const res = await options.db.query<Record<string, unknown>>(
        'SELECT * FROM platform_runtime_config WHERE id = 1',
      );
      const r = res.rows[0];
      return {
        mode: (r.mode as RuntimeMode) || 'simulation',
        kill_switch: Boolean(r.kill_switch),
        max_servers_per_org: Number(r.max_servers_per_org ?? 3),
        ai_daily_queries_per_user: Number(r.ai_daily_queries_per_user ?? 50),
        ai_monthly_budget_gbp_minor: Number(r.ai_monthly_budget_gbp_minor ?? 5000),
        ai_primary_provider: (r.ai_primary_provider as V2PlatformRuntimeConfig['ai_primary_provider']) || 'simulated',
        ai_secondary_provider: (r.ai_secondary_provider as V2PlatformRuntimeConfig['ai_secondary_provider']) || 'none',
        allow_ai_fallback: Boolean(r.allow_ai_fallback),
        allowed_production_org_ids: Array.isArray(r.allowed_production_org_ids)
          ? (r.allowed_production_org_ids as string[])
          : [],
        tax_bps: Number(r.tax_bps ?? 0),
        eur_to_gbp_bps: Number(r.eur_to_gbp_bps ?? 8500),
        fx_rate_version: String(r.fx_rate_version || '2026-12-v2'),
        min_margin_gbp_minor: Number(r.min_margin_gbp_minor ?? 200),
        updated_at: new Date(String(r.updated_at)).toISOString(),
      };
    },

    async getCatalogPlans(): Promise<V2CatalogPlan[]> {
      const res = await options.db.query<Record<string, unknown>>(
        'SELECT * FROM plans ORDER BY monthly_price_gbp_minor ASC',
      );
      return res.rows.map((r) => ({
        id: String(r.id),
        slug: String(r.slug),
        name: String(r.name),
        hetzner_server_type: String(r.hetzner_server_type),
        vcpu: Number(r.vcpu),
        ram_gb: Number(r.ram_gb),
        disk_gb: Number(r.disk_gb),
        base_cost_eur_minor: Number(r.base_cost_eur_minor),
        monthly_price_gbp_minor: Number(r.monthly_price_gbp_minor),
        managed_stack_gbp_minor: Number(r.managed_stack_gbp_minor),
        backup_gbp_minor: Number(r.backup_gbp_minor),
        ipv4_gbp_minor: Number(r.ipv4_gbp_minor),
        available_locations: Array.isArray(r.available_locations)
          ? (r.available_locations as string[])
          : JSON.parse(String(r.available_locations || '[]')),
        is_active: Boolean(r.is_active),
        price_version: String(r.price_version),
      }));
    },

    async getActiveIntegrationSecrets(provider, environment) {
      const res = await options.db.query<Record<string, unknown>>(
        `SELECT encrypted_payload, wrapped_dek, iv, auth_tag, kms_key_id
         FROM integration_secrets
         WHERE provider = $1 AND environment = $2 AND status = 'active'
         ORDER BY version DESC LIMIT 1`,
        [provider, environment],
      );
      const row = res.rows[0];
      if (!row) return null;
      // Throws KMS_UNAVAILABLE cleanly when KMS is down — ZERO plaintext fallback (ADM-05)!
      return vault.decryptJson({
        encrypted_payload: String(row.encrypted_payload),
        wrapped_dek: String(row.wrapped_dek),
        iv: String(row.iv),
        auth_tag: String(row.auth_tag),
        kms_key_id: String(row.kms_key_id),
      });
    },
  };

  return ctx;
}
