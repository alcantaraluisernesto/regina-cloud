import type {
  AdminMetricsResponse,
  AnalyticsEventRecord,
  ConfigurationRecord,
  FeedbackRecord,
  LeadRecord,
  LegacyVoteAggregate,
  Plan,
  Product,
  PurchaseIntent,
} from '@regina/types';
import { PURCHASE_INTENTS, roundGbp } from '@regina/validation';

export interface MetricsInput {
  periodDays: number;
  storageDriver: 'directus' | 'sqlite';
  leads: LeadRecord[];
  configurations: ConfigurationRecord[];
  events: AnalyticsEventRecord[];
  feedback: FeedbackRecord[];
  plans: Plan[];
  products: Product[];
  legacyVotes: LegacyVoteAggregate[];
}

function getIsoWeekStart(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate.slice(0, 10);
  const day = date.getUTCDay();
  const diff = (day === 0 ? -6 : 1) - day;
  date.setUTCDate(date.getUTCDate() + diff);
  return date.toISOString().slice(0, 10);
}

function classifySpendBand(spend: number): string {
  if (spend < 25) return 'Under £25';
  if (spend < 100) return '£25 – £99';
  if (spend < 500) return '£100 – £499';
  if (spend < 2000) return '£500 – £1,999';
  return '£2,000+';
}

export function computeAdminMetrics(input: MetricsInput): AdminMetricsResponse {
  const { leads, configurations, events, feedback, plans, products, legacyVotes } = input;

  const uniqueVisitorSet = new Set<string>();
  const dailyMap = new Map<string, { visitors: Set<string>; pageViews: number }>();
  const funnelSteps = [
    'page_view',
    'product_view',
    'pricing_view',
    'configurator_started',
    'configuration_completed',
    'waitlist_started',
    'waitlist_completed',
  ] as const;
  const funnelVisitors = new Map<string, Set<string>>();
  for (const step of funnelSteps) {
    funnelVisitors.set(step, new Set<string>());
  }

  let totalPageViews = 0;

  for (const ev of events) {
    uniqueVisitorSet.add(ev.visitor_hash);
    const day = ev.created_at.slice(0, 10);
    if (!dailyMap.has(day)) {
      dailyMap.set(day, { visitors: new Set<string>(), pageViews: 0 });
    }
    const dayEntry = dailyMap.get(day)!;
    dayEntry.visitors.add(ev.visitor_hash);
    if (ev.event_name === 'page_view') {
      totalPageViews += 1;
      dayEntry.pageViews += 1;
    }
    const fSet = funnelVisitors.get(ev.event_name);
    if (fSet) fSet.add(ev.visitor_hash);
  }

  const uniqueVisitors = uniqueVisitorSet.size;
  const uniqueLeads = leads.length;
  const conversionRate =
    uniqueVisitors > 0 ? roundGbp((uniqueLeads / uniqueVisitors) * 100) : 0;

  // Weekly signups
  const weeklyMap = new Map<string, number>();
  // Demand by product
  const productDemand = new Map<string, { leads: number; configurations: number }>();
  for (const prod of products) {
    productDemand.set(prod.slug, { leads: 0, configurations: 0 });
  }
  const regionCounts = new Map<string, number>();
  const spendBands = new Map<string, number>();
  const providerCounts = new Map<string, number>();
  const intentCounts = new Map<PurchaseIntent, number>();
  for (const intent of PURCHASE_INTENTS) {
    intentCounts.set(intent, 0);
  }

  const planPriceBySlug = new Map<string, Plan>();
  for (const plan of plans) {
    planPriceBySlug.set(plan.slug, plan);
  }

  const configByLeadId = new Map<string, ConfigurationRecord>();
  for (const cfg of configurations) {
    if (cfg.lead_id) {
      configByLeadId.set(cfg.lead_id, cfg);
    }
  }

  let immediateIntentLeads = 0;
  let declaredSpendSum = 0;
  let declaredSpendCount = 0;
  let projectedPotentialMrrGbp = 0;
  let projectedHourlyGpuInterestCount = 0;

  for (const lead of leads) {
    const week = getIsoWeekStart(lead.created_at);
    weeklyMap.set(week, (weeklyMap.get(week) ?? 0) + 1);

    if (lead.product_slug) {
      const entry = productDemand.get(lead.product_slug) ?? { leads: 0, configurations: 0 };
      entry.leads += 1;
      productDemand.set(lead.product_slug, entry);
    }

    if (lead.preferred_region) {
      regionCounts.set(lead.preferred_region, (regionCounts.get(lead.preferred_region) ?? 0) + 1);
    }

    if (typeof lead.monthly_spend_gbp === 'number' && Number.isFinite(lead.monthly_spend_gbp)) {
      declaredSpendSum += lead.monthly_spend_gbp;
      declaredSpendCount += 1;
      const band = classifySpendBand(lead.monthly_spend_gbp);
      spendBands.set(band, (spendBands.get(band) ?? 0) + 1);
    }

    if (lead.current_provider) {
      providerCounts.set(
        lead.current_provider,
        (providerCounts.get(lead.current_provider) ?? 0) + 1,
      );
    }

    intentCounts.set(lead.purchase_intent, (intentCounts.get(lead.purchase_intent) ?? 0) + 1);
    if (lead.purchase_intent === 'immediately') {
      immediateIntentLeads += 1;
    }

    // Projected potential MRR (strictly separated from collected revenue = £0).
    // Never add hourly GPU tariffs unless explicit monthly usage hours exist.
    const linkedConfig = configByLeadId.get(lead.id);
    if (linkedConfig) {
      projectedPotentialMrrGbp += linkedConfig.estimated_monthly_gbp;
      if (linkedConfig.pricing_snapshot.gpu_estimated_monthly_gbp) {
        projectedPotentialMrrGbp += linkedConfig.pricing_snapshot.gpu_estimated_monthly_gbp;
      } else if (linkedConfig.gpu !== 'none') {
        projectedHourlyGpuInterestCount += 1;
      }
    } else if (lead.plan_slug) {
      const plan = planPriceBySlug.get(lead.plan_slug);
      if (plan && typeof plan.monthly_price_gbp === 'number') {
        projectedPotentialMrrGbp += plan.monthly_price_gbp;
      } else if (plan && typeof plan.hourly_price_gbp === 'number') {
        projectedHourlyGpuInterestCount += 1;
      }
    } else if (lead.product_slug === 'gpu-cloud') {
      projectedHourlyGpuInterestCount += 1;
    }
  }

  // Hardware demand from configurations
  let cpuSum = 0;
  let ramSum = 0;
  let storageSum = 0;
  let backupCount = 0;
  const gpuCounts = new Map<string, number>();
  const cpuDist = new Map<number, number>();
  const ramDist = new Map<number, number>();

  for (const cfg of configurations) {
    const entry = productDemand.get(cfg.product_slug) ?? { leads: 0, configurations: 0 };
    entry.configurations += 1;
    productDemand.set(cfg.product_slug, entry);

    if (!cfg.lead_id && cfg.region) {
      regionCounts.set(cfg.region, (regionCounts.get(cfg.region) ?? 0) + 1);
    }

    cpuSum += cfg.cpu;
    ramSum += cfg.ram;
    storageSum += cfg.storage;
    if (cfg.backup) backupCount += 1;
    gpuCounts.set(cfg.gpu, (gpuCounts.get(cfg.gpu) ?? 0) + 1);
    cpuDist.set(cfg.cpu, (cpuDist.get(cfg.cpu) ?? 0) + 1);
    ramDist.set(cfg.ram, (ramDist.get(cfg.ram) ?? 0) + 1);
  }

  const demandByProduct = Array.from(productDemand.entries())
    .map(([product_slug, counts]) => ({
      product_slug,
      leads: counts.leads,
      configurations: counts.configurations,
    }))
    .sort((a, b) => b.leads + b.configurations - (a.leads + a.configurations));

  const topProduct = demandByProduct.find((p) => p.leads > 0 || p.configurations > 0);
  const cfgCount = configurations.length;
  const totalLegacyVotes = legacyVotes.reduce((sum, row) => sum + row.total_votes, 0);

  return {
    generated_at: new Date().toISOString(),
    period_days: input.periodDays,
    storage_driver: input.storageDriver,
    visitor_counting_method:
      'First-party anonymous visitor hash (HMAC-SHA256 of client anonymous session token + server salt). No raw IPs or personal data are stored in regina_events. Conversion = unique_leads / unique_visitors within the same period.',
    revenue_disclaimer:
      'All monetary figures are commercial demand projections based on proposed GBP plans. Collected revenue is strictly £0.00 (no payments or binding reservations). Hourly GPU rates are excluded from monthly MRR unless an explicit monthly usage estimate was provided.',
    summary: {
      unique_visitors: uniqueVisitors,
      total_page_views: totalPageViews,
      unique_leads: uniqueLeads,
      conversion_rate_percent: conversionRate,
      immediate_intent_leads: immediateIntentLeads,
      favourite_product: topProduct ? topProduct.product_slug : null,
      average_declared_monthly_spend_gbp:
        declaredSpendCount > 0 ? roundGbp(declaredSpendSum / declaredSpendCount) : null,
      projected_potential_mrr_gbp: roundGbp(projectedPotentialMrrGbp),
      projected_hourly_gpu_interest_count: projectedHourlyGpuInterestCount,
      collected_revenue_gbp: 0,
      configurations_saved: cfgCount,
      feedback_entries: feedback.length,
    },
    pilot_30d_targets: {
      visitors: { target: 1000, current: uniqueVisitors },
      leads: { target: 50, current: uniqueLeads },
      conversion_percent: { target: 5, current: conversionRate },
      immediate_intent: { target: 10, current: immediateIntentLeads },
      additional_cost_gbp: 0,
    },
    breakdowns: {
      daily_visits: Array.from(dailyMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, info]) => ({
          date,
          unique_visitors: info.visitors.size,
          page_views: info.pageViews,
        })),
      weekly_signups: Array.from(weeklyMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([week_start, count]) => ({ week_start, leads: count })),
      demand_by_product: demandByProduct,
      demand_by_region: Array.from(regionCounts.entries())
        .map(([region, count]) => ({ region, count }))
        .sort((a, b) => b.count - a.count),
      spend_distribution: Array.from(spendBands.entries()).map(([band, count]) => ({
        band,
        count,
      })),
      current_providers: Array.from(providerCounts.entries())
        .map(([provider, count]) => ({ provider, count }))
        .sort((a, b) => b.count - a.count),
      purchase_intent: PURCHASE_INTENTS.map((intent) => ({
        intent,
        count: intentCounts.get(intent) ?? 0,
      })),
      funnel: funnelSteps.map((step) => ({
        step,
        unique_visitors: funnelVisitors.get(step)?.size ?? 0,
      })),
      hardware_demand: {
        avg_cpu: cfgCount > 0 ? roundGbp(cpuSum / cfgCount) : null,
        avg_ram_gb: cfgCount > 0 ? roundGbp(ramSum / cfgCount) : null,
        avg_storage_gb: cfgCount > 0 ? roundGbp(storageSum / cfgCount) : null,
        backup_adoption_percent: cfgCount > 0 ? roundGbp((backupCount / cfgCount) * 100) : null,
        gpu_requests: Array.from(gpuCounts.entries())
          .map(([gpu, count]) => ({ gpu, count }))
          .sort((a, b) => b.count - a.count),
        cpu_distribution: Array.from(cpuDist.entries())
          .map(([vcpu, count]) => ({ vcpu, count }))
          .sort((a, b) => a.vcpu - b.vcpu),
        ram_distribution: Array.from(ramDist.entries())
          .map(([ram_gb, count]) => ({ ram_gb, count }))
          .sort((a, b) => a.ram_gb - b.ram_gb),
      },
    },
    legacy_sqlite_votes: {
      total_votes: totalLegacyVotes,
      rows: legacyVotes,
      note: 'Historical aggregated votes preserved from the pre-launch SQLite preview (/opt/regina-preview/data/regina.db). Kept strictly separate from individual leads.',
    },
  };
}
