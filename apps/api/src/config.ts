import { PRIVACY_NOTICE_VERSION } from '@regina/validation';

export interface ApiConfig {
  nodeEnv: 'development' | 'test' | 'production';
  logLevel: string;
  host: string;
  port: number;
  trustProxy: boolean;
  corsOrigins: string[];
  storageDriver: 'directus' | 'sqlite';
  directusUrl: string;
  directusStaticToken: string;
  sqliteDbPath: string;
  legacyVotesDbPath: string;
  adminApiToken: string;
  analyticsSalt: string;
  rateLimitMax: number;
  rateLimitWindowMs: number;
  privacyNoticeVersion: string;
  dataRetentionDays: number;
  v2DatabaseUrl: string;
  redisUrl: string;
  kmsMasterKey: string;
  stripeSimulatedWebhookSecret: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const nodeEnv =
    env.NODE_ENV === 'production' || env.NODE_ENV === 'test' ? env.NODE_ENV : 'development';
  const storageDriver = env.STORAGE_DRIVER === 'directus' ? 'directus' : 'sqlite';

  const directusUrl = (env.DIRECTUS_URL || 'http://127.0.0.1:8055').replace(/\/+$/, '');
  const directusStaticToken = env.DIRECTUS_STATIC_TOKEN || '';
  const adminApiToken =
    env.ADMIN_API_TOKEN || (nodeEnv === 'production' ? '' : 'dev-only-admin-token-change-me');
  const analyticsSalt =
    env.ANALYTICS_SALT || (nodeEnv === 'production' ? '' : 'dev-only-analytics-salt-change-me');
  const kmsMasterKey =
    env.KMS_MASTER_KEY || (nodeEnv === 'production' ? '' : 'dev-only-kms-master-key-change-me-32b');
  const v2DatabaseUrl = env.V2_DATABASE_URL || '';
  const redisUrl = env.REDIS_URL || '';
  const stripeSimulatedWebhookSecret =
    env.STRIPE_SIMULATED_WEBHOOK_SECRET || 'whsec_sim_regina_v2_local_deterministic_secret';

  if (nodeEnv === 'production') {
    if (!adminApiToken || adminApiToken.length < 24) {
      throw new Error('ADMIN_API_TOKEN must be set (at least 24 characters) in production.');
    }
    if (!analyticsSalt || analyticsSalt.length < 24) {
      throw new Error('ANALYTICS_SALT must be set (at least 24 characters) in production.');
    }
    if (!kmsMasterKey || kmsMasterKey.length < 24) {
      throw new Error('KMS_MASTER_KEY must be set (at least 24 characters) in production.');
    }
    if (storageDriver === 'directus' && !directusStaticToken) {
      throw new Error('DIRECTUS_STATIC_TOKEN is required when STORAGE_DRIVER=directus.');
    }
  }

  const corsOriginRaw = env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:18088';
  const corsOrigins = corsOriginRaw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  return {
    nodeEnv,
    logLevel: env.LOG_LEVEL || (nodeEnv === 'test' ? 'silent' : 'info'),
    host: env.API_HOST || '0.0.0.0',
    port: Number(env.API_PORT || 3001),
    trustProxy: env.TRUST_PROXY !== 'false',
    corsOrigins,
    storageDriver,
    directusUrl,
    directusStaticToken,
    sqliteDbPath: env.SQLITE_DB_PATH || './data/regina-cloud.db',
    legacyVotesDbPath: env.LEGACY_VOTES_DB_PATH || '',
    adminApiToken,
    analyticsSalt,
    rateLimitMax: Number(env.RATE_LIMIT_MAX || 120),
    rateLimitWindowMs: Number(env.RATE_LIMIT_WINDOW_MS || 60_000),
    privacyNoticeVersion: env.PRIVACY_NOTICE_VERSION || PRIVACY_NOTICE_VERSION,
    dataRetentionDays: Number(env.DATA_RETENTION_DAYS || 365),
    v2DatabaseUrl,
    redisUrl,
    kmsMasterKey,
    stripeSimulatedWebhookSecret,
  };
}
