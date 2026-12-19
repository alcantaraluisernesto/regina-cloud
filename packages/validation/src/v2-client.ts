import type {
  AllowedTemplateSlug,
  HetznerLocationCode,
  ServerAccessMethod,
  ServerImageSlug,
  ServerImageSpec,
  V2CatalogPlan,
  V2QuoteBreakdown,
} from '@regina/types';

export const ALLOWED_TEMPLATES = [
  'docker',
  'postgresql',
  'java',
  'spring-boot',
  'nodejs',
  'wordpress',
  'redis',
  'mysql',
  'ollama',
  'n8n',
  'coolify',
  'minio',
] as const satisfies readonly AllowedTemplateSlug[];

export const PILOT_ENABLED_TEMPLATES: readonly AllowedTemplateSlug[] = [
  'docker',
  'postgresql',
  'java',
  'spring-boot',
  'nodejs',
] as const;

export const HETZNER_LOCATIONS = ['nbg1', 'fsn1', 'hel1'] as const satisfies readonly HetznerLocationCode[];

export const SERVER_IMAGES = ['ubuntu-24.04', 'debian-12', 'rocky-9'] as const satisfies readonly ServerImageSlug[];

export const SERVER_ACCESS_METHODS = ['password', 'ssh_key'] as const satisfies readonly ServerAccessMethod[];

export const SERVER_IMAGE_SPECS: readonly ServerImageSpec[] = [
  {
    slug: 'ubuntu-24.04',
    label: 'Ubuntu 24.04 LTS',
    supported_access_methods: ['password', 'ssh_key'],
  },
  {
    slug: 'debian-12',
    label: 'Debian 12',
    supported_access_methods: ['password', 'ssh_key'],
  },
  {
    slug: 'rocky-9',
    label: 'Rocky Linux 9',
    supported_access_methods: ['password', 'ssh_key'],
  },
] as const;

export function isAccessMethodSupportedForImage(
  image: string,
  method: ServerAccessMethod,
): boolean {
  const spec = SERVER_IMAGE_SPECS.find((item) => item.slug === image);
  if (!spec) return false;
  return spec.supported_access_methods.includes(method);
}

const WEAK_PASSWORD_FRAGMENTS = [
  'password',
  '123456',
  'qwerty',
  'letmein',
  'welcome',
  'admin123',
  'deployfin',
  'reginacloud',
  'changeme',
];

export interface ServerPasswordValidationResult {
  ok: boolean;
  message?: string;
  checks: {
    minLength: boolean;
    hasLower: boolean;
    hasUpper: boolean;
    hasDigit: boolean;
    hasSymbol: boolean;
    noWhitespace: boolean;
    notCommonWeak: boolean;
  };
}

export function validateServerPassword(raw: string): ServerPasswordValidationResult {
  const lower = raw.toLowerCase();
  const checks = {
    minLength: raw.length >= 14 && raw.length <= 128,
    hasLower: /[a-z]/.test(raw),
    hasUpper: /[A-Z]/.test(raw),
    hasDigit: /\d/.test(raw),
    hasSymbol: /[^A-Za-z0-9\s]/.test(raw),
    noWhitespace: !/\s/.test(raw),
    notCommonWeak: !WEAK_PASSWORD_FRAGMENTS.some((frag) => lower.includes(frag)),
  };

  if (!checks.minLength) {
    return { ok: false, checks, message: 'Server password must be between 14 and 128 characters.' };
  }
  if (!checks.noWhitespace) {
    return { ok: false, checks, message: 'Server password cannot contain spaces or line breaks.' };
  }
  if (!checks.hasLower || !checks.hasUpper || !checks.hasDigit || !checks.hasSymbol) {
    return {
      ok: false,
      checks,
      message: 'Include uppercase, lowercase, a number, and a symbol (e.g. !@#%^&*).',
    };
  }
  if (!checks.notCommonWeak) {
    return {
      ok: false,
      checks,
      message: 'Choose a unique password without common dictionary or brand words.',
    };
  }
  return { ok: true, checks };
}

export const DEFAULT_V2_CATALOG_PLANS: V2CatalogPlan[] = [
  {
    id: 'v2-plan-starter',
    slug: 'starter',
    name: 'Starter',
    hetzner_server_type: 'cx23',
    vcpu: 2,
    ram_gb: 4,
    disk_gb: 40,
    base_cost_eur_minor: 470,
    monthly_price_gbp_minor: 999,
    managed_stack_gbp_minor: 500,
    backup_gbp_minor: 500,
    ipv4_gbp_minor: 50,
    available_locations: ['nbg1', 'fsn1', 'hel1'],
    is_active: true,
    price_version: '2026-12-v2',
  },
  {
    id: 'v2-plan-developer',
    slug: 'developer',
    name: 'Developer',
    hetzner_server_type: 'cx33',
    vcpu: 4,
    ram_gb: 8,
    disk_gb: 80,
    base_cost_eur_minor: 825,
    monthly_price_gbp_minor: 1999,
    managed_stack_gbp_minor: 500,
    backup_gbp_minor: 500,
    ipv4_gbp_minor: 50,
    available_locations: ['nbg1', 'fsn1', 'hel1'],
    is_active: true,
    price_version: '2026-12-v2',
  },
  {
    id: 'v2-plan-professional',
    slug: 'professional',
    name: 'Professional',
    hetzner_server_type: 'cx43',
    vcpu: 8,
    ram_gb: 16,
    disk_gb: 160,
    base_cost_eur_minor: 1765,
    monthly_price_gbp_minor: 3999,
    managed_stack_gbp_minor: 750,
    backup_gbp_minor: 500,
    ipv4_gbp_minor: 50,
    available_locations: ['nbg1', 'fsn1', 'hel1'],
    is_active: true,
    price_version: '2026-12-v2',
  },
  {
    id: 'v2-plan-business',
    slug: 'business',
    name: 'Business',
    hetzner_server_type: 'cx53',
    vcpu: 16,
    ram_gb: 32,
    disk_gb: 320,
    base_cost_eur_minor: 3765,
    monthly_price_gbp_minor: 7999,
    managed_stack_gbp_minor: 1000,
    backup_gbp_minor: 500,
    ipv4_gbp_minor: 50,
    available_locations: ['nbg1', 'fsn1'],
    is_active: true,
    price_version: '2026-12-v2',
  },
];

export function formatGbpMinor(minor: number): string {
  const negative = minor < 0;
  const abs = Math.abs(Math.round(minor));
  const pounds = Math.floor(abs / 100);
  const pence = String(abs % 100).padStart(2, '0');
  return `${negative ? '-' : ''}£${pounds}.${pence}`;
}

export function roundHalfUpDiv(numerator: number, denominator: number): number {
  return Math.floor((numerator + Math.floor(denominator / 2)) / denominator);
}

export interface CalculateV2QuoteInput {
  plan: V2CatalogPlan;
  location: string;
  image: ServerImageSlug;
  templates: AllowedTemplateSlug[];
  managed_stack?: boolean;
  backup?: boolean;
  include_ipv4?: boolean;
  tax_bps: number;
  eur_to_gbp_bps: number;
  fx_rate_version: string;
  min_margin_gbp_minor: number;
  gpu_hourly_gbp_minor?: number | null;
  gpu_hours_estimate?: number | null;
}

export function calculateV2QuoteBreakdown(input: CalculateV2QuoteInput): V2QuoteBreakdown {
  const baseMonthly = input.plan.monthly_price_gbp_minor;
  const managedStack = input.managed_stack ? input.plan.managed_stack_gbp_minor : 0;
  const backupMinor = input.backup ? input.plan.backup_gbp_minor : 0;
  const ipv4Minor = input.include_ipv4 ? input.plan.ipv4_gbp_minor : 0;

  const subtotalMinor = baseMonthly + managedStack + backupMinor + ipv4Minor;
  const taxMinor = input.tax_bps > 0 ? roundHalfUpDiv(subtotalMinor * input.tax_bps, 10_000) : 0;
  const totalMinor = subtotalMinor + taxMinor;

  // Convert provider EUR base cost into GBP minor units with explicit half-up rounding
  const providerBaseGbpMinor = roundHalfUpDiv(
    input.plan.base_cost_eur_minor * input.eur_to_gbp_bps,
    10_000,
  );
  const providerBackupCost = input.backup ? roundHalfUpDiv(providerBaseGbpMinor * 20, 100) : 0;
  const providerIpv4Cost = input.include_ipv4 ? 45 : 0;
  // Stripe UK card fee estimate (~1.5% + 20p)
  const paymentFeeEstimate = roundHalfUpDiv(totalMinor * 150, 10_000) + 20;

  const estimatedProviderCost =
    providerBaseGbpMinor + providerBackupCost + providerIpv4Cost + paymentFeeEstimate;
  const netRevenue = subtotalMinor;
  const estimatedMargin = netRevenue - estimatedProviderCost;

  const gpuHourly =
    typeof input.gpu_hourly_gbp_minor === 'number' && input.gpu_hourly_gbp_minor > 0
      ? input.gpu_hourly_gbp_minor
      : null;
  const gpuHours =
    gpuHourly !== null &&
    typeof input.gpu_hours_estimate === 'number' &&
    input.gpu_hours_estimate > 0
      ? Math.floor(input.gpu_hours_estimate)
      : null;
  const gpuEstimatedMonthly =
    gpuHourly !== null && gpuHours !== null ? gpuHourly * gpuHours : null;

  return {
    currency: 'GBP',
    plan_slug: input.plan.slug,
    location: input.location,
    image: input.image,
    templates: input.templates,
    base_monthly_gbp_minor: baseMonthly,
    managed_stack_gbp_minor: managedStack,
    backup_gbp_minor: backupMinor,
    ipv4_gbp_minor: ipv4Minor,
    subtotal_gbp_minor: subtotalMinor,
    tax_bps: input.tax_bps,
    tax_gbp_minor: taxMinor,
    total_gbp_minor: totalMinor,
    net_revenue_gbp_minor: netRevenue,
    estimated_provider_cost_gbp_minor: estimatedProviderCost,
    estimated_margin_gbp_minor: estimatedMargin,
    fx_rate_version: input.fx_rate_version,
    eur_to_gbp_bps: input.eur_to_gbp_bps,
    below_min_margin: estimatedMargin < input.min_margin_gbp_minor,
    gpu_hourly_gbp_minor: gpuHourly,
    gpu_hours_estimate: gpuHours,
    gpu_estimated_monthly_gbp_minor: gpuEstimatedMonthly,
  };
}
