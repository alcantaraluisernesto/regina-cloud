import { z } from 'zod';
import {
  ALLOWED_EVENTS,
  GPU_OPTIONS,
  OPERATING_SYSTEMS,
  PRIVACY_NOTICE_VERSION,
  PROPOSED_REGIONS,
  PURCHASE_INTENTS,
} from './client.js';

export * from './client.js';
export * from './v2.js';

const FORBIDDEN_ANALYTICS_KEYS = new Set([
  'email',
  'e-mail',
  'mail',
  'name',
  'full_name',
  'fullname',
  'first_name',
  'last_name',
  'phone',
  'telephone',
  'mobile',
  'ip',
  'ip_address',
  'address',
  'street',
  'postcode',
  'company_email',
  'user_agent',
  'password',
  'token',
  'secret',
]);

const EMAIL_LIKE_REGEX = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const IPV4_LIKE_REGEX = /\b(?:\d{1,3}\.){3}\d{1,3}\b/;

export function isPiiLikeValue(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  return EMAIL_LIKE_REGEX.test(value) || IPV4_LIKE_REGEX.test(value);
}

export function sanitizeAnalyticsMetadata(
  raw: Record<string, string | number | boolean | null> | undefined,
): Record<string, string | number | boolean | null> {
  if (!raw) return {};
  const clean: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(raw)) {
    const lowerKey = key.trim().toLowerCase();
    if (!lowerKey || lowerKey.length > 48) continue;
    if (FORBIDDEN_ANALYTICS_KEYS.has(lowerKey)) continue;
    if (lowerKey.includes('email') || lowerKey.includes('phone') || lowerKey.includes('ip_')) continue;
    if (typeof value === 'string') {
      if (isPiiLikeValue(value)) continue;
      clean[key] = value.slice(0, 120);
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      clean[key] = value;
    } else if (typeof value === 'boolean' || value === null) {
      clean[key] = value;
    }
  }
  return clean;
}

export const configurationSubmissionSchema = z.object({
  product_slug: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9-]+$/)
    .default('cloud-vps'),
  cpu: z.coerce.number().int().min(1).max(64),
  ram: z.coerce.number().int().min(1).max(256),
  storage: z.coerce.number().int().min(20).max(4000),
  gpu: z.enum(GPU_OPTIONS).default('none'),
  gpu_hours_per_month: z.coerce.number().int().min(1).max(744).nullable().optional(),
  region: z.enum(PROPOSED_REGIONS).default('London'),
  os: z.enum(OPERATING_SYSTEMS).default('Ubuntu'),
  backup: z.boolean().default(false),
  transfer_tb: z.coerce.number().int().min(1).max(50).default(2),
  lead_id: z.string().trim().min(1).max(128).nullable().optional(),
  session_id: z.string().trim().min(1).max(128).nullable().optional(),
});

export type ConfigurationSubmissionInput = z.infer<typeof configurationSubmissionSchema>;

export const waitlistSubmissionSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(254),
  name: z.string().trim().max(120).optional().or(z.literal('')),
  company: z.string().trim().max(120).optional().or(z.literal('')),
  product_slug: z
    .string()
    .trim()
    .max(64)
    .regex(/^[a-z0-9-]+$/)
    .optional()
    .or(z.literal('')),
  plan_slug: z
    .string()
    .trim()
    .max(64)
    .regex(/^[a-z0-9-]+$/)
    .optional()
    .or(z.literal('')),
  current_provider: z.string().trim().max(80).optional().or(z.literal('')),
  monthly_spend_gbp: z.coerce.number().min(0).max(500000).nullable().optional(),
  preferred_region: z.string().trim().max(64).optional().or(z.literal('')),
  desired_resources: z.string().trim().max(500).optional().or(z.literal('')),
  purchase_intent: z.enum(PURCHASE_INTENTS, {
    errorMap: () => ({ message: 'Please choose when you would be ready to purchase.' }),
  }),
  feedback_message: z.string().trim().max(2000).optional().or(z.literal('')),
  configuration_id: z.string().trim().max(128).optional().or(z.literal('')),
  configuration: configurationSubmissionSchema.omit({ lead_id: true, session_id: true }).optional(),
  privacy_consent: z.literal(true, {
    errorMap: () => ({
      message: 'Please acknowledge the Privacy Notice so we can record your early-access request.',
    }),
  }),
  privacy_notice_version: z.string().trim().min(1).max(32).default(PRIVACY_NOTICE_VERSION),
  marketing_consent: z.boolean().default(false),
  source_page: z.string().trim().max(200).optional().or(z.literal('')),
  utm_source: z.string().trim().max(100).optional().or(z.literal('')),
  utm_medium: z.string().trim().max(100).optional().or(z.literal('')),
  utm_campaign: z.string().trim().max(100).optional().or(z.literal('')),
  experiment_key: z.string().trim().max(64).optional().or(z.literal('')),
  experiment_variant: z.string().trim().max(64).optional().or(z.literal('')),
  website_url: z.string().max(0, 'Spam submission rejected.').optional().or(z.literal('')),
});

export type WaitlistSubmissionInput = z.infer<typeof waitlistSubmissionSchema>;

export const feedbackSubmissionSchema = z.object({
  lead_id: z.string().trim().max(128).nullable().optional(),
  product_slug: z
    .string()
    .trim()
    .max(64)
    .regex(/^[a-z0-9-]+$/)
    .nullable()
    .optional(),
  category: z.string().trim().min(1).max(64).default('hosting_frustration'),
  message: z
    .string()
    .trim()
    .min(3, 'Please share at least a few words of feedback.')
    .max(2000, 'Feedback must be 2,000 characters or fewer.'),
  current_provider: z.string().trim().max(80).nullable().optional(),
  website_url: z.string().max(0, 'Spam submission rejected.').optional().or(z.literal('')),
});

export type FeedbackSubmissionInput = z.infer<typeof feedbackSubmissionSchema>;

export const analyticsEventSchema = z.object({
  event_name: z.enum(ALLOWED_EVENTS),
  session_id: z.string().trim().min(4).max(128).optional(),
  visitor_id: z.string().trim().min(8).max(128).optional(),
  path: z
    .string()
    .trim()
    .min(1)
    .max(256)
    .refine((p) => p.startsWith('/'), 'Path must start with /')
    .refine((p) => !isPiiLikeValue(p), 'Path must not contain personal data'),
  product_slug: z
    .string()
    .trim()
    .max(64)
    .regex(/^[a-z0-9-]+$/)
    .nullable()
    .optional(),
  plan_slug: z
    .string()
    .trim()
    .max(64)
    .regex(/^[a-z0-9-]+$/)
    .nullable()
    .optional(),
  experiment_key: z.string().trim().max(64).nullable().optional(),
  experiment_variant: z.string().trim().max(64).nullable().optional(),
  utm_source: z.string().trim().max(100).nullable().optional(),
  utm_medium: z.string().trim().max(100).nullable().optional(),
  utm_campaign: z.string().trim().max(100).nullable().optional(),
  referrer_domain: z.string().trim().max(120).nullable().optional(),
  metadata: z
    .record(z.union([z.string().max(120), z.number(), z.boolean(), z.null()]))
    .optional()
    .refine((meta) => {
      if (!meta) return true;
      for (const [k, v] of Object.entries(meta)) {
        const lower = k.toLowerCase();
        if (FORBIDDEN_ANALYTICS_KEYS.has(lower) || lower.includes('email') || lower.includes('phone')) {
          return false;
        }
        if (isPiiLikeValue(v)) return false;
      }
      return true;
    }, 'Analytics metadata must not include personal data.'),
});

export type AnalyticsEventInput = z.infer<typeof analyticsEventSchema>;
