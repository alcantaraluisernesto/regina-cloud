import type {
  AnalyticsEventRecord,
  ConfigurationEstimateBreakdown,
  ConfigurationRecord,
  Experiment,
  FeedbackRecord,
  LeadRecord,
  LegacyVoteAggregate,
  Plan,
  Product,
  SiteSettings,
} from '@regina/types';
import type {
  ConfigurationSubmissionInput,
  FeedbackSubmissionInput,
  WaitlistSubmissionInput,
} from '@regina/validation';

export interface UpsertLeadResult {
  lead: LeadRecord;
  deduplicated: boolean;
}

export interface CreateEventRecordInput {
  event_name: AnalyticsEventRecord['event_name'];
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
}

export interface StorageAdapter {
  readonly driver: 'directus' | 'sqlite';
  init(): Promise<void>;
  close(): Promise<void>;
  healthCheck(): Promise<{ ok: boolean; detail?: string }>;

  getProducts(): Promise<Product[]>;
  getProductBySlug(slug: string): Promise<Product | null>;
  getPlans(productSlug?: string): Promise<Plan[]>;
  getSettings(): Promise<SiteSettings>;
  getExperiments(onlyActive?: boolean): Promise<Experiment[]>;
  getLegacyVotes(): Promise<LegacyVoteAggregate[]>;

  upsertLead(
    input: WaitlistSubmissionInput,
    normalizedEmail: string,
    privacyNoticeVersion: string,
  ): Promise<UpsertLeadResult>;

  createConfiguration(
    input: ConfigurationSubmissionInput,
    breakdown: ConfigurationEstimateBreakdown,
    sessionHash: string | null,
  ): Promise<ConfigurationRecord>;

  attachConfigurationToLead(configurationId: string, leadId: string): Promise<void>;

  createFeedback(input: FeedbackSubmissionInput): Promise<FeedbackRecord>;

  createEvent(input: CreateEventRecordInput): Promise<AnalyticsEventRecord>;

  getMetricsData(sinceIso: string): Promise<{
    leads: LeadRecord[];
    configurations: ConfigurationRecord[];
    events: AnalyticsEventRecord[];
    feedback: FeedbackRecord[];
    plans: Plan[];
    products: Product[];
    legacyVotes: LegacyVoteAggregate[];
  }>;
}
