import { timingSafeEqual } from 'node:crypto';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import {
  analyticsEventSchema,
  calculateConfigurationEstimate,
  configurationSubmissionSchema,
  feedbackSubmissionSchema,
  normalizeEmail,
  sanitizeAnalyticsMetadata,
  waitlistSubmissionSchema,
} from '@regina/validation';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import type { ZodError } from 'zod';
import { type ApiConfig, loadConfig } from './config.js';
import { assignExperimentVariant, computeVisitorHash } from './services/experiments.js';
import { computeAdminMetrics } from './services/metrics.js';
import { createStorageAdapter } from './storage/factory.js';
import type { StorageAdapter } from './storage/interface.js';
import { createV2Context, type V2Context } from './v2/context.js';
import { createV2Database } from './v2/db.js';
import { registerV2Routes } from './v2/routes.js';

export interface BuildAppOptions {
  config?: ApiConfig;
  storage?: StorageAdapter;
  v2Context?: V2Context;
  autoDrainInProcess?: boolean;
}

function formatZodError(error: ZodError) {
  return {
    error: 'VALIDATION_ERROR',
    message: 'Please review the highlighted fields and try again.',
    issues: error.issues.map((issue) => ({
      field: issue.path.join('.') || 'body',
      message: issue.message,
    })),
  };
}

function verifyBearerToken(authHeader: string | undefined, expectedToken: string): boolean {
  if (!authHeader || !expectedToken) return false;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  const provided = Buffer.from(match[1].trim(), 'utf8');
  const expected = Buffer.from(expectedToken, 'utf8');
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}

export async function buildApp(options: BuildAppOptions = {}): Promise<{
  app: FastifyInstance;
  storage: StorageAdapter;
  config: ApiConfig;
  v2: V2Context;
}> {
  const config = options.config ?? loadConfig();
  const storage = options.storage ?? createStorageAdapter(config);
  await storage.init();

  const v2 =
    options.v2Context ??
    createV2Context({
      db: await createV2Database(config.v2DatabaseUrl),
      kmsMasterKey: config.kmsMasterKey,
      simulatedWebhookSecret: config.stripeSimulatedWebhookSecret,
    });

  const app = Fastify({
    logger: config.logLevel === 'silent' ? false : { level: config.logLevel },
    trustProxy: config.trustProxy,
    bodyLimit: 65_536,
  });

  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'same-site' },
  });

  await app.register(cors, {
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (config.corsOrigins.includes(origin) || config.nodeEnv !== 'production') {
        return callback(null, true);
      }
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Stripe-Signature'],
    credentials: true,
  });

  await app.register(rateLimit, {
    global: true,
    max: config.rateLimitMax,
    timeWindow: config.rateLimitWindowMs,
    keyGenerator: (req) => req.ip,
    errorResponseBuilder: () => ({
      error: 'RATE_LIMITED',
      message: 'Too many requests. Please wait a moment before trying again.',
    }),
  });

  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'Regina Cloud Commercial Validation API',
        version: '1.0.0',
        description:
          'Backend API for Regina Cloud early-access demand validation, interactive GBP resource estimation, waitlist deduplication, privacy-preserving analytics, and protected commercial metrics.',
      },
      servers: [
        {
          url: 'https://regina.167-233-144-148.sslip.io',
          description: 'Production preview (Hetzner CX23 · Nuremberg)',
        },
        {
          url: 'http://127.0.0.1:18089',
          description: 'Local Fastify container',
        },
      ],
      components: {
        securitySchemes: {
          AdminBearerAuth: {
            type: 'http',
            scheme: 'bearer',
            description: 'Static server-configured admin token for GET /api/v1/admin/metrics.',
          },
        },
      },
      tags: [
        { name: 'Health', description: 'Availability and readiness checks' },
        { name: 'Catalogue', description: 'Products, proposed GBP plans, and configurator rates' },
        { name: 'Demand', description: 'Waitlist registration, configurations, and user feedback' },
        { name: 'Analytics', description: 'Privacy-preserving first-party event tracking and A/B experiments' },
        { name: 'Admin', description: 'Protected commercial validation metrics' },
      ],
    },
  });

  // Root /health — preserved 100% compatible with existing Caddy / Docker healthcheck
  app.get(
    '/health',
    {
      schema: {
        tags: ['Health'],
        summary: 'Legacy-compatible plain-text health check',
        response: {
          200: { type: 'string', example: 'ok' },
          503: { type: 'string' },
        },
      },
    },
    async (_req, reply) => {
      const check = await storage.healthCheck();
      if (!check.ok) {
        return reply.code(503).type('text/plain; charset=utf-8').send('unhealthy');
      }
      return reply.code(200).type('text/plain; charset=utf-8').send('ok');
    },
  );

  // API v1 health check
  app.get(
    '/api/v1/health',
    {
      schema: {
        tags: ['Health'],
        summary: 'Structured API and storage availability check',
        response: {
          200: {
            type: 'object',
            properties: {
              status: { type: 'string' },
              storage: { type: 'string' },
              storage_detail: { type: 'string' },
              timestamp: { type: 'string' },
              uptime_seconds: { type: 'number' },
            },
          },
          503: {
            type: 'object',
            properties: {
              status: { type: 'string' },
              storage: { type: 'string' },
              storage_detail: { type: 'string' },
              timestamp: { type: 'string' },
              uptime_seconds: { type: 'number' },
            },
          },
        },
      },
    },
    async (_req, reply) => {
      const check = await storage.healthCheck();
      return reply.code(check.ok ? 200 : 503).send({
        status: check.ok ? 'ok' : 'degraded',
        storage: storage.driver,
        storage_detail: check.detail ?? storage.driver,
        timestamp: new Date().toISOString(),
        uptime_seconds: Math.round(process.uptime()),
      });
    },
  );

  app.get(
    '/api/v1/openapi.json',
    {
      schema: {
        hide: true,
      },
    },
    async () => app.swagger(),
  );

  // GET /api/v1/products
  app.get(
    '/api/v1/products',
    {
      schema: {
        tags: ['Catalogue'],
        summary: 'List active proposed Regina Cloud products',
      },
    },
    async () => {
      const [products, settings] = await Promise.all([
        storage.getProducts(),
        storage.getSettings(),
      ]);
      return {
        currency: 'GBP',
        disclaimer: 'All products and prices are proposed pre-launch offers. No payment required.',
        early_access_banner: settings.early_access_banner,
        privacy_notice_version: settings.privacy_notice_version,
        products,
      };
    },
  );

  // GET /api/v1/products/:slug
  app.get<{ Params: { slug: string } }>(
    '/api/v1/products/:slug',
    {
      schema: {
        tags: ['Catalogue'],
        summary: 'Get a single product and its proposed plans by slug',
        params: {
          type: 'object',
          required: ['slug'],
          properties: {
            slug: { type: 'string', pattern: '^[a-z0-9-]+$' },
          },
        },
      },
    },
    async (req, reply) => {
      const product = await storage.getProductBySlug(req.params.slug);
      if (!product) {
        return reply.code(404).send({
          error: 'NOT_FOUND',
          message: 'Product not found.',
        });
      }
      const plans = await storage.getPlans(product.slug);
      return { product, plans };
    },
  );

  // GET /api/v1/plans
  app.get<{ Querystring: { product?: string } }>(
    '/api/v1/plans',
    {
      schema: {
        tags: ['Catalogue'],
        summary: 'List proposed plans and CMS-managed configurator pricing rules',
        querystring: {
          type: 'object',
          properties: {
            product: { type: 'string', pattern: '^[a-z0-9-]+$' },
          },
        },
      },
    },
    async (req) => {
      const productSlug = req.query.product?.trim() || undefined;
      const [plans, settings] = await Promise.all([
        storage.getPlans(productSlug),
        storage.getSettings(),
      ]);
      return {
        currency: 'GBP',
        disclaimer: 'Proposed pre-launch plans in GBP. No payment or binding reservation.',
        plans,
        configurator_pricing: settings.configurator_pricing,
        privacy_notice_version: settings.privacy_notice_version,
      };
    },
  );

  // POST /api/v1/configurations
  app.post(
    '/api/v1/configurations',
    {
      attachValidation: true,
      config: {
        rateLimit: { max: 30, timeWindow: 60_000 },
      },
      schema: {
        tags: ['Demand'],
        summary: 'Recalculate configuration estimate server-side and persist requested resources',
        body: {
          type: 'object',
          required: ['cpu', 'ram', 'storage'],
          properties: {
            product_slug: { type: 'string', default: 'cloud-vps' },
            cpu: { type: 'integer', minimum: 1, maximum: 64 },
            ram: { type: 'integer', minimum: 1, maximum: 256 },
            storage: { type: 'integer', minimum: 20, maximum: 4000 },
            gpu: { type: 'string', enum: ['none', 'l4', 'a10g', 'h100'] },
            gpu_hours_per_month: { type: ['integer', 'null'] },
            region: { type: 'string', enum: ['London', 'Manchester', 'Frankfurt', 'Nuremberg', 'Amsterdam'] },
            os: { type: 'string', enum: ['Ubuntu', 'Debian', 'Rocky Linux', 'AlmaLinux', 'NixOS'] },
            backup: { type: 'boolean' },
            transfer_tb: { type: 'integer', minimum: 1, maximum: 50 },
            lead_id: { type: ['string', 'null'] },
            session_id: { type: ['string', 'null'] },
          },
        },
      },
    },
    async (req, reply) => {
      const parsed = configurationSubmissionSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send(formatZodError(parsed.error));
      }

      const settings = await storage.getSettings();
      // Authoritative server-side recalculation — any client-supplied price is ignored.
      const breakdown = calculateConfigurationEstimate(parsed.data, settings.configurator_pricing);
      const sessionHash = parsed.data.session_id
        ? computeVisitorHash(parsed.data.session_id, config.analyticsSalt)
        : null;

      const record = await storage.createConfiguration(parsed.data, breakdown, sessionHash);
      return reply.code(201).send({
        configuration: record,
        breakdown,
        disclaimer: 'Estimated proposed pricing in GBP. Non-binding and subject to change before launch.',
      });
    },
  );

  // POST /api/v1/waitlist
  app.post(
    '/api/v1/waitlist',
    {
      attachValidation: true,
      config: {
        rateLimit: { max: 15, timeWindow: 60_000 },
      },
      schema: {
        tags: ['Demand'],
        summary: 'Register early-access interest with email deduplication and consent audit trail',
        body: {
          type: 'object',
          required: ['email', 'purchase_intent', 'privacy_consent'],
          properties: {
            email: { type: 'string', format: 'email' },
            name: { type: 'string' },
            company: { type: 'string' },
            product_slug: { type: 'string' },
            plan_slug: { type: 'string' },
            current_provider: { type: 'string' },
            monthly_spend_gbp: { type: ['number', 'null'] },
            preferred_region: { type: 'string' },
            desired_resources: { type: 'string' },
            purchase_intent: {
              type: 'string',
              enum: ['immediately', 'within_30_days', 'within_3_months', 'just_exploring'],
            },
            feedback_message: { type: 'string' },
            configuration_id: { type: 'string' },
            privacy_consent: { type: 'boolean' },
            privacy_notice_version: { type: 'string' },
            marketing_consent: { type: 'boolean' },
            source_page: { type: 'string' },
            utm_source: { type: 'string' },
            utm_medium: { type: 'string' },
            utm_campaign: { type: 'string' },
            experiment_key: { type: 'string' },
            experiment_variant: { type: 'string' },
            website_url: { type: 'string' },
          },
        },
      },
    },
    async (req, reply) => {
      const parsed = waitlistSubmissionSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send(formatZodError(parsed.error));
      }

      const data = parsed.data;
      const normalizedEmail = normalizeEmail(data.email);
      const settings = await storage.getSettings();

      const { lead, deduplicated } = await storage.upsertLead(
        data,
        normalizedEmail,
        settings.privacy_notice_version || config.privacyNoticeVersion,
      );

      let savedConfigurationId: string | null = null;
      if (data.configuration) {
        const breakdown = calculateConfigurationEstimate(
          data.configuration,
          settings.configurator_pricing,
        );
        const cfg = await storage.createConfiguration(
          { ...data.configuration, lead_id: lead.id },
          breakdown,
          null,
        );
        savedConfigurationId = cfg.id;
      } else if (data.configuration_id) {
        try {
          await storage.attachConfigurationToLead(data.configuration_id, lead.id);
          savedConfigurationId = data.configuration_id;
        } catch {
          // Ignore invalid/unknown configuration_id rather than failing lead persistence.
        }
      }

      let savedFeedbackId: string | null = null;
      if (data.feedback_message && data.feedback_message.trim().length >= 3) {
        const fb = await storage.createFeedback({
          lead_id: lead.id,
          product_slug: data.product_slug || null,
          category: 'hosting_frustration',
          message: data.feedback_message.trim(),
          current_provider: data.current_provider || null,
        });
        savedFeedbackId = fb.id;
      }

      return reply.code(deduplicated ? 200 : 201).send({
        status: deduplicated ? 'updated' : 'created',
        deduplicated,
        lead_id: lead.id,
        configuration_id: savedConfigurationId,
        feedback_id: savedFeedbackId,
        privacy_notice_version: lead.privacy_notice_version,
        marketing_consent: lead.marketing_consent,
        message: deduplicated
          ? 'Your early-access preferences have been updated without creating a duplicate entry.'
          : 'Your early-access interest has been recorded. No payment or reservation is required.',
      });
    },
  );

  // POST /api/v1/feedback
  app.post(
    '/api/v1/feedback',
    {
      attachValidation: true,
      config: {
        rateLimit: { max: 20, timeWindow: 60_000 },
      },
      schema: {
        tags: ['Demand'],
        summary: 'Record hosting frustrations and qualitative user feedback',
        body: {
          type: 'object',
          required: ['message'],
          properties: {
            lead_id: { type: ['string', 'null'] },
            product_slug: { type: ['string', 'null'] },
            category: { type: 'string' },
            message: { type: 'string', minLength: 3, maxLength: 2000 },
            current_provider: { type: ['string', 'null'] },
            website_url: { type: 'string' },
          },
        },
      },
    },
    async (req, reply) => {
      const parsed = feedbackSubmissionSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send(formatZodError(parsed.error));
      }
      const feedback = await storage.createFeedback(parsed.data);
      return reply.code(201).send({
        status: 'created',
        feedback_id: feedback.id,
        created_at: feedback.created_at,
      });
    },
  );

  // POST /api/v1/events
  app.post(
    '/api/v1/events',
    {
      attachValidation: true,
      config: {
        rateLimit: { max: 90, timeWindow: 60_000 },
      },
      schema: {
        tags: ['Analytics'],
        summary: 'Record an allowlisted, PII-free first-party analytics event',
        body: {
          type: 'object',
          required: ['event_name', 'path'],
          properties: {
            event_name: {
              type: 'string',
              enum: [
                'page_view',
                'product_view',
                'pricing_view',
                'plan_selected',
                'configurator_started',
                'configuration_completed',
                'waitlist_started',
                'waitlist_completed',
                'feedback_submitted',
              ],
            },
            session_id: { type: 'string' },
            visitor_id: { type: 'string' },
            path: { type: 'string' },
            product_slug: { type: ['string', 'null'] },
            plan_slug: { type: ['string', 'null'] },
            experiment_key: { type: ['string', 'null'] },
            experiment_variant: { type: ['string', 'null'] },
            utm_source: { type: ['string', 'null'] },
            utm_medium: { type: ['string', 'null'] },
            utm_campaign: { type: ['string', 'null'] },
            referrer_domain: { type: ['string', 'null'] },
            metadata: { type: 'object', additionalProperties: true },
          },
        },
      },
    },
    async (req, reply) => {
      const parsed = analyticsEventSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send(formatZodError(parsed.error));
      }

      const data = parsed.data;
      // Visitor hash uses anonymous first-party visitor_id if sent, or daily-salted IP/UA hash (never storing raw IP).
      const dayBucket = new Date().toISOString().slice(0, 10);
      const rawVisitorKey = data.visitor_id
        ? `vid:${data.visitor_id}`
        : `day:${dayBucket}:${req.ip}:${req.headers['user-agent'] || ''}`;
      const visitorHash = computeVisitorHash(rawVisitorKey, config.analyticsSalt);

      const saved = await storage.createEvent({
        event_name: data.event_name,
        visitor_hash: visitorHash,
        session_id: data.session_id ?? null,
        path: data.path,
        product_slug: data.product_slug ?? null,
        plan_slug: data.plan_slug ?? null,
        experiment_key: data.experiment_key ?? null,
        experiment_variant: data.experiment_variant ?? null,
        utm_source: data.utm_source ?? null,
        utm_medium: data.utm_medium ?? null,
        utm_campaign: data.utm_campaign ?? null,
        referrer_domain: data.referrer_domain ?? null,
        metadata: sanitizeAnalyticsMetadata(data.metadata),
      });

      return reply.code(202).send({
        status: 'accepted',
        event_id: saved.id,
      });
    },
  );

  // GET /api/v1/experiments/assign (P2 A/B experimentation)
  app.get<{ Querystring: { key?: string; visitor_id?: string } }>(
    '/api/v1/experiments/assign',
    {
      schema: {
        tags: ['Analytics'],
        summary: 'Deterministically assign an active CMS experiment variant to an anonymous visitor',
        querystring: {
          type: 'object',
          properties: {
            key: { type: 'string' },
            visitor_id: { type: 'string' },
          },
        },
      },
    },
    async (req) => {
      const settings = await storage.getSettings();
      if (!settings.default_experiment_enabled) {
        return { enabled: false, assignment: null };
      }

      const active = await storage.getExperiments(true);
      const requestedKey = req.query.key?.trim();
      const experiment = requestedKey
        ? active.find((e) => e.key === requestedKey)
        : active[0];

      if (!experiment) {
        return { enabled: true, assignment: null };
      }

      const visitorKey = req.query.visitor_id?.trim() || `${req.ip}:${req.headers['user-agent'] || ''}`;
      const visitorHash = computeVisitorHash(visitorKey, config.analyticsSalt);
      const variant = assignExperimentVariant(experiment, visitorHash);

      return {
        enabled: true,
        assignment: variant
          ? {
              experiment_key: experiment.key,
              variant_key: variant.key,
              payload: variant,
            }
          : null,
      };
    },
  );

  // Admin auth hook for /api/v1/admin/*
  async function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
    if (!verifyBearerToken(req.headers.authorization, config.adminApiToken)) {
      return reply.code(401).send({
        error: 'UNAUTHORIZED',
        message: 'Valid administrative bearer token required.',
      });
    }
  }

  // GET /api/v1/admin/metrics
  app.get<{ Querystring: { days?: string } }>(
    '/api/v1/admin/metrics',
    {
      preHandler: requireAdmin,
      schema: {
        tags: ['Admin'],
        summary: 'Protected commercial validation KPIs, funnel, hardware demand, and legacy votes',
        security: [{ AdminBearerAuth: [] }],
        querystring: {
          type: 'object',
          properties: {
            days: { type: 'integer', minimum: 1, maximum: 365, default: 30 },
          },
        },
      },
    },
    async (req) => {
      const parsedDays = Number(req.query.days ?? 30);
      const periodDays = Number.isFinite(parsedDays)
        ? Math.min(365, Math.max(1, Math.floor(parsedDays)))
        : 30;
      const sinceIso = new Date(Date.now() - periodDays * 86_400_000).toISOString();
      const raw = await storage.getMetricsData(sinceIso);

      return computeAdminMetrics({
        periodDays,
        storageDriver: storage.driver,
        ...raw,
      });
    },
  );

  await registerV2Routes(app, v2, {
    isProduction: config.nodeEnv === 'production',
    autoDrainInProcess: options.autoDrainInProcess ?? false,
  });

  app.get('/api/v2/health', async (_req, reply) => {
    const [v1Check, v2DbOk, runtime] = await Promise.all([
      storage.healthCheck(),
      v2.db.healthCheck(),
      v2.getRuntimeConfig().catch(() => null),
    ]);
    const ok = v1Check.ok && v2DbOk;
    return reply.code(ok ? 200 : 503).send({
      status: ok ? 'ok' : 'degraded',
      v1_storage: storage.driver,
      v2_db: v2.db.kind,
      v2_db_ok: v2DbOk,
      runtime_mode: runtime?.mode ?? 'unknown',
      kill_switch: runtime?.kill_switch ?? false,
      timestamp: new Date().toISOString(),
    });
  });

  app.addHook('onClose', async () => {
    await storage.close();
    if (!options.v2Context) {
      await v2.db.close();
    }
  });

  return { app, storage, config, v2 };
}
