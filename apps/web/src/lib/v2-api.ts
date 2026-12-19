import type {
  IntegrationProvider,
  RuntimeMode,
  ServerAccessMethod,
  ServerImageSpec,
  V2AiProposal,
  V2CatalogPlan,
  V2IntegrationSummary,
  V2PlatformRuntimeConfig,
  V2Quote,
  V2QuoteBreakdown,
  V2SshKey,
} from '@regina/types';
import { ApiError } from './api';

const V2_BASE = '/api/v2';
const SESSION_KEY = 'regina_v2_session_token';

export function getV2SessionToken(): string | null {
  try {
    return sessionStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export function setV2SessionToken(token: string | null): void {
  try {
    if (token) sessionStorage.setItem(SESSION_KEY, token);
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

async function v2Request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getV2SessionToken();
  const hasBody = init?.body !== undefined;
  const res = await fetch(`${V2_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers: {
      ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, data.error || 'V2_ERROR', data.message || 'Request failed.');
  }
  return data as T;
}

export const v2Api = {
  getMe: () =>
    v2Request<{
      user: {
        id: string;
        email: string;
        name: string | null;
        email_verified_at: string | null;
        platform_role: string;
        mfa_enabled: boolean;
        mfa_verified: boolean;
      };
      organization: { id: string; name: string; slug: string; role: string };
      runtime_mode: RuntimeMode;
      kill_switch: boolean;
    }>('/auth/me'),

  register: (payload: {
    email: string;
    password: string;
    accept_terms: true;
    privacy_notice_version?: string;
    marketing_consent?: boolean;
    name?: string;
    organization_name?: string;
  }) =>
    v2Request<{
      session_token: string;
      verification_required: boolean;
      simulated_verification_token?: string;
    }>('/auth/register', { method: 'POST', body: JSON.stringify(payload) }),

  updateProfile: (payload: { name?: string; organization_name?: string }) =>
    v2Request<{
      user: { id: string; email: string; name: string | null };
      organization: { id: string; name: string; slug: string; role: string };
    }>('/auth/profile', { method: 'PATCH', body: JSON.stringify(payload) }),

  login: (payload: { email: string; password: string; totp_code?: string }) =>
    v2Request<{ session_token: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () => v2Request<{ logged_out: boolean }>('/auth/logout', { method: 'POST' }),

  verifyEmail: (token: string) =>
    v2Request<{ verified: boolean }>('/auth/verify', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),

  resendVerification: () =>
    v2Request<{ sent: boolean; simulated_verification_token?: string }>('/auth/verify/resend', {
      method: 'POST',
    }),

  requestRecovery: (email: string) =>
    v2Request<{ accepted: boolean }>('/auth/recover', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  confirmRecovery: (token: string, new_password: string) =>
    v2Request<{ reset: boolean }>('/auth/recover/confirm', {
      method: 'POST',
      body: JSON.stringify({ token, new_password }),
    }),

  setup2fa: () =>
    v2Request<{ secret: string; otpauth_uri: string }>('/auth/2fa/setup', { method: 'POST' }),

  verify2fa: (code: string) =>
    v2Request<{ mfa_enabled: boolean; mfa_verified: boolean }>('/auth/2fa/verify', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),

  getCatalog: () =>
    v2Request<{
      mode: RuntimeMode;
      is_simulation: boolean;
      kill_switch: boolean;
      currency: 'GBP';
      plans: V2CatalogPlan[];
      templates: {
        slug: string;
        name: string;
        version: string;
        category: string;
        pilot_enabled: boolean;
        description: string;
      }[];
      images?: ServerImageSpec[];
    }>('/catalog'),

  listSshKeys: () => v2Request<{ ssh_keys: V2SshKey[] }>('/ssh-keys'),
  createSshKey: (name: string, public_key: string) =>
    v2Request<{ ssh_key: V2SshKey }>('/ssh-keys', {
      method: 'POST',
      body: JSON.stringify({ name, public_key }),
    }),
  deleteSshKey: (id: string) => v2Request<{ deleted: boolean }>(`/ssh-keys/${id}`, { method: 'DELETE' }),

  proposeWithAi: (payload: {
    prompt: string;
    budget_gbp_minor?: number;
    preferred_provider?: 'auto' | 'openai' | 'deepseek' | 'simulated';
    allow_fallback?: boolean;
    context_logs?: string;
  }) =>
    v2Request<{
      proposal: V2AiProposal;
      preview_breakdown: V2QuoteBreakdown;
      formatted_total: string;
      requires_explicit_confirmation: boolean;
    }>('/assistant/proposals', { method: 'POST', body: JSON.stringify(payload) }),

  createQuote: (payload: {
    plan_slug: string;
    location: string;
    image: string;
    templates: string[];
    managed_stack: boolean;
    backup: boolean;
    include_ipv4: boolean;
  }) => v2Request<{ quote: V2Quote & { formatted_total: string } }>('/quotes', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),

  createOrder: (payload: {
    quote_id: string;
    access_method: ServerAccessMethod;
    ssh_key_id?: string | null;
    password_mode?: 'generate' | 'custom';
    server_password?: string;
    expected_total_gbp_minor: number;
    expected_quote_version: number;
    accept_terms: true;
    server_name?: string;
  }) =>
    v2Request<{
      order: Record<string, unknown>;
      deduplicated?: boolean;
      one_time_generated_password?: string;
    }>('/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createCheckout: (orderId: string) =>
    v2Request<{ checkout_session_id: string; checkout_url: string; is_simulated: boolean }>(
      `/orders/${orderId}/checkout`,
      { method: 'POST' },
    ),

  simulatePayment: (orderId: string) =>
    v2Request<{ simulated: boolean }>(`/orders/${orderId}/simulate-payment`, { method: 'POST' }),

  listOrders: () => v2Request<{ orders: Record<string, unknown>[] }>('/orders'),
  listServers: () => v2Request<{ servers: Record<string, unknown>[] }>('/servers'),
  serverAction: (
    serverId: string,
    payload: { action: string; confirmation_token?: string },
  ) =>
    v2Request<Record<string, unknown>>(`/servers/${serverId}/actions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  resetServerPassword: (
    serverId: string,
    payload: { password_mode: 'generate' | 'custom'; new_password?: string },
  ) =>
    v2Request<{
      reset: boolean;
      server_id: string;
      password_reset_at: string;
      one_time_generated_password?: string;
    }>(`/servers/${serverId}/reset-password`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createBackup: (serverId: string) =>
    v2Request<{ backup: Record<string, unknown> }>(`/servers/${serverId}/backups`, { method: 'POST' }),

  cancelSubscription: (subId: string) =>
    v2Request<{ subscription: Record<string, unknown> }>(`/subscriptions/${subId}/cancel`, {
      method: 'POST',
    }),

  listMembers: () => v2Request<{ members: Record<string, unknown>[] }>('/org/members'),
  listTickets: () => v2Request<{ tickets: Record<string, unknown>[] }>('/support/tickets'),
  createTicket: (payload: { subject: string; message: string; correlation_id?: string }) =>
    v2Request<{ ticket: Record<string, unknown> }>('/support/tickets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Admin endpoints
  adminGetRuntime: () => v2Request<{ runtime: V2PlatformRuntimeConfig }>('/admin/runtime'),
  adminUpdateRuntime: (payload: Partial<V2PlatformRuntimeConfig>) =>
    v2Request<{ runtime: V2PlatformRuntimeConfig }>('/admin/runtime', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  adminListIntegrations: () => v2Request<{ integrations: V2IntegrationSummary[] }>('/admin/integrations'),
  adminSaveIntegration: (
    provider: IntegrationProvider,
    payload: {
      environment: RuntimeMode;
      alias: string;
      secrets: Record<string, string>;
      config_public?: Record<string, unknown>;
    },
  ) =>
    v2Request<{ integration: V2IntegrationSummary }>(`/admin/integrations/${provider}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  adminTestIntegration: (
    provider: IntegrationProvider,
    environment: RuntimeMode,
    activate = false,
  ) =>
    v2Request<{ ok: boolean; summary: string; missing_permissions: string[]; status: string }>(
      `/admin/integrations/${provider}/test`,
      { method: 'POST', body: JSON.stringify({ environment, activate }) },
    ),
  adminRotateIntegration: (
    provider: IntegrationProvider,
    payload: { environment: RuntimeMode; alias: string; secrets: Record<string, string> },
  ) =>
    v2Request<{ rotated: boolean; active_version: number; summary: string }>(
      `/admin/integrations/${provider}/rotate`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  adminDisableIntegration: (provider: IntegrationProvider, environment: RuntimeMode) =>
    v2Request<{ disabled: boolean }>(`/admin/integrations/${provider}/disable`, {
      method: 'POST',
      body: JSON.stringify({ environment }),
    }),
  adminSyncCatalog: () => v2Request<{ synced_count: number }>('/admin/catalog/sync', { method: 'POST' }),
  adminReconcile: () => v2Request<{ reconciliation: Record<string, unknown> }>('/admin/reconcile', { method: 'POST' }),
  adminDrainWorker: () => v2Request<{ processed: number }>('/admin/worker/drain', { method: 'POST' }),
  adminOverview: () => v2Request<Record<string, unknown>>('/admin/overview'),
};
