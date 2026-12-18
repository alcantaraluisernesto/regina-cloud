export * from './v2.js';

export type BillingUnit = 'month' | 'hour' | 'custom';

export type PurchaseIntent =
  | 'immediately'
  | 'within_30_days'
  | 'within_3_months'
  | 'just_exploring';

export type AllowedEventName =
  | 'page_view'
  | 'product_view'
  | 'pricing_view'
  | 'plan_selected'
  | 'configurator_started'
  | 'configuration_completed'
  | 'waitlist_started'
  | 'waitlist_completed'
  | 'feedback_submitted';

export type GpuOptionKey = 'none' | 'l4' | 'a10g' | 'h100';

export type ProposedRegion =
  | 'London'
  | 'Manchester'
  | 'Frankfurt'
  | 'Nuremberg'
  | 'Amsterdam';

export type OperatingSystem =
  | 'Ubuntu'
  | 'Debian'
  | 'Rocky Linux'
  | 'AlmaLinux'
  | 'NixOS';

export interface ProductFeature {
  title: string;
  description: string;
}

export interface ProductUseCase {
  title: string;
  description: string;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  starting_price_gbp: number;
  billing_unit: BillingUnit;
  price_display: string;
  target_audience: string;
  category: string;
  features: ProductFeature[];
  use_cases: ProductUseCase[];
  is_active: boolean;
  sort_order: number;
}

export interface Plan {
  id: string;
  product_id: string;
  product_slug: string;
  slug: string;
  name: string;
  vcpu: number | null;
  ram_gb: number | null;
  storage_gb: number | null;
  transfer_tb: number | null;
  monthly_price_gbp: number | null;
  hourly_price_gbp: number | null;
  price_label: string;
  is_custom: boolean;
  is_highlighted: boolean;
  is_active: boolean;
  sort_order: number;
  specs: string[];
}

export interface GpuPricingTier {
  key: GpuOptionKey;
  label: string;
  vram_gb: number;
  hourly_gbp: number;
}

export interface ConfiguratorPricingRules {
  currency: 'GBP';
  per_vcpu_monthly_gbp: number;
  per_gb_ram_monthly_gbp: number;
  per_gb_storage_monthly_gbp: number;
  psychological_discount_gbp: number;
  backup_monthly_gbp: number;
  included_transfer_tb: number;
  extra_transfer_per_tb_gbp: number;
  gpu_options: GpuPricingTier[];
  regions: {
    name: ProposedRegion;
    country: string;
    status: 'proposed' | 'pilot_host';
  }[];
  operating_systems: OperatingSystem[];
}

export interface SiteSettings {
  id: number;
  site_title: string;
  early_access_banner: string;
  privacy_notice_version: string;
  data_retention_days: number;
  configurator_pricing: ConfiguratorPricingRules;
  default_experiment_enabled: boolean;
  updated_at: string;
}

export interface ConfigurationEstimateBreakdown {
  compute_monthly_gbp: number;
  backup_monthly_gbp: number;
  transfer_monthly_gbp: number;
  gpu_hourly_gbp: number;
  gpu_estimated_monthly_gbp: number | null;
  estimated_monthly_gbp: number;
  estimated_hourly_gbp: number | null;
}

export interface ConfigurationRecord {
  id: string;
  lead_id: string | null;
  product_slug: string;
  cpu: number;
  ram: number;
  storage: number;
  gpu: GpuOptionKey;
  gpu_hours_per_month: number | null;
  region: ProposedRegion;
  os: OperatingSystem;
  backup: boolean;
  transfer_tb: number;
  estimated_monthly_gbp: number;
  estimated_hourly_gbp: number | null;
  pricing_snapshot: ConfigurationEstimateBreakdown;
  created_at: string;
}

export interface LeadRecord {
  id: string;
  email_normalized: string;
  email: string;
  name: string | null;
  company: string | null;
  product_slug: string | null;
  plan_slug: string | null;
  current_provider: string | null;
  monthly_spend_gbp: number | null;
  preferred_region: string | null;
  desired_resources: string | null;
  purchase_intent: PurchaseIntent;
  privacy_consent_at: string;
  privacy_purpose: string;
  privacy_notice_version: string;
  marketing_consent: boolean;
  marketing_consent_at: string | null;
  source_page: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  experiment_key: string | null;
  experiment_variant: string | null;
  submission_count: number;
  created_at: string;
  updated_at: string;
}

export interface FeedbackRecord {
  id: string;
  lead_id: string | null;
  product_slug: string | null;
  category: string;
  message: string;
  current_provider: string | null;
  created_at: string;
}

export interface AnalyticsEventRecord {
  id: string;
  event_name: AllowedEventName;
  visitor_hash: string;
  session_id: string | null;
  path: string;
  product_slug: string | null;
  plan_slug: string | null;
  experiment_key: string | null;
  experiment_variant: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  referrer_domain: string | null;
  metadata: Record<string, string | number | boolean | null>;
  created_at: string;
}

export interface ExperimentVariant {
  key: string;
  weight: number;
  hero_headline?: string;
  hero_primary_cta?: string;
  hero_secondary_cta?: string;
}

export interface Experiment {
  id: string;
  key: string;
  name: string;
  product_slug: string | null;
  status: 'draft' | 'active' | 'paused' | 'completed';
  variants: ExperimentVariant[];
  created_at: string;
  updated_at: string;
}

export interface LegacyVoteAggregate {
  id: string;
  source: string;
  plan_name: string;
  timing: string;
  total_votes: number;
  imported_at: string;
  notes: string;
}

export interface AdminMetricsResponse {
  generated_at: string;
  period_days: number;
  storage_driver: 'directus' | 'sqlite';
  visitor_counting_method: string;
  revenue_disclaimer: string;
  summary: {
    unique_visitors: number;
    total_page_views: number;
    unique_leads: number;
    conversion_rate_percent: number;
    immediate_intent_leads: number;
    favourite_product: string | null;
    average_declared_monthly_spend_gbp: number | null;
    projected_potential_mrr_gbp: number;
    projected_hourly_gpu_interest_count: number;
    collected_revenue_gbp: 0;
    configurations_saved: number;
    feedback_entries: number;
  };
  pilot_30d_targets: {
    visitors: { target: number; current: number };
    leads: { target: number; current: number };
    conversion_percent: { target: number; current: number };
    immediate_intent: { target: number; current: number };
    additional_cost_gbp: number;
  };
  breakdowns: {
    daily_visits: { date: string; unique_visitors: number; page_views: number }[];
    weekly_signups: { week_start: string; leads: number }[];
    demand_by_product: { product_slug: string; leads: number; configurations: number }[];
    demand_by_region: { region: string; count: number }[];
    spend_distribution: { band: string; count: number }[];
    current_providers: { provider: string; count: number }[];
    purchase_intent: { intent: PurchaseIntent; count: number }[];
    funnel: { step: string; unique_visitors: number }[];
    hardware_demand: {
      avg_cpu: number | null;
      avg_ram_gb: number | null;
      avg_storage_gb: number | null;
      backup_adoption_percent: number | null;
      gpu_requests: { gpu: string; count: number }[];
      cpu_distribution: { vcpu: number; count: number }[];
      ram_distribution: { ram_gb: number; count: number }[];
    };
  };
  legacy_sqlite_votes: {
    total_votes: number;
    rows: LegacyVoteAggregate[];
    note: string;
  };
}
