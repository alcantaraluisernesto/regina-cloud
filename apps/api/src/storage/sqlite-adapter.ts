import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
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
  DEFAULT_EXPERIMENTS,
  DEFAULT_PLANS,
  DEFAULT_PRODUCTS,
  DEFAULT_SETTINGS,
  type FeedbackSubmissionInput,
  type WaitlistSubmissionInput,
} from '@regina/validation';
import type { CreateEventRecordInput, StorageAdapter, UpsertLeadResult } from './interface.js';

type SqliteRow = Record<string, unknown>;

export class SqliteStorageAdapter implements StorageAdapter {
  readonly driver = 'sqlite' as const;
  private db!: DatabaseSync;

  constructor(
    private readonly dbPath: string,
    private readonly legacyVotesDbPath?: string,
  ) {}

  async init(): Promise<void> {
    if (this.dbPath !== ':memory:') {
      mkdirSync(dirname(this.dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(this.dbPath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;

      CREATE TABLE IF NOT EXISTS regina_products (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        tagline TEXT NOT NULL,
        description TEXT NOT NULL,
        starting_price_gbp REAL NOT NULL,
        billing_unit TEXT NOT NULL,
        price_display TEXT NOT NULL,
        target_audience TEXT NOT NULL,
        category TEXT NOT NULL,
        features TEXT NOT NULL,
        use_cases TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS regina_plans (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL REFERENCES regina_products(id),
        product_slug TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        vcpu INTEGER,
        ram_gb INTEGER,
        storage_gb INTEGER,
        transfer_tb INTEGER,
        monthly_price_gbp REAL,
        hourly_price_gbp REAL,
        price_label TEXT NOT NULL,
        is_custom INTEGER NOT NULL DEFAULT 0,
        is_highlighted INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0,
        specs TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS regina_leads (
        id TEXT PRIMARY KEY,
        email_normalized TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL,
        name TEXT,
        company TEXT,
        product_slug TEXT,
        plan_slug TEXT,
        current_provider TEXT,
        monthly_spend_gbp REAL,
        preferred_region TEXT,
        desired_resources TEXT,
        purchase_intent TEXT NOT NULL,
        privacy_consent_at TEXT NOT NULL,
        privacy_purpose TEXT NOT NULL,
        privacy_notice_version TEXT NOT NULL,
        marketing_consent INTEGER NOT NULL DEFAULT 0,
        marketing_consent_at TEXT,
        source_page TEXT,
        utm_source TEXT,
        utm_medium TEXT,
        utm_campaign TEXT,
        experiment_key TEXT,
        experiment_variant TEXT,
        submission_count INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS regina_configurations (
        id TEXT PRIMARY KEY,
        lead_id TEXT REFERENCES regina_leads(id) ON DELETE SET NULL,
        product_slug TEXT NOT NULL,
        cpu INTEGER NOT NULL,
        ram INTEGER NOT NULL,
        storage INTEGER NOT NULL,
        gpu TEXT NOT NULL DEFAULT 'none',
        gpu_hours_per_month INTEGER,
        region TEXT NOT NULL,
        os TEXT NOT NULL,
        backup INTEGER NOT NULL DEFAULT 0,
        transfer_tb INTEGER NOT NULL DEFAULT 2,
        estimated_monthly_gbp REAL NOT NULL,
        estimated_hourly_gbp REAL,
        pricing_snapshot TEXT NOT NULL,
        session_hash TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS regina_events (
        id TEXT PRIMARY KEY,
        event_name TEXT NOT NULL,
        visitor_hash TEXT NOT NULL,
        session_id TEXT,
        path TEXT NOT NULL,
        product_slug TEXT,
        plan_slug TEXT,
        experiment_key TEXT,
        experiment_variant TEXT,
        utm_source TEXT,
        utm_medium TEXT,
        utm_campaign TEXT,
        referrer_domain TEXT,
        metadata TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS regina_feedback (
        id TEXT PRIMARY KEY,
        lead_id TEXT REFERENCES regina_leads(id) ON DELETE SET NULL,
        product_slug TEXT,
        category TEXT NOT NULL,
        message TEXT NOT NULL,
        current_provider TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS regina_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        site_title TEXT NOT NULL,
        early_access_banner TEXT NOT NULL,
        privacy_notice_version TEXT NOT NULL,
        data_retention_days INTEGER NOT NULL,
        configurator_pricing TEXT NOT NULL,
        default_experiment_enabled INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS regina_experiments (
        id TEXT PRIMARY KEY,
        key TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        product_slug TEXT,
        status TEXT NOT NULL,
        variants TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS regina_legacy_votes (
        id TEXT PRIMARY KEY,
        source TEXT NOT NULL,
        plan_name TEXT NOT NULL,
        timing TEXT NOT NULL,
        total_votes INTEGER NOT NULL,
        imported_at TEXT NOT NULL,
        notes TEXT NOT NULL,
        UNIQUE(source, plan_name, timing)
      );

      CREATE INDEX IF NOT EXISTS idx_regina_events_created ON regina_events(created_at);
      CREATE INDEX IF NOT EXISTS idx_regina_events_name ON regina_events(event_name);
      CREATE INDEX IF NOT EXISTS idx_regina_leads_created ON regina_leads(created_at);
      CREATE INDEX IF NOT EXISTS idx_regina_configs_lead ON regina_configurations(lead_id);
    `);

    this.seedDefaults();
    this.importLegacyVotesIfPresent();
  }

  async close(): Promise<void> {
    if (this.db) {
      this.db.close();
    }
  }

  async healthCheck(): Promise<{ ok: boolean; detail?: string }> {
    try {
      const row = this.db.prepare('SELECT 1 AS ok').get() as SqliteRow | undefined;
      return { ok: row?.ok === 1, detail: 'sqlite' };
    } catch (err) {
      return { ok: false, detail: err instanceof Error ? err.message : 'sqlite error' };
    }
  }

  private seedDefaults(): void {
    const insertProduct = this.db.prepare(`
      INSERT OR IGNORE INTO regina_products (
        id, slug, name, tagline, description, starting_price_gbp, billing_unit,
        price_display, target_audience, category, features, use_cases, is_active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const p of DEFAULT_PRODUCTS) {
      insertProduct.run(
        p.id,
        p.slug,
        p.name,
        p.tagline,
        p.description,
        p.starting_price_gbp,
        p.billing_unit,
        p.price_display,
        p.target_audience,
        p.category,
        JSON.stringify(p.features),
        JSON.stringify(p.use_cases),
        p.is_active ? 1 : 0,
        p.sort_order,
      );
    }

    const insertPlan = this.db.prepare(`
      INSERT OR IGNORE INTO regina_plans (
        id, product_id, product_slug, slug, name, vcpu, ram_gb, storage_gb, transfer_tb,
        monthly_price_gbp, hourly_price_gbp, price_label, is_custom, is_highlighted,
        is_active, sort_order, specs
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const plan of DEFAULT_PLANS) {
      insertPlan.run(
        plan.id,
        plan.product_id,
        plan.product_slug,
        plan.slug,
        plan.name,
        plan.vcpu,
        plan.ram_gb,
        plan.storage_gb,
        plan.transfer_tb,
        plan.monthly_price_gbp,
        plan.hourly_price_gbp,
        plan.price_label,
        plan.is_custom ? 1 : 0,
        plan.is_highlighted ? 1 : 0,
        plan.is_active ? 1 : 0,
        plan.sort_order,
        JSON.stringify(plan.specs),
      );
    }

    this.db
      .prepare(
        `INSERT OR IGNORE INTO regina_settings (
          id, site_title, early_access_banner, privacy_notice_version,
          data_retention_days, configurator_pricing, default_experiment_enabled, updated_at
        ) VALUES (1, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        DEFAULT_SETTINGS.site_title,
        DEFAULT_SETTINGS.early_access_banner,
        DEFAULT_SETTINGS.privacy_notice_version,
        DEFAULT_SETTINGS.data_retention_days,
        JSON.stringify(DEFAULT_SETTINGS.configurator_pricing),
        DEFAULT_SETTINGS.default_experiment_enabled ? 1 : 0,
        DEFAULT_SETTINGS.updated_at,
      );

    const insertExp = this.db.prepare(`
      INSERT OR IGNORE INTO regina_experiments (
        id, key, name, product_slug, status, variants, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const exp of DEFAULT_EXPERIMENTS) {
      insertExp.run(
        exp.id,
        exp.key,
        exp.name,
        exp.product_slug,
        exp.status,
        JSON.stringify(exp.variants),
        exp.created_at,
        exp.updated_at,
      );
    }
  }

  private importLegacyVotesIfPresent(): void {
    if (!this.legacyVotesDbPath || !existsSync(this.legacyVotesDbPath)) return;
    try {
      const legacyDb = new DatabaseSync(this.legacyVotesDbPath, { readOnly: true });
      const rows = legacyDb
        .prepare('SELECT plan, timing, total FROM votes ORDER BY plan, timing')
        .all() as { plan: string; timing: string; total: number }[];
      legacyDb.close();

      const now = new Date().toISOString();
      const upsertVote = this.db.prepare(`
        INSERT INTO regina_legacy_votes (id, source, plan_name, timing, total_votes, imported_at, notes)
        VALUES (?, 'regina-preview-sqlite', ?, ?, ?, ?, ?)
        ON CONFLICT(source, plan_name, timing) DO UPDATE SET
          total_votes = excluded.total_votes,
          imported_at = excluded.imported_at
      `);
      for (const row of rows) {
        upsertVote.run(
          `legacy-${row.plan.toLowerCase()}-${row.timing.toLowerCase()}`,
          row.plan,
          row.timing,
          row.total,
          now,
          'Preserved aggregated vote count from pre-launch preview (/opt/regina-preview/data/regina.db). Not converted into individual leads.',
        );
      }
    } catch {
      // Do not fail startup if legacy db is absent or locked.
    }
  }

  private mapProduct(row: SqliteRow): Product {
    return {
      id: String(row.id),
      slug: String(row.slug),
      name: String(row.name),
      tagline: String(row.tagline),
      description: String(row.description),
      starting_price_gbp: Number(row.starting_price_gbp),
      billing_unit: row.billing_unit as Product['billing_unit'],
      price_display: String(row.price_display),
      target_audience: String(row.target_audience),
      category: String(row.category),
      features: JSON.parse(String(row.features)),
      use_cases: JSON.parse(String(row.use_cases)),
      is_active: Boolean(row.is_active),
      sort_order: Number(row.sort_order),
    };
  }

  private mapPlan(row: SqliteRow): Plan {
    return {
      id: String(row.id),
      product_id: String(row.product_id),
      product_slug: String(row.product_slug),
      slug: String(row.slug),
      name: String(row.name),
      vcpu: row.vcpu === null ? null : Number(row.vcpu),
      ram_gb: row.ram_gb === null ? null : Number(row.ram_gb),
      storage_gb: row.storage_gb === null ? null : Number(row.storage_gb),
      transfer_tb: row.transfer_tb === null ? null : Number(row.transfer_tb),
      monthly_price_gbp: row.monthly_price_gbp === null ? null : Number(row.monthly_price_gbp),
      hourly_price_gbp: row.hourly_price_gbp === null ? null : Number(row.hourly_price_gbp),
      price_label: String(row.price_label),
      is_custom: Boolean(row.is_custom),
      is_highlighted: Boolean(row.is_highlighted),
      is_active: Boolean(row.is_active),
      sort_order: Number(row.sort_order),
      specs: JSON.parse(String(row.specs)),
    };
  }

  private mapLead(row: SqliteRow): LeadRecord {
    return {
      id: String(row.id),
      email_normalized: String(row.email_normalized),
      email: String(row.email),
      name: row.name ? String(row.name) : null,
      company: row.company ? String(row.company) : null,
      product_slug: row.product_slug ? String(row.product_slug) : null,
      plan_slug: row.plan_slug ? String(row.plan_slug) : null,
      current_provider: row.current_provider ? String(row.current_provider) : null,
      monthly_spend_gbp: row.monthly_spend_gbp === null ? null : Number(row.monthly_spend_gbp),
      preferred_region: row.preferred_region ? String(row.preferred_region) : null,
      desired_resources: row.desired_resources ? String(row.desired_resources) : null,
      purchase_intent: row.purchase_intent as LeadRecord['purchase_intent'],
      privacy_consent_at: String(row.privacy_consent_at),
      privacy_purpose: String(row.privacy_purpose),
      privacy_notice_version: String(row.privacy_notice_version),
      marketing_consent: Boolean(row.marketing_consent),
      marketing_consent_at: row.marketing_consent_at ? String(row.marketing_consent_at) : null,
      source_page: row.source_page ? String(row.source_page) : null,
      utm_source: row.utm_source ? String(row.utm_source) : null,
      utm_medium: row.utm_medium ? String(row.utm_medium) : null,
      utm_campaign: row.utm_campaign ? String(row.utm_campaign) : null,
      experiment_key: row.experiment_key ? String(row.experiment_key) : null,
      experiment_variant: row.experiment_variant ? String(row.experiment_variant) : null,
      submission_count: Number(row.submission_count),
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
    };
  }

  private mapConfig(row: SqliteRow): ConfigurationRecord {
    return {
      id: String(row.id),
      lead_id: row.lead_id ? String(row.lead_id) : null,
      product_slug: String(row.product_slug),
      cpu: Number(row.cpu),
      ram: Number(row.ram),
      storage: Number(row.storage),
      gpu: row.gpu as ConfigurationRecord['gpu'],
      gpu_hours_per_month:
        row.gpu_hours_per_month === null ? null : Number(row.gpu_hours_per_month),
      region: row.region as ConfigurationRecord['region'],
      os: row.os as ConfigurationRecord['os'],
      backup: Boolean(row.backup),
      transfer_tb: Number(row.transfer_tb),
      estimated_monthly_gbp: Number(row.estimated_monthly_gbp),
      estimated_hourly_gbp:
        row.estimated_hourly_gbp === null ? null : Number(row.estimated_hourly_gbp),
      pricing_snapshot: JSON.parse(String(row.pricing_snapshot)),
      created_at: String(row.created_at),
    };
  }

  private mapEvent(row: SqliteRow): AnalyticsEventRecord {
    return {
      id: String(row.id),
      event_name: row.event_name as AnalyticsEventRecord['event_name'],
      visitor_hash: String(row.visitor_hash),
      session_id: row.session_id ? String(row.session_id) : null,
      path: String(row.path),
      product_slug: row.product_slug ? String(row.product_slug) : null,
      plan_slug: row.plan_slug ? String(row.plan_slug) : null,
      experiment_key: row.experiment_key ? String(row.experiment_key) : null,
      experiment_variant: row.experiment_variant ? String(row.experiment_variant) : null,
      utm_source: row.utm_source ? String(row.utm_source) : null,
      utm_medium: row.utm_medium ? String(row.utm_medium) : null,
      utm_campaign: row.utm_campaign ? String(row.utm_campaign) : null,
      referrer_domain: row.referrer_domain ? String(row.referrer_domain) : null,
      metadata: JSON.parse(String(row.metadata || '{}')),
      created_at: String(row.created_at),
    };
  }

  private mapFeedback(row: SqliteRow): FeedbackRecord {
    return {
      id: String(row.id),
      lead_id: row.lead_id ? String(row.lead_id) : null,
      product_slug: row.product_slug ? String(row.product_slug) : null,
      category: String(row.category),
      message: String(row.message),
      current_provider: row.current_provider ? String(row.current_provider) : null,
      created_at: String(row.created_at),
    };
  }

  async getProducts(): Promise<Product[]> {
    const rows = this.db
      .prepare('SELECT * FROM regina_products WHERE is_active = 1 ORDER BY sort_order ASC')
      .all() as SqliteRow[];
    return rows.map((r) => this.mapProduct(r));
  }

  async getProductBySlug(slug: string): Promise<Product | null> {
    const row = this.db
      .prepare('SELECT * FROM regina_products WHERE slug = ? AND is_active = 1')
      .get(slug) as SqliteRow | undefined;
    return row ? this.mapProduct(row) : null;
  }

  async getPlans(productSlug?: string): Promise<Plan[]> {
    const rows = productSlug
      ? (this.db
          .prepare(
            'SELECT * FROM regina_plans WHERE is_active = 1 AND product_slug = ? ORDER BY sort_order ASC',
          )
          .all(productSlug) as SqliteRow[])
      : (this.db
          .prepare('SELECT * FROM regina_plans WHERE is_active = 1 ORDER BY sort_order ASC')
          .all() as SqliteRow[]);
    return rows.map((r) => this.mapPlan(r));
  }

  async getSettings(): Promise<SiteSettings> {
    const row = this.db
      .prepare('SELECT * FROM regina_settings WHERE id = 1')
      .get() as SqliteRow | undefined;
    if (!row) return DEFAULT_SETTINGS;
    return {
      id: 1,
      site_title: String(row.site_title),
      early_access_banner: String(row.early_access_banner),
      privacy_notice_version: String(row.privacy_notice_version),
      data_retention_days: Number(row.data_retention_days),
      configurator_pricing: {
        ...DEFAULT_CONFIGURATOR_PRICING,
        ...JSON.parse(String(row.configurator_pricing)),
      },
      default_experiment_enabled: Boolean(row.default_experiment_enabled),
      updated_at: String(row.updated_at),
    };
  }

  async getExperiments(onlyActive = false): Promise<Experiment[]> {
    const rows = onlyActive
      ? (this.db
          .prepare("SELECT * FROM regina_experiments WHERE status = 'active' ORDER BY key ASC")
          .all() as SqliteRow[])
      : (this.db.prepare('SELECT * FROM regina_experiments ORDER BY key ASC').all() as SqliteRow[]);

    return rows.map((row) => ({
      id: String(row.id),
      key: String(row.key),
      name: String(row.name),
      product_slug: row.product_slug ? String(row.product_slug) : null,
      status: row.status as Experiment['status'],
      variants: JSON.parse(String(row.variants)),
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
    }));
  }

  async getLegacyVotes(): Promise<LegacyVoteAggregate[]> {
    const rows = this.db
      .prepare('SELECT * FROM regina_legacy_votes ORDER BY plan_name ASC, timing ASC')
      .all() as SqliteRow[];
    return rows.map((row) => ({
      id: String(row.id),
      source: String(row.source),
      plan_name: String(row.plan_name),
      timing: String(row.timing),
      total_votes: Number(row.total_votes),
      imported_at: String(row.imported_at),
      notes: String(row.notes),
    }));
  }

  async upsertLead(
    input: WaitlistSubmissionInput,
    normalizedEmail: string,
    privacyNoticeVersion: string,
  ): Promise<UpsertLeadResult> {
    const now = new Date().toISOString();
    const existing = this.db
      .prepare('SELECT * FROM regina_leads WHERE email_normalized = ?')
      .get(normalizedEmail) as SqliteRow | undefined;

    if (existing) {
      const updatedMarketingConsent = input.marketing_consent ? 1 : Number(existing.marketing_consent);
      const marketingConsentAt = input.marketing_consent
        ? now
        : (existing.marketing_consent_at ? String(existing.marketing_consent_at) : null);

      this.db
        .prepare(
          `UPDATE regina_leads SET
            name = COALESCE(?, name),
            company = COALESCE(?, company),
            product_slug = COALESCE(?, product_slug),
            plan_slug = COALESCE(?, plan_slug),
            current_provider = COALESCE(?, current_provider),
            monthly_spend_gbp = COALESCE(?, monthly_spend_gbp),
            preferred_region = COALESCE(?, preferred_region),
            desired_resources = COALESCE(?, desired_resources),
            purchase_intent = ?,
            privacy_consent_at = ?,
            privacy_notice_version = ?,
            marketing_consent = ?,
            marketing_consent_at = ?,
            source_page = COALESCE(?, source_page),
            utm_source = COALESCE(?, utm_source),
            utm_medium = COALESCE(?, utm_medium),
            utm_campaign = COALESCE(?, utm_campaign),
            experiment_key = COALESCE(?, experiment_key),
            experiment_variant = COALESCE(?, experiment_variant),
            submission_count = submission_count + 1,
            updated_at = ?
          WHERE id = ?`,
        )
        .run(
          input.name || null,
          input.company || null,
          input.product_slug || null,
          input.plan_slug || null,
          input.current_provider || null,
          input.monthly_spend_gbp ?? null,
          input.preferred_region || null,
          input.desired_resources || null,
          input.purchase_intent,
          now,
          input.privacy_notice_version || privacyNoticeVersion,
          updatedMarketingConsent,
          marketingConsentAt,
          input.source_page || null,
          input.utm_source || null,
          input.utm_medium || null,
          input.utm_campaign || null,
          input.experiment_key || null,
          input.experiment_variant || null,
          now,
          String(existing.id),
        );

      const refreshed = this.db
        .prepare('SELECT * FROM regina_leads WHERE id = ?')
        .get(String(existing.id)) as SqliteRow;
      return { lead: this.mapLead(refreshed), deduplicated: true };
    }

    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO regina_leads (
          id, email_normalized, email, name, company, product_slug, plan_slug,
          current_provider, monthly_spend_gbp, preferred_region, desired_resources,
          purchase_intent, privacy_consent_at, privacy_purpose, privacy_notice_version,
          marketing_consent, marketing_consent_at, source_page, utm_source, utm_medium,
          utm_campaign, experiment_key, experiment_variant, submission_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      )
      .run(
        id,
        normalizedEmail,
        input.email.trim(),
        input.name || null,
        input.company || null,
        input.product_slug || null,
        input.plan_slug || null,
        input.current_provider || null,
        input.monthly_spend_gbp ?? null,
        input.preferred_region || null,
        input.desired_resources || null,
        input.purchase_intent,
        now,
        'early_access_waitlist',
        input.privacy_notice_version || privacyNoticeVersion,
        input.marketing_consent ? 1 : 0,
        input.marketing_consent ? now : null,
        input.source_page || null,
        input.utm_source || null,
        input.utm_medium || null,
        input.utm_campaign || null,
        input.experiment_key || null,
        input.experiment_variant || null,
        now,
        now,
      );

    const created = this.db
      .prepare('SELECT * FROM regina_leads WHERE id = ?')
      .get(id) as SqliteRow;
    return { lead: this.mapLead(created), deduplicated: false };
  }

  async createConfiguration(
    input: ConfigurationSubmissionInput,
    breakdown: ConfigurationEstimateBreakdown,
    sessionHash: string | null,
  ): Promise<ConfigurationRecord> {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO regina_configurations (
          id, lead_id, product_slug, cpu, ram, storage, gpu, gpu_hours_per_month,
          region, os, backup, transfer_tb, estimated_monthly_gbp, estimated_hourly_gbp,
          pricing_snapshot, session_hash, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.lead_id ?? null,
        input.product_slug,
        input.cpu,
        input.ram,
        input.storage,
        input.gpu,
        input.gpu_hours_per_month ?? null,
        input.region,
        input.os,
        input.backup ? 1 : 0,
        input.transfer_tb,
        breakdown.estimated_monthly_gbp,
        breakdown.estimated_hourly_gbp,
        JSON.stringify(breakdown),
        sessionHash,
        now,
      );

    const row = this.db
      .prepare('SELECT * FROM regina_configurations WHERE id = ?')
      .get(id) as SqliteRow;
    return this.mapConfig(row);
  }

  async attachConfigurationToLead(configurationId: string, leadId: string): Promise<void> {
    this.db
      .prepare('UPDATE regina_configurations SET lead_id = ? WHERE id = ? AND lead_id IS NULL')
      .run(leadId, configurationId);
  }

  async createFeedback(input: FeedbackSubmissionInput): Promise<FeedbackRecord> {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO regina_feedback (
          id, lead_id, product_slug, category, message, current_provider, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.lead_id ?? null,
        input.product_slug ?? null,
        input.category,
        input.message,
        input.current_provider ?? null,
        now,
      );

    const row = this.db
      .prepare('SELECT * FROM regina_feedback WHERE id = ?')
      .get(id) as SqliteRow;
    return this.mapFeedback(row);
  }

  async createEvent(input: CreateEventRecordInput): Promise<AnalyticsEventRecord> {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO regina_events (
          id, event_name, visitor_hash, session_id, path, product_slug, plan_slug,
          experiment_key, experiment_variant, utm_source, utm_medium, utm_campaign,
          referrer_domain, metadata, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.event_name,
        input.visitor_hash,
        input.session_id,
        input.path,
        input.product_slug,
        input.plan_slug,
        input.experiment_key,
        input.experiment_variant,
        input.utm_source,
        input.utm_medium,
        input.utm_campaign,
        input.referrer_domain,
        JSON.stringify(input.metadata),
        now,
      );

    const row = this.db
      .prepare('SELECT * FROM regina_events WHERE id = ?')
      .get(id) as SqliteRow;
    return this.mapEvent(row);
  }

  async getMetricsData(sinceIso: string) {
    const leads = (
      this.db
        .prepare('SELECT * FROM regina_leads WHERE created_at >= ? ORDER BY created_at ASC')
        .all(sinceIso) as SqliteRow[]
    ).map((r) => this.mapLead(r));

    const configurations = (
      this.db
        .prepare('SELECT * FROM regina_configurations WHERE created_at >= ? ORDER BY created_at ASC')
        .all(sinceIso) as SqliteRow[]
    ).map((r) => this.mapConfig(r));

    const events = (
      this.db
        .prepare('SELECT * FROM regina_events WHERE created_at >= ? ORDER BY created_at ASC')
        .all(sinceIso) as SqliteRow[]
    ).map((r) => this.mapEvent(r));

    const feedback = (
      this.db
        .prepare('SELECT * FROM regina_feedback WHERE created_at >= ? ORDER BY created_at ASC')
        .all(sinceIso) as SqliteRow[]
    ).map((r) => this.mapFeedback(r));

    const [plans, products, legacyVotes] = await Promise.all([
      this.getPlans(),
      this.getProducts(),
      this.getLegacyVotes(),
    ]);

    return { leads, configurations, events, feedback, plans, products, legacyVotes };
  }
}
