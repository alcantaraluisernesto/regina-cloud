import type { AdminMetricsResponse } from '@regina/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
} from '@regina/ui';
import { PURCHASE_INTENT_LABELS } from '@regina/validation/client';
import { Lock, RefreshCw, ShieldAlert } from 'lucide-react';
import * as React from 'react';
import { ApiError, fetchAdminMetrics } from '../lib/api';
import { BRAND_NAME, getRouteMeta } from '../lib/brand';
import { useDocumentMeta } from '../lib/seo';

function BarRow({ label, value, max }: { label: string; value: number; max: number }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-[#F3F9F7]">{label}</span>
        <span className="df-tabular font-mono font-bold text-[#80F1CC]">{value}</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-[#07191F]">
        <div className="h-full rounded-full bg-[#80F1CC]" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function AdminMetricsPage() {
  const [token, setToken] = React.useState('');
  const [days, setDays] = React.useState(30);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [metrics, setMetrics] = React.useState<AdminMetricsResponse | null>(null);

  const meta = getRouteMeta('/admin');
  useDocumentMeta({
    title: meta.title,
    description: meta.description,
    canonicalPath: '/admin',
    noindex: true,
  });

  const loadMetrics = async (e?: React.FormEvent, overrideDays?: number) => {
    if (e) e.preventDefault();
    if (!token.trim()) {
      setError('Enter the server-configured ADMIN_API_TOKEN.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminMetrics(token.trim(), overrideDays ?? days);
      setMetrics(data);
    } catch (err) {
      setMetrics(null);
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to load metrics. Check your token and API availability.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="df-container py-12">
      <div className="space-y-2">
        <Badge variant="mint">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          Protected Administrative Panel
        </Badge>
        <h1 className="df-h2 text-[#F3F9F7]">{BRAND_NAME} · Commercial Validation Insights</h1>
        <p className="text-sm text-[#BDD1D6]">
          Authenticated in-memory via{' '}
          <code className="text-[#80F1CC]">GET /api/v1/admin/metrics</code>. Directus Insights
          dashboards remain accessible separately to authorised operators.
        </p>
      </div>

      {/* Token Auth Form */}
      <Card className="mt-6">
        <CardContent className="p-6">
          <form
            onSubmit={(e) => void loadMetrics(e)}
            className="grid grid-cols-1 gap-4 min-[900px]:grid-cols-12 min-[900px]:items-end"
          >
            <div className="min-[900px]:col-span-7">
              <Label htmlFor="admin-token" className="mb-2">
                Admin Bearer Token (held strictly in browser memory, never persisted)
              </Label>
              <Input
                id="admin-token"
                type="password"
                autoComplete="off"
                placeholder="Paste ADMIN_API_TOKEN"
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
            </div>
            <div className="min-[900px]:col-span-2">
              <Label htmlFor="admin-days" className="mb-2">
                Period
              </Label>
              <Select
                id="admin-days"
                value={String(days)}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setDays(next);
                  if (metrics && token.trim()) {
                    void loadMetrics(undefined, next);
                  }
                }}
              >
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
                <option value="90">Last 90 days</option>
                <option value="365">Last 365 days</option>
              </Select>
            </div>
            <div className="min-[900px]:col-span-3">
              <Button type="submit" disabled={loading} className="w-full">
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                {loading ? 'Loading metrics...' : 'Load Live Metrics'}
              </Button>
            </div>
          </form>
          {error && (
            <Alert variant="error" className="mt-4">
              {error}
            </Alert>
          )}
        </CardContent>
      </Card>

      {metrics && (
        <div className="mt-8 space-y-8">
          <Alert variant="warn">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div>
                <strong>Projection notice:</strong> {metrics.revenue_disclaimer}
              </div>
            </div>
          </Alert>

          {/* Top KPI Grid */}
          <div className="df-tabular grid grid-cols-1 gap-4 sm:grid-cols-2 min-[1200px]:grid-cols-4">
            <Card>
              <CardHeader>
                <CardDescription>Unique Visitors ({metrics.period_days}d)</CardDescription>
                <CardTitle className="text-3xl font-bold">
                  {metrics.summary.unique_visitors}
                </CardTitle>
                <span className="text-xs text-[#BDD1D6]">
                  30d target: {metrics.pilot_30d_targets.visitors.target} ·{' '}
                  {metrics.summary.total_page_views} page views
                </span>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader>
                <CardDescription>Unique Leads (Deduplicated)</CardDescription>
                <CardTitle className="text-3xl font-bold text-[#80F1CC]">
                  {metrics.summary.unique_leads}
                </CardTitle>
                <span className="text-xs text-[#BDD1D6]">
                  Conversion: {metrics.summary.conversion_rate_percent}% (target 5%)
                </span>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader>
                <CardDescription>Projected Potential MRR (Not Collected)</CardDescription>
                <CardTitle className="text-3xl font-bold text-[#80F1CC]">
                  £{metrics.summary.projected_potential_mrr_gbp.toFixed(2)}
                </CardTitle>
                <span className="text-xs text-[#BDD1D6]">
                  Collected: £0.00 · Hourly GPU interest:{' '}
                  {metrics.summary.projected_hourly_gpu_interest_count}
                </span>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader>
                <CardDescription>Immediate Intent &amp; Avg Budget</CardDescription>
                <CardTitle className="text-3xl font-bold">
                  {metrics.summary.immediate_intent_leads}
                </CardTitle>
                <span className="text-xs text-[#BDD1D6]">
                  Avg spend:{' '}
                  {metrics.summary.average_declared_monthly_spend_gbp !== null
                    ? `£${metrics.summary.average_declared_monthly_spend_gbp.toFixed(2)}/mo`
                    : 'No spend reported yet'}
                </span>
              </CardHeader>
            </Card>
          </div>

          {/* Breakdowns Grid */}
          <div className="grid grid-cols-1 gap-6 min-[900px]:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Demand by Product</CardTitle>
                <CardDescription>
                  Favourite product: {metrics.summary.favourite_product || 'None yet'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {metrics.breakdowns.demand_by_product.map((row) => {
                  const total = row.leads + row.configurations;
                  const max = Math.max(
                    1,
                    ...metrics.breakdowns.demand_by_product.map(
                      (r) => r.leads + r.configurations,
                    ),
                  );
                  return (
                    <BarRow
                      key={row.product_slug}
                      label={`${row.product_slug} (${row.leads} leads, ${row.configurations} configs)`}
                      value={total}
                      max={max}
                    />
                  );
                })}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Conversion Funnel (Unique Visitors)</CardTitle>
                <CardDescription>{metrics.visitor_counting_method}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {metrics.breakdowns.funnel.map((step) => {
                  const max = Math.max(
                    1,
                    ...metrics.breakdowns.funnel.map((f) => f.unique_visitors),
                  );
                  return (
                    <BarRow
                      key={step.step}
                      label={step.step}
                      value={step.unique_visitors}
                      max={max}
                    />
                  );
                })}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Purchase Intent &amp; Preferred Regions</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2.5">
                  {metrics.breakdowns.purchase_intent.map((item) => {
                    const max = Math.max(
                      1,
                      ...metrics.breakdowns.purchase_intent.map((i) => i.count),
                    );
                    return (
                      <BarRow
                        key={item.intent}
                        label={PURCHASE_INTENT_LABELS[item.intent]}
                        value={item.count}
                        max={max}
                      />
                    );
                  })}
                </div>
                <div className="border-t border-[#335058] pt-4">
                  <div className="df-tag mb-2 text-[#80F1CC]">Declared Regions</div>
                  {metrics.breakdowns.demand_by_region.length === 0 ? (
                    <p className="text-xs text-[#BDD1D6]">No regional preferences recorded yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {metrics.breakdowns.demand_by_region.map((reg) => {
                        const max = Math.max(
                          1,
                          ...metrics.breakdowns.demand_by_region.map((r) => r.count),
                        );
                        return (
                          <BarRow
                            key={reg.region}
                            label={reg.region}
                            value={reg.count}
                            max={max}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Hardware Demand &amp; Legacy SQLite Votes</CardTitle>
                <CardDescription>
                  Storage driver: <code className="text-[#80F1CC]">{metrics.storage_driver}</code>
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div className="df-tabular grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-[12px] border border-[#335058] bg-[#07191F] p-3">
                    <div className="text-xs text-[#BDD1D6]">Avg CPU</div>
                    <div className="mt-1 font-mono text-lg font-bold">
                      {metrics.breakdowns.hardware_demand.avg_cpu ?? '—'}
                    </div>
                  </div>
                  <div className="rounded-[12px] border border-[#335058] bg-[#07191F] p-3">
                    <div className="text-xs text-[#BDD1D6]">Avg RAM</div>
                    <div className="mt-1 font-mono text-lg font-bold">
                      {metrics.breakdowns.hardware_demand.avg_ram_gb !== null
                        ? `${metrics.breakdowns.hardware_demand.avg_ram_gb} GB`
                        : '—'}
                    </div>
                  </div>
                  <div className="rounded-[12px] border border-[#335058] bg-[#07191F] p-3">
                    <div className="text-xs text-[#BDD1D6]">Avg SSD</div>
                    <div className="mt-1 font-mono text-lg font-bold">
                      {metrics.breakdowns.hardware_demand.avg_storage_gb !== null
                        ? `${metrics.breakdowns.hardware_demand.avg_storage_gb} GB`
                        : '—'}
                    </div>
                  </div>
                  <div className="rounded-[12px] border border-[#335058] bg-[#07191F] p-3">
                    <div className="text-xs text-[#BDD1D6]">Backups</div>
                    <div className="mt-1 font-mono text-lg font-bold">
                      {metrics.breakdowns.hardware_demand.backup_adoption_percent !== null
                        ? `${metrics.breakdowns.hardware_demand.backup_adoption_percent}%`
                        : '—'}
                    </div>
                  </div>
                </div>

                <div className="rounded-[12px] border border-[#335058] bg-[#07191F] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="df-tag text-[#80F1CC]">Historical Preview Votes</span>
                    <Badge variant="neutral">{metrics.legacy_sqlite_votes.total_votes} votes</Badge>
                  </div>
                  <p className="mt-1 text-xs text-[#BDD1D6]">{metrics.legacy_sqlite_votes.note}</p>
                  <ul className="mt-2 space-y-1 text-xs text-[#F3F9F7]">
                    {metrics.legacy_sqlite_votes.rows.map((row) => (
                      <li key={row.id} className="df-tabular flex justify-between font-mono">
                        <span>
                          {row.plan_name} ({row.timing})
                        </span>
                        <span>{row.total_votes}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
