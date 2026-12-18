import { randomUUID } from 'node:crypto';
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
import {
  type ConfigurationSubmissionInput,
  DEFAULT_CONFIGURATOR_PRICING,
  DEFAULT_SETTINGS,
  type FeedbackSubmissionInput,
  type WaitlistSubmissionInput,
} from '@regina/validation';
import type { CreateEventRecordInput, StorageAdapter, UpsertLeadResult } from './interface.js';

interface DirectusEnvelope<T> {
  data: T;
}

function parseJsonField<T>(val: unknown, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}

export class DirectusStorageAdapter implements StorageAdapter {
  readonly driver = 'directus' as const;
  private cache = new Map<string, { expiresAt: number; value: unknown }>();
  private readonly cacheTtlMs = 15_000;

  constructor(
    private readonly baseUrl: string,
    private readonly staticToken: string,
  ) {}

  private assertReginaCollection(collection: string): void {
    if (!collection.startsWith('regina_')) {
      throw new Error(`Security violation: attempted Directus access outside regina_* (${collection})`);
    }
  }

  private async request<T>(
    collection: string,
    pathSuffix: string,
    init: RequestInit = {},
  ): Promise<T> {
    this.assertReginaCollection(collection);
    const url = `${this.baseUrl}/items/${collection}${pathSuffix}`;
    const response = await fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.staticToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(init.headers || {}),
      },
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`Directus ${init.method || 'GET'} ${collection} failed (${response.status}): ${text.slice(0, 300)}`);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const body = (await response.json()) as DirectusEnvelope<T>;
    return body.data;
  }

  private async cached<T>(key: string, loader: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const hit = this.cache.get(key);
    if (hit && hit.expiresAt > now) {
      return hit.value as T;
    }
    const value = await loader();
    this.cache.set(key, { expiresAt: now + this.cacheTtlMs, value });
    return value;
  }

  async init(): Promise<void> {
    const check = await this.healthCheck();
    if (!check.ok) {
      throw new Error(`Directus storage initialization failed: ${check.detail}`);
    }
  }

  async close(): Promise<void> {
    this.cache.clear();
  }

  async healthCheck(): Promise<{ ok: boolean; detail?: string }> {
    try {
      await this.request<unknown>('regina_settings', '/1?fields=id');
      return { ok: true, detail: 'directus-isolated' };
    } catch (err) {
      return { ok: false, detail: err instanceof Error ? err.message : 'directus unreachable' };
    }
  }

  private mapProduct(raw: Record<string, unknown>): Product {
    return {
      id: String(raw.id),
      slug: String(raw.slug),
      name: String(raw.name),
      tagline: String(raw.tagline),
      description: String(raw.description),
      starting_price_gbp: Number(raw.starting_price_gbp),
      billing_unit: raw.billing_unit as Product['billing_unit'],
      price_display: String(raw.price_display),
      target_audience: String(raw.target_audience),
      category: String(raw.category),
      features: parseJsonField(raw.features, []),
      use_cases: parseJsonField(raw.use_cases, []),
      is_active: Boolean(raw.is_active),
      sort_order: Number(raw.sort_order ?? 0),
    };
  }

  private mapPlan(raw: Record<string, unknown>): Plan {
    return {
      id: String(raw.id),
      product_id: String(raw.product_id),
      product_slug: String(raw.product_slug),
      slug: String(raw.slug),
      name: String(raw.name),
      vcpu: raw.vcpu === null || raw.vcpu === undefined ? null : Number(raw.vcpu),
      ram_gb: raw.ram_gb === null || raw.ram_gb === undefined ? null : Number(raw.ram_gb),
      storage_gb: raw.storage_gb === null || raw.storage_gb === undefined ? null : Number(raw.storage_gb),
      transfer_tb: raw.transfer_tb === null || raw.transfer_tb === undefined ? null : Number(raw.transfer_tb),
      monthly_price_gbp:
        raw.monthly_price_gbp === null || raw.monthly_price_gbp === undefined
          ? null
          : Number(raw.monthly_price_gbp),
      hourly_price_gbp:
        raw.hourly_price_gbp === null || raw.hourly_price_gbp === undefined
          ? null
          : Number(raw.hourly_price_gbp),
      price_label: String(raw.price_label),
      is_custom: Boolean(raw.is_custom),
      is_highlighted: Boolean(raw.is_highlighted),
      is_active: Boolean(raw.is_active),
      sort_order: Number(raw.sort_order ?? 0),
      specs: parseJsonField(raw.specs, []),
    };
  }

  private mapLead(raw: Record<string, unknown>): LeadRecord {
    return {
      id: String(raw.id),
      email_normalized: String(raw.email_normalized),
      email: String(raw.email),
      name: raw.name ? String(raw.name) : null,
      company: raw.company ? String(raw.company) : null,
      product_slug: raw.product_slug ? String(raw.product_slug) : null,
      plan_slug: raw.plan_slug ? String(raw.plan_slug) : null,
      current_provider: raw.current_provider ? String(raw.current_provider) : null,
      monthly_spend_gbp:
        raw.monthly_spend_gbp === null || raw.monthly_spend_gbp === undefined
          ? null
          : Number(raw.monthly_spend_gbp),
      preferred_region: raw.preferred_region ? String(raw.preferred_region) : null,
      desired_resources: raw.desired_resources ? String(raw.desired_resources) : null,
      purchase_intent: raw.purchase_intent as LeadRecord['purchase_intent'],
      privacy_consent_at: String(raw.privacy_consent_at),
      privacy_purpose: String(raw.privacy_purpose),
      privacy_notice_version: String(raw.privacy_notice_version),
      marketing_consent: Boolean(raw.marketing_consent),
      marketing_consent_at: raw.marketing_consent_at ? String(raw.marketing_consent_at) : null,
      source_page: raw.source_page ? String(raw.source_page) : null,
      utm_source: raw.utm_source ? String(raw.utm_source) : null,
      utm_medium: raw.utm_medium ? String(raw.utm_medium) : null,
      utm_campaign: raw.utm_campaign ? String(raw.utm_campaign) : null,
      experiment_key: raw.experiment_key ? String(raw.experiment_key) : null,
      experiment_variant: raw.experiment_variant ? String(raw.experiment_variant) : null,
      submission_count: Number(raw.submission_count ?? 1),
      created_at: String(raw.created_at),
      updated_at: String(raw.updated_at),
    };
  }

  private mapConfig(raw: Record<string, unknown>): ConfigurationRecord {
    return {
      id: String(raw.id),
      lead_id: raw.lead_id ? String(raw.lead_id) : null,
      product_slug: String(raw.product_slug),
      cpu: Number(raw.cpu),
      ram: Number(raw.ram),
      storage: Number(raw.storage),
      gpu: raw.gpu as ConfigurationRecord['gpu'],
      gpu_hours_per_month:
        raw.gpu_hours_per_month === null || raw.gpu_hours_per_month === undefined
          ? null
          : Number(raw.gpu_hours_per_month),
      region: raw.region as ConfigurationRecord['region'],
      os: raw.os as ConfigurationRecord['os'],
      backup: Boolean(raw.backup),
      transfer_tb: Number(raw.transfer_tb),
      estimated_monthly_gbp: Number(raw.estimated_monthly_gbp),
      estimated_hourly_gbp:
        raw.estimated_hourly_gbp === null || raw.estimated_hourly_gbp === undefined
          ? null
          : Number(raw.estimated_hourly_gbp),
      pricing_snapshot: parseJsonField(raw.pricing_snapshot, {
        compute_monthly_gbp: Number(raw.estimated_monthly_gbp),
        backup_monthly_gbp: 0,
        transfer_monthly_gbp: 0,
        gpu_hourly_gbp: 0,
        gpu_estimated_monthly_gbp: null,
        estimated_monthly_gbp: Number(raw.estimated_monthly_gbp),
        estimated_hourly_gbp: null,
      }),
      created_at: String(raw.created_at),
    };
  }

  private mapEvent(raw: Record<string, unknown>): AnalyticsEventRecord {
    return {
      id: String(raw.id),
      event_name: raw.event_name as AnalyticsEventRecord['event_name'],
      visitor_hash: String(raw.visitor_hash),
      session_id: raw.session_id ? String(raw.session_id) : null,
      path: String(raw.path),
      product_slug: raw.product_slug ? String(raw.product_slug) : null,
      plan_slug: raw.plan_slug ? String(raw.plan_slug) : null,
      experiment_key: raw.experiment_key ? String(raw.experiment_key) : null,
      experiment_variant: raw.experiment_variant ? String(raw.experiment_variant) : null,
      utm_source: raw.utm_source ? String(raw.utm_source) : null,
      utm_medium: raw.utm_medium ? String(raw.utm_medium) : null,
      utm_campaign: raw.utm_campaign ? String(raw.utm_campaign) : null,
      referrer_domain: raw.referrer_domain ? String(raw.referrer_domain) : null,
      metadata: parseJsonField(raw.metadata, {}),
      created_at: String(raw.created_at),
    };
  }

  private mapFeedback(raw: Record<string, unknown>): FeedbackRecord {
    return {
      id: String(raw.id),
      lead_id: raw.lead_id ? String(raw.lead_id) : null,
      product_slug: raw.product_slug ? String(raw.product_slug) : null,
      category: String(raw.category),
      message: String(raw.message),
      current_provider: raw.current_provider ? String(raw.current_provider) : null,
      created_at: String(raw.created_at),
    };
  }

  async getProducts(): Promise<Product[]> {
    return this.cached('products', async () => {
      const rows = await this.request<Record<string, unknown>[]>(
        'regina_products',
        '?filter[is_active][_eq]=true&sort=sort_order&limit=100',
      );
      return rows.map((r) => this.mapProduct(r));
    });
  }

  async getProductBySlug(slug: string): Promise<Product | null> {
    const products = await this.getProducts();
    return products.find((p) => p.slug === slug) ?? null;
  }

  async getPlans(productSlug?: string): Promise<Plan[]> {
    const allPlans = await this.cached('plans', async () => {
      const rows = await this.request<Record<string, unknown>[]>(
        'regina_plans',
        '?filter[is_active][_eq]=true&sort=sort_order&limit=200',
      );
      return rows.map((r) => this.mapPlan(r));
    });
    return productSlug ? allPlans.filter((p) => p.product_slug === productSlug) : allPlans;
  }

  async getSettings(): Promise<SiteSettings> {
    return this.cached('settings', async () => {
      const raw = await this.request<Record<string, unknown>>('regina_settings', '/1');
      return {
        id: 1,
        site_title: String(raw.site_title || DEFAULT_SETTINGS.site_title),
        early_access_banner: String(raw.early_access_banner || DEFAULT_SETTINGS.early_access_banner),
        privacy_notice_version: String(
          raw.privacy_notice_version || DEFAULT_SETTINGS.privacy_notice_version,
        ),
        data_retention_days: Number(raw.data_retention_days ?? DEFAULT_SETTINGS.data_retention_days),
        configurator_pricing: {
          ...DEFAULT_CONFIGURATOR_PRICING,
          ...parseJsonField(raw.configurator_pricing, {}),
        },
        default_experiment_enabled: Boolean(raw.default_experiment_enabled),
        updated_at: String(raw.updated_at || DEFAULT_SETTINGS.updated_at),
      };
    });
  }

  async getExperiments(onlyActive = false): Promise<Experiment[]> {
    return this.cached(`experiments:${onlyActive}`, async () => {
      const filter = onlyActive ? '?filter[status][_eq]=active&limit=50' : '?limit=50';
      const rows = await this.request<Record<string, unknown>[]>('regina_experiments', filter);
      return rows.map((row) => ({
        id: String(row.id),
        key: String(row.key),
        name: String(row.name),
        product_slug: row.product_slug ? String(row.product_slug) : null,
        status: row.status as Experiment['status'],
        variants: parseJsonField(row.variants, []),
        created_at: String(row.created_at),
        updated_at: String(row.updated_at),
      }));
    });
  }

  async getLegacyVotes(): Promise<LegacyVoteAggregate[]> {
    return this.cached('legacy_votes', async () => {
      const rows = await this.request<Record<string, unknown>[]>(
        'regina_legacy_votes',
        '?sort=plan_name,timing&limit=100',
      );
      return rows.map((row) => ({
        id: String(row.id),
        source: String(row.source),
        plan_name: String(row.plan_name),
        timing: String(row.timing),
        total_votes: Number(row.total_votes),
        imported_at: String(row.imported_at),
        notes: String(row.notes),
      }));
    });
  }

  async upsertLead(
    input: WaitlistSubmissionInput,
    normalizedEmail: string,
    privacyNoticeVersion: string,
  ): Promise<UpsertLeadResult> {
    const now = new Date().toISOString();
    const q = `?filter[email_normalized][_eq]=${encodeURIComponent(normalizedEmail)}&limit=1`;
    const matches = await this.request<Record<string, unknown>[]>('regina_leads', q);
    const existing = matches[0];

    if (existing) {
      const existingId = String(existing.id);
      const updated = await this.request<Record<string, unknown>>(
        'regina_leads',
        `/${encodeURIComponent(existingId)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: input.name || existing.name || null,
            company: input.company || existing.company || null,
            product_slug: input.product_slug || existing.product_slug || null,
            plan_slug: input.plan_slug || existing.plan_slug || null,
            current_provider: input.current_provider || existing.current_provider || null,
            monthly_spend_gbp: input.monthly_spend_gbp ?? existing.monthly_spend_gbp ?? null,
            preferred_region: input.preferred_region || existing.preferred_region || null,
            desired_resources: input.desired_resources || existing.desired_resources || null,
            purchase_intent: input.purchase_intent,
            privacy_consent_at: now,
            privacy_notice_version: input.privacy_notice_version || privacyNoticeVersion,
            marketing_consent: input.marketing_consent || Boolean(existing.marketing_consent),
            marketing_consent_at: input.marketing_consent
              ? now
              : existing.marketing_consent_at || null,
            source_page: input.source_page || existing.source_page || null,
            utm_source: input.utm_source || existing.utm_source || null,
            utm_medium: input.utm_medium || existing.utm_medium || null,
            utm_campaign: input.utm_campaign || existing.utm_campaign || null,
            experiment_key: input.experiment_key || existing.experiment_key || null,
            experiment_variant: input.experiment_variant || existing.experiment_variant || null,
            submission_count: Number(existing.submission_count ?? 1) + 1,
            updated_at: now,
          }),
        },
      );
      return { lead: this.mapLead(updated), deduplicated: true };
    }

    const created = await this.request<Record<string, unknown>>('regina_leads', '', {
      method: 'POST',
      body: JSON.stringify({
        id: randomUUID(),
        email_normalized: normalizedEmail,
        email: input.email.trim(),
        name: input.name || null,
        company: input.company || null,
        product_slug: input.product_slug || null,
        plan_slug: input.plan_slug || null,
        current_provider: input.current_provider || null,
        monthly_spend_gbp: input.monthly_spend_gbp ?? null,
        preferred_region: input.preferred_region || null,
        desired_resources: input.desired_resources || null,
        purchase_intent: input.purchase_intent,
        privacy_consent_at: now,
        privacy_purpose: 'early_access_waitlist',
        privacy_notice_version: input.privacy_notice_version || privacyNoticeVersion,
        marketing_consent: input.marketing_consent,
        marketing_consent_at: input.marketing_consent ? now : null,
        source_page: input.source_page || null,
        utm_source: input.utm_source || null,
        utm_medium: input.utm_medium || null,
        utm_campaign: input.utm_campaign || null,
        experiment_key: input.experiment_key || null,
        experiment_variant: input.experiment_variant || null,
        submission_count: 1,
        created_at: now,
        updated_at: now,
      }),
    });

    return { lead: this.mapLead(created), deduplicated: false };
  }

  async createConfiguration(
    input: ConfigurationSubmissionInput,
    breakdown: ConfigurationEstimateBreakdown,
    sessionHash: string | null,
  ): Promise<ConfigurationRecord> {
    const now = new Date().toISOString();
    const created = await this.request<Record<string, unknown>>('regina_configurations', '', {
      method: 'POST',
      body: JSON.stringify({
        id: randomUUID(),
        lead_id: input.lead_id ?? null,
        product_slug: input.product_slug,
        cpu: input.cpu,
        ram: input.ram,
        storage: input.storage,
        gpu: input.gpu,
        gpu_hours_per_month: input.gpu_hours_per_month ?? null,
        region: input.region,
        os: input.os,
        backup: input.backup,
        transfer_tb: input.transfer_tb,
        estimated_monthly_gbp: breakdown.estimated_monthly_gbp,
        estimated_hourly_gbp: breakdown.estimated_hourly_gbp,
        pricing_snapshot: breakdown,
        session_hash: sessionHash,
        created_at: now,
      }),
    });
    return this.mapConfig(created);
  }

  async attachConfigurationToLead(configurationId: string, leadId: string): Promise<void> {
    await this.request('regina_configurations', `/${encodeURIComponent(configurationId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ lead_id: leadId }),
    });
  }

  async createFeedback(input: FeedbackSubmissionInput): Promise<FeedbackRecord> {
    const now = new Date().toISOString();
    const created = await this.request<Record<string, unknown>>('regina_feedback', '', {
      method: 'POST',
      body: JSON.stringify({
        id: randomUUID(),
        lead_id: input.lead_id ?? null,
        product_slug: input.product_slug ?? null,
        category: input.category,
        message: input.message,
        current_provider: input.current_provider ?? null,
        created_at: now,
      }),
    });
    return this.mapFeedback(created);
  }

  async createEvent(input: CreateEventRecordInput): Promise<AnalyticsEventRecord> {
    const now = new Date().toISOString();
    const created = await this.request<Record<string, unknown>>('regina_events', '', {
      method: 'POST',
      body: JSON.stringify({
        id: randomUUID(),
        event_name: input.event_name,
        visitor_hash: input.visitor_hash,
        session_id: input.session_id,
        path: input.path,
        product_slug: input.product_slug,
        plan_slug: input.plan_slug,
        experiment_key: input.experiment_key,
        experiment_variant: input.experiment_variant,
        utm_source: input.utm_source,
        utm_medium: input.utm_medium,
        utm_campaign: input.utm_campaign,
        referrer_domain: input.referrer_domain,
        metadata: input.metadata,
        created_at: now,
      }),
    });
    return this.mapEvent(created);
  }

  async getMetricsData(sinceIso: string) {
    const filter = `?filter[created_at][_gte]=${encodeURIComponent(sinceIso)}&sort=created_at&limit=-1`;
    const [leadsRaw, configsRaw, eventsRaw, feedbackRaw, plans, products, legacyVotes] =
      await Promise.all([
        this.request<Record<string, unknown>[]>('regina_leads', filter),
        this.request<Record<string, unknown>[]>('regina_configurations', filter),
        this.request<Record<string, unknown>[]>('regina_events', filter),
        this.request<Record<string, unknown>[]>('regina_feedback', filter),
        this.getPlans(),
        this.getProducts(),
        this.getLegacyVotes(),
      ]);

    return {
      leads: leadsRaw.map((r) => this.mapLead(r)),
      configurations: configsRaw.map((r) => this.mapConfig(r)),
      events: eventsRaw.map((r) => this.mapEvent(r)),
      feedback: feedbackRaw.map((r) => this.mapFeedback(r)),
      plans,
      products,
      legacyVotes,
    };
  }
}
