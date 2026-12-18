import type {
  IntegrationProvider,
  RuntimeMode,
  V2IntegrationSummary,
  V2PlatformRuntimeConfig,
} from '@regina/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Label,
  Select,
  SkeletonBlock,
  Switch,
  buttonVariants,
} from '@regina/ui';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  KeyRound,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../lib/api';
import { getRouteMeta } from '../lib/brand';
import { useDocumentMeta } from '../lib/seo';
import { v2Api } from '../lib/v2-api';

type ProviderGroup = 'Infrastructure' | 'Billing' | 'AI Models' | 'Notifications & Deploy';

interface ProviderSpec {
  key: IntegrationProvider;
  group: ProviderGroup;
  label: string;
  fields: string[];
  note: string;
}

const PROVIDERS: ProviderSpec[] = [
  {
    key: 'hetzner',
    group: 'Infrastructure',
    label: 'Hetzner Cloud',
    fields: ['token'],
    note: 'Client-only project token. Keep platform host infrastructure outside this project.',
  },
  {
    key: 'cloudflare_dns',
    group: 'Infrastructure',
    label: 'Cloudflare DNS',
    fields: ['api_token'],
    note: 'Zone-scoped token limited to the configured DNS zone.',
  },
  {
    key: 'stripe',
    group: 'Billing',
    label: 'Stripe Billing',
    fields: ['publishable_key', 'secret_key', 'webhook_secret'],
    note: 'Scoped per environment. Production mode rejects sk_test_/pk_test_ keys.',
  },
  {
    key: 'openai',
    group: 'AI Models',
    label: 'OpenAI',
    fields: ['api_key'],
    note: 'Primary or secondary AI proposal provider with atomic budget caps.',
  },
  {
    key: 'deepseek',
    group: 'AI Models',
    label: 'DeepSeek',
    fields: ['api_key'],
    note: 'Alternative AI proposal provider using the identical normalized schema.',
  },
  {
    key: 'email',
    group: 'Notifications & Deploy',
    label: 'SMTP / Resend Email',
    fields: ['api_key'],
    note: 'Sender validation required before enabling live external registration.',
  },
  {
    key: 'github',
    group: 'Notifications & Deploy',
    label: 'GitHub App (Post-Pilot P1)',
    fields: ['app_id', 'private_key', 'webhook_secret'],
    note: 'Repository-scoped access enabled after pilot.',
  },
];

const PROVIDER_GROUPS: ProviderGroup[] = [
  'Infrastructure',
  'Billing',
  'AI Models',
  'Notifications & Deploy',
];

function StatusPill({ status }: { status: string }) {
  if (status === 'active') {
    return (
      <Badge variant="mint">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        Active
      </Badge>
    );
  }
  if (status === 'failed') {
    return (
      <Badge variant="danger">
        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
        Failed
      </Badge>
    );
  }
  if (status === 'pending_test') {
    return (
      <Badge variant="warn">
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        Pending test
      </Badge>
    );
  }
  return <Badge variant="neutral">{status}</Badge>;
}

export function AdminIntegrationsPage() {
  const [runtime, setRuntime] = React.useState<V2PlatformRuntimeConfig | null>(null);
  const [integrations, setIntegrations] = React.useState<V2IntegrationSummary[]>([]);
  const [overview, setOverview] = React.useState<Record<string, unknown> | null>(null);
  const [selectedEnv, setSelectedEnv] = React.useState<RuntimeMode>('simulation');
  const [selectedProvider, setSelectedProvider] = React.useState<IntegrationProvider>('hetzner');
  const [alias, setAlias] = React.useState('');
  const [secretValues, setSecretValues] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

  const meta = getRouteMeta('/admin/integrations');
  useDocumentMeta({
    title: meta.title,
    description: meta.description,
    canonicalPath: '/admin/integrations',
    noindex: true,
  });

  const loadData = React.useCallback(async () => {
    setError(null);
    try {
      const [rtRes, intRes, ovRes] = await Promise.all([
        v2Api.adminGetRuntime(),
        v2Api.adminListIntegrations(),
        v2Api.adminOverview(),
      ]);
      setRuntime(rtRes.runtime);
      setIntegrations(intRes.integrations);
      setOverview(ovRes);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? `${err.message} (Sign in at /auth with a platform administrator account and verified 2FA.)`
          : 'Unable to load administrative console.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  const currentProviderMeta = PROVIDERS.find((p) => p.key === selectedProvider)!;

  const handleSave = async (rotate: boolean) => {
    setError(null);
    setNotice(null);
    try {
      if (rotate) {
        const res = await v2Api.adminRotateIntegration(selectedProvider, {
          environment: selectedEnv,
          alias: alias || `${selectedProvider}-${selectedEnv}-rotated`,
          secrets: secretValues,
        });
        setNotice(
          `${selectedEnv === 'simulation' ? '[Simulated check only] ' : ''}Safe rotation complete (active v${res.active_version}): ${res.summary}`,
        );
      } else {
        await v2Api.adminSaveIntegration(selectedProvider, {
          environment: selectedEnv,
          alias: alias || `${selectedProvider}-${selectedEnv}`,
          secrets: secretValues,
        });
        setNotice(
          'Step 1 complete: write-only secret saved as pending version. Next, run Read-Only Test before activating.',
        );
      }
      setSecretValues({});
      setAlias('');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not store secret.');
    }
  };

  return (
    <div className="df-container py-12">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="mint">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Platform Admin · 2FA Enforced
            </Badge>
            {runtime?.mode === 'simulation' && (
              <Badge variant="warn">Simulation checks only — not live validation</Badge>
            )}
          </div>
          <h1 className="df-h2 text-[#F3F9F7]">Integrations &amp; Runtime Controls</h1>
          <p className="df-measure text-sm text-[#BDD1D6]">
            Secrets are strictly write-only and encrypted with per-version AES-256-GCM DEKs. Save,
            read-only Test, and Activation are separated deliberately.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link to="/admin" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            V1 Validation Insights
          </Link>
          <Button type="button" variant="secondary" size="sm" onClick={() => void loadData()}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="error" className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <span>{error}</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => void loadData()}>
            Retry
          </Button>
        </Alert>
      )}
      {notice && <Alert variant="success" className="mb-6">{notice}</Alert>}

      {loading && (
        <div className="space-y-4" aria-busy="true" aria-label="Loading admin controls">
          <SkeletonBlock className="h-40 w-full" />
          <SkeletonBlock className="h-72 w-full" />
        </div>
      )}

      {!loading && runtime && (
        <div className="space-y-8">
          {/* Runtime Mode & Kill Switch */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-[#80F1CC]" aria-hidden="true" />
                Environment Mode, Quotas &amp; Emergency Kill Switch
              </CardTitle>
              <CardDescription>
                Default mode is Simulation (zero outbound paid calls). Production requires verified
                live-mode Stripe and Hetzner integrations.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-6 min-[900px]:grid-cols-3">
              <div>
                <Label htmlFor="rt-mode" className="mb-2">
                  Active Mode
                </Label>
                <Select
                  id="rt-mode"
                  value={runtime.mode}
                  onChange={async (e) => {
                    setError(null);
                    try {
                      const res = await v2Api.adminUpdateRuntime({
                        mode: e.target.value as RuntimeMode,
                      });
                      setRuntime(res.runtime);
                      setNotice(`Mode updated to ${res.runtime.mode}.`);
                    } catch (err) {
                      setError(err instanceof ApiError ? err.message : 'Mode switch blocked.');
                    }
                  }}
                >
                  <option value="simulation">Simulation (Local Deterministic)</option>
                  <option value="staging">Staging (Test Keys)</option>
                  <option value="production">Production (Gated)</option>
                </Select>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-[12px] border border-[#F87171]/55 bg-[#451A22] px-4 py-3">
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-[#FECACA]">
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Emergency Kill Switch
                  </div>
                  <div className="mt-0.5 text-xs text-[#FECACA]/85">
                    Blocks new orders &amp; provisioning; keeps support &amp; refunds active.
                  </div>
                </div>
                <Switch
                  checked={runtime.kill_switch}
                  aria-label="Toggle emergency kill switch"
                  onCheckedChange={async (next) => {
                    const res = await v2Api.adminUpdateRuntime({ kill_switch: next });
                    setRuntime(res.runtime);
                    setNotice(next ? 'Emergency kill switch ACTIVATED.' : 'Kill switch cleared.');
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    const r = await v2Api.adminSyncCatalog();
                    setNotice(`Synchronised ${r.synced_count} V2 catalogue plans.`);
                  }}
                >
                  Sync Catalogue
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    const r = await v2Api.adminReconcile();
                    setNotice(`Reconciliation finished: ${JSON.stringify(r.reconciliation)}`);
                    await loadData();
                  }}
                >
                  Reconcile Inventory
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    const r = await v2Api.adminDrainWorker();
                    setNotice(`Worker drained ${r.processed} job(s).`);
                    await loadData();
                  }}
                >
                  Drain Outbox
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Write-Only Credential Vault + Grouped Provider Status */}
          <div className="grid grid-cols-1 gap-6 min-[1200px]:grid-cols-12">
            {/* Step 1: Write-Only Save */}
            <Card className="min-[1200px]:col-span-5">
              <CardHeader>
                <p className="df-tag text-[#80F1CC]">Step 1 / Save (Write-Only)</p>
                <CardTitle className="flex items-center gap-2">
                  <KeyRound className="h-5 w-5 text-[#80F1CC]" aria-hidden="true" />
                  Store or Rotate Secret
                </CardTitle>
                <CardDescription>{currentProviderMeta.note}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {selectedEnv === 'simulation' && (
                  <Alert variant="warn" className="text-xs">
                    Simulation environment runs synthetic read-only checks only—never enter live
                    production API keys here.
                  </Alert>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="int-env" className="mb-2">
                      Environment
                    </Label>
                    <Select
                      id="int-env"
                      value={selectedEnv}
                      onChange={(e) => setSelectedEnv(e.target.value as RuntimeMode)}
                    >
                      <option value="simulation">simulation</option>
                      <option value="staging">staging</option>
                      <option value="production">production</option>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="int-prov" className="mb-2">
                      Provider
                    </Label>
                    <Select
                      id="int-prov"
                      value={selectedProvider}
                      onChange={(e) => {
                        setSelectedProvider(e.target.value as IntegrationProvider);
                        setSecretValues({});
                      }}
                    >
                      {PROVIDER_GROUPS.map((group) => (
                        <optgroup key={group} label={group}>
                          {PROVIDERS.filter((p) => p.group === group).map((p) => (
                            <option key={p.key} value={p.key}>
                              {p.label}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </Select>
                  </div>
                </div>

                <div>
                  <Label htmlFor="int-alias" className="mb-2">
                    Alias (non-secret label)
                  </Label>
                  <Input
                    id="int-alias"
                    placeholder="e.g. Hetzner Sandbox Dec-2026"
                    value={alias}
                    onChange={(e) => setAlias(e.target.value)}
                  />
                </div>

                {currentProviderMeta.fields.map((field) => (
                  <div key={field}>
                    <Label htmlFor={`sec-${field}`} className="mb-2">
                      {field}{' '}
                      <span className="text-xs font-normal text-[#BDD1D6]">(write-only)</span>
                    </Label>
                    <Input
                      id={`sec-${field}`}
                      type="password"
                      autoComplete="off"
                      placeholder={`Enter ${field}`}
                      value={secretValues[field] || ''}
                      onChange={(e) =>
                        setSecretValues((prev) => ({ ...prev, [field]: e.target.value }))
                      }
                    />
                  </div>
                ))}

                <div className="flex flex-wrap gap-3 pt-2">
                  <Button type="button" onClick={() => void handleSave(false)}>
                    Save Pending Version
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => void handleSave(true)}>
                    Safe Rotate
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Step 2 & 3: Grouped Providers with Separate Test vs Activate */}
            <div className="space-y-5 min-[1200px]:col-span-7">
              {PROVIDER_GROUPS.map((group) => {
                const groupProviders = PROVIDERS.filter((p) => p.group === group);
                const groupItems = integrations.filter((item) =>
                  groupProviders.some((p) => p.key === item.provider),
                );
                return (
                  <Card key={group}>
                    <CardHeader>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="df-tag text-[#80F1CC]">{group}</p>
                          <CardTitle className="mt-1 text-lg">
                            {groupProviders.map((p) => p.label).join(' · ')}
                          </CardTitle>
                        </div>
                        <Badge variant="neutral">{groupItems.length} version(s)</Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {groupItems.length === 0 ? (
                        <EmptyState
                          title={`No ${group.toLowerCase()} credentials saved`}
                          description="Simulation mode uses deterministic local providers until a credential version is saved on the left."
                        />
                      ) : (
                        groupItems.map((item) => (
                          <div
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-4 rounded-[12px] border border-[#335058] bg-[#07191F] p-4"
                          >
                            <div className="min-w-0 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-[#F3F9F7]">
                                  {item.provider} v{item.version}
                                </span>
                                <Badge variant="neutral">{item.environment}</Badge>
                                <StatusPill status={item.status} />
                              </div>
                              <div className="text-xs text-[#BDD1D6]">
                                Alias: <strong className="text-[#F3F9F7]">{item.alias}</strong> ·
                                Last check:{' '}
                                {item.last_tested_at
                                  ? new Date(item.last_tested_at).toLocaleString('en-GB')
                                  : 'Never tested'}
                              </div>
                              <div className="text-xs text-[#8FAAB1]">
                                {item.last_test_summary || 'Awaiting read-only check'}
                                {item.environment === 'simulation'
                                  ? ' (Simulated check only — not live external validation)'
                                  : ''}
                              </div>
                            </div>

                            {/* Strictly separated Test (read-only) vs Activate vs Disable */}
                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={async () => {
                                  const r = await v2Api.adminTestIntegration(
                                    item.provider,
                                    item.environment,
                                    false,
                                  );
                                  setNotice(
                                    `${item.environment === 'simulation' ? '[Simulated check only — not live validation] ' : ''}${r.summary}`,
                                  );
                                  await loadData();
                                }}
                              >
                                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                                Test (Read-Only)
                              </Button>

                              {item.status !== 'active' && (
                                <Button
                                  type="button"
                                  variant="primary"
                                  size="sm"
                                  onClick={async () => {
                                    const r = await v2Api.adminTestIntegration(
                                      item.provider,
                                      item.environment,
                                      true,
                                    );
                                    setNotice(`Activated (${r.status}): ${r.summary}`);
                                    await loadData();
                                  }}
                                >
                                  <Play className="h-4 w-4" aria-hidden="true" />
                                  Activate
                                </Button>
                              )}

                              {item.status === 'active' && (
                                <Button
                                  type="button"
                                  variant="danger"
                                  size="sm"
                                  onClick={async () => {
                                    await v2Api.adminDisableIntegration(
                                      item.provider,
                                      item.environment,
                                    );
                                    setNotice(
                                      `Disabled ${item.provider} (${item.environment}).`,
                                    );
                                    await loadData();
                                  }}
                                >
                                  Disable
                                </Button>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>

          {/* Alerts & Audit Trail */}
          {overview && (
            <div className="grid grid-cols-1 gap-6 min-[900px]:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>
                    Operational Alerts (
                    {Array.isArray(overview.alerts) ? overview.alerts.length : 0})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {Array.isArray(overview.alerts) && overview.alerts.length > 0 ? (
                    (overview.alerts as Record<string, unknown>[]).slice(0, 10).map((a) => (
                      <div
                        key={String(a.id)}
                        className="rounded-[10px] border border-[#F87171]/45 bg-[#451A22]/60 p-3"
                      >
                        <div className="font-semibold text-[#FECACA]">
                          [{String(a.severity)}] {String(a.code)}
                        </div>
                        <div className="mt-1 text-[#F3F9F7]">{String(a.message)}</div>
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-[#BDD1D6]">No open operational alerts.</p>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>
                    Recent Audit Trail (
                    {Array.isArray(overview.audit_logs) ? overview.audit_logs.length : 0})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {Array.isArray(overview.audit_logs) &&
                    (overview.audit_logs as Record<string, unknown>[]).slice(0, 10).map((log) => (
                      <div
                        key={String(log.id)}
                        className="flex flex-wrap justify-between gap-2 rounded-[10px] border border-[#335058] bg-[#07191F] px-3 py-2.5"
                      >
                        <span className="font-mono text-[#F3F9F7]">{String(log.action)}</span>
                        <span className="font-semibold text-[#80F1CC]">{String(log.outcome)}</span>
                      </div>
                    ))}
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
