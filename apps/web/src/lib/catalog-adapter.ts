import type { RuntimeMode, V2CatalogPlan } from '@regina/types';
import { DEFAULT_V2_CATALOG_PLANS } from '@regina/validation/client';
import * as React from 'react';
import { v2Api } from './v2-api';

export interface V2CatalogTemplate {
  slug: string;
  name: string;
  version: string;
  category: string;
  pilot_enabled: boolean;
  description: string;
}

export interface NormalizedV2Plan {
  id: string;
  slug: string;
  name: string;
  hetznerServerType: string;
  vcpu: number;
  ramGb: number;
  diskGb: number;
  monthlyPriceMinor: number;
  managedStackMinor: number;
  backupMinor: number;
  ipv4Minor: number;
  monthlyPriceLabel: string;
  managedStackLabel: string;
  totalWithManagedMinor: number;
  totalWithManagedLabel: string;
  backupLabel: string;
  ipv4Label: string;
  locations: string[];
  primaryLocationLabel: string;
  priceVersion: string;
  isCoreTier: boolean;
  recommended: boolean;
}

const LOCATION_LABELS: Record<string, string> = {
  nbg1: 'Nuremberg',
  fsn1: 'Falkenstein',
  hel1: 'Helsinki',
};

export function formatLocationName(code: string): string {
  return LOCATION_LABELS[code] || code.toUpperCase();
}

export function formatGbpMinor(minor: number): string {
  return `£${(minor / 100).toFixed(2)}`;
}

/**
 * Snapshot matching the verified V2 PostgreSQL default catalogue (40/80/160/320 GB SSD).
 * Re-exported directly from @regina/validation/client to prevent drift.
 * Used exclusively during static HTML prerendering (SSR) when no live API socket is queried.
 * On the client, live /api/v2/catalog is always fetched and failures show an explicit retry state.
 */
export const V2_PRERENDER_SNAPSHOT_PLANS: V2CatalogPlan[] = DEFAULT_V2_CATALOG_PLANS;

export function normalizeV2Plan(plan: V2CatalogPlan): NormalizedV2Plan {
  const totalWithManagedMinor = plan.monthly_price_gbp_minor + plan.managed_stack_gbp_minor;
  const primaryLoc = plan.available_locations[0] || 'nbg1';
  return {
    id: plan.id,
    slug: plan.slug,
    name: plan.name,
    hetznerServerType: plan.hetzner_server_type,
    vcpu: plan.vcpu,
    ramGb: plan.ram_gb,
    diskGb: plan.disk_gb,
    monthlyPriceMinor: plan.monthly_price_gbp_minor,
    managedStackMinor: plan.managed_stack_gbp_minor,
    backupMinor: plan.backup_gbp_minor,
    ipv4Minor: plan.ipv4_gbp_minor,
    monthlyPriceLabel: formatGbpMinor(plan.monthly_price_gbp_minor),
    managedStackLabel: formatGbpMinor(plan.managed_stack_gbp_minor),
    totalWithManagedMinor,
    totalWithManagedLabel: formatGbpMinor(totalWithManagedMinor),
    backupLabel: formatGbpMinor(plan.backup_gbp_minor),
    ipv4Label: formatGbpMinor(plan.ipv4_gbp_minor),
    locations: plan.available_locations,
    primaryLocationLabel: formatLocationName(primaryLoc),
    priceVersion: plan.price_version,
    isCoreTier: ['starter', 'developer', 'professional'].includes(plan.slug),
    recommended: plan.slug === 'developer',
  };
}

export interface UseV2CatalogResult {
  status: 'loading' | 'ready' | 'error';
  plans: NormalizedV2Plan[];
  corePlans: NormalizedV2Plan[];
  additionalPlans: NormalizedV2Plan[];
  templates: V2CatalogTemplate[];
  mode: RuntimeMode;
  isSimulation: boolean;
  killSwitch: boolean;
  error: string | null;
  retry: () => void;
}

const isServerRender = typeof window === 'undefined';

export function useV2Catalog(): UseV2CatalogResult {
  // Initialise identically on SSR and client hydration to prevent layout shift and hydration mismatches.
  // Live /api/v2/catalog is immediately verified on mount; failures transition to explicit error + retry.
  const [status, setStatus] = React.useState<'loading' | 'ready' | 'error'>('ready');
  const [rawPlans, setRawPlans] = React.useState<V2CatalogPlan[]>(V2_PRERENDER_SNAPSHOT_PLANS);
  const [templates, setTemplates] = React.useState<V2CatalogTemplate[]>([]);
  const [mode, setMode] = React.useState<RuntimeMode>('simulation');
  const [isSimulation, setIsSimulation] = React.useState(true);
  const [killSwitch, setKillSwitch] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    if (isServerRender) return;
    let active = true;
    if (attempt > 0) {
      setStatus('loading');
    }
    setError(null);

    v2Api
      .getCatalog()
      .then((res) => {
        if (!active) return;
        setRawPlans(res.plans.filter((p) => p.is_active));
        setTemplates(res.templates || []);
        setMode(res.mode);
        setIsSimulation(res.is_simulation);
        setKillSwitch(res.kill_switch);
        setStatus('ready');
      })
      .catch((err: unknown) => {
        if (!active) return;
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'The live V2 VPS catalogue is temporarily unavailable.';
        setError(msg);
        setStatus('error');
      });

    return () => {
      active = false;
    };
  }, [attempt]);

  const plans = React.useMemo(() => rawPlans.map(normalizeV2Plan), [rawPlans]);
  const corePlans = React.useMemo(() => plans.filter((p) => p.isCoreTier), [plans]);
  const additionalPlans = React.useMemo(() => plans.filter((p) => !p.isCoreTier), [plans]);

  const retry = React.useCallback(() => {
    setAttempt((prev) => prev + 1);
  }, []);

  return {
    status,
    plans,
    corePlans,
    additionalPlans,
    templates,
    mode,
    isSimulation,
    killSwitch,
    error,
    retry,
  };
}
