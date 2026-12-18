-- Regina Cloud V2 Transactional Schema (Migration 001)
-- Strictly separated from Directus / SceneRush PostgreSQL database.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 1. IDENTITY, ORGANIZATIONS, RBAC, 2FA, SSH KEYS
-- =============================================================================
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  email_normalized TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT,
  email_verified_at TIMESTAMPTZ,
  platform_role TEXT NOT NULL DEFAULT 'customer',
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_secret_encrypted TEXT,
  failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS organizations (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  stripe_customer_id TEXT,
  allow_ai_fallback BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS memberships (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'owner',
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, organization_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  mfa_verified_at TIMESTAMPTZ,
  reauth_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  ip_hash TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS auth_tokens (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_type TEXT NOT NULL, -- 'email_verify' | 'password_reset'
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ssh_keys (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  key_type TEXT NOT NULL,
  public_key TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(organization_id, fingerprint)
);

-- =============================================================================
-- 2. PLATFORM CONFIG, INTEGRATIONS, ENVELOPE-ENCRYPTED SECRETS, CATALOG
-- =============================================================================
CREATE TABLE IF NOT EXISTS platform_runtime_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  mode TEXT NOT NULL DEFAULT 'simulation', -- 'simulation' | 'staging' | 'production'
  kill_switch BOOLEAN NOT NULL DEFAULT FALSE,
  max_servers_per_org INTEGER NOT NULL DEFAULT 3,
  ai_daily_queries_per_user INTEGER NOT NULL DEFAULT 50,
  ai_monthly_budget_gbp_minor INTEGER NOT NULL DEFAULT 5000,
  ai_primary_provider TEXT NOT NULL DEFAULT 'simulated',
  ai_secondary_provider TEXT NOT NULL DEFAULT 'none',
  allow_ai_fallback BOOLEAN NOT NULL DEFAULT TRUE,
  allowed_production_org_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  tax_bps INTEGER NOT NULL DEFAULT 0,
  eur_to_gbp_bps INTEGER NOT NULL DEFAULT 8500,
  fx_rate_version TEXT NOT NULL DEFAULT '2026-12-v2',
  min_margin_gbp_minor INTEGER NOT NULL DEFAULT 200,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cloud_providers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'simulated',
  capabilities JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_synced_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS integration_secrets (
  id UUID PRIMARY KEY,
  provider TEXT NOT NULL,
  environment TEXT NOT NULL,
  alias TEXT NOT NULL,
  version INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'active' | 'retired' | 'disabled' | 'failed'
  encrypted_payload TEXT NOT NULL,
  wrapped_dek TEXT NOT NULL,
  iv TEXT NOT NULL,
  auth_tag TEXT NOT NULL,
  kms_key_id TEXT NOT NULL,
  config_public JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_tested_at TIMESTAMPTZ,
  last_test_status TEXT,
  last_test_summary TEXT,
  missing_permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  rotated_at TIMESTAMPTZ,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(provider, environment, version)
);

CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  hetzner_server_type TEXT NOT NULL,
  vcpu INTEGER NOT NULL,
  ram_gb INTEGER NOT NULL,
  disk_gb INTEGER NOT NULL,
  base_cost_eur_minor INTEGER NOT NULL,
  monthly_price_gbp_minor INTEGER NOT NULL,
  managed_stack_gbp_minor INTEGER NOT NULL DEFAULT 500,
  backup_gbp_minor INTEGER NOT NULL DEFAULT 500,
  ipv4_gbp_minor INTEGER NOT NULL DEFAULT 50,
  available_locations JSONB NOT NULL DEFAULT '["nbg1","fsn1","hel1"]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  price_version TEXT NOT NULL DEFAULT '2026-12-v2',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS price_versions (
  id UUID PRIMARY KEY,
  version TEXT NOT NULL UNIQUE,
  eur_to_gbp_bps INTEGER NOT NULL,
  tax_bps INTEGER NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS templates (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  version TEXT NOT NULL,
  category TEXT NOT NULL,
  min_ram_gb INTEGER NOT NULL DEFAULT 2,
  min_disk_gb INTEGER NOT NULL DEFAULT 20,
  pilot_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  description TEXT NOT NULL
);

-- =============================================================================
-- 3. COMMERCE: QUOTES, ORDERS, SUBSCRIPTIONS, INVOICES, PAYMENTS, REFUNDS, WEBHOOKS
-- =============================================================================
CREATE TABLE IF NOT EXISTS quotes (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'draft',
  breakdown JSONB NOT NULL,
  limitations JSONB NOT NULL DEFAULT '[]'::jsonb,
  cancellation_policy TEXT NOT NULL,
  renewal_period TEXT NOT NULL DEFAULT 'monthly',
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  quote_id UUID NOT NULL REFERENCES quotes(id),
  ssh_key_id UUID REFERENCES ssh_keys(id) ON DELETE SET NULL,
  correlation_id TEXT NOT NULL UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending_payment',
  environment TEXT NOT NULL DEFAULT 'simulation',
  total_gbp_minor INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'GBP',
  server_name TEXT NOT NULL,
  consent_recorded_at TIMESTAMPTZ NOT NULL,
  quota_reserved BOOLEAN NOT NULL DEFAULT TRUE,
  stripe_checkout_session_id TEXT UNIQUE,
  stripe_checkout_url TEXT,
  stripe_subscription_id TEXT,
  last_error_sanitized TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  order_id UUID NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  provider_subscription_id TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'incomplete',
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  cancel_requested_at TIMESTAMPTZ,
  grace_until TIMESTAMPTZ,
  dispute_active BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  subscription_id UUID REFERENCES subscriptions(id) ON DELETE SET NULL,
  provider_invoice_id TEXT NOT NULL UNIQUE,
  amount_gbp_minor INTEGER NOT NULL,
  tax_gbp_minor INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'GBP',
  status TEXT NOT NULL,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payments (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  invoice_id UUID NOT NULL UNIQUE REFERENCES invoices(id) ON DELETE CASCADE,
  provider_payment_intent_id TEXT UNIQUE,
  amount_gbp_minor INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'GBP',
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refunds (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  payment_id UUID NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL UNIQUE,
  provider_refund_id TEXT UNIQUE,
  amount_gbp_minor INTEGER NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(order_id, reason)
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id UUID PRIMARY KEY,
  provider TEXT NOT NULL,
  environment TEXT NOT NULL,
  provider_event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  processed_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'received',
  error_sanitized TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(provider, environment, provider_event_id)
);

-- =============================================================================
-- 4. INFRASTRUCTURE, SERVERS, DEPLOYMENT JOBS, TRANSACTIONAL OUTBOX, BACKUPS
-- =============================================================================
CREATE TABLE IF NOT EXISTS servers (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  order_id UUID NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  external_provider TEXT NOT NULL DEFAULT 'hetzner_simulated',
  external_id TEXT UNIQUE,
  external_order_ref TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  plan_slug TEXT NOT NULL,
  location TEXT NOT NULL,
  image TEXT NOT NULL,
  templates JSONB NOT NULL DEFAULT '[]'::jsonb,
  template_version TEXT NOT NULL DEFAULT 'v2.0.0',
  desired_state TEXT NOT NULL DEFAULT 'active',
  observed_state TEXT NOT NULL DEFAULT 'pending',
  ip_address TEXT,
  ssh_user TEXT NOT NULL DEFAULT 'regina',
  ssh_host_fingerprint TEXT,
  monthly_price_gbp_minor INTEGER NOT NULL,
  is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
  dispute_hold BOOLEAN NOT NULL DEFAULT FALSE,
  delete_token_hash TEXT,
  delete_token_expires_at TIMESTAMPTZ,
  deletion_scheduled_at TIMESTAMPTZ,
  last_error_sanitized TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS deployments (
  id UUID PRIMARY KEY,
  server_id UUID NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  template_slug TEXT NOT NULL,
  template_version TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS deployment_jobs (
  id UUID PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  server_id UUID REFERENCES servers(id) ON DELETE SET NULL,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  job_type TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'queued',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  step_checkpoints JSONB NOT NULL DEFAULT '{}'::jsonb,
  correlation_id TEXT NOT NULL,
  last_error_sanitized TEXT,
  next_retry_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS outbox (
  id UUID PRIMARY KEY,
  topic TEXT NOT NULL,
  aggregate_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'published' | 'completed' | 'failed'
  attempts INTEGER NOT NULL DEFAULT 0,
  available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS backups (
  id UUID PRIMARY KEY,
  server_id UUID NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  scope TEXT NOT NULL DEFAULT 'customer', -- 'platform' | 'customer'
  status TEXT NOT NULL DEFAULT 'completed',
  size_mb INTEGER NOT NULL DEFAULT 128,
  checksum_sha256 TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- 5. AI GOVERNANCE, AUDIT LOGS, SUPPORT TICKETS, ALERTS, CAPTURED MAIL
-- =============================================================================
CREATE TABLE IF NOT EXISTS ai_conversations (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  prompt_redacted TEXT NOT NULL,
  proposal JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ai_usage (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  reserved_gbp_minor INTEGER NOT NULL,
  actual_gbp_minor INTEGER,
  status TEXT NOT NULL DEFAULT 'reserved', -- 'reserved' | 'settled' | 'released'
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  outcome TEXT NOT NULL, -- 'success' | 'denied' | 'error'
  correlation_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  server_id UUID REFERENCES servers(id) ON DELETE SET NULL,
  correlation_id TEXT,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS operational_alerts (
  id UUID PRIMARY KEY,
  severity TEXT NOT NULL, -- 'warning' | 'critical'
  code TEXT NOT NULL,
  correlation_id TEXT,
  message TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  acknowledged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS captured_emails (
  id UUID PRIMARY KEY,
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body_text TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_org ON orders(organization_id);
CREATE INDEX IF NOT EXISTS idx_servers_org ON servers(organization_id);
CREATE INDEX IF NOT EXISTS idx_outbox_pending ON outbox(status, available_at);
CREATE INDEX IF NOT EXISTS idx_ai_usage_created ON ai_usage(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
