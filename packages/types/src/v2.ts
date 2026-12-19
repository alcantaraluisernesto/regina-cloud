export type RuntimeMode = 'simulation' | 'staging' | 'production';

export type OrgRole = 'owner' | 'member' | 'viewer';

export type PlatformRole =
  | 'customer'
  | 'platform_owner'
  | 'platform_operator'
  | 'platform_finance'
  | 'platform_support_readonly';

export type IntegrationProvider =
  | 'hetzner'
  | 'stripe'
  | 'openai'
  | 'deepseek'
  | 'cloudflare_dns'
  | 'email'
  | 'github';

export type SecretStatus = 'pending' | 'active' | 'retired' | 'disabled' | 'failed';

export type QuoteStatus = 'draft' | 'confirmed' | 'expired' | 'superseded' | 'rejected_margin';

export type OrderStatus =
  | 'pending_payment'
  | 'checkout_created'
  | 'paid_provisioning_pending'
  | 'provisioning'
  | 'installing'
  | 'active'
  | 'reconciliation_hold'
  | 'region_unavailable_action_required'
  | 'failed_compensating'
  | 'refunded'
  | 'cancelled';

export type ServerState =
  | 'pending'
  | 'creating'
  | 'installing_pending'
  | 'active'
  | 'stopped'
  | 'rebooting'
  | 'deleting'
  | 'deleted'
  | 'error';

export type SubscriptionStatus =
  | 'incomplete'
  | 'active'
  | 'past_due'
  | 'grace_period'
  | 'cancel_at_period_end'
  | 'cancelled'
  | 'disputed';

export type AllowedTemplateSlug =
  | 'docker'
  | 'postgresql'
  | 'java'
  | 'spring-boot'
  | 'nodejs'
  | 'wordpress'
  | 'redis'
  | 'mysql'
  | 'ollama'
  | 'n8n'
  | 'coolify'
  | 'minio';

export type HetznerLocationCode = 'nbg1' | 'fsn1' | 'hel1';

export type ServerImageSlug = 'ubuntu-24.04' | 'debian-12' | 'rocky-9';

export type ServerAccessMethod = 'password' | 'ssh_key';

export interface ServerImageSpec {
  slug: ServerImageSlug;
  label: string;
  supported_access_methods: ServerAccessMethod[];
}

export interface V2User {
  id: string;
  email: string;
  name: string | null;
  email_verified_at: string | null;
  platform_role: PlatformRole;
  mfa_enabled: boolean;
  created_at: string;
}

export interface V2Organization {
  id: string;
  name: string;
  slug: string;
  role: OrgRole;
  created_at: string;
}

export interface V2SshKey {
  id: string;
  organization_id: string;
  name: string;
  fingerprint: string;
  key_type: string;
  created_at: string;
}

export interface V2PlatformRuntimeConfig {
  mode: RuntimeMode;
  kill_switch: boolean;
  max_servers_per_org: number;
  ai_daily_queries_per_user: number;
  ai_monthly_budget_gbp_minor: number;
  ai_primary_provider: 'openai' | 'deepseek' | 'simulated';
  ai_secondary_provider: 'openai' | 'deepseek' | 'none';
  allow_ai_fallback: boolean;
  allowed_production_org_ids: string[];
  tax_bps: number;
  eur_to_gbp_bps: number;
  fx_rate_version: string;
  min_margin_gbp_minor: number;
  updated_at: string;
}

export interface V2IntegrationSummary {
  id: string;
  provider: IntegrationProvider;
  environment: RuntimeMode;
  alias: string;
  status: SecretStatus;
  version: number;
  config_public: Record<string, unknown>;
  last_tested_at: string | null;
  last_test_status: 'ok' | 'failed' | null;
  last_test_summary: string | null;
  missing_permissions: string[];
  rotated_at: string | null;
  created_at: string;
}

export interface V2CatalogPlan {
  id: string;
  slug: string;
  name: string;
  hetzner_server_type: string;
  vcpu: number;
  ram_gb: number;
  disk_gb: number;
  base_cost_eur_minor: number;
  monthly_price_gbp_minor: number;
  managed_stack_gbp_minor: number;
  backup_gbp_minor: number;
  ipv4_gbp_minor: number;
  available_locations: string[];
  is_active: boolean;
  price_version: string;
}

export interface V2QuoteBreakdown {
  currency: 'GBP';
  plan_slug: string;
  location: string;
  image: ServerImageSlug;
  templates: AllowedTemplateSlug[];
  base_monthly_gbp_minor: number;
  managed_stack_gbp_minor: number;
  backup_gbp_minor: number;
  ipv4_gbp_minor: number;
  subtotal_gbp_minor: number;
  tax_bps: number;
  tax_gbp_minor: number;
  total_gbp_minor: number;
  net_revenue_gbp_minor: number;
  estimated_provider_cost_gbp_minor: number;
  estimated_margin_gbp_minor: number;
  fx_rate_version: string;
  eur_to_gbp_bps: number;
  below_min_margin: boolean;
  gpu_hourly_gbp_minor: number | null;
  gpu_hours_estimate: number | null;
  gpu_estimated_monthly_gbp_minor: number | null;
}

export interface V2Quote {
  id: string;
  organization_id: string;
  created_by_user_id: string;
  version: number;
  status: QuoteStatus;
  breakdown: V2QuoteBreakdown;
  limitations: string[];
  cancellation_policy: string;
  renewal_period: 'monthly';
  expires_at: string;
  created_at: string;
}

export interface V2AiProposal {
  action: 'propose_server' | 'clarify_requirements';
  plan: string;
  location: HetznerLocationCode;
  image: ServerImageSlug;
  templates: AllowedTemplateSlug[];
  managed_stack: boolean;
  backup: boolean;
  include_ipv4: boolean;
  budget_gbp_minor: number;
  missing_fields: string[];
  warnings: string[];
  summary: string;
  provider_used: string;
}

export interface V2Order {
  id: string;
  organization_id: string;
  user_id: string;
  quote_id: string;
  access_method: ServerAccessMethod;
  ssh_key_id: string | null;
  correlation_id: string;
  idempotency_key: string;
  status: OrderStatus;
  environment: RuntimeMode;
  total_gbp_minor: number;
  currency: 'GBP';
  consent_recorded_at: string;
  stripe_checkout_session_id: string | null;
  stripe_checkout_url: string | null;
  server_id: string | null;
  last_error_sanitized: string | null;
  created_at: string;
  updated_at: string;
}

export interface V2Server {
  id: string;
  organization_id: string;
  order_id: string;
  external_provider: string;
  external_id: string | null;
  external_order_ref: string;
  name: string;
  plan_slug: string;
  location: string;
  image: string;
  templates: string[];
  template_version: string;
  desired_state: ServerState;
  observed_state: ServerState;
  ip_address: string | null;
  access_method: ServerAccessMethod;
  ssh_user: string;
  ssh_host_fingerprint: string | null;
  password_reset_at?: string | null;
  monthly_price_gbp_minor: number;
  is_simulated: boolean;
  dispute_hold: boolean;
  deletion_scheduled_at: string | null;
  last_error_sanitized: string | null;
  created_at: string;
  updated_at: string;
}

export interface V2DeploymentJob {
  id: string;
  order_id: string;
  server_id: string | null;
  organization_id: string;
  job_type: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'retrying' | 'paused';
  attempts: number;
  max_attempts: number;
  step_checkpoints: Record<string, boolean>;
  correlation_id: string;
  last_error_sanitized: string | null;
  created_at: string;
  updated_at: string;
}
