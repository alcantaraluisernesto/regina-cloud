import type {
  AllowedEventName,
  ConfigurationEstimateBreakdown,
  ConfiguratorPricingRules,
  GpuOptionKey,
  OperatingSystem,
  ProposedRegion,
  PurchaseIntent,
} from '@regina/types';
import { DEFAULT_CONFIGURATOR_PRICING } from './defaults.js';

export * from './defaults.js';
export * from './v2-client.js';

export const ALLOWED_EVENTS = [
  'page_view',
  'product_view',
  'pricing_view',
  'plan_selected',
  'configurator_started',
  'configuration_completed',
  'waitlist_started',
  'waitlist_completed',
  'feedback_submitted',
] as const satisfies readonly AllowedEventName[];

export const PURCHASE_INTENTS = [
  'immediately',
  'within_30_days',
  'within_3_months',
  'just_exploring',
] as const satisfies readonly PurchaseIntent[];

export const GPU_OPTIONS = ['none', 'l4', 'a10g', 'h100'] as const satisfies readonly GpuOptionKey[];

export const PROPOSED_REGIONS = [
  'London',
  'Manchester',
  'Frankfurt',
  'Nuremberg',
  'Amsterdam',
] as const satisfies readonly ProposedRegion[];

export const OPERATING_SYSTEMS = [
  'Ubuntu',
  'Debian',
  'Rocky Linux',
  'AlmaLinux',
  'NixOS',
] as const satisfies readonly OperatingSystem[];

export const PURCHASE_INTENT_LABELS: Record<PurchaseIntent, string> = {
  immediately: 'Immediately',
  within_30_days: 'Within 30 days',
  within_3_months: 'Within 3 months',
  just_exploring: 'Just exploring',
};

export function normalizeEmail(rawEmail: string): string {
  return rawEmail.trim().toLowerCase();
}

export function roundGbp(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export interface ConfigurationEstimateInput {
  cpu: number;
  ram: number;
  storage: number;
  gpu?: GpuOptionKey;
  gpu_hours_per_month?: number | null;
  backup?: boolean;
  transfer_tb?: number;
}

export function calculateConfigurationEstimate(
  input: ConfigurationEstimateInput,
  rules: ConfiguratorPricingRules = DEFAULT_CONFIGURATOR_PRICING,
): ConfigurationEstimateBreakdown {
  const rawCompute =
    input.cpu * rules.per_vcpu_monthly_gbp +
    input.ram * rules.per_gb_ram_monthly_gbp +
    input.storage * rules.per_gb_storage_monthly_gbp;

  const computeMonthly = roundGbp(Math.max(1, rawCompute - rules.psychological_discount_gbp));
  const backupMonthly = input.backup ? roundGbp(rules.backup_monthly_gbp) : 0;
  const extraTransferTb = Math.max(
    0,
    (input.transfer_tb ?? rules.included_transfer_tb) - rules.included_transfer_tb,
  );
  const transferMonthly = roundGbp(extraTransferTb * rules.extra_transfer_per_tb_gbp);

  const gpuOption = rules.gpu_options.find((g) => g.key === (input.gpu ?? 'none'));
  const gpuHourly = gpuOption ? roundGbp(gpuOption.hourly_gbp) : 0;
  const hasExplicitGpuHours =
    gpuHourly > 0 && typeof input.gpu_hours_per_month === 'number' && input.gpu_hours_per_month > 0;
  const gpuEstimatedMonthly = hasExplicitGpuHours
    ? roundGbp(gpuHourly * (input.gpu_hours_per_month as number))
    : null;

  // Never add hourly GPU tariffs into monthly compute without an explicit usage hours estimate.
  const estimatedMonthly = roundGbp(computeMonthly + backupMonthly + transferMonthly);
  const estimatedHourly = gpuHourly > 0 ? gpuHourly : null;

  return {
    compute_monthly_gbp: computeMonthly,
    backup_monthly_gbp: backupMonthly,
    transfer_monthly_gbp: transferMonthly,
    gpu_hourly_gbp: gpuHourly,
    gpu_estimated_monthly_gbp: gpuEstimatedMonthly,
    estimated_monthly_gbp: estimatedMonthly,
    estimated_hourly_gbp: estimatedHourly,
  };
}
