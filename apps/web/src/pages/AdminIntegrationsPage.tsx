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
  Input,
  Label,
  Select,
  Switch,
} from '@regina/ui';
import { AlertTriangle, CheckCircle2, KeyRound, RefreshCw, ShieldAlert } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../lib/api';
import { useDocumentMeta } from '../lib/seo';
import { v2Api } from '../lib/v2-api';

const PROVIDERS: { key: IntegrationProvider; label: string; fields: string[]; note: string }[] = [
  {
    key: 'hetzner',
    label: 'Hetzner Cloud',
    fields: ['token'],
    note: 'Client-only project token. Keep Regina platform & SceneRush outside this project.',
  },
  {
    key: 'stripe',
    label: 'Stripe Billing',
    fields: ['publishable_key', 'secret_key', 'webhook_secret'],
    note: 'Scoped per environment. Production mode rejects sk_test_/pk_test_ keys.',
  },
  {
    key: 'openai',
    label: 'OpenAI',
    fields: ['api_key'],
    note: 'Primary or secondary AI proposal provider with budget caps.',
  },
  {
    key: 'deepseek',
    label: 'DeepSeek',
    fields: ['api_key'],
    note: 'Alternative AI proposal provider using the exact same normalized schema.',
  },
  {
    key: 'cloudflare_dns',
    label: 'Cloudflare DNS',
    fields: ['api_token'],
    note: 'Zone-scoped token limited to the configured DNS zone.',
  },
  {
    key: 'email',
    label: 'SMTP / Resend Email',
    fields: ['api_key'],
    note: 'Sender validation required before enabling live user registration.',
  },
  {
    key: 'github',
    label: 'GitHub App (Post-Pilot P1)',
    fields: ['app_id', 'private_key', 'webhook_secret'],
    note: 'Repository-scoped access enabled after pilot.',
  },
];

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

  useDocumentMeta(
    'Admin Integrations & Kill Switch · Regina Cloud V2',
    'Write-only envelope-encrypted provider secrets, read-only connection checks, safe rotation, and runtime controls.',
  );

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
        setNotice(`Safe rotation complete (active v${res.active_version}): ${res.summary}`);
      } else {
        await v2Api.adminSaveIntegration(selectedProvider, {
          environment: selectedEnv,
          alias: alias || `${selectedProvider}-${selectedEnv}`,
          secrets: secretValues,
        });
        setNotice('Write-only secret encrypted with per-version DEK. Run Read-Only Test to activate.');
      }
      setSecretValues({});
      setAlias('');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not store secret.');
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <Badge variant="indigo">Platform Administration · 2FA Enforced</Badge>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#F8FAFC]">
            Integrations, Envelope Vault &amp; Operational Controls
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Secrets are strictly write-only and encrypted with AES-256-GCM per-version DEKs wrapped
            by external KMS.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            to="/admin"
            className="inline-flex h-10 items-center rounded-xl border border-[#33415E] px-4 text-xs font-semibold text-[#CBD5E1] hover:bg-[#111827]"
          >
            V1 Validation Insights
          </Link>
          <Button type="button" variant="secondary" size="sm" onClick={() => void loadData()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      {error && <Alert variant="error" className="mb-6">{error}</Alert>}
      {notice && <Alert variant="success" className="mb-6">{notice}</Alert>}

      {!loading && runtime && (
        <div className="space-y-8">
          {/* Runtime Mode & Kill Switch */}
          <Card className="border-[#364466]">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-[#22D3EE]" aria-hidden="true" />
                Environment Mode, Quotas &amp; Emergency Kill Switch
              </CardTitle>
              <CardDescription>
                Default mode is Simulation (zero outbound paid calls). Production requires verified
                live-mode Stripe and Hetzner integrations.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-6 md:grid-cols-3">
              <div>
                <Label htmlFor="rt-mode" className="mb-1.5">Active Mode</Label>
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

              <div className="flex items-center justify-between rounded-xl border border-[#F87171]/40 bg-[#7F1D1D]/20 px-4 py-3">
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-[#FECACA]">
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    Emergency Kill Switch
                  </div>
                  <div className="text-xs text-[#FCA5A5]">
                    Blocks new orders &amp; provisioning; keeps support &amp; refunds active.
                  </div>
                </div>
                <Switch
                  checked={runtime.kill_switch}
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
                    setNotice(`Synchronised ${r.synced_count} catalog plans.`);
                  }}
                >
                  Sync Catalog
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

          {/* Write-Only Secret Manager */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <KeyRound className="h-5 w-5 text-[#22D3EE]" aria-hidden="true" />
                  Save or Rotate Credential (Write-Only)
                </CardTitle>
                <CardDescription>{currentProviderMeta.note}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="int-env" className="mb-1">Environment</Label>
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
                    <Label htmlFor="int-prov" className="mb-1">Provider</Label>
                    <Select
                      id="int-prov"
                      value={selectedProvider}
                      onChange={(e) => {
                        setSelectedProvider(e.target.value as IntegrationProvider);
                        setSecretValues({});
                      }}
                    >
                      {PROVIDERS.map((p) => (
                        <option key={p.key} value={p.key}>
                          {p.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                <div>
                  <Label htmlFor="int-alias" className="mb-1">Alias (non-secret label)</Label>
                  <Input
                    id="int-alias"
                    placeholder="e.g. Hetzner Pilot Key Dec-2026"
                    value={alias}
                    onChange={(e) => setAlias(e.target.value)}
                  />
                </div>

                {currentProviderMeta.fields.map((field) => (
                  <div key={field}>
                    <Label htmlFor={`sec-${field}`} className="mb-1">
                      {field} <span className="text-xs text-[#94A3B8]">(write-only)</span>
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

                <div className="flex flex-wrap gap-2">
                  <Button type="button" onClick={() => void handleSave(false)}>
                    Save Pending Version
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => void handleSave(true)}>
                    Test &amp; Safe Rotate
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Stored Integration Versions (Metadata Only — ZERO Secrets!) */}
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle>Stored Credential Versions (Metadata Only)</CardTitle>
                <CardDescription>
                  Plaintext secrets are never returned after saving. Test read-only before
                  activating.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {integrations.length === 0 ? (
                  <p className="text-sm text-[#94A3B8]">
                    No credentials saved yet (Simulation mode uses local deterministic providers).
                  </p>
                ) : (
                  integrations.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#243049] bg-[#0B1220] p-4"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[#F8FAFC]">
                            {item.provider} ({item.environment}) v{item.version}
                          </span>
                          <Badge variant={item.status === 'active' ? 'success' : 'neutral'}>
                            {item.status}
                          </Badge>
                          <span className="text-xs text-[#94A3B8]">{item.alias}</span>
                        </div>
                        <div className="mt-1 text-xs text-[#CBD5E1]">
                          {item.last_test_summary || 'Not tested yet'}
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={async () => {
                            const r = await v2Api.adminTestIntegration(
                              item.provider,
                              item.environment,
                            );
                            setNotice(r.summary);
                            await loadData();
                          }}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Test
                        </Button>
                        {item.status === 'active' && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={async () => {
                              await v2Api.adminDisableIntegration(item.provider, item.environment);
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
          </div>

          {/* Alerts & Audit Summary */}
          {overview && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>
                    Operational Alerts ({Array.isArray(overview.alerts) ? overview.alerts.length : 0})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {Array.isArray(overview.alerts) && overview.alerts.length > 0 ? (
                    (overview.alerts as Record<string, unknown>[]).slice(0, 10).map((a) => (
                      <div key={String(a.id)} className="rounded-lg border border-[#33415E] bg-[#0B1220] p-3">
                        <div className="font-semibold text-[#FCA5A5]">
                          [{String(a.severity)}] {String(a.code)}
                        </div>
                        <div className="mt-1 text-[#CBD5E1]">{String(a.message)}</div>
                      </div>
                    ))
                  ) : (
                    <p className="text-[#94A3B8]">No open operational alerts.</p>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>
                    Recent Audit Trail ({Array.isArray(overview.audit_logs) ? overview.audit_logs.length : 0})
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  {Array.isArray(overview.audit_logs) &&
                    (overview.audit_logs as Record<string, unknown>[]).slice(0, 10).map((log) => (
                      <div key={String(log.id)} className="flex justify-between gap-2 rounded-lg border border-[#1E293B] bg-[#0B1220] px-3 py-2">
                        <span className="font-mono text-[#E2E8F0]">{String(log.action)}</span>
                        <span className="text-[#22D3EE]">{String(log.outcome)}</span>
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
