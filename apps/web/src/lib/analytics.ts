import type { AllowedEventName } from '@regina/types';
import { sendAnalyticsEvent } from './api';

const VISITOR_STORAGE_KEY = 'regina_anon_vid';
const SESSION_STORAGE_KEY = 'regina_anon_sid';
const UTM_STORAGE_KEY = 'regina_utm';

function randomToken(prefix: string): string {
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return `${prefix}_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export function getAnonymousVisitorId(): string {
  try {
    const existing = localStorage.getItem(VISITOR_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const next = randomToken('v');
    localStorage.setItem(VISITOR_STORAGE_KEY, next);
    return next;
  } catch {
    return randomToken('v');
  }
}

export function getAnonymousSessionId(): string {
  try {
    const existing = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (existing && existing.length >= 4) return existing;
    const next = randomToken('s');
    sessionStorage.setItem(SESSION_STORAGE_KEY, next);
    return next;
  } catch {
    return randomToken('s');
  }
}

export interface UtmAttribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
}

export function captureUtmFromUrl(): UtmAttribution {
  try {
    const params = new URLSearchParams(window.location.search);
    const fresh: UtmAttribution = {};
    const src = params.get('utm_source')?.trim();
    const med = params.get('utm_medium')?.trim();
    const cmp = params.get('utm_campaign')?.trim();
    if (src) fresh.utm_source = src.slice(0, 100);
    if (med) fresh.utm_medium = med.slice(0, 100);
    if (cmp) fresh.utm_campaign = cmp.slice(0, 100);

    if (fresh.utm_source || fresh.utm_medium || fresh.utm_campaign) {
      sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(fresh));
      return fresh;
    }

    const stored = sessionStorage.getItem(UTM_STORAGE_KEY);
    return stored ? (JSON.parse(stored) as UtmAttribution) : {};
  } catch {
    return {};
  }
}

function getReferrerDomain(): string | null {
  try {
    if (!document.referrer) return null;
    const url = new URL(document.referrer);
    if (url.hostname === window.location.hostname) return null;
    return url.hostname.slice(0, 120);
  } catch {
    return null;
  }
}

export interface TrackOptions {
  path?: string;
  product_slug?: string | null;
  plan_slug?: string | null;
  experiment_key?: string | null;
  experiment_variant?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
}

export function trackEvent(eventName: AllowedEventName, options: TrackOptions = {}): void {
  if (typeof window === 'undefined') return;
  const utm = captureUtmFromUrl();
  const path = (options.path || window.location.pathname || '/').slice(0, 256);

  sendAnalyticsEvent({
    event_name: eventName,
    visitor_id: getAnonymousVisitorId(),
    session_id: getAnonymousSessionId(),
    path: path.startsWith('/') ? path : `/${path}`,
    product_slug: options.product_slug ?? null,
    plan_slug: options.plan_slug ?? null,
    experiment_key: options.experiment_key ?? null,
    experiment_variant: options.experiment_variant ?? null,
    utm_source: utm.utm_source ?? null,
    utm_medium: utm.utm_medium ?? null,
    utm_campaign: utm.utm_campaign ?? null,
    referrer_domain: getReferrerDomain(),
    metadata: options.metadata,
  });
}
