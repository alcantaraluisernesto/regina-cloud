import type {
  AdminMetricsResponse,
  ConfigurationEstimateBreakdown,
  ConfigurationRecord,
  ConfiguratorPricingRules,
  ExperimentVariant,
  Plan,
  Product,
} from '@regina/types';
import type {
  AnalyticsEventInput,
  ConfigurationSubmissionInput,
  FeedbackSubmissionInput,
  WaitlistSubmissionInput,
} from '@regina/validation';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly issues: { field: string; message: string }[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(init?.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      res.status,
      data.error || 'REQUEST_FAILED',
      data.message || 'An unexpected error occurred. Please try again.',
      Array.isArray(data.issues) ? data.issues : [],
    );
  }
  return data as T;
}

export function fetchProducts() {
  return requestJson<{
    currency: 'GBP';
    disclaimer: string;
    early_access_banner: string;
    privacy_notice_version: string;
    products: Product[];
  }>('/products');
}

export function fetchPlans(productSlug?: string) {
  const q = productSlug ? `?product=${encodeURIComponent(productSlug)}` : '';
  return requestJson<{
    currency: 'GBP';
    disclaimer: string;
    plans: Plan[];
    configurator_pricing: ConfiguratorPricingRules;
    privacy_notice_version: string;
  }>(`/plans${q}`);
}

export function submitConfiguration(payload: ConfigurationSubmissionInput) {
  return requestJson<{
    configuration: ConfigurationRecord;
    breakdown: ConfigurationEstimateBreakdown;
    disclaimer: string;
  }>('/configurations', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function submitWaitlist(payload: WaitlistSubmissionInput) {
  return requestJson<{
    status: 'created' | 'updated';
    deduplicated: boolean;
    lead_id: string;
    configuration_id: string | null;
    feedback_id: string | null;
    privacy_notice_version: string;
    marketing_consent: boolean;
    message: string;
  }>('/waitlist', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function submitFeedback(payload: FeedbackSubmissionInput) {
  return requestJson<{
    status: 'created';
    feedback_id: string;
    created_at: string;
  }>('/feedback', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function sendAnalyticsEvent(payload: AnalyticsEventInput): void {
  const body = JSON.stringify(payload);
  const url = `${API_BASE}/events`;
  if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    const blob = new Blob([body], { type: 'application/json' });
    navigator.sendBeacon(url, blob);
    return;
  }
  void fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => undefined);
}

export function fetchExperimentAssignment(visitorId: string, key = 'hero_cta_copy') {
  const qs = new URLSearchParams({ key, visitor_id: visitorId });
  return requestJson<{
    enabled: boolean;
    assignment: {
      experiment_key: string;
      variant_key: string;
      payload: ExperimentVariant;
    } | null;
  }>(`/experiments/assign?${qs.toString()}`);
}

export function fetchAdminMetrics(token: string, days = 30) {
  return requestJson<AdminMetricsResponse>(`/admin/metrics?days=${encodeURIComponent(String(days))}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}
