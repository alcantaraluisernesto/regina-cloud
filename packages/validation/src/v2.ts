import { z } from 'zod';
import {
  ALLOWED_TEMPLATES,
  HETZNER_LOCATIONS,
  SERVER_ACCESS_METHODS,
  SERVER_IMAGES,
  validateServerPassword,
} from './v2-client.js';

export * from './v2-client.js';

const PRIVATE_KEY_PATTERN = /-----BEGIN\s+[A-Z0-9\s]*PRIVATE\s+KEY-----/i;
const PUBLIC_KEY_PREFIXES = new Set([
  'ssh-ed25519',
  'ssh-rsa',
  'ecdsa-sha2-nistp256',
  'ecdsa-sha2-nistp384',
  'ecdsa-sha2-nistp521',
  'sk-ssh-ed25519@openssh.com',
]);

export interface ParsedSshPublicKey {
  keyType: string;
  keyDataBase64: string;
  comment: string | null;
}

export function validateSshPublicKey(rawKey: string):
  | { ok: true; parsed: ParsedSshPublicKey }
  | { ok: false; code: 'PRIVATE_KEY_REJECTED' | 'INVALID_SSH_PUBLIC_KEY'; message: string } {
  const trimmed = rawKey.trim();
  if (PRIVATE_KEY_PATTERN.test(trimmed)) {
    return {
      ok: false,
      code: 'PRIVATE_KEY_REJECTED',
      message:
        'Private SSH keys are strictly rejected. Paste your public key (.pub, e.g. ssh-ed25519 AAAA...) instead.',
    };
  }
  if (trimmed.includes('\n') || trimmed.includes('\r')) {
    return {
      ok: false,
      code: 'INVALID_SSH_PUBLIC_KEY',
      message: 'SSH public key must be a single line starting with ssh-ed25519, ssh-rsa, or ecdsa-sha2-*.',
    };
  }
  const parts = trimmed.split(/\s+/);
  if (parts.length < 2) {
    return {
      ok: false,
      code: 'INVALID_SSH_PUBLIC_KEY',
      message: 'Invalid SSH public key format.',
    };
  }
  const [keyType, keyData, ...commentParts] = parts;
  if (!PUBLIC_KEY_PREFIXES.has(keyType)) {
    return {
      ok: false,
      code: 'INVALID_SSH_PUBLIC_KEY',
      message: 'Unsupported SSH key type. Use ssh-ed25519, ssh-rsa, or ecdsa-sha2-nistp256.',
    };
  }
  if (!/^[A-Za-z0-9+/=]{32,4096}$/.test(keyData)) {
    return {
      ok: false,
      code: 'INVALID_SSH_PUBLIC_KEY',
      message: 'SSH public key payload is malformed.',
    };
  }
  return {
    ok: true,
    parsed: {
      keyType,
      keyDataBase64: keyData,
      comment: commentParts.length ? commentParts.join(' ').slice(0, 120) : null,
    },
  };
}

export const v2RegisterSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(254),
  password: z
    .string()
    .min(10, 'Password must be at least 10 characters.')
    .max(128, 'Password must be 128 characters or fewer.'),
  accept_terms: z
    .boolean()
    .default(true)
    .refine((v) => v === true, {
      message: 'Please accept the Terms and Privacy Notice to create your account.',
    }),
  privacy_notice_version: z.string().trim().min(1).max(64).default('2026-12-v1'),
  marketing_consent: z.boolean().default(false),
  name: z.string().trim().min(1).max(120).optional(),
  organization_name: z.string().trim().min(2).max(120).optional(),
});

export const v2ProfileUpdateSchema = z
  .object({
    name: z.string().trim().max(120).optional(),
    organization_name: z.string().trim().min(2).max(120).optional(),
  })
  .refine((data) => data.name !== undefined || data.organization_name !== undefined, {
    message: 'Provide at least one profile field to update.',
  });

export const v2LoginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
  totp_code: z.string().trim().regex(/^\d{6}$/).optional(),
});

export const v2VerifyEmailSchema = z.object({
  token: z.string().trim().min(16).max(256),
});

export const v2RecoverRequestSchema = z.object({
  email: z.string().trim().email().max(254),
});

export const v2RecoverConfirmSchema = z.object({
  token: z.string().trim().min(16).max(256),
  new_password: z.string().min(10).max(128),
});

export const v2SshKeyCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  public_key: z.string().min(20).max(8192),
});

export const v2AiProposalRequestSchema = z.object({
  prompt: z.string().trim().min(5).max(2000),
  budget_gbp_minor: z.coerce.number().int().min(100).max(500_000).optional(),
  preferred_provider: z.enum(['auto', 'openai', 'deepseek', 'simulated']).default('auto'),
  allow_fallback: z.boolean().default(true),
  context_logs: z.string().max(4000).optional(),
});

export const v2AiNormalizedOutputSchema = z.object({
  action: z.enum(['propose_server', 'clarify_requirements']),
  plan: z.string().trim().min(1).max(64),
  location: z.enum(HETZNER_LOCATIONS),
  image: z.enum(SERVER_IMAGES),
  templates: z.array(z.enum(ALLOWED_TEMPLATES)).max(8),
  managed_stack: z.boolean().default(false),
  backup: z.boolean().default(false),
  include_ipv4: z.boolean().default(false),
  budget_gbp_minor: z.number().int().min(0).max(500_000),
  missing_fields: z.array(z.string().max(64)).default([]),
  warnings: z.array(z.string().max(240)).default([]),
  summary: z.string().max(500),
});

export const v2QuoteCreateSchema = z.object({
  plan_slug: z.string().trim().min(1).max(64),
  location: z.string().trim().min(2).max(32).default('nbg1'),
  image: z.enum(SERVER_IMAGES).default('ubuntu-24.04'),
  templates: z.array(z.enum(ALLOWED_TEMPLATES)).max(8).default([]),
  managed_stack: z.boolean().default(false),
  backup: z.boolean().default(false),
  include_ipv4: z.boolean().default(false),
  gpu_hourly_gbp_minor: z.coerce.number().int().min(0).max(100_000).nullable().optional(),
  gpu_hours_estimate: z.coerce.number().int().min(1).max(744).nullable().optional(),
});

export const v2OrderCreateSchema = z
  .object({
    quote_id: z.string().uuid(),
    access_method: z.enum(SERVER_ACCESS_METHODS).default('ssh_key'),
    ssh_key_id: z.string().uuid().nullable().optional(),
    password_mode: z.enum(['generate', 'custom']).optional(),
    server_password: z.string().max(128).optional(),
    expected_total_gbp_minor: z.coerce.number().int().min(1),
    expected_quote_version: z.coerce.number().int().min(1),
    accept_terms: z.literal(true),
    idempotency_key: z.string().trim().min(8).max(128).optional(),
    server_name: z
      .string()
      .trim()
      .min(2)
      .max(48)
      .regex(/^[a-z0-9][a-z0-9-]*[a-z0-9]$/)
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.access_method === 'ssh_key') {
      if (!data.ssh_key_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['ssh_key_id'],
          message: 'Select or add an SSH public key when using SSH key access.',
        });
      }
      if (data.server_password) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['server_password'],
          message: 'Do not send a server password when using SSH key access.',
        });
      }
    } else if (data.access_method === 'password') {
      if (data.ssh_key_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['ssh_key_id'],
          message: 'SSH key must not be attached when using password access.',
        });
      }
      const mode = data.password_mode ?? (data.server_password ? 'custom' : 'generate');
      if (mode === 'custom') {
        const check = validateServerPassword(data.server_password || '');
        if (!check.ok) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['server_password'],
            message: check.message || 'Server password does not meet security requirements.',
          });
        }
      }
    }
  });

export const v2ServerPasswordResetSchema = z
  .object({
    password_mode: z.enum(['generate', 'custom']).default('generate'),
    new_password: z.string().max(128).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.password_mode === 'custom') {
      const check = validateServerPassword(data.new_password || '');
      if (!check.ok) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['new_password'],
          message: check.message || 'Server password does not meet security requirements.',
        });
      }
    }
  });

export const v2ServerActionSchema = z.object({
  action: z.enum(['reboot', 'power_off', 'power_on', 'request_delete', 'confirm_delete']),
  idempotency_key: z.string().trim().min(8).max(128).optional(),
  confirmation_token: z.string().trim().min(16).max(256).optional(),
  acknowledge_persistent_billing: z.boolean().optional(),
});

export const v2IntegrationUpsertSchema = z.object({
  environment: z.enum(['simulation', 'staging', 'production']).default('simulation'),
  alias: z.string().trim().min(2).max(100),
  secrets: z.record(z.string().min(1).max(8192)),
  config_public: z.record(z.unknown()).default({}),
  activate_immediately: z.boolean().default(false),
});

export const v2RuntimeUpdateSchema = z.object({
  mode: z.enum(['simulation', 'staging', 'production']).optional(),
  kill_switch: z.boolean().optional(),
  max_servers_per_org: z.coerce.number().int().min(1).max(100).optional(),
  ai_daily_queries_per_user: z.coerce.number().int().min(1).max(1000).optional(),
  ai_monthly_budget_gbp_minor: z.coerce.number().int().min(100).max(500_000).optional(),
  ai_primary_provider: z.enum(['openai', 'deepseek', 'simulated']).optional(),
  ai_secondary_provider: z.enum(['openai', 'deepseek', 'none']).optional(),
  allow_ai_fallback: z.boolean().optional(),
  tax_bps: z.coerce.number().int().min(0).max(3000).optional(),
  min_margin_gbp_minor: z.coerce.number().int().min(0).max(50_000).optional(),
});

export const v2SupportTicketSchema = z.object({
  subject: z.string().trim().min(4).max(160),
  message: z.string().trim().min(10).max(3000),
  correlation_id: z.string().trim().max(128).optional(),
  server_id: z.string().uuid().optional(),
});
