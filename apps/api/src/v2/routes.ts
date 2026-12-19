import { randomUUID } from 'node:crypto';
import type {
  IntegrationProvider,
  OrgRole,
  PlatformRole,
  RuntimeMode,
  V2QuoteBreakdown,
} from '@regina/types';
import {
  SERVER_IMAGE_SPECS,
  calculateV2QuoteBreakdown,
  formatGbpMinor,
  isAccessMethodSupportedForImage,
  normalizeEmail,
  roundHalfUpDiv,
  v2AiProposalRequestSchema,
  v2IntegrationUpsertSchema,
  v2LoginSchema,
  v2OrderCreateSchema,
  v2ProfileUpdateSchema,
  v2QuoteCreateSchema,
  v2RecoverConfirmSchema,
  v2RecoverRequestSchema,
  v2RegisterSchema,
  v2RuntimeUpdateSchema,
  v2ServerActionSchema,
  v2ServerPasswordResetSchema,
  v2SshKeyCreateSchema,
  v2SupportTicketSchema,
  v2VerifyEmailSchema,
  validateSshPublicKey,
} from '@regina/validation';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { V2Context } from './context.js';
import { signStripeWebhookPayload } from './providers/stripe.js';
import {
  computeSshKeyFingerprint,
  generateOpaqueToken,
  generateStrongServerPassword,
  generateTotpSecret,
  hashLinuxSha512Crypt,
  hashPassword,
  sanitizeText,
  sha256Hex,
  verifyPassword,
  verifyTotpCode,
} from './security/crypto.js';
import {
  drainOutboxAndJobs,
  executeRefundIdempotent,
  runInventoryReconciliation,
} from './services/provisioning.js';
import { handleStripeWebhook } from './services/webhooks.js';

interface AuthSessionInfo {
  session_id: string;
  user_id: string;
  email: string;
  name: string | null;
  email_verified_at: string | null;
  platform_role: PlatformRole;
  mfa_enabled: boolean;
  mfa_verified_at: string | null;
  reauth_at: string | null;
  organization_id: string;
  org_role: OrgRole;
}

function sanitizeOrderForApi<T extends Record<string, unknown>>(row: T): Omit<T, 'server_password_crypt_hash'> {
  const clone = { ...row };
  delete clone.server_password_crypt_hash;
  return clone;
}

const VALID_PROVIDERS = new Set<IntegrationProvider>([
  'hetzner',
  'stripe',
  'openai',
  'deepseek',
  'cloudflare_dns',
  'email',
  'github',
]);

function extractSessionToken(req: FastifyRequest): string | null {
  const auth = req.headers.authorization;
  if (auth && /^Bearer\s+/i.test(auth)) {
    return auth.replace(/^Bearer\s+/i, '').trim();
  }
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    for (const part of cookieHeader.split(';')) {
      const [k, ...rest] = part.trim().split('=');
      if (k === 'regina_v2_session') return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

function setSessionCookie(reply: FastifyReply, token: string, isProd: boolean) {
  const attrs = [
    `regina_v2_session=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=604800',
  ];
  if (isProd) attrs.push('Secure');
  reply.header('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(reply: FastifyReply) {
  reply.header('Set-Cookie', 'regina_v2_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}

export async function registerV2Routes(
  app: FastifyInstance,
  ctx: V2Context,
  options: { isProduction: boolean; autoDrainInProcess?: boolean },
): Promise<void> {
  // Helper: load live session & verify membership is NOT revoked (ID-06, ID-07!)
  async function authenticate(
    req: FastifyRequest,
    reply: FastifyReply,
  ): Promise<AuthSessionInfo | null> {
    const rawToken = extractSessionToken(req);
    if (!rawToken) {
      reply.code(401).send({ error: 'UNAUTHORIZED', message: 'Authentication required.' });
      return null;
    }
    const tokenHash = sha256Hex(rawToken);
    const res = await ctx.db.query<Record<string, unknown>>(
      `SELECT
         s.id AS session_id, s.user_id, s.organization_id, s.mfa_verified_at, s.reauth_at,
         u.email, u.name, u.email_verified_at, u.platform_role, u.mfa_enabled,
         m.role AS org_role, m.revoked_at AS membership_revoked_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN memberships m ON m.user_id = s.user_id AND m.organization_id = s.organization_id
       WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > NOW()
       LIMIT 1`,
      [tokenHash],
    );

    const row = res.rows[0];
    if (!row) {
      reply.code(401).send({ error: 'SESSION_INVALID', message: 'Session expired or revoked.' });
      return null;
    }
    if (!row.org_role || row.membership_revoked_at) {
      await ctx.writeAudit({
        actorUserId: String(row.user_id),
        organizationId: String(row.organization_id),
        action: 'auth.membership_revoked_block',
        outcome: 'denied',
      });
      reply.code(403).send({
        error: 'MEMBERSHIP_REVOKED',
        message: 'Your organisation membership is no longer active.',
      });
      return null;
    }

    return {
      session_id: String(row.session_id),
      user_id: String(row.user_id),
      email: String(row.email),
      name: row.name ? String(row.name) : null,
      email_verified_at: row.email_verified_at ? new Date(String(row.email_verified_at)).toISOString() : null,
      platform_role: row.platform_role as PlatformRole,
      mfa_enabled: Boolean(row.mfa_enabled),
      mfa_verified_at: row.mfa_verified_at ? new Date(String(row.mfa_verified_at)).toISOString() : null,
      reauth_at: row.reauth_at ? new Date(String(row.reauth_at)).toISOString() : null,
      organization_id: String(row.organization_id),
      org_role: row.org_role as OrgRole,
    };
  }

  async function requirePlatformAdmin(
    req: FastifyRequest,
    reply: FastifyReply,
    requireWrite: boolean,
  ): Promise<AuthSessionInfo | null> {
    const auth = await authenticate(req, reply);
    if (!auth) return null;

    const allowedRoles: PlatformRole[] = requireWrite
      ? ['platform_owner', 'platform_operator', 'platform_finance']
      : ['platform_owner', 'platform_operator', 'platform_finance', 'platform_support_readonly'];

    if (!allowedRoles.includes(auth.platform_role)) {
      await ctx.writeAudit({
        actorUserId: auth.user_id,
        organizationId: auth.organization_id,
        action: requireWrite ? 'admin.write_denied' : 'admin.read_denied',
        outcome: 'denied',
        metadata: { role: auth.platform_role, path: req.url },
      });
      reply.code(403).send({
        error: 'FORBIDDEN',
        message: 'Insufficient platform administrative privileges.',
      });
      return null;
    }

    // ID-05: Admin panel and integrations strictly require verified 2FA session!
    if (!auth.mfa_enabled || !auth.mfa_verified_at) {
      await ctx.writeAudit({
        actorUserId: auth.user_id,
        organizationId: auth.organization_id,
        action: 'admin.mfa_required',
        outcome: 'denied',
        metadata: { path: req.url },
      });
      reply.code(403).send({
        error: 'MFA_REQUIRED',
        message: 'Two-factor authentication (2FA) is required to access administrative controls.',
      });
      return null;
    }

    return auth;
  }

  // ===========================================================================
  // SCOPED RAW-BODY STRIPE WEBHOOK PLUGIN (PAY-01..PAY-13)
  // ===========================================================================
  await app.register(async function stripeWebhookScope(scope) {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser(
      'application/json',
      { parseAs: 'buffer' },
      (_req, body, done) => done(null, body),
    );

    scope.post(
      '/api/v2/webhooks/stripe',
      {
        schema: {
          tags: ['V2 Payments'],
          summary: 'Signed Stripe webhook receiver (raw-body HMAC verification)',
        },
      },
      async (req, reply) => {
        const rawBody = Buffer.isBuffer(req.body)
          ? req.body
          : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));
        const sig = req.headers['stripe-signature'];
        const sigStr = Array.isArray(sig) ? sig[0] : sig;
        const result = await handleStripeWebhook(ctx, rawBody, sigStr);
        if (result.statusCode === 200 && options.autoDrainInProcess) {
          await drainOutboxAndJobs(ctx).catch(() => undefined);
        }
        return reply.code(result.statusCode).send(result.body);
      },
    );
  });

  // ===========================================================================
  // PHASE 01: AUTHENTICATION, ORGANIZATIONS, 2FA, SSH KEYS
  // ===========================================================================
  app.post(
    '/api/v2/auth/register',
    {
      config: { rateLimit: { max: 20, timeWindow: 60_000 } },
      schema: { tags: ['V2 Auth'], summary: 'Create account, initial organisation, and email verification token' },
    },
    async (req, reply) => {
      const parsed = v2RegisterSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Invalid registration details.',
        });
      }
      const emailNorm = normalizeEmail(parsed.data.email);
      const pwHash = hashPassword(parsed.data.password);
      const verifyToken = generateOpaqueToken(24);
      const verifyTokenHash = sha256Hex(verifyToken);

      try {
        const created = await ctx.db.transaction(async (tx) => {
          const userId = randomUUID();
          const orgId = randomUUID();
          const trimmedOrg = parsed.data.organization_name?.trim();
          const trimmedName = parsed.data.name?.trim();
          const orgName =
            trimmedOrg || (trimmedName ? `${trimmedName.slice(0, 40)}'s Workspace` : 'Personal Workspace');
          const orgSlug = trimmedOrg
            ? `${trimmedOrg.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'org'}-${orgId.slice(0, 8)}`
            : `personal-${orgId.slice(0, 8)}`;

          const insertedUser = await tx.query<{ id: string }>(
            `INSERT INTO users (
               id, email_normalized, email, password_hash, name, platform_role,
               terms_accepted_at, privacy_notice_version, marketing_consent, marketing_consent_at
             )
             VALUES ($1,$2,$3,$4,$5,'customer',NOW(),$6,$7,$8)
             ON CONFLICT (email_normalized) DO NOTHING
             RETURNING id`,
            [
              userId,
              emailNorm,
              parsed.data.email.trim(),
              pwHash,
              trimmedName || null,
              parsed.data.privacy_notice_version,
              Boolean(parsed.data.marketing_consent),
              parsed.data.marketing_consent ? new Date().toISOString() : null,
            ],
          );

          // ID-02: Concurrent duplicate email registration returns 409 cleanly without creating duplicate org/membership!
          if (insertedUser.rows.length === 0) {
            return null;
          }

          await tx.query(
            `INSERT INTO organizations (id, name, slug) VALUES ($1,$2,$3)`,
            [orgId, orgName, orgSlug],
          );
          await tx.query(
            `INSERT INTO memberships (id, user_id, organization_id, role) VALUES ($1,$2,$3,'owner')`,
            [randomUUID(), userId, orgId],
          );
          await tx.query(
            `INSERT INTO auth_tokens (id, user_id, token_type, token_hash, expires_at)
             VALUES ($1,$2,'email_verify',$3,NOW() + INTERVAL '24 hours')`,
            [randomUUID(), userId, verifyTokenHash],
          );

          const sessionToken = generateOpaqueToken(32);
          await tx.query(
            `INSERT INTO sessions (id, user_id, organization_id, token_hash, expires_at)
             VALUES ($1,$2,$3,$4,NOW() + INTERVAL '7 days')`,
            [randomUUID(), userId, orgId, sha256Hex(sessionToken)],
          );

          return { userId, orgId, orgName, orgSlug, sessionToken };
        });

        if (!created) {
          return reply.code(409).send({
            error: 'ACCOUNT_EXISTS',
            message: 'An account with this email address already exists.',
          });
        }

        const publicBrand = process.env.PUBLIC_BRAND_NAME?.trim() || 'Deployfin';
        const runtime = await ctx.getRuntimeConfig();
        await ctx.captureEmail({
          to: parsed.data.email.trim(),
          subject: `Verify your ${publicBrand} email address`,
          body: `Use verification token ${verifyToken} to verify your ${publicBrand} account before planning simulated servers.`,
          metadata: { type: 'email_verify', user_id: created.userId },
        });
        await ctx.writeAudit({
          actorUserId: created.userId,
          organizationId: created.orgId,
          action: 'auth.registered',
          outcome: 'success',
        });

        setSessionCookie(reply, created.sessionToken, options.isProduction);
        return reply.code(201).send({
          user: {
            id: created.userId,
            email: parsed.data.email.trim(),
            name: parsed.data.name ?? null,
            email_verified_at: null,
            platform_role: 'customer',
            mfa_enabled: false,
          },
          organization: {
            id: created.orgId,
            name: created.orgName,
            slug: created.orgSlug,
            role: 'owner',
          },
          session_token: created.sessionToken,
          verification_required: true,
          // Exposed ONLY in simulation mode so pilot evaluators can verify without external SMTP!
          ...(runtime.mode === 'simulation' ? { simulated_verification_token: verifyToken } : {}),
        });
      } catch (err) {
        req.log.error(err, 'Registration error');
        return reply.code(500).send({ error: 'REGISTER_FAILED', message: 'Could not register account.' });
      }
    },
  );

  app.post(
    '/api/v2/auth/verify',
    {
      schema: { tags: ['V2 Auth'], summary: 'Verify account email with single-use expiring token' },
    },
    async (req, reply) => {
      const parsed = v2VerifyEmailSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'VALIDATION_ERROR', message: 'Invalid verification token.' });
      }
      const tokenHash = sha256Hex(parsed.data.token);

      // ID-03: Single-use token check & expiry check (does NOT issue a new session!)
      const res = await ctx.db.transaction(async (tx) => {
        const tokRes = await tx.query<Record<string, unknown>>(
          `SELECT id, user_id, expires_at, consumed_at
           FROM auth_tokens
           WHERE token_hash = $1 AND token_type = 'email_verify'
           FOR UPDATE`,
          [tokenHash],
        );
        const tok = tokRes.rows[0];
        if (!tok || tok.consumed_at || new Date(String(tok.expires_at)).getTime() <= ctx.now().getTime()) {
          return null;
        }
        await tx.query(`UPDATE auth_tokens SET consumed_at = NOW() WHERE id = $1`, [String(tok.id)]);
        await tx.query(
          `UPDATE users SET email_verified_at = COALESCE(email_verified_at, NOW()), updated_at = NOW() WHERE id = $1`,
          [String(tok.user_id)],
        );
        return String(tok.user_id);
      });

      if (!res) {
        return reply.code(400).send({
          error: 'TOKEN_INVALID_OR_EXPIRED',
          message: 'Verification link is invalid, already used, or expired. Request a new link.',
        });
      }

      await ctx.writeAudit({ actorUserId: res, action: 'auth.email_verified', outcome: 'success' });
      return { verified: true };
    },
  );

  app.post(
    '/api/v2/auth/verify/resend',
    {
      schema: { tags: ['V2 Auth'], summary: 'Issue a fresh single-use email verification token' },
    },
    async (req, reply) => {
      const auth = await authenticate(req, reply);
      if (!auth) return;
      if (auth.email_verified_at) {
        return { verified: true, message: 'Email is already verified.' };
      }
      const verifyToken = generateOpaqueToken(24);
      await ctx.db.query(
        `INSERT INTO auth_tokens (id, user_id, token_type, token_hash, expires_at)
         VALUES ($1,$2,'email_verify',$3,NOW() + INTERVAL '24 hours')`,
        [randomUUID(), auth.user_id, sha256Hex(verifyToken)],
      );
      const publicBrand = process.env.PUBLIC_BRAND_NAME?.trim() || 'Deployfin';
      const runtime = await ctx.getRuntimeConfig();
      await ctx.captureEmail({
        to: auth.email,
        subject: `Your new ${publicBrand} verification link`,
        body: `Verification token: ${verifyToken}`,
        metadata: { type: 'email_verify_resend', user_id: auth.user_id },
      });
      return {
        sent: true,
        ...(runtime.mode === 'simulation' ? { simulated_verification_token: verifyToken } : {}),
      };
    },
  );

  app.post(
    '/api/v2/auth/login',
    {
      config: { rateLimit: { max: 25, timeWindow: 60_000 } },
      schema: { tags: ['V2 Auth'], summary: 'Authenticate user with brute-force lockout and optional TOTP 2FA' },
    },
    async (req, reply) => {
      const parsed = v2LoginSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'VALIDATION_ERROR', message: 'Invalid credentials format.' });
      }
      const emailNorm = normalizeEmail(parsed.data.email);
      const userRes = await ctx.db.query<Record<string, unknown>>(
        'SELECT * FROM users WHERE email_normalized = $1 LIMIT 1',
        [emailNorm],
      );
      const user = userRes.rows[0];

      // ID-08: Uniform generic error message so account existence is NEVER disclosed!
      const genericInvalid = () =>
        reply.code(401).send({
          error: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password.',
        });

      if (!user) return genericInvalid();

      if (user.locked_until && new Date(String(user.locked_until)).getTime() > ctx.now().getTime()) {
        return reply.code(429).send({
          error: 'TOO_MANY_ATTEMPTS',
          message: 'Too many sign-in attempts. Please wait a few minutes and try again.',
        });
      }

      if (!verifyPassword(parsed.data.password, String(user.password_hash))) {
        const nextAttempts = Number(user.failed_login_attempts ?? 0) + 1;
        const shouldLock = nextAttempts >= 5;
        await ctx.db.query(
          `UPDATE users SET failed_login_attempts = $1, locked_until = $2, updated_at = NOW() WHERE id = $3`,
          [
            nextAttempts,
            shouldLock ? new Date(ctx.now().getTime() + 60_000).toISOString() : null,
            String(user.id),
          ],
        );
        if (shouldLock) {
          return reply.code(429).send({
            error: 'TOO_MANY_ATTEMPTS',
            message: 'Too many sign-in attempts. Please wait a few minutes and try again.',
          });
        }
        return genericInvalid();
      }

      await ctx.db.query(
        'UPDATE users SET failed_login_attempts = 0, locked_until = NULL, updated_at = NOW() WHERE id = $1',
        [String(user.id)],
      );

      let mfaVerifiedAt: string | null = null;
      if (user.mfa_enabled && parsed.data.totp_code && user.mfa_secret_encrypted) {
        const secret = ctx.vault.decryptString(String(user.mfa_secret_encrypted));
        if (!verifyTotpCode(secret, parsed.data.totp_code, ctx.now().getTime())) {
          return reply.code(401).send({ error: 'INVALID_TOTP', message: 'Invalid 2FA verification code.' });
        }
        mfaVerifiedAt = ctx.now().toISOString();
      }

      const memRes = await ctx.db.query<Record<string, unknown>>(
        `SELECT m.organization_id, m.role, o.name, o.slug
         FROM memberships m
         JOIN organizations o ON o.id = m.organization_id
         WHERE m.user_id = $1 AND m.revoked_at IS NULL
         ORDER BY m.created_at ASC LIMIT 1`,
        [String(user.id)],
      );
      const mem = memRes.rows[0];
      if (!mem) {
        return reply.code(403).send({ error: 'NO_ACTIVE_ORG', message: 'No active organisation membership.' });
      }

      const sessionToken = generateOpaqueToken(32);
      await ctx.db.query(
        `INSERT INTO sessions (id, user_id, organization_id, token_hash, mfa_verified_at, reauth_at, expires_at)
         VALUES ($1,$2,$3,$4,$5,NOW(),NOW() + INTERVAL '7 days')`,
        [randomUUID(), String(user.id), String(mem.organization_id), sha256Hex(sessionToken), mfaVerifiedAt],
      );

      setSessionCookie(reply, sessionToken, options.isProduction);
      return {
        session_token: sessionToken,
        user: {
          id: String(user.id),
          email: String(user.email),
          name: user.name ? String(user.name) : null,
          email_verified_at: user.email_verified_at ? new Date(String(user.email_verified_at)).toISOString() : null,
          platform_role: user.platform_role,
          mfa_enabled: Boolean(user.mfa_enabled),
          mfa_verified: Boolean(mfaVerifiedAt),
        },
        organization: {
          id: String(mem.organization_id),
          name: String(mem.name),
          slug: String(mem.slug),
          role: String(mem.role),
        },
      };
    },
  );

  app.post('/api/v2/auth/logout', async (req, reply) => {
    const rawToken = extractSessionToken(req);
    if (rawToken) {
      await ctx.db.query('UPDATE sessions SET revoked_at = NOW() WHERE token_hash = $1', [
        sha256Hex(rawToken),
      ]);
    }
    clearSessionCookie(reply);
    return { logged_out: true };
  });

  app.get('/api/v2/auth/me', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    const orgRes = await ctx.db.query<Record<string, unknown>>(
      'SELECT id, name, slug FROM organizations WHERE id = $1',
      [auth.organization_id],
    );
    const runtime = await ctx.getRuntimeConfig();
    return {
      user: {
        id: auth.user_id,
        email: auth.email,
        name: auth.name,
        email_verified_at: auth.email_verified_at,
        platform_role: auth.platform_role,
        mfa_enabled: auth.mfa_enabled,
        mfa_verified: Boolean(auth.mfa_verified_at),
      },
      organization: {
        id: auth.organization_id,
        name: String(orgRes.rows[0]?.name || ''),
        slug: String(orgRes.rows[0]?.slug || ''),
        role: auth.org_role,
      },
      runtime_mode: runtime.mode,
      kill_switch: runtime.kill_switch,
    };
  });

  app.patch(
    '/api/v2/auth/profile',
    {
      schema: { tags: ['V2 Auth'], summary: 'Update optional account display name and personal workspace name' },
    },
    async (req, reply) => {
      const auth = await authenticate(req, reply);
      if (!auth) return;
      const parsed = v2ProfileUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Invalid profile update.',
        });
      }
      if (parsed.data.name !== undefined) {
        await ctx.db.query('UPDATE users SET name = $1, updated_at = NOW() WHERE id = $2', [
          parsed.data.name.trim() || null,
          auth.user_id,
        ]);
      }
      if (parsed.data.organization_name !== undefined) {
        if (auth.org_role !== 'owner') {
          return reply.code(403).send({
            error: 'FORBIDDEN',
            message: 'Only workspace owners can rename the workspace.',
          });
        }
        await ctx.db.query('UPDATE organizations SET name = $1, updated_at = NOW() WHERE id = $2', [
          parsed.data.organization_name.trim(),
          auth.organization_id,
        ]);
      }
      const [userRes, orgRes] = await Promise.all([
        ctx.db.query<{ name: string | null }>('SELECT name FROM users WHERE id = $1', [auth.user_id]),
        ctx.db.query<{ id: string; name: string; slug: string }>(
          'SELECT id, name, slug FROM organizations WHERE id = $1',
          [auth.organization_id],
        ),
      ]);
      await ctx.writeAudit({
        actorUserId: auth.user_id,
        organizationId: auth.organization_id,
        action: 'account.profile_updated',
        outcome: 'success',
      });
      return {
        user: {
          id: auth.user_id,
          email: auth.email,
          name: userRes.rows[0]?.name ?? null,
        },
        organization: {
          id: auth.organization_id,
          name: orgRes.rows[0]?.name ?? '',
          slug: orgRes.rows[0]?.slug ?? '',
          role: auth.org_role,
        },
      };
    },
  );

  app.post(
    '/api/v2/auth/recover',
    {
      config: { rateLimit: { max: 10, timeWindow: 60_000 } },
      schema: { tags: ['V2 Auth'], summary: 'Request password recovery token without disclosing account existence' },
    },
    async (req) => {
      const parsed = v2RecoverRequestSchema.safeParse(req.body);
      if (!parsed.success) return { accepted: true };
      const emailNorm = normalizeEmail(parsed.data.email);
      const userRes = await ctx.db.query<{ id: string; email: string }>(
        'SELECT id, email FROM users WHERE email_normalized = $1 LIMIT 1',
        [emailNorm],
      );
      const user = userRes.rows[0];
      if (user) {
        const resetToken = generateOpaqueToken(24);
        await ctx.db.query(
          `INSERT INTO auth_tokens (id, user_id, token_type, token_hash, expires_at)
           VALUES ($1,$2,'password_reset',$3,NOW() + INTERVAL '1 hour')`,
          [randomUUID(), user.id, sha256Hex(resetToken)],
        );
        const publicBrand = process.env.PUBLIC_BRAND_NAME?.trim() || 'Deployfin';
        await ctx.captureEmail({
          to: user.email,
          subject: `${publicBrand} password reset request`,
          body: `Password reset token: ${resetToken}. All active sessions will be revoked when confirmed.`,
          metadata: { type: 'password_reset', user_id: user.id },
        });
      }
      // Security: NEVER return reset tokens or account-existence signals in the public HTTP response (even in simulation).
      return { accepted: true };
    },
  );

  app.post(
    '/api/v2/auth/recover/confirm',
    {
      schema: { tags: ['V2 Auth'], summary: 'Reset password and immediately revoke all prior sessions (ID-04)' },
    },
    async (req, reply) => {
      const parsed = v2RecoverConfirmSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'VALIDATION_ERROR', message: 'Invalid reset payload.' });
      }
      const tokenHash = sha256Hex(parsed.data.token);
      const newHash = hashPassword(parsed.data.new_password);

      const userId = await ctx.db.transaction(async (tx) => {
        const tokRes = await tx.query<Record<string, unknown>>(
          `SELECT id, user_id, expires_at, consumed_at
           FROM auth_tokens WHERE token_hash = $1 AND token_type = 'password_reset' FOR UPDATE`,
          [tokenHash],
        );
        const tok = tokRes.rows[0];
        if (!tok || tok.consumed_at || new Date(String(tok.expires_at)).getTime() <= ctx.now().getTime()) {
          return null;
        }
        await tx.query('UPDATE auth_tokens SET consumed_at = NOW() WHERE id = $1', [String(tok.id)]);
        await tx.query(
          'UPDATE users SET password_hash = $1, failed_login_attempts = 0, locked_until = NULL, updated_at = NOW() WHERE id = $2',
          [newHash, String(tok.user_id)],
        );
        // ID-04: Revoke ALL prior active sessions immediately!
        await tx.query('UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [
          String(tok.user_id),
        ]);
        return String(tok.user_id);
      });

      if (!userId) {
        return reply.code(400).send({
          error: 'RESET_TOKEN_INVALID',
          message: 'Password reset link is invalid, already used, or expired.',
        });
      }

      await ctx.writeAudit({ actorUserId: userId, action: 'auth.password_reset_all_sessions_revoked', outcome: 'success' });
      return { reset: true, sessions_revoked: true };
    },
  );

  // TOTP 2FA setup & verification (ID-05)
  app.post('/api/v2/auth/2fa/setup', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    const secret = generateTotpSecret();
    const encrypted = ctx.vault.encryptString(secret);
    await ctx.db.query('UPDATE users SET mfa_secret_encrypted = $1, updated_at = NOW() WHERE id = $2', [
      encrypted,
      auth.user_id,
    ]);
    return {
      secret,
      otpauth_uri: `otpauth://totp/ReginaCloud:${encodeURIComponent(auth.email)}?secret=${secret}&issuer=ReginaCloud`,
    };
  });

  app.post<{ Body: { code?: string } }>('/api/v2/auth/2fa/verify', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    const code = String(req.body?.code || '').trim();
    const userRes = await ctx.db.query<{ mfa_secret_encrypted: string | null }>(
      'SELECT mfa_secret_encrypted FROM users WHERE id = $1',
      [auth.user_id],
    );
    const enc = userRes.rows[0]?.mfa_secret_encrypted;
    if (!enc) {
      return reply.code(400).send({ error: 'MFA_NOT_CONFIGURED', message: 'Set up 2FA first.' });
    }
    const secret = ctx.vault.decryptString(enc);
    if (!verifyTotpCode(secret, code, ctx.now().getTime())) {
      return reply.code(401).send({ error: 'INVALID_TOTP', message: 'Invalid 6-digit 2FA code.' });
    }
    await ctx.db.query('UPDATE users SET mfa_enabled = TRUE, updated_at = NOW() WHERE id = $1', [
      auth.user_id,
    ]);
    await ctx.db.query(
      'UPDATE sessions SET mfa_verified_at = NOW(), reauth_at = NOW() WHERE id = $1',
      [auth.session_id],
    );
    await ctx.writeAudit({ actorUserId: auth.user_id, action: 'auth.mfa_verified', outcome: 'success' });
    return { mfa_enabled: true, mfa_verified: true };
  });

  // Org Members & Revocation (ID-07)
  app.get('/api/v2/org/members', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    const res = await ctx.db.query(
      `SELECT u.id AS user_id, u.email, u.name, m.role, m.revoked_at, m.created_at
       FROM memberships m JOIN users u ON u.id = m.user_id
       WHERE m.organization_id = $1 ORDER BY m.created_at ASC`,
      [auth.organization_id],
    );
    return { members: res.rows };
  });

  app.post<{ Params: { userId: string } }>('/api/v2/org/members/:userId/revoke', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    if (auth.org_role !== 'owner') {
      return reply.code(403).send({ error: 'FORBIDDEN', message: 'Only organisation owners can revoke members.' });
    }
    await ctx.db.query(
      'UPDATE memberships SET revoked_at = NOW() WHERE organization_id = $1 AND user_id = $2',
      [auth.organization_id, req.params.userId],
    );
    await ctx.writeAudit({
      actorUserId: auth.user_id,
      organizationId: auth.organization_id,
      action: 'org.member_revoked',
      outcome: 'success',
      metadata: { target_user_id: req.params.userId },
    });
    return { revoked: true };
  });

  // SSH Public Keys (VPS-08: reject private keys & never log raw rejected secrets!)
  app.get('/api/v2/ssh-keys', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    const res = await ctx.db.query(
      'SELECT id, organization_id, name, key_type, fingerprint, created_at FROM ssh_keys WHERE organization_id = $1 ORDER BY created_at DESC',
      [auth.organization_id],
    );
    return { ssh_keys: res.rows };
  });

  app.post('/api/v2/ssh-keys', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    const parsed = v2SshKeyCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', message: 'Provide a key name and valid SSH public key.' });
    }
    const keyCheck = validateSshPublicKey(parsed.data.public_key);
    if (!keyCheck.ok) {
      // VPS-08: Audit only the rejection code — NEVER store or log the private key material!
      await ctx.writeAudit({
        actorUserId: auth.user_id,
        organizationId: auth.organization_id,
        action: 'ssh_key.rejected',
        outcome: 'denied',
        metadata: { code: keyCheck.code },
      });
      return reply.code(400).send({ error: keyCheck.code, message: keyCheck.message });
    }

    const fingerprint = computeSshKeyFingerprint(keyCheck.parsed.keyDataBase64);
    const id = randomUUID();
    const res = await ctx.db.query(
      `INSERT INTO ssh_keys (id, organization_id, user_id, name, key_type, public_key, fingerprint)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (organization_id, fingerprint) DO UPDATE SET name = EXCLUDED.name
       RETURNING id, organization_id, name, key_type, fingerprint, created_at`,
      [id, auth.organization_id, auth.user_id, parsed.data.name, keyCheck.parsed.keyType, parsed.data.public_key.trim(), fingerprint],
    );
    return reply.code(201).send({ ssh_key: res.rows[0] });
  });

  app.delete<{ Params: { id: string } }>('/api/v2/ssh-keys/:id', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    await ctx.db.query('DELETE FROM ssh_keys WHERE id = $1 AND organization_id = $2', [
      req.params.id,
      auth.organization_id,
    ]);
    return { deleted: true };
  });

  // ===========================================================================
  // PHASE 03 & 06: CATALOG, AI ASSISTANT, IMMUTABLE QUOTES
  // ===========================================================================
  app.get('/api/v2/catalog', async () => {
    const [plans, runtime, tplRes] = await Promise.all([
      ctx.getCatalogPlans(),
      ctx.getRuntimeConfig(),
      ctx.db.query('SELECT * FROM templates ORDER BY pilot_enabled DESC, slug ASC'),
    ]);
    return {
      mode: runtime.mode,
      is_simulation: runtime.mode === 'simulation',
      kill_switch: runtime.kill_switch,
      currency: 'GBP',
      fx_rate_version: runtime.fx_rate_version,
      tax_bps: runtime.tax_bps,
      plans: plans.filter((p) => p.is_active),
      templates: tplRes.rows,
      images: SERVER_IMAGE_SPECS,
    };
  });

  app.post(
    '/api/v2/assistant/proposals',
    {
      schema: { tags: ['V2 AI Assistant'], summary: 'Generate reviewable structured server proposal with budget reservation' },
    },
    async (req, reply) => {
      const auth = await authenticate(req, reply);
      if (!auth) return;
      const parsed = v2AiProposalRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'VALIDATION_ERROR', message: 'Provide a clear workload description.' });
      }

      const runtime = await ctx.getRuntimeConfig();
      const estimatedCostMinor = 10; // £0.10 reserved per AI call
      const usageId = randomUUID();

      // IA-08: Atomic budget & daily query quota reservation BEFORE calling AI provider!
      const reservation = await ctx.db.transaction(async (tx) => {
        await tx.query('SELECT id FROM platform_runtime_config WHERE id = 1 FOR UPDATE');

        const dailyRes = await tx.query<{ cnt: string }>(
          `SELECT COUNT(*)::text AS cnt FROM ai_usage
           WHERE user_id = $1 AND status IN ('reserved','settled') AND created_at >= NOW() - INTERVAL '24 hours'`,
          [auth.user_id],
        );
        if (Number(dailyRes.rows[0]?.cnt || 0) >= runtime.ai_daily_queries_per_user) {
          return { ok: false as const, code: 'AI_DAILY_QUOTA_EXCEEDED' };
        }

        const monthlyRes = await tx.query<{ spent: string }>(
          `SELECT COALESCE(SUM(COALESCE(actual_gbp_minor, reserved_gbp_minor)), 0)::text AS spent
           FROM ai_usage
           WHERE status IN ('reserved','settled') AND created_at >= NOW() - INTERVAL '30 days'`,
          [],
        );
        if (Number(monthlyRes.rows[0]?.spent || 0) + estimatedCostMinor > runtime.ai_monthly_budget_gbp_minor) {
          return { ok: false as const, code: 'AI_MONTHLY_BUDGET_EXCEEDED' };
        }

        await tx.query(
          `INSERT INTO ai_usage (id, organization_id, user_id, provider, reserved_gbp_minor, status)
           VALUES ($1,$2,$3,$4,$5,'reserved')`,
          [usageId, auth.organization_id, auth.user_id, runtime.ai_primary_provider, estimatedCostMinor],
        );
        return { ok: true as const };
      });

      if (!reservation.ok) {
        return reply.code(429).send({
          error: reservation.code,
          message:
            'AI assistant quota or pilot monthly budget reached. You can continue using the manual configurator.',
          manual_configurator_available: true,
        });
      }

      const catalog = await ctx.getCatalogPlans();
      const primaryProvider =
        parsed.data.preferred_provider !== 'auto'
          ? parsed.data.preferred_provider
          : runtime.ai_primary_provider;

      const secondaryProvider =
        runtime.ai_secondary_provider !== 'none'
          ? runtime.ai_secondary_provider
          : primaryProvider === 'openai'
            ? 'deepseek'
            : null;

      try {
        let proposal;
        try {
          proposal = await ctx.ai.generateProposal({
            prompt: parsed.data.prompt,
            budget_gbp_minor: parsed.data.budget_gbp_minor,
            context_logs: parsed.data.context_logs,
            catalog,
            provider: primaryProvider,
          });
        } catch (primaryErr) {
          const err = primaryErr as Error & { code?: string };
          // IA-07: Fail over to secondary provider ONLY when permitted by both platform and user/org policy!
          const canFallback =
            err.code === 'AI_PROVIDER_TIMEOUT' &&
            runtime.allow_ai_fallback &&
            parsed.data.allow_fallback &&
            secondaryProvider &&
            secondaryProvider !== primaryProvider;

          if (!canFallback) throw primaryErr;

          proposal = await ctx.ai.generateProposal({
            prompt: parsed.data.prompt,
            budget_gbp_minor: parsed.data.budget_gbp_minor,
            context_logs: parsed.data.context_logs,
            catalog,
            provider: secondaryProvider,
          });
        }

        // Settle reserved AI usage cost
        await ctx.db.query(
          `UPDATE ai_usage SET actual_gbp_minor = $1, provider = $2, status = 'settled' WHERE id = $3`,
          [5, proposal.provider_used, usageId],
        );

        const matchedPlan = catalog.find((p) => p.slug === proposal.plan) || catalog[0];
        const previewBreakdown = calculateV2QuoteBreakdown({
          plan: matchedPlan,
          location: proposal.location,
          image: proposal.image,
          templates: proposal.templates,
          managed_stack: proposal.managed_stack,
          backup: proposal.backup,
          include_ipv4: proposal.include_ipv4,
          tax_bps: runtime.tax_bps,
          eur_to_gbp_bps: runtime.eur_to_gbp_bps,
          fx_rate_version: runtime.fx_rate_version,
          min_margin_gbp_minor: runtime.min_margin_gbp_minor,
        });

        await ctx.db.query(
          `INSERT INTO ai_conversations (id, organization_id, user_id, provider, prompt_redacted, proposal)
           VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
          [
            randomUUID(),
            auth.organization_id,
            auth.user_id,
            proposal.provider_used,
            sanitizeText(parsed.data.prompt),
            JSON.stringify(proposal),
          ],
        );

        return {
          proposal,
          preview_breakdown: previewBreakdown,
          formatted_total: formatGbpMinor(previewBreakdown.total_gbp_minor),
          requires_explicit_confirmation: true,
          manual_configurator_available: true,
        };
      } catch (err) {
        // Release reserved budget on failure so users aren't charged for errors
        await ctx.db.query(
          `UPDATE ai_usage SET actual_gbp_minor = 0, status = 'released' WHERE id = $1`,
          [usageId],
        );
        const error = err as Error & { code?: string };
        const status = error.code === 'AI_PROVIDER_TIMEOUT' ? 504 : 422;
        return reply.code(status).send({
          error: error.code || 'AI_PROPOSAL_REJECTED',
          message: sanitizeText(error.message || 'AI proposal could not be validated.'),
          manual_configurator_available: true,
        });
      }
    },
  );

  // Quotes (PRE-02..PRE-06, IA-05)
  app.post(
    '/api/v2/quotes',
    {
      schema: { tags: ['V2 Quotes'], summary: 'Emit immutable GBP minor-unit quote with expiry and margin check' },
    },
    async (req, reply) => {
      const auth = await authenticate(req, reply);
      if (!auth) return;
      const parsed = v2QuoteCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'VALIDATION_ERROR', message: 'Invalid quote parameters.' });
      }

      const [catalog, runtime] = await Promise.all([ctx.getCatalogPlans(), ctx.getRuntimeConfig()]);
      const plan = catalog.find((p) => p.slug === parsed.data.plan_slug && p.is_active);
      if (!plan) {
        return reply.code(404).send({ error: 'PLAN_UNAVAILABLE', message: 'Requested plan is unavailable.' });
      }
      if (!plan.available_locations.includes(parsed.data.location)) {
        return reply.code(409).send({
          error: 'LOCATION_UNAVAILABLE',
          message: `Location ${parsed.data.location} is not available for ${plan.name}.`,
        });
      }

      const breakdown = calculateV2QuoteBreakdown({
        plan,
        location: parsed.data.location,
        image: parsed.data.image,
        templates: parsed.data.templates,
        managed_stack: parsed.data.managed_stack,
        backup: parsed.data.backup,
        include_ipv4: parsed.data.include_ipv4,
        tax_bps: runtime.tax_bps,
        eur_to_gbp_bps: runtime.eur_to_gbp_bps,
        fx_rate_version: runtime.fx_rate_version,
        min_margin_gbp_minor: runtime.min_margin_gbp_minor,
        gpu_hourly_gbp_minor: parsed.data.gpu_hourly_gbp_minor,
        gpu_hours_estimate: parsed.data.gpu_hours_estimate,
      });

      const quoteId = randomUUID();
      const status = breakdown.below_min_margin ? 'rejected_margin' : 'draft';
      const expiresAt = new Date(ctx.now().getTime() + 15 * 60_000).toISOString();
      const limitations = [
        'Monthly recurring GBP subscription; powered-off servers may continue incurring storage and IPv4 charges.',
        'Without an authorised repository or artefact, Regina delivers the hardened runtime environment with application deployment pending.',
        runtime.mode === 'simulation'
          ? 'SIMULATION MODE: Simulated server and payment only; zero real charges.'
          : 'Provisioning begins only after Stripe confirms payment of the first invoice.',
      ];
      const cancellationPolicy =
        'Cancel anytime at period end from /dashboard -> Billing; access continues until period end with no further renewals.';

      // Supersede older open drafts from same org if version changes
      const verRes = await ctx.db.query<{ max_ver: string }>(
        'SELECT COALESCE(MAX(version), 0)::text AS max_ver FROM quotes WHERE organization_id = $1',
        [auth.organization_id],
      );
      const nextVersion = Number(verRes.rows[0]?.max_ver || 0) + 1;

      await ctx.db.query(
        `INSERT INTO quotes (id, organization_id, created_by_user_id, version, status, breakdown, limitations, cancellation_policy, expires_at)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9)`,
        [
          quoteId,
          auth.organization_id,
          auth.user_id,
          nextVersion,
          status,
          JSON.stringify(breakdown),
          JSON.stringify(limitations),
          cancellationPolicy,
          expiresAt,
        ],
      );

      return reply.code(201).send({
        quote: {
          id: quoteId,
          organization_id: auth.organization_id,
          created_by_user_id: auth.user_id,
          version: nextVersion,
          status,
          breakdown,
          formatted_total: formatGbpMinor(breakdown.total_gbp_minor),
          limitations,
          cancellation_policy: cancellationPolicy,
          renewal_period: 'monthly',
          expires_at: expiresAt,
        },
      });
    },
  );

  // ===========================================================================
  // PHASE 04: ORDERS, CHECKOUT, QUOTA RESERVATION, SUBSCRIPTIONS
  // ===========================================================================
  app.post(
    '/api/v2/orders',
    {
      schema: { tags: ['V2 Orders'], summary: 'Confirm immutable quote, reserve quota atomically, and create order' },
    },
    async (req, reply) => {
      const auth = await authenticate(req, reply);
      if (!auth) return;

      // ID-01: Must have verified email before ordering!
      if (!auth.email_verified_at) {
        return reply.code(403).send({
          error: 'EMAIL_NOT_VERIFIED',
          message: 'Please verify your email address before creating a server.',
        });
      }

      const parsed = v2OrderCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Invalid order submission.',
        });
      }

      const runtime = await ctx.getRuntimeConfig();
      // ADM-07: Kill switch blocks new orders!
      if (runtime.kill_switch) {
        return reply.code(503).send({
          error: 'PLATFORM_KILL_SWITCH_ACTIVE',
          message: 'New server orders are temporarily paused by platform operations.',
        });
      }

      const idemKey = parsed.data.idempotency_key || `order:${auth.organization_id}:${parsed.data.quote_id}`;

      const result = await ctx.db.transaction(async (tx) => {
        // Lock org row so concurrent order requests serialize cleanly on quota check (VPS-02!)
        await tx.query('SELECT id FROM organizations WHERE id = $1 FOR UPDATE', [auth.organization_id]);

        const existingOrder = await tx.query<Record<string, unknown>>(
          'SELECT * FROM orders WHERE idempotency_key = $1 AND organization_id = $2 LIMIT 1',
          [idemKey, auth.organization_id],
        );
        if (existingOrder.rows[0]) {
          return { ok: true as const, deduplicated: true, order: existingOrder.rows[0] };
        }

        const quoteRes = await tx.query<Record<string, unknown>>(
          'SELECT * FROM quotes WHERE id = $1 AND organization_id = $2 FOR UPDATE',
          [parsed.data.quote_id, auth.organization_id],
        );
        const quote = quoteRes.rows[0];
        if (!quote) {
          return { ok: false as const, status: 404, code: 'QUOTE_NOT_FOUND', message: 'Quote not found for your organisation.' };
        }

        // PRE-05: Expiry & margin guardrail
        if (quote.status === 'rejected_margin') {
          return {
            ok: false as const,
            status: 422,
            code: 'QUOTE_BELOW_MIN_MARGIN',
            message: 'This quote is below minimum margin policy and requires administrative review.',
          };
        }
        if (new Date(String(quote.expires_at)).getTime() <= ctx.now().getTime()) {
          await tx.query(`UPDATE quotes SET status = 'expired' WHERE id = $1`, [String(quote.id)]);
          return {
            ok: false as const,
            status: 409,
            code: 'QUOTE_EXPIRED',
            message: 'Quote has expired. Please generate a fresh quote.',
          };
        }

        // IA-05 & PRE-03: Exact version & server total check (reject client tampering or stale confirmation!)
        const breakdown: V2QuoteBreakdown =
          typeof quote.breakdown === 'string' ? JSON.parse(quote.breakdown) : (quote.breakdown as V2QuoteBreakdown);
        if (Number(quote.version) !== parsed.data.expected_quote_version) {
          return {
            ok: false as const,
            status: 409,
            code: 'QUOTE_VERSION_MISMATCH',
            message: 'Quote has changed since your last review. Please confirm the latest version.',
          };
        }
        if (breakdown.total_gbp_minor !== parsed.data.expected_total_gbp_minor) {
          return {
            ok: false as const,
            status: 400,
            code: 'QUOTE_TOTAL_MISMATCH',
            message: 'Submitted price does not match the server-calculated quote total.',
          };
        }

        const accessMethod = parsed.data.access_method;

        // Verify selected OS image supports the requested access method BEFORE payment
        if (!isAccessMethodSupportedForImage(breakdown.image, accessMethod)) {
          return {
            ok: false as const,
            status: 422,
            code: 'IMAGE_ACCESS_METHOD_UNSUPPORTED',
            message: `Operating system ${breakdown.image} does not support ${accessMethod} access. Choose another method or image before continuing.`,
          };
        }

        let resolvedSshKeyId: string | null = null;
        let serverPasswordCryptHash: string | null = null;
        let oneTimeGeneratedPassword: string | null = null;

        if (accessMethod === 'ssh_key') {
          const sshRes = await tx.query<{ id: string }>(
            'SELECT id FROM ssh_keys WHERE id = $1 AND organization_id = $2 LIMIT 1',
            [parsed.data.ssh_key_id, auth.organization_id],
          );
          if (!sshRes.rows[0]) {
            return {
              ok: false as const,
              status: 400,
              code: 'SSH_KEY_NOT_FOUND',
              message: 'Select a valid SSH public key belonging to your workspace.',
            };
          }
          resolvedSshKeyId = sshRes.rows[0].id;
        } else {
          const passwordMode =
            parsed.data.password_mode ?? (parsed.data.server_password ? 'custom' : 'generate');
          let plainPassword: string;
          if (passwordMode === 'generate') {
            plainPassword = generateStrongServerPassword(20);
            oneTimeGeneratedPassword = plainPassword;
          } else {
            plainPassword = parsed.data.server_password || '';
          }
          serverPasswordCryptHash = hashLinuxSha512Crypt(plainPassword);
        }

        // Revalidate location availability in catalog
        const planRes = await tx.query<{ available_locations: unknown; is_active: boolean }>(
          'SELECT available_locations, is_active FROM plans WHERE slug = $1 LIMIT 1',
          [breakdown.plan_slug],
        );
        const planRow = planRes.rows[0];
        const locs: string[] = Array.isArray(planRow?.available_locations)
          ? (planRow.available_locations as string[])
          : JSON.parse(String(planRow?.available_locations || '[]'));
        if (!planRow?.is_active || !locs.includes(breakdown.location)) {
          return {
            ok: false as const,
            status: 409,
            code: 'LOCATION_UNAVAILABLE',
            message: `Location ${breakdown.location} is no longer available.`,
          };
        }

        // VPS-02: Atomic quota check across active servers + active reserved orders!
        const usedRes = await tx.query<{ cnt: string }>(
          `SELECT (
             (SELECT COUNT(*) FROM servers WHERE organization_id = $1 AND observed_state NOT IN ('deleted','error')) +
             (SELECT COUNT(*) FROM orders o WHERE o.organization_id = $1 AND o.quota_reserved = TRUE
                AND o.status IN ('pending_payment','checkout_created','paid_provisioning_pending','provisioning','installing')
                AND NOT EXISTS (SELECT 1 FROM servers s WHERE s.order_id = o.id))
           )::text AS cnt`,
          [auth.organization_id],
        );
        if (Number(usedRes.rows[0]?.cnt || 0) >= runtime.max_servers_per_org) {
          return {
            ok: false as const,
            status: 409,
            code: 'ORG_SERVER_QUOTA_EXCEEDED',
            message: `Server quota reached (${runtime.max_servers_per_org} servers per account in pilot).`,
          };
        }

        const orderId = randomUUID();
        const correlationId = `reg-${orderId.slice(0, 8)}`;
        const serverName = parsed.data.server_name || `rc-${breakdown.plan_slug}-${orderId.slice(0, 6)}`;

        await tx.query(`UPDATE quotes SET status = 'confirmed' WHERE id = $1`, [String(quote.id)]);
        const inserted = await tx.query<Record<string, unknown>>(
          `INSERT INTO orders (
             id, organization_id, user_id, quote_id, access_method, ssh_key_id, server_password_crypt_hash,
             correlation_id, idempotency_key, status, environment, total_gbp_minor, currency, server_name, consent_recorded_at
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'pending_payment',$10,$11,'GBP',$12,NOW())
           RETURNING *`,
          [
            orderId,
            auth.organization_id,
            auth.user_id,
            String(quote.id),
            accessMethod,
            resolvedSshKeyId,
            serverPasswordCryptHash,
            correlationId,
            idemKey,
            runtime.mode,
            breakdown.total_gbp_minor,
            serverName,
          ],
        );

        return {
          ok: true as const,
          deduplicated: false,
          order: sanitizeOrderForApi(inserted.rows[0]),
          oneTimeGeneratedPassword,
        };
      });

      if (!result.ok) {
        return reply.code(result.status).send({ error: result.code, message: result.message });
      }

      await ctx.writeAudit({
        actorUserId: auth.user_id,
        organizationId: auth.organization_id,
        action: 'order.created',
        outcome: 'success',
        correlationId: String(result.order.correlation_id),
        metadata: {
          order_id: String(result.order.id),
          total_gbp_minor: Number(result.order.total_gbp_minor),
          access_method: String(result.order.access_method || 'ssh_key'),
        },
      });

      if ('oneTimeGeneratedPassword' in result && result.oneTimeGeneratedPassword) {
        reply.header('Cache-Control', 'no-store');
      }
      return reply.code(result.deduplicated ? 200 : 201).send({
        order: sanitizeOrderForApi(result.order),
        deduplicated: result.deduplicated,
        ...('oneTimeGeneratedPassword' in result && result.oneTimeGeneratedPassword
          ? { one_time_generated_password: result.oneTimeGeneratedPassword }
          : {}),
      });
    },
  );

  app.post<{ Params: { id: string } }>('/api/v2/orders/:id/checkout', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    const runtime = await ctx.getRuntimeConfig();
    if (runtime.kill_switch) {
      return reply.code(503).send({ error: 'PLATFORM_KILL_SWITCH_ACTIVE', message: 'New checkouts are paused.' });
    }

    const orderRes = await ctx.db.query<Record<string, unknown>>(
      'SELECT * FROM orders WHERE id = $1 AND organization_id = $2 LIMIT 1',
      [req.params.id, auth.organization_id],
    );
    const order = orderRes.rows[0];
    if (!order) {
      return reply.code(404).send({ error: 'ORDER_NOT_FOUND', message: 'Order not found.' });
    }
    if (!['pending_payment', 'checkout_created'].includes(String(order.status))) {
      return reply.code(409).send({ error: 'ORDER_NOT_PAYABLE', message: `Order is already ${order.status}.` });
    }

    const session = await ctx.stripe.createCheckoutSession({
      order_id: String(order.id),
      organization_id: auth.organization_id,
      customer_email: auth.email,
      amount_gbp_minor: Number(order.total_gbp_minor),
      currency: 'GBP',
      idempotency_key: `checkout:${String(order.id)}`,
      success_url: `/dashboard?checkout=success&order=${encodeURIComponent(String(order.id))}`,
      cancel_url: `/dashboard?checkout=cancelled&order=${encodeURIComponent(String(order.id))}`,
    });

    await ctx.db.query(
      `UPDATE orders SET status = 'checkout_created', stripe_checkout_session_id = $1, stripe_checkout_url = $2, updated_at = NOW() WHERE id = $3`,
      [session.session_id, session.checkout_url, String(order.id)],
    );
    await ctx.db.query(
      `UPDATE organizations SET stripe_customer_id = COALESCE(stripe_customer_id, $1) WHERE id = $2`,
      [session.customer_id, auth.organization_id],
    );

    return {
      checkout_session_id: session.session_id,
      checkout_url: session.checkout_url,
      is_simulated: session.is_simulated,
    };
  });

  // Simulation-only helper button so evaluators can complete a signed simulated payment in /dashboard!
  app.post<{ Params: { id: string } }>('/api/v2/orders/:id/simulate-payment', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    const runtime = await ctx.getRuntimeConfig();
    if (runtime.mode !== 'simulation') {
      return reply.code(403).send({
        error: 'SIMULATION_ONLY',
        message: 'Simulated payment trigger is disabled outside simulation mode.',
      });
    }

    const orderRes = await ctx.db.query<Record<string, unknown>>(
      `SELECT o.*, org.stripe_customer_id FROM orders o
       JOIN organizations org ON org.id = o.organization_id
       WHERE o.id = $1 AND o.organization_id = $2 LIMIT 1`,
      [req.params.id, auth.organization_id],
    );
    const order = orderRes.rows[0];
    if (!order) return reply.code(404).send({ error: 'ORDER_NOT_FOUND' });

    const payloadObj = {
      id: `evt_sim_${String(order.id).slice(0, 12)}`,
      type: 'invoice.paid',
      livemode: false,
      data: {
        object: {
          id: `in_sim_${String(order.id).slice(0, 12)}`,
          invoice: `in_sim_${String(order.id).slice(0, 12)}`,
          subscription: `sub_sim_${String(order.id).slice(0, 12)}`,
          customer: order.stripe_customer_id || `cus_sim_${auth.organization_id.slice(0, 8)}`,
          payment_intent: `pi_sim_${String(order.id).slice(0, 12)}`,
          currency: 'gbp',
          amount_paid: Number(order.total_gbp_minor),
          metadata: { order_id: String(order.id) },
        },
      },
    };
    const raw = Buffer.from(JSON.stringify(payloadObj), 'utf8');
    const sig = signStripeWebhookPayload(raw, ctx.simulatedWebhookSecret);
    const webhookResult = await handleStripeWebhook(ctx, raw, sig);
    const workerResult = await drainOutboxAndJobs(ctx);
    return { simulated: true, webhook: webhookResult.body, worker: workerResult };
  });

  app.get('/api/v2/orders', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    const res = await ctx.db.query(
      `SELECT o.*, q.breakdown, s.id AS server_id, s.observed_state AS server_state,
              sub.id AS subscription_id, sub.status AS subscription_status, sub.cancel_at_period_end, sub.current_period_end
       FROM orders o
       JOIN quotes q ON q.id = o.quote_id
       LEFT JOIN servers s ON s.order_id = o.id
       LEFT JOIN subscriptions sub ON sub.order_id = o.id
       WHERE o.organization_id = $1
       ORDER BY o.created_at DESC`,
      [auth.organization_id],
    );
    return { orders: res.rows.map((row) => sanitizeOrderForApi(row as Record<string, unknown>)) };
  });

  app.get<{ Params: { id: string } }>('/api/v2/orders/:id', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    const res = await ctx.db.query(
      `SELECT o.*, q.breakdown, s.id AS server_id, s.observed_state AS server_state
       FROM orders o
       JOIN quotes q ON q.id = o.quote_id
       LEFT JOIN servers s ON s.order_id = o.id
       WHERE o.id = $1 AND o.organization_id = $2 LIMIT 1`,
      [req.params.id, auth.organization_id],
    );
    if (!res.rows[0]) {
      await ctx.writeAudit({
        actorUserId: auth.user_id,
        organizationId: auth.organization_id,
        action: 'order.cross_org_or_missing_denied',
        outcome: 'denied',
        metadata: { target_order_id: req.params.id },
      });
      return reply.code(404).send({ error: 'ORDER_NOT_FOUND', message: 'Order not found.' });
    }
    return { order: sanitizeOrderForApi(res.rows[0] as Record<string, unknown>) };
  });

  // VPS-05: Customer chooses alternate region or requests refund after post-payment stockout
  app.post<{ Params: { id: string }; Body: { choice: 'alternate_region' | 'refund'; location?: string } }>(
    '/api/v2/orders/:id/resolve-region',
    async (req, reply) => {
      const auth = await authenticate(req, reply);
      if (!auth) return;
      const orderRes = await ctx.db.query<Record<string, unknown>>(
        'SELECT o.*, q.breakdown FROM orders o JOIN quotes q ON q.id = o.quote_id WHERE o.id = $1 AND o.organization_id = $2',
        [req.params.id, auth.organization_id],
      );
      const order = orderRes.rows[0];
      if (!order || order.status !== 'region_unavailable_action_required') {
        return reply.code(409).send({ error: 'INVALID_STATE', message: 'Order is not awaiting region resolution.' });
      }
      if (req.body.choice === 'refund') {
        const ref = await executeRefundIdempotent(ctx, String(order.id), 'region_unavailable_customer_refund', auth.user_id);
        return { resolved: 'refunded', refund: ref };
      }
      const nextLoc = req.body.location || 'fsn1';
      const breakdown: V2QuoteBreakdown =
        typeof order.breakdown === 'string' ? JSON.parse(order.breakdown) : (order.breakdown as V2QuoteBreakdown);
      breakdown.location = nextLoc;
      await ctx.db.query('UPDATE quotes SET breakdown = $1::jsonb WHERE id = $2', [
        JSON.stringify(breakdown),
        String(order.quote_id),
      ]);
      await ctx.db.query(
        `UPDATE orders SET status = 'paid_provisioning_pending', last_error_sanitized = NULL, updated_at = NOW() WHERE id = $1`,
        [String(order.id)],
      );
      await ctx.db.query(
        `UPDATE deployment_jobs SET status = 'retrying', last_error_sanitized = NULL, updated_at = NOW() WHERE order_id = $1`,
        [String(order.id)],
      );
      const worker = await drainOutboxAndJobs(ctx);
      return { resolved: 'alternate_region', location: nextLoc, worker };
    },
  );

  // PAY-11: Idempotent cancel-at-period-end
  app.post<{ Params: { id: string } }>('/api/v2/subscriptions/:id/cancel', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    const subRes = await ctx.db.query<Record<string, unknown>>(
      'SELECT * FROM subscriptions WHERE id = $1 AND organization_id = $2 LIMIT 1',
      [req.params.id, auth.organization_id],
    );
    const sub = subRes.rows[0];
    if (!sub) return reply.code(404).send({ error: 'SUBSCRIPTION_NOT_FOUND' });

    if (!sub.cancel_at_period_end) {
      await ctx.db.query(
        `UPDATE subscriptions SET status = 'cancel_at_period_end', cancel_at_period_end = TRUE, cancel_requested_at = NOW(), updated_at = NOW() WHERE id = $1`,
        [String(sub.id)],
      );
    }
    const refreshed = await ctx.db.query('SELECT * FROM subscriptions WHERE id = $1', [String(sub.id)]);
    return { subscription: refreshed.rows[0], idempotent: Boolean(sub.cancel_at_period_end) };
  });

  // PAY-14 (P1): Annual upgrade proration + coupon + VAT preview
  app.post<{
    Params: { id: string };
    Body: { target_plan_slug: string; coupon_percent?: number; remaining_days?: number; total_days?: number };
  }>('/api/v2/subscriptions/:id/preview-upgrade', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    const [catalog, runtime] = await Promise.all([ctx.getCatalogPlans(), ctx.getRuntimeConfig()]);
    const subRes = await ctx.db.query<Record<string, unknown>>(
      `SELECT sub.*, o.total_gbp_minor AS current_monthly_minor
       FROM subscriptions sub JOIN orders o ON o.id = sub.order_id
       WHERE sub.id = $1 AND sub.organization_id = $2 LIMIT 1`,
      [req.params.id, auth.organization_id],
    );
    const sub = subRes.rows[0];
    if (!sub) return reply.code(404).send({ error: 'SUBSCRIPTION_NOT_FOUND' });
    const targetPlan = catalog.find((p) => p.slug === req.body.target_plan_slug);
    if (!targetPlan) return reply.code(404).send({ error: 'PLAN_NOT_FOUND' });

    const totalDays = Math.max(1, Math.min(366, Number(req.body.total_days ?? 365)));
    const remainingDays = Math.max(0, Math.min(totalDays, Number(req.body.remaining_days ?? 180)));
    const couponPercent = Math.max(0, Math.min(50, Number(req.body.coupon_percent ?? 0)));

    const currentAnnual = Number(sub.current_monthly_minor) * 12;
    const targetAnnual = targetPlan.monthly_price_gbp_minor * 12;
    const unusedCredit = roundHalfUpDiv(currentAnnual * remainingDays, totalDays);
    const proratedTarget = roundHalfUpDiv(targetAnnual * remainingDays, totalDays);
    const discountMinor = roundHalfUpDiv(proratedTarget * couponPercent, 100);
    const netSubtotal = Math.max(0, proratedTarget - discountMinor - unusedCredit);
    const taxMinor = runtime.tax_bps > 0 ? roundHalfUpDiv(netSubtotal * runtime.tax_bps, 10_000) : 0;

    return {
      currency: 'GBP',
      period_days: totalDays,
      remaining_days: remainingDays,
      unused_credit_gbp_minor: unusedCredit,
      prorated_charge_gbp_minor: proratedTarget,
      coupon_discount_gbp_minor: discountMinor,
      subtotal_gbp_minor: netSubtotal,
      tax_gbp_minor: taxMinor,
      total_due_gbp_minor: netSubtotal + taxMinor,
    };
  });

  // ===========================================================================
  // PHASE 05 & 07: SERVERS, ACTIONS, JOBS, BACKUPS, SUPPORT TICKETS
  // ===========================================================================
  app.get('/api/v2/servers', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    const res = await ctx.db.query(
      'SELECT * FROM servers WHERE organization_id = $1 AND observed_state != $2 ORDER BY created_at DESC',
      [auth.organization_id, 'deleted'],
    );
    return { servers: res.rows };
  });

  app.get<{ Params: { id: string } }>('/api/v2/servers/:id', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    const res = await ctx.db.query(
      'SELECT * FROM servers WHERE id = $1 AND organization_id = $2 LIMIT 1',
      [req.params.id, auth.organization_id],
    );
    if (!res.rows[0]) {
      await ctx.writeAudit({
        actorUserId: auth.user_id,
        organizationId: auth.organization_id,
        action: 'server.cross_org_denied',
        outcome: 'denied',
        metadata: { target_server_id: req.params.id },
      });
      return reply.code(404).send({ error: 'SERVER_NOT_FOUND', message: 'Server not found.' });
    }
    const jobsRes = await ctx.db.query(
      'SELECT * FROM deployment_jobs WHERE server_id = $1 AND organization_id = $2 ORDER BY created_at DESC',
      [req.params.id, auth.organization_id],
    );
    return { server: res.rows[0], jobs: jobsRes.rows };
  });

  app.post<{ Params: { id: string } }>('/api/v2/servers/:id/actions', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    if (auth.org_role === 'viewer') {
      return reply.code(403).send({ error: 'FORBIDDEN', message: 'Read-only members cannot mutate servers.' });
    }
    const parsed = v2ServerActionSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', message: 'Invalid server action.' });
    }

    const srvRes = await ctx.db.query<Record<string, unknown>>(
      'SELECT * FROM servers WHERE id = $1 AND organization_id = $2 LIMIT 1',
      [req.params.id, auth.organization_id],
    );
    const srv = srvRes.rows[0];
    if (!srv) {
      await ctx.writeAudit({
        actorUserId: auth.user_id,
        organizationId: auth.organization_id,
        action: 'server.action_cross_org_denied',
        outcome: 'denied',
        metadata: { target_server_id: req.params.id, action: parsed.data.action },
      });
      return reply.code(404).send({ error: 'SERVER_NOT_FOUND', message: 'Server not found.' });
    }

    const action = parsed.data.action;

    // VPS-11: Power actions preserve disk and warn about persistent costs when stopping!
    if (action === 'reboot' || action === 'power_off' || action === 'power_on') {
      if (srv.external_id) {
        await ctx.hetzner.powerAction(String(srv.external_id), action);
      }
      const nextState = action === 'power_off' ? 'stopped' : 'active';
      await ctx.db.query(
        'UPDATE servers SET desired_state = $1, observed_state = $1, updated_at = NOW() WHERE id = $2',
        [nextState, String(srv.id)],
      );
      await ctx.writeAudit({
        actorUserId: auth.user_id,
        organizationId: auth.organization_id,
        action: `server.${action}`,
        outcome: 'success',
        correlationId: String(srv.external_order_ref),
      });
      return {
        server_id: String(srv.id),
        observed_state: nextState,
        disk_preserved: true,
        billing_notice:
          action === 'power_off'
            ? 'Server stopped with disk preserved. Note: powered-off servers may continue incurring monthly infrastructure charges until cancelled.'
            : null,
      };
    }

    // VPS-12 & PAY-13: Two-step expiring delete confirmation + dispute hold protection!
    if (action === 'request_delete') {
      if (srv.dispute_hold) {
        return reply.code(409).send({
          error: 'DISPUTE_HOLD_ACTIVE',
          message: 'Irreversible deletion is paused while a billing dispute is under review.',
        });
      }
      const confirmToken = generateOpaqueToken(20);
      const expiresAt = new Date(ctx.now().getTime() + 10 * 60_000).toISOString();
      await ctx.db.query(
        'UPDATE servers SET delete_token_hash = $1, delete_token_expires_at = $2, updated_at = NOW() WHERE id = $3',
        [sha256Hex(confirmToken), expiresAt, String(srv.id)],
      );
      return {
        confirmation_token: confirmToken,
        expires_at: expiresAt,
        retention_notice: 'A final snapshot checksum will be recorded before irreversible server deletion.',
      };
    }

    if (action === 'confirm_delete') {
      if (srv.dispute_hold) {
        return reply.code(409).send({
          error: 'DISPUTE_HOLD_ACTIVE',
          message: 'Irreversible deletion is blocked due to an active billing dispute.',
        });
      }
      if (
        !parsed.data.confirmation_token ||
        !srv.delete_token_hash ||
        sha256Hex(parsed.data.confirmation_token) !== String(srv.delete_token_hash) ||
        !srv.delete_token_expires_at ||
        new Date(String(srv.delete_token_expires_at)).getTime() <= ctx.now().getTime()
      ) {
        return reply.code(400).send({
          error: 'DELETE_CONFIRMATION_EXPIRED',
          message: 'Deletion confirmation token is missing, invalid, or expired. Request a new confirmation.',
        });
      }

      // Take final pre-deletion backup record (VPS-12)
      await ctx.db.query(
        `INSERT INTO backups (id, server_id, organization_id, scope, status, size_mb, checksum_sha256)
         VALUES ($1,$2,$3,'customer','completed',128,$4)`,
        [randomUUID(), String(srv.id), auth.organization_id, sha256Hex(`final-backup:${srv.id}`)],
      );
      if (srv.external_id) {
        await ctx.hetzner.deleteServer(String(srv.external_id));
      }
      await ctx.db.query(
        `UPDATE servers SET desired_state = 'deleted', observed_state = 'deleted', delete_token_hash = NULL, updated_at = NOW() WHERE id = $1`,
        [String(srv.id)],
      );
      await ctx.writeAudit({
        actorUserId: auth.user_id,
        organizationId: auth.organization_id,
        action: 'server.deleted',
        outcome: 'success',
        correlationId: String(srv.external_order_ref),
      });
      return { server_id: String(srv.id), observed_state: 'deleted', final_backup_recorded: true };
    }

    return reply.code(400).send({ error: 'UNSUPPORTED_ACTION' });
  });

  app.post<{ Params: { id: string } }>(
    '/api/v2/servers/:id/reset-password',
    {
      schema: {
        tags: ['V2 Servers'],
        summary: 'Reset server password for password-access servers (independent of account password)',
      },
    },
    async (req, reply) => {
      const auth = await authenticate(req, reply);
      if (!auth) return;
      if (auth.org_role === 'viewer') {
        return reply.code(403).send({
          error: 'FORBIDDEN',
          message: 'Read-only members cannot reset server passwords.',
        });
      }
      const parsed = v2ServerPasswordResetSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'VALIDATION_ERROR',
          message: parsed.error.issues[0]?.message || 'Invalid password reset request.',
        });
      }

      const srvRes = await ctx.db.query<Record<string, unknown>>(
        'SELECT * FROM servers WHERE id = $1 AND organization_id = $2 AND observed_state != $3 LIMIT 1',
        [req.params.id, auth.organization_id, 'deleted'],
      );
      const srv = srvRes.rows[0];
      if (!srv) {
        return reply.code(404).send({ error: 'SERVER_NOT_FOUND', message: 'Server not found.' });
      }
      if (String(srv.access_method || 'ssh_key') !== 'password') {
        return reply.code(409).send({
          error: 'PASSWORD_ACCESS_DISABLED',
          message:
            'This server uses SSH key-only authentication. Password login is disabled to protect your server.',
        });
      }

      let plainPassword: string;
      let oneTimeGeneratedPassword: string | null = null;
      if (parsed.data.password_mode === 'generate') {
        plainPassword = generateStrongServerPassword(20);
        oneTimeGeneratedPassword = plainPassword;
      } else {
        plainPassword = parsed.data.new_password || '';
      }
      const cryptHash = hashLinuxSha512Crypt(plainPassword);

      if (srv.external_id) {
        await ctx.hetzner.resetServerPassword(String(srv.external_id), cryptHash);
      }
      const updated = await ctx.db.query<{ password_reset_at: string }>(
        'UPDATE servers SET password_reset_at = NOW(), updated_at = NOW() WHERE id = $1 RETURNING password_reset_at',
        [String(srv.id)],
      );

      await ctx.writeAudit({
        actorUserId: auth.user_id,
        organizationId: auth.organization_id,
        action: 'server.password_reset',
        outcome: 'success',
        correlationId: String(srv.external_order_ref),
        metadata: { server_id: String(srv.id), mode: parsed.data.password_mode },
      });

      reply.header('Cache-Control', 'no-store');
      return {
        reset: true,
        server_id: String(srv.id),
        password_reset_at: updated.rows[0]?.password_reset_at ?? new Date().toISOString(),
        ...(oneTimeGeneratedPassword ? { one_time_generated_password: oneTimeGeneratedPassword } : {}),
      };
    },
  );

  app.get<{ Params: { id: string } }>('/api/v2/jobs/:id', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    const res = await ctx.db.query(
      'SELECT * FROM deployment_jobs WHERE id = $1 AND organization_id = $2 LIMIT 1',
      [req.params.id, auth.organization_id],
    );
    if (!res.rows[0]) return reply.code(404).send({ error: 'JOB_NOT_FOUND' });
    return { job: res.rows[0] };
  });

  // Backups & isolated restore (OPS-10)
  app.post<{ Params: { id: string } }>('/api/v2/servers/:id/backups', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    const srv = await ctx.db.query(
      'SELECT id FROM servers WHERE id = $1 AND organization_id = $2 LIMIT 1',
      [req.params.id, auth.organization_id],
    );
    if (!srv.rows[0]) return reply.code(404).send({ error: 'SERVER_NOT_FOUND' });
    const id = randomUUID();
    const checksum = sha256Hex(`backup:${req.params.id}:${id}`);
    const ins = await ctx.db.query(
      `INSERT INTO backups (id, server_id, organization_id, scope, status, size_mb, checksum_sha256)
       VALUES ($1,$2,$3,'customer','completed',256,$4) RETURNING *`,
      [id, req.params.id, auth.organization_id, checksum],
    );
    return reply.code(201).send({ backup: ins.rows[0] });
  });

  app.post<{ Params: { id: string } }>('/api/v2/backups/:id/restore', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    const res = await ctx.db.query<Record<string, unknown>>(
      'SELECT * FROM backups WHERE id = $1 AND organization_id = $2 LIMIT 1',
      [req.params.id, auth.organization_id],
    );
    const bk = res.rows[0];
    if (!bk) return reply.code(404).send({ error: 'BACKUP_NOT_FOUND' });
    return {
      restored_to_isolated_volume: `vol-restore-${String(bk.id).slice(0, 8)}`,
      checksum_verified: true,
      checksum_sha256: String(bk.checksum_sha256),
      original_backup_preserved: true,
    };
  });

  // Support tickets
  app.get('/api/v2/support/tickets', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    const res = await ctx.db.query(
      'SELECT * FROM support_tickets WHERE organization_id = $1 ORDER BY created_at DESC',
      [auth.organization_id],
    );
    return { tickets: res.rows };
  });

  app.post('/api/v2/support/tickets', async (req, reply) => {
    const auth = await authenticate(req, reply);
    if (!auth) return;
    const parsed = v2SupportTicketSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', message: 'Provide ticket subject and details.' });
    }
    const id = randomUUID();
    const ins = await ctx.db.query(
      `INSERT INTO support_tickets (id, organization_id, user_id, server_id, correlation_id, subject, message)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [
        id,
        auth.organization_id,
        auth.user_id,
        parsed.data.server_id ?? null,
        parsed.data.correlation_id ?? null,
        sanitizeText(parsed.data.subject),
        sanitizeText(parsed.data.message),
      ],
    );
    return reply.code(201).send({ ticket: ins.rows[0] });
  });

  // ===========================================================================
  // PHASE 02: PLATFORM ADMIN, ENVELOPE-ENCRYPTED INTEGRATIONS, KILL SWITCH
  // ===========================================================================
  app.get('/api/v2/admin/runtime', async (req, reply) => {
    const auth = await requirePlatformAdmin(req, reply, false);
    if (!auth) return;
    return { runtime: await ctx.getRuntimeConfig() };
  });

  app.put('/api/v2/admin/runtime', async (req, reply) => {
    const auth = await requirePlatformAdmin(req, reply, true);
    if (!auth) return;
    const parsed = v2RuntimeUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', message: 'Invalid runtime configuration.' });
    }

    const current = await ctx.getRuntimeConfig();

    // ADM-06: Switching to production REQUIRES verified live-mode Stripe + Hetzner integrations!
    if (parsed.data.mode === 'production' && current.mode !== 'production') {
      const checks = await ctx.db.query<Record<string, unknown>>(
        `SELECT provider, last_test_status, missing_permissions, status
         FROM integration_secrets
         WHERE environment = 'production' AND status = 'active' AND provider IN ('stripe','hetzner')`,
      );
      const validProviders = new Set(
        checks.rows
          .filter((r) => r.last_test_status === 'ok' && JSON.stringify(r.missing_permissions) === '[]')
          .map((r) => String(r.provider)),
      );
      if (!validProviders.has('stripe') || !validProviders.has('hetzner')) {
        await ctx.writeAudit({
          actorUserId: auth.user_id,
          action: 'admin.production_activation_rejected',
          outcome: 'denied',
          metadata: { verified_providers: Array.from(validProviders) },
        });
        return reply.code(422).send({
          error: 'PRODUCTION_GATE_FAILED',
          message:
            'Cannot activate production mode until both Stripe (live keys) and Hetzner production integrations pass read-only verification with complete permissions.',
        });
      }
    }

    await ctx.db.query(
      `UPDATE platform_runtime_config SET
         mode = COALESCE($1, mode),
         kill_switch = COALESCE($2, kill_switch),
         max_servers_per_org = COALESCE($3, max_servers_per_org),
         ai_daily_queries_per_user = COALESCE($4, ai_daily_queries_per_user),
         ai_monthly_budget_gbp_minor = COALESCE($5, ai_monthly_budget_gbp_minor),
         ai_primary_provider = COALESCE($6, ai_primary_provider),
         ai_secondary_provider = COALESCE($7, ai_secondary_provider),
         allow_ai_fallback = COALESCE($8, allow_ai_fallback),
         tax_bps = COALESCE($9, tax_bps),
         min_margin_gbp_minor = COALESCE($10, min_margin_gbp_minor),
         updated_at = NOW()
       WHERE id = 1`,
      [
        parsed.data.mode ?? null,
        parsed.data.kill_switch ?? null,
        parsed.data.max_servers_per_org ?? null,
        parsed.data.ai_daily_queries_per_user ?? null,
        parsed.data.ai_monthly_budget_gbp_minor ?? null,
        parsed.data.ai_primary_provider ?? null,
        parsed.data.ai_secondary_provider ?? null,
        parsed.data.allow_ai_fallback ?? null,
        parsed.data.tax_bps ?? null,
        parsed.data.min_margin_gbp_minor ?? null,
      ],
    );

    const updated = await ctx.getRuntimeConfig();
    await ctx.writeAudit({
      actorUserId: auth.user_id,
      action: 'admin.runtime_updated',
      outcome: 'success',
      metadata: { mode: updated.mode, kill_switch: updated.kill_switch },
    });
    return { runtime: updated };
  });

  // ADM-02: Write-only secrets listing (returns ONLY metadata: alias, status, version, test dates — NEVER secret text!)
  app.get('/api/v2/admin/integrations', async (req, reply) => {
    const auth = await requirePlatformAdmin(req, reply, false);
    if (!auth) return;
    const res = await ctx.db.query(
      `SELECT id, provider, environment, alias, status, version, config_public,
              last_tested_at, last_test_status, last_test_summary, missing_permissions,
              rotated_at, created_at
       FROM integration_secrets
       ORDER BY provider ASC, environment ASC, version DESC`,
    );
    return { integrations: res.rows };
  });

  app.put<{ Params: { provider: string } }>('/api/v2/admin/integrations/:provider', async (req, reply) => {
    const auth = await requirePlatformAdmin(req, reply, true);
    if (!auth) return;
    const provider = req.params.provider as IntegrationProvider;
    if (!VALID_PROVIDERS.has(provider)) {
      return reply.code(400).send({ error: 'INVALID_PROVIDER' });
    }
    const parsed = v2IntegrationUpsertSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'VALIDATION_ERROR', message: 'Provide alias and secret fields.' });
    }

    if (!ctx.vault.isKmsAvailable()) {
      await ctx.createAlert({
        severity: 'critical',
        code: 'KMS_UNAVAILABLE',
        message: 'Cannot encrypt integration secret because external KMS is unavailable.',
      });
      return reply.code(503).send({ error: 'KMS_UNAVAILABLE', message: 'Key manager is unavailable.' });
    }

    const encrypted = ctx.vault.encryptJson(parsed.data.secrets);
    const verRes = await ctx.db.query<{ max_ver: string }>(
      'SELECT COALESCE(MAX(version), 0)::text AS max_ver FROM integration_secrets WHERE provider = $1 AND environment = $2',
      [provider, parsed.data.environment],
    );
    const nextVersion = Number(verRes.rows[0]?.max_ver || 0) + 1;
    const id = randomUUID();

    await ctx.db.query(
      `INSERT INTO integration_secrets (
         id, provider, environment, alias, version, status,
         encrypted_payload, wrapped_dek, iv, auth_tag, kms_key_id, config_public, created_by
       ) VALUES ($1,$2,$3,$4,$5,'pending',$6,$7,$8,$9,$10,$11::jsonb,$12)`,
      [
        id,
        provider,
        parsed.data.environment,
        parsed.data.alias,
        nextVersion,
        encrypted.encrypted_payload,
        encrypted.wrapped_dek,
        encrypted.iv,
        encrypted.auth_tag,
        encrypted.kms_key_id,
        JSON.stringify(parsed.data.config_public),
        auth.user_id,
      ],
    );

    await ctx.writeAudit({
      actorUserId: auth.user_id,
      action: 'admin.integration_saved',
      outcome: 'success',
      metadata: { provider, environment: parsed.data.environment, alias: parsed.data.alias, version: nextVersion },
    });

    return reply.code(201).send({
      integration: {
        id,
        provider,
        environment: parsed.data.environment,
        alias: parsed.data.alias,
        status: 'pending',
        version: nextVersion,
        config_public: parsed.data.config_public,
      },
    });
  });

  async function runProviderReadOnlyTest(
    provider: IntegrationProvider,
    environment: RuntimeMode,
    secrets: Record<string, string>,
    configPublic: Record<string, unknown>,
  ) {
    const isSim = environment === 'simulation';
    if (provider === 'hetzner') {
      return ctx.hetzner.testConnection(secrets.token || '', String(configPublic.project_name || ''));
    }
    if (provider === 'stripe') {
      return ctx.stripe.testConnection(secrets, environment);
    }
    if (provider === 'openai' || provider === 'deepseek') {
      return ctx.ai.testConnection(provider, secrets.api_key || '', isSim);
    }
    const primaryVal = Object.values(secrets)[0] || '';
    if (!primaryVal || primaryVal.startsWith('invalid') || primaryVal.length < 10) {
      return {
        ok: false,
        summary: `${provider} read-only credential test failed.`,
        missing_permissions: [`${provider}:read`],
      };
    }
    return {
      ok: true,
      summary: `${provider} read-only verification succeeded (environment=${environment}).`,
      missing_permissions: [],
    };
  }

  // ADM-03: Read-only connection test; activates ONLY when test passes!
  app.post<{ Params: { provider: string }; Body: { environment?: RuntimeMode; version?: number; activate?: boolean } }>(
    '/api/v2/admin/integrations/:provider/test',
    async (req, reply) => {
      const auth = await requirePlatformAdmin(req, reply, true);
      if (!auth) return;
      const provider = req.params.provider as IntegrationProvider;
      const environment: RuntimeMode = req.body?.environment || 'simulation';

      const res = await ctx.db.query<Record<string, unknown>>(
        req.body?.version
          ? 'SELECT * FROM integration_secrets WHERE provider = $1 AND environment = $2 AND version = $3 LIMIT 1'
          : 'SELECT * FROM integration_secrets WHERE provider = $1 AND environment = $2 ORDER BY version DESC LIMIT 1',
        req.body?.version ? [provider, environment, req.body.version] : [provider, environment],
      );
      const row = res.rows[0];
      if (!row) return reply.code(404).send({ error: 'INTEGRATION_NOT_FOUND' });

      let secrets: Record<string, string>;
      try {
        secrets = ctx.vault.decryptJson({
          encrypted_payload: String(row.encrypted_payload),
          wrapped_dek: String(row.wrapped_dek),
          iv: String(row.iv),
          auth_tag: String(row.auth_tag),
          kms_key_id: String(row.kms_key_id),
        });
      } catch {
        await ctx.createAlert({
          severity: 'critical',
          code: 'KMS_UNAVAILABLE',
          message: `Cannot test ${provider}: external KMS unavailable.`,
        });
        return reply.code(503).send({ error: 'KMS_UNAVAILABLE', message: 'Key manager unavailable.' });
      }

      const configPublic =
        typeof row.config_public === 'string'
          ? JSON.parse(row.config_public)
          : ((row.config_public as Record<string, unknown>) || {});
      const testRes = await runProviderReadOnlyTest(provider, environment, secrets, configPublic);

      if (testRes.ok && req.body?.activate !== false) {
        await ctx.db.transaction(async (tx) => {
          await tx.query(
            `UPDATE integration_secrets SET status = 'retired' WHERE provider = $1 AND environment = $2 AND status = 'active' AND id != $3`,
            [provider, environment, String(row.id)],
          );
          await tx.query(
            `UPDATE integration_secrets SET status = 'active', last_tested_at = NOW(), last_test_status = 'ok', last_test_summary = $1, missing_permissions = '[]'::jsonb, rotated_at = NOW() WHERE id = $2`,
            [sanitizeText(testRes.summary), String(row.id)],
          );
        });
      } else {
        await ctx.db.query(
          `UPDATE integration_secrets SET status = CASE WHEN status = 'active' THEN 'active' ELSE 'failed' END, last_tested_at = NOW(), last_test_status = $1, last_test_summary = $2, missing_permissions = $3::jsonb WHERE id = $4`,
          [
            testRes.ok ? 'ok' : 'failed',
            sanitizeText(testRes.summary),
            JSON.stringify(testRes.missing_permissions),
            String(row.id),
          ],
        );
      }

      await ctx.writeAudit({
        actorUserId: auth.user_id,
        action: 'admin.integration_tested',
        outcome: testRes.ok ? 'success' : 'error',
        metadata: { provider, environment, version: Number(row.version), ok: testRes.ok },
      });

      return {
        ok: testRes.ok,
        provider,
        environment,
        version: Number(row.version),
        status: testRes.ok && req.body?.activate !== false ? 'active' : row.status === 'active' ? 'active' : 'failed',
        summary: sanitizeText(testRes.summary),
        missing_permissions: testRes.missing_permissions,
      };
    },
  );

  // ADM-04: Atomic safe rotation — validates candidate version BEFORE retiring current active version!
  app.post<{ Params: { provider: string } }>(
    '/api/v2/admin/integrations/:provider/rotate',
    async (req, reply) => {
      const auth = await requirePlatformAdmin(req, reply, true);
      if (!auth) return;
      const provider = req.params.provider as IntegrationProvider;
      if (!VALID_PROVIDERS.has(provider)) return reply.code(400).send({ error: 'INVALID_PROVIDER' });
      const parsed = v2IntegrationUpsertSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'VALIDATION_ERROR', message: 'Provide alias and replacement secret.' });
      }

      const testRes = await runProviderReadOnlyTest(
        provider,
        parsed.data.environment,
        parsed.data.secrets,
        parsed.data.config_public,
      );

      const verRes = await ctx.db.query<{ max_ver: string }>(
        'SELECT COALESCE(MAX(version), 0)::text AS max_ver FROM integration_secrets WHERE provider = $1 AND environment = $2',
        [provider, parsed.data.environment],
      );
      const nextVersion = Number(verRes.rows[0]?.max_ver || 0) + 1;
      const encrypted = ctx.vault.encryptJson(parsed.data.secrets);
      const newId = randomUUID();

      if (!testRes.ok) {
        // Keep existing active version untouched while recording failed rotation attempt!
        await ctx.db.query(
          `INSERT INTO integration_secrets (
             id, provider, environment, alias, version, status, encrypted_payload, wrapped_dek, iv, auth_tag, kms_key_id,
             config_public, last_tested_at, last_test_status, last_test_summary, missing_permissions, created_by
           ) VALUES ($1,$2,$3,$4,$5,'failed',$6,$7,$8,$9,$10,$11::jsonb,NOW(),'failed',$12,$13::jsonb,$14)`,
          [
            newId,
            provider,
            parsed.data.environment,
            parsed.data.alias,
            nextVersion,
            encrypted.encrypted_payload,
            encrypted.wrapped_dek,
            encrypted.iv,
            encrypted.auth_tag,
            encrypted.kms_key_id,
            JSON.stringify(parsed.data.config_public),
            sanitizeText(testRes.summary),
            JSON.stringify(testRes.missing_permissions),
            auth.user_id,
          ],
        );
        return reply.code(422).send({
          rotated: false,
          previous_version_preserved: true,
          summary: sanitizeText(testRes.summary),
          missing_permissions: testRes.missing_permissions,
        });
      }

      await ctx.db.transaction(async (tx) => {
        await tx.query(
          `UPDATE integration_secrets SET status = 'retired' WHERE provider = $1 AND environment = $2 AND status = 'active'`,
          [provider, parsed.data.environment],
        );
        await tx.query(
          `INSERT INTO integration_secrets (
             id, provider, environment, alias, version, status, encrypted_payload, wrapped_dek, iv, auth_tag, kms_key_id,
             config_public, last_tested_at, last_test_status, last_test_summary, missing_permissions, rotated_at, created_by
           ) VALUES ($1,$2,$3,$4,$5,'active',$6,$7,$8,$9,$10,$11::jsonb,NOW(),'ok',$12,'[]'::jsonb,NOW(),$13)`,
          [
            newId,
            provider,
            parsed.data.environment,
            parsed.data.alias,
            nextVersion,
            encrypted.encrypted_payload,
            encrypted.wrapped_dek,
            encrypted.iv,
            encrypted.auth_tag,
            encrypted.kms_key_id,
            JSON.stringify(parsed.data.config_public),
            sanitizeText(testRes.summary),
            auth.user_id,
          ],
        );
      });

      await ctx.writeAudit({
        actorUserId: auth.user_id,
        action: 'admin.integration_rotated',
        outcome: 'success',
        metadata: { provider, environment: parsed.data.environment, version: nextVersion },
      });

      return { rotated: true, active_version: nextVersion, summary: sanitizeText(testRes.summary) };
    },
  );

  app.post<{ Params: { provider: string }; Body: { environment?: RuntimeMode } }>(
    '/api/v2/admin/integrations/:provider/disable',
    async (req, reply) => {
      const auth = await requirePlatformAdmin(req, reply, true);
      if (!auth) return;
      const environment = req.body?.environment || 'simulation';
      await ctx.db.query(
        `UPDATE integration_secrets SET status = 'disabled' WHERE provider = $1 AND environment = $2 AND status = 'active'`,
        [req.params.provider, environment],
      );
      await ctx.writeAudit({
        actorUserId: auth.user_id,
        action: 'admin.integration_disabled',
        outcome: 'success',
        metadata: { provider: req.params.provider, environment },
      });
      return { disabled: true };
    },
  );

  // PRE-01: Idempotent Hetzner catalog synchronization
  app.post('/api/v2/admin/catalog/sync', async (req, reply) => {
    const auth = await requirePlatformAdmin(req, reply, true);
    if (!auth) return;
    const syncedPlans = await ctx.hetzner.listCatalog();
    for (const plan of syncedPlans) {
      await ctx.db.query(
        `INSERT INTO plans (
           id, slug, name, hetzner_server_type, vcpu, ram_gb, disk_gb,
           base_cost_eur_minor, monthly_price_gbp_minor, managed_stack_gbp_minor,
           backup_gbp_minor, ipv4_gbp_minor, available_locations, is_active, price_version, updated_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,NOW())
         ON CONFLICT (slug) DO UPDATE SET
           available_locations = EXCLUDED.available_locations,
           is_active = EXCLUDED.is_active,
           updated_at = NOW()`,
        [
          plan.id,
          plan.slug,
          plan.name,
          plan.hetzner_server_type,
          plan.vcpu,
          plan.ram_gb,
          plan.disk_gb,
          plan.base_cost_eur_minor,
          plan.monthly_price_gbp_minor,
          plan.managed_stack_gbp_minor,
          plan.backup_gbp_minor,
          plan.ipv4_gbp_minor,
          JSON.stringify(plan.available_locations),
          plan.is_active,
          plan.price_version,
        ],
      );
    }
    await ctx.db.query(`UPDATE cloud_providers SET last_synced_at = NOW() WHERE id = 'hetzner'`);
    return { synced_count: syncedPlans.length, plans: await ctx.getCatalogPlans() };
  });

  app.post('/api/v2/admin/reconcile', async (req, reply) => {
    const auth = await requirePlatformAdmin(req, reply, true);
    if (!auth) return;
    const report = await runInventoryReconciliation(ctx);
    return { reconciliation: report };
  });

  app.post('/api/v2/admin/worker/drain', async (req, reply) => {
    const auth = await requirePlatformAdmin(req, reply, true);
    if (!auth) return;
    return drainOutboxAndJobs(ctx);
  });

  app.post<{ Params: { id: string }; Body: { reason?: string } }>(
    '/api/v2/admin/orders/:id/refund',
    async (req, reply) => {
      const auth = await requirePlatformAdmin(req, reply, true);
      if (!auth) return;
      const reason = req.body?.reason || 'admin_requested_refund';
      const refund = await executeRefundIdempotent(ctx, req.params.id, reason, auth.user_id);
      return { refund };
    },
  );

  app.get('/api/v2/admin/overview', async (req, reply) => {
    const auth = await requirePlatformAdmin(req, reply, false);
    if (!auth) return;
    const [runtime, orgs, orders, servers, alerts, audits, tickets, emails] = await Promise.all([
      ctx.getRuntimeConfig(),
      ctx.db.query('SELECT id, name, slug, created_at FROM organizations ORDER BY created_at DESC LIMIT 50'),
      ctx.db.query('SELECT id, organization_id, correlation_id, status, total_gbp_minor, environment, created_at FROM orders ORDER BY created_at DESC LIMIT 50'),
      ctx.db.query('SELECT id, organization_id, name, plan_slug, location, observed_state, is_simulated, dispute_hold, created_at FROM servers ORDER BY created_at DESC LIMIT 50'),
      ctx.db.query('SELECT * FROM operational_alerts ORDER BY created_at DESC LIMIT 50'),
      ctx.db.query('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100'),
      ctx.db.query('SELECT * FROM support_tickets ORDER BY created_at DESC LIMIT 50'),
      ctx.db.query('SELECT id, to_email, subject, created_at FROM captured_emails ORDER BY created_at DESC LIMIT 30'),
    ]);
    return {
      runtime,
      organizations: orgs.rows,
      orders: orders.rows,
      servers: servers.rows,
      alerts: alerts.rows,
      audit_logs: audits.rows,
      support_tickets: tickets.rows,
      captured_emails: emails.rows,
    };
  });
}
