import type { V2AiProposal, V2CatalogPlan, V2Quote, V2QuoteBreakdown, V2SshKey } from '@regina/types';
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
  Textarea,
  cn,
} from '@regina/ui';
import { formatGbpMinor } from '@regina/validation/client';
import {
  Bot,
  CreditCard,
  HelpCircle,
  KeyRound,
  LogOut,
  Power,
  RefreshCw,
  Server,
  Shield,
  Sliders,
  Trash2,
} from 'lucide-react';
import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../lib/api';
import { useDocumentMeta } from '../lib/seo';
import { setV2SessionToken, v2Api } from '../lib/v2-api';

type DashTab = 'create' | 'servers' | 'keys' | 'billing' | 'account' | 'support';

export function DashboardPage() {
  const navigate = useNavigate();
  const [tab, setTab] = React.useState<DashTab>('create');
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const [me, setMe] = React.useState<Awaited<ReturnType<typeof v2Api.getMe>> | null>(null);
  const [plans, setPlans] = React.useState<V2CatalogPlan[]>([]);
  const [templates, setTemplates] = React.useState<
    { slug: string; name: string; pilot_enabled: boolean; description: string }[]
  >([]);
  const [sshKeys, setSshKeys] = React.useState<V2SshKey[]>([]);
  const [orders, setOrders] = React.useState<Record<string, unknown>[]>([]);
  const [servers, setServers] = React.useState<Record<string, unknown>[]>([]);
  const [members, setMembers] = React.useState<Record<string, unknown>[]>([]);
  const [tickets, setTickets] = React.useState<Record<string, unknown>[]>([]);

  // AI & Manual Configurator state
  const [aiPrompt, setAiPrompt] = React.useState(
    'I need Spring Boot, PostgreSQL and Docker for under £20/month.',
  );
  const [aiProvider, setAiProvider] = React.useState<'auto' | 'openai' | 'deepseek' | 'simulated'>('auto');
  const [aiProposal, setAiProposal] = React.useState<{
    proposal: V2AiProposal;
    preview_breakdown: V2QuoteBreakdown;
    formatted_total: string;
  } | null>(null);

  const [planSlug, setPlanSlug] = React.useState('starter');
  const [location, setLocation] = React.useState('nbg1');
  const [image, setImage] = React.useState('ubuntu-24.04');
  const [selectedTemplates, setSelectedTemplates] = React.useState<string[]>(['docker', 'postgresql', 'java']);
  const [managedStack, setManagedStack] = React.useState(true);
  const [backup, setBackup] = React.useState(false);
  const [includeIpv4, setIncludeIpv4] = React.useState(false);

  const [activeQuote, setActiveQuote] = React.useState<(V2Quote & { formatted_total: string }) | null>(null);
  const [selectedSshKeyId, setSelectedSshKeyId] = React.useState('');
  const [serverName, setServerName] = React.useState('');
  const [acceptTerms, setAcceptTerms] = React.useState(false);

  // SSH Key form
  const [newKeyName, setNewKeyName] = React.useState('');
  const [newKeyPublic, setNewKeyPublic] = React.useState('');

  // Support ticket form
  const [ticketSubject, setTicketSubject] = React.useState('');
  const [ticketMessage, setTicketMessage] = React.useState('');
  const [ticketCorr, setTicketCorr] = React.useState('');

  // 2FA setup
  const [totpSecret, setTotpSecret] = React.useState<string | null>(null);
  const [totpVerifyCode, setTotpVerifyCode] = React.useState('');

  // Delete confirmation tokens
  const [pendingDeleteTokens, setPendingDeleteTokens] = React.useState<Record<string, string>>({});

  useDocumentMeta(
    'Dashboard · Regina Cloud V2 Managed Servers',
    'AI server assistant, GBP quote builder, managed VPS lifecycle, SSH keys, billing, and support.',
  );

  const loadAll = React.useCallback(async () => {
    setError(null);
    try {
      const meRes = await v2Api.getMe();
      setMe(meRes);
      const [catRes, keysRes, ordRes, srvRes, memRes, tktRes] = await Promise.all([
        v2Api.getCatalog(),
        v2Api.listSshKeys(),
        v2Api.listOrders(),
        v2Api.listServers(),
        v2Api.listMembers(),
        v2Api.listTickets(),
      ]);
      setPlans(catRes.plans);
      setTemplates(catRes.templates);
      setSshKeys(keysRes.ssh_keys);
      if (keysRes.ssh_keys[0] && !selectedSshKeyId) {
        setSelectedSshKeyId(keysRes.ssh_keys[0].id);
      }
      setOrders(ordRes.orders);
      setServers(srvRes.servers);
      setMembers(memRes.members);
      setTickets(tktRes.tickets);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setV2SessionToken(null);
        navigate('/auth', { replace: true });
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [navigate, selectedSshKeyId]);

  React.useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleAskAi = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await v2Api.proposeWithAi({
        prompt: aiPrompt,
        preferred_provider: aiProvider,
        allow_fallback: true,
      });
      setAiProposal(res);
      setPlanSlug(res.proposal.plan);
      setLocation(res.proposal.location);
      setImage(res.proposal.image);
      setSelectedTemplates(res.proposal.templates);
      setManagedStack(res.proposal.managed_stack);
      setBackup(res.proposal.backup);
      setIncludeIpv4(res.proposal.include_ipv4);
      setActiveQuote(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'AI proposal failed—use the manual configurator below.');
    }
  };

  const handleCreateQuote = async () => {
    setError(null);
    setNotice(null);
    try {
      const res = await v2Api.createQuote({
        plan_slug: planSlug,
        location,
        image,
        templates: selectedTemplates,
        managed_stack: managedStack,
        backup,
        include_ipv4: includeIpv4,
      });
      setActiveQuote(res.quote);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not emit quote.');
    }
  };

  const handleConfirmOrder = async () => {
    if (!activeQuote) return;
    setError(null);
    setNotice(null);
    if (!selectedSshKeyId) {
      setError('Add and select an SSH public key first (in the SSH Keys tab).');
      return;
    }
    if (!acceptTerms) {
      setError('Please confirm the quoted GBP price, renewal period, and cancellation policy.');
      return;
    }
    try {
      const ordRes = await v2Api.createOrder({
        quote_id: activeQuote.id,
        ssh_key_id: selectedSshKeyId,
        expected_total_gbp_minor: activeQuote.breakdown.total_gbp_minor,
        expected_quote_version: activeQuote.version,
        accept_terms: true,
        server_name: serverName.trim() || undefined,
      });
      const orderId = String(ordRes.order.id);
      await v2Api.createCheckout(orderId);
      setNotice(
        'Order created and Checkout session prepared. Complete simulated payment below (in Simulation mode) or via Stripe Checkout to trigger provisioning.',
      );
      setActiveQuote(null);
      setTab('billing');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Order creation failed.');
    }
  };

  const handleSimulatePay = async (orderId: string) => {
    setError(null);
    setNotice(null);
    try {
      await v2Api.simulatePayment(orderId);
      setNotice('Signed simulated webhook processed and server provisioned cleanly.');
      await loadAll();
      setTab('servers');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Simulated payment failed.');
    }
  };

  const handleAddKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await v2Api.createSshKey(newKeyName, newKeyPublic);
      setNewKeyName('');
      setNewKeyPublic('');
      setSelectedSshKeyId(res.ssh_key.id);
      setNotice(`SSH public key saved (${res.ssh_key.fingerprint}).`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save SSH key.');
    }
  };

  const handleServerAction = async (serverId: string, action: string, token?: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await v2Api.serverAction(serverId, { action, confirmation_token: token });
      if (action === 'request_delete' && typeof res.confirmation_token === 'string') {
        setPendingDeleteTokens((prev) => ({ ...prev, [serverId]: String(res.confirmation_token) }));
        setNotice('Deletion token issued (expires in 10 min). Confirm deletion to take a final backup and delete.');
      } else if (typeof res.billing_notice === 'string') {
        setNotice(res.billing_notice);
      } else {
        setNotice(`Action "${action}" completed.`);
      }
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Server action failed.');
    }
  };

  const handleLogout = async () => {
    await v2Api.logout().catch(() => undefined);
    setV2SessionToken(null);
    navigate('/auth');
  };

  if (loading || !me) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 text-center text-sm text-[#94A3B8]">
        Loading Regina Cloud V2 workspace...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Mode & Safety Banner */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#243049] bg-[#0B1220] px-5 py-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={me.runtime_mode === 'simulation' ? 'cyan' : 'success'}>
              {me.runtime_mode === 'simulation'
                ? 'SIMULATION MODE · No real charges or paid cloud calls'
                : `ENVIRONMENT: ${me.runtime_mode.toUpperCase()}`}
            </Badge>
            {me.kill_switch && <Badge variant="neutral">EMERGENCY KILL SWITCH ACTIVE</Badge>}
            {!me.user.email_verified_at && <Badge variant="indigo">Email verification pending</Badge>}
          </div>
          <h1 className="text-2xl font-bold text-[#F8FAFC]">{me.organization.name}</h1>
          <p className="text-xs text-[#94A3B8]">
            Signed in as {me.user.email} ({me.organization.role})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {me.user.platform_role !== 'customer' && (
            <Link
              to="/admin/integrations"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#6366F1] bg-[#6366F1]/15 px-3.5 text-xs font-semibold text-[#C7D2FE] hover:bg-[#6366F1]/25"
            >
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              Admin Integrations
            </Link>
          )}
          <Button type="button" variant="secondary" size="sm" onClick={() => void loadAll()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => void handleLogout()}>
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign Out
          </Button>
        </div>
      </div>

      {!me.user.email_verified_at && (
        <Alert variant="info" className="mb-6">
          Your email is not verified yet. Server creation is blocked until verified—open{' '}
          <Link to="/auth" className="underline">
            /auth → Verify
          </Link>{' '}
          or request a fresh link.
        </Alert>
      )}
      {error && <Alert variant="error" className="mb-6">{error}</Alert>}
      {notice && <Alert variant="success" className="mb-6">{notice}</Alert>}

      {/* Dashboard Navigation Tabs */}
      <div className="mb-8 flex flex-wrap gap-2 border-b border-[#1E293B] pb-3">
        {(
          [
            ['create', 'AI Assistant & Configurator', Bot],
            ['servers', `My Servers (${servers.length})`, Server],
            ['keys', `SSH Keys & Apps (${sshKeys.length})`, KeyRound],
            ['billing', `Usage & Billing (${orders.length})`, CreditCard],
            ['account', 'Account & 2FA', Shield],
            ['support', `Help (${tickets.length})`, HelpCircle],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={cn(
              'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors',
              tab === id
                ? 'bg-[#5146CE] text-white'
                : 'border border-[#243049] bg-[#111827] text-[#CBD5E1] hover:border-[#22D3EE]',
            )}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: AI ASSISTANT & MANUAL CONFIGURATOR */}
      {tab === 'create' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* AI Assistant */}
          <Card className="lg:col-span-6">
            <CardHeader>
              <Badge variant="cyan" className="w-fit">AI Server Proposal Assistant</Badge>
              <CardTitle className="mt-2">Describe what you want to run</CardTitle>
              <CardDescription>
                The assistant proposes a structured configuration validated by our backend. It has
                zero access to credentials and never charges or creates servers automatically.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={(e) => void handleAskAi(e)} className="space-y-3">
                <div>
                  <Label htmlFor="ai-prompt" className="mb-1.5">Requirements &amp; monthly GBP budget</Label>
                  <Textarea
                    id="ai-prompt"
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder="e.g. I need Spring Boot, PostgreSQL and Docker for under £20/month"
                  />
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <div className="flex-1">
                    <Label htmlFor="ai-prov" className="mb-1">Model adapter</Label>
                    <Select
                      id="ai-prov"
                      value={aiProvider}
                      onChange={(e) => setAiProvider(e.target.value as typeof aiProvider)}
                    >
                      <option value="auto">Platform default (Simulated)</option>
                      <option value="openai">OpenAI contract</option>
                      <option value="deepseek">DeepSeek contract</option>
                    </Select>
                  </div>
                  <Button type="submit">
                    <Bot className="h-4 w-4" aria-hidden="true" />
                    Propose Server
                  </Button>
                </div>
              </form>

              {aiProposal && (
                <div className="space-y-3 rounded-xl border border-[#22D3EE]/35 bg-[#0B1220] p-4 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#22D3EE]">
                      {aiProposal.proposal.action === 'propose_server'
                        ? 'Validated Proposal'
                        : 'Clarification Needed'}
                    </span>
                    <Badge variant="indigo">Est. {aiProposal.formatted_total}/mo</Badge>
                  </div>
                  <p className="text-[#E2E8F0]">{aiProposal.proposal.summary}</p>
                  {aiProposal.proposal.missing_fields.length > 0 && (
                    <div className="text-xs text-[#FCD34D]">
                      Missing inputs requested: {aiProposal.proposal.missing_fields.join(', ')}
                    </div>
                  )}
                  {aiProposal.proposal.warnings.map((w, idx) => (
                    <div key={idx} className="text-xs text-[#94A3B8]">
                      • {w}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Manual Configurator & Immutable Quote Confirmation */}
          <Card className="lg:col-span-6">
            <CardHeader>
              <Badge variant="indigo" className="w-fit">
                <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                Manual Configurator &amp; Official Quote
              </Badge>
              <CardTitle className="mt-2">Review specs &amp; emit immutable GBP quote</CardTitle>
              <CardDescription>
                Uses the exact same validation, pricing, and quota rules as the AI assistant.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="v2-plan" className="mb-1.5">Plan</Label>
                  <Select
                    id="v2-plan"
                    value={planSlug}
                    onChange={(e) => {
                      setPlanSlug(e.target.value);
                      setActiveQuote(null);
                    }}
                  >
                    {plans.map((p) => (
                      <option key={p.slug} value={p.slug}>
                        {p.name} ({p.vcpu} vCPU / {p.ram_gb} GB / {p.disk_gb} GB ·{' '}
                        {formatGbpMinor(p.monthly_price_gbp_minor)}/mo)
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="v2-loc" className="mb-1.5">Region</Label>
                  <Select
                    id="v2-loc"
                    value={location}
                    onChange={(e) => {
                      setLocation(e.target.value);
                      setActiveQuote(null);
                    }}
                  >
                    <option value="nbg1">Nuremberg (nbg1)</option>
                    <option value="fsn1">Falkenstein (fsn1)</option>
                    <option value="hel1">Helsinki (hel1)</option>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="v2-img" className="mb-1.5">OS Image</Label>
                  <Select
                    id="v2-img"
                    value={image}
                    onChange={(e) => {
                      setImage(e.target.value);
                      setActiveQuote(null);
                    }}
                  >
                    <option value="ubuntu-24.04">Ubuntu 24.04 LTS</option>
                    <option value="debian-12">Debian 12</option>
                    <option value="rocky-9">Rocky Linux 9</option>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="v2-srv-name" className="mb-1.5">Server hostname (optional)</Label>
                  <Input
                    id="v2-srv-name"
                    placeholder="spring-prod-01"
                    value={serverName}
                    onChange={(e) => setServerName(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <Label className="mb-1.5">Pilot-enabled templates</Label>
                <div className="flex flex-wrap gap-2">
                  {templates
                    .filter((t) => t.pilot_enabled)
                    .map((tpl) => {
                      const active = selectedTemplates.includes(tpl.slug);
                      return (
                        <button
                          key={tpl.slug}
                          type="button"
                          onClick={() => {
                            setSelectedTemplates((prev) =>
                              active ? prev.filter((x) => x !== tpl.slug) : [...prev, tpl.slug],
                            );
                            setActiveQuote(null);
                          }}
                          className={cn(
                            'rounded-lg border px-3 py-1.5 text-xs font-semibold',
                            active
                              ? 'border-[#22D3EE] bg-[#22D3EE]/15 text-[#F8FAFC]'
                              : 'border-[#33415E] bg-[#0B1220] text-[#94A3B8]',
                          )}
                        >
                          {tpl.name}
                        </button>
                      );
                    })}
                </div>
              </div>

              <div className="space-y-2.5 rounded-xl border border-[#243049] bg-[#0B1220] p-3.5 text-sm">
                <div className="flex items-center justify-between">
                  <span>Managed software stack (+£5.00/mo on Starter)</span>
                  <Switch
                    checked={managedStack}
                    onCheckedChange={(v) => {
                      setManagedStack(v);
                      setActiveQuote(null);
                    }}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span>Automated backups (+£5.00/mo)</span>
                  <Switch
                    checked={backup}
                    onCheckedChange={(v) => {
                      setBackup(v);
                      setActiveQuote(null);
                    }}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span>Dedicated IPv4 (+£0.50/mo)</span>
                  <Switch
                    checked={includeIpv4}
                    onCheckedChange={(v) => {
                      setIncludeIpv4(v);
                      setActiveQuote(null);
                    }}
                  />
                </div>
              </div>

              <Button type="button" variant="secondary" className="w-full" onClick={() => void handleCreateQuote()}>
                Calculate &amp; Lock Official GBP Quote
              </Button>

              {activeQuote && (
                <div className="space-y-3 rounded-xl border border-[#10B981]/50 bg-[#0D1A18] p-4 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#6EE7B7]">
                      Immutable Quote v{activeQuote.version}
                    </span>
                    <span className="text-xl font-bold text-[#F8FAFC]">
                      {activeQuote.formatted_total} / month
                    </span>
                  </div>
                  <div className="space-y-1 text-xs text-[#CBD5E1]">
                    <div>Base: {formatGbpMinor(activeQuote.breakdown.base_monthly_gbp_minor)} · Managed: {formatGbpMinor(activeQuote.breakdown.managed_stack_gbp_minor)} · Backups: {formatGbpMinor(activeQuote.breakdown.backup_gbp_minor)} · Tax: {formatGbpMinor(activeQuote.breakdown.tax_gbp_minor)}</div>
                    <div>Cancellation: {activeQuote.cancellation_policy}</div>
                    <div>Expires: {new Date(activeQuote.expires_at).toLocaleTimeString()}</div>
                  </div>

                  <div>
                    <Label htmlFor="v2-ssh-pick" className="mb-1">SSH Public Key</Label>
                    <Select
                      id="v2-ssh-pick"
                      value={selectedSshKeyId}
                      onChange={(e) => setSelectedSshKeyId(e.target.value)}
                    >
                      <option value="">Select an SSH public key...</option>
                      {sshKeys.map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.name} ({k.fingerprint.slice(0, 22)}…)
                        </option>
                      ))}
                    </Select>
                  </div>

                  <label className="flex cursor-pointer items-start gap-2 text-xs text-[#E2E8F0]">
                    <input
                      type="checkbox"
                      checked={acceptTerms}
                      onChange={(e) => setAcceptTerms(e.target.checked)}
                      className="mt-0.5 accent-[#10B981]"
                    />
                    <span>
                      I confirm this exact GBP quote, monthly renewal schedule, and cancellation
                      policy.
                    </span>
                  </label>

                  <Button type="button" className="w-full" onClick={() => void handleConfirmOrder()}>
                    Confirm Quote &amp; Proceed to Checkout
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 2: MY SERVERS */}
      {tab === 'servers' && (
        <div className="space-y-4">
          {servers.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center text-sm text-[#94A3B8]">
                No provisioned servers yet. Generate a quote in the AI Assistant or Configurator tab
                to launch your first server.
              </CardContent>
            </Card>
          ) : (
            servers.map((srv) => {
              const id = String(srv.id);
              const delTok = pendingDeleteTokens[id];
              return (
                <Card key={id}>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <CardTitle>{String(srv.name)}</CardTitle>
                        <Badge variant={srv.observed_state === 'active' ? 'success' : 'indigo'}>
                          {String(srv.observed_state)}
                        </Badge>
                        {Boolean(srv.is_simulated) && <Badge variant="cyan">SIMULATED</Badge>}
                        {Boolean(srv.dispute_hold) && <Badge variant="neutral">DISPUTE HOLD</Badge>}
                      </div>
                      <span className="font-mono text-sm font-semibold text-[#22D3EE]">
                        {formatGbpMinor(Number(srv.monthly_price_gbp_minor))}/mo
                      </span>
                    </div>
                    <CardDescription>
                      Plan: {String(srv.plan_slug)} · Region: {String(srv.location)} · Image:{' '}
                      {String(srv.image)} · Ref: {String(srv.external_order_ref)}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="rounded-xl border border-[#243049] bg-[#060A11] p-3.5 font-mono text-xs text-[#E2E8F0]">
                      <div>
                        SSH: <span className="text-[#22D3EE]">ssh {String(srv.ssh_user)}@{String(srv.ip_address)}</span>
                      </div>
                      <div className="mt-1 text-[#94A3B8]">
                        Host fingerprint: {String(srv.ssh_host_fingerprint || 'pending')}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleServerAction(id, 'reboot')}
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Reboot
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleServerAction(id, 'power_off')}
                      >
                        <Power className="h-3.5 w-3.5" aria-hidden="true" /> Power Off
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleServerAction(id, 'power_on')}
                      >
                        Power On
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={async () => {
                          await v2Api.createBackup(id);
                          setNotice('Backup snapshot recorded.');
                        }}
                      >
                        Create Backup
                      </Button>
                      {!delTok ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => void handleServerAction(id, 'request_delete')}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Request Deletion
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          onClick={() => void handleServerAction(id, 'confirm_delete', delTok)}
                        >
                          Confirm Final Backup &amp; Delete
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: SSH KEYS & APPS */}
      {tab === 'keys' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-6">
            <CardHeader>
              <CardTitle>Add SSH Public Key</CardTitle>
              <CardDescription>
                Only OpenSSH public keys (.pub) are accepted. Private keys are strictly rejected and
                never logged.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleAddKey(e)} className="space-y-4">
                <div>
                  <Label htmlFor="ssh-name" className="mb-1.5">Key label</Label>
                  <Input
                    id="ssh-name"
                    required
                    placeholder="MacBook Pro ed25519"
                    value={newKeyName}
                    onChange={(e) => setNewKeyName(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="ssh-pub" className="mb-1.5">Public key (.pub)</Label>
                  <Textarea
                    id="ssh-pub"
                    required
                    placeholder="ssh-ed25519 AAAA... user@host"
                    value={newKeyPublic}
                    onChange={(e) => setNewKeyPublic(e.target.value)}
                  />
                </div>
                <Button type="submit">Save SSH Public Key</Button>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-6">
            <CardHeader>
              <CardTitle>Registered SSH Keys ({sshKeys.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {sshKeys.map((k) => (
                <div
                  key={k.id}
                  className="flex items-center justify-between rounded-xl border border-[#243049] bg-[#0B1220] p-3.5"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#F8FAFC]">{k.name}</div>
                    <div className="font-mono text-xs text-[#94A3B8]">
                      {k.key_type} · {k.fingerprint}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      await v2Api.deleteSshKey(k.id);
                      await loadAll();
                    }}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 4: USAGE & BILLING */}
      {tab === 'billing' && (
        <div className="space-y-4">
          <Alert variant="info">
            Powered-off virtual servers retain attached storage and IPv4 allocations and may
            continue incurring monthly infrastructure charges until cancelled.
          </Alert>
          {orders.map((ord) => {
            const ordId = String(ord.id);
            const subId = ord.subscription_id ? String(ord.subscription_id) : null;
            return (
              <Card key={ordId}>
                <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-[#F8FAFC]">
                        {String(ord.correlation_id)}
                      </span>
                      <Badge variant="indigo">{String(ord.status)}</Badge>
                      {Boolean(ord.subscription_status) && (
                        <Badge variant="neutral">Sub: {String(ord.subscription_status)}</Badge>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-[#94A3B8]">
                      {String(ord.server_name)} · {formatGbpMinor(Number(ord.total_gbp_minor))}/month ·
                      Env: {String(ord.environment)}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {me.runtime_mode === 'simulation' &&
                      ['pending_payment', 'checkout_created'].includes(String(ord.status)) && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void handleSimulatePay(ordId)}
                        >
                          Simulate Signed Stripe Payment &amp; Provision
                        </Button>
                      )}
                    {subId && !ord.cancel_at_period_end && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={async () => {
                          await v2Api.cancelSubscription(subId);
                          setNotice('Subscription scheduled to cancel at period end.');
                          await loadAll();
                        }}
                      >
                        Cancel at Period End
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* TAB 5: ACCOUNT & 2FA */}
      {tab === 'account' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Two-Factor Authentication (TOTP 2FA)</CardTitle>
              <CardDescription>
                Required for platform administrators accessing /admin/integrations and recommended
                for all organisation owners.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="text-sm text-[#CBD5E1]">
                Status: <strong>{me.user.mfa_enabled ? 'Enabled' : 'Not configured'}</strong>
              </div>
              <Button
                type="button"
                variant="secondary"
                onClick={async () => {
                  const res = await v2Api.setup2fa();
                  setTotpSecret(res.secret);
                }}
              >
                Generate TOTP Secret
              </Button>
              {totpSecret && (
                <div className="space-y-3 rounded-xl border border-[#243049] bg-[#0B1220] p-4 text-xs">
                  <div>Base32 Secret (add to authenticator app):</div>
                  <code className="block font-mono text-sm text-[#22D3EE]">{totpSecret}</code>
                  <div className="flex gap-2">
                    <Input
                      placeholder="6-digit code"
                      value={totpVerifyCode}
                      onChange={(e) => setTotpVerifyCode(e.target.value)}
                    />
                    <Button
                      type="button"
                      onClick={async () => {
                        await v2Api.verify2fa(totpVerifyCode);
                        setNotice('2FA enabled and current session upgraded.');
                        setTotpSecret(null);
                        await loadAll();
                      }}
                    >
                      Verify
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Organisation Members ({members.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {members.map((m) => (
                <div
                  key={String(m.user_id)}
                  className="flex items-center justify-between rounded-xl border border-[#243049] bg-[#0B1220] px-4 py-2.5"
                >
                  <span>{String(m.email)}</span>
                  <Badge variant="neutral">{String(m.role)}</Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 6: SUPPORT */}
      {tab === 'support' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Open Support Incident</CardTitle>
              <CardDescription>
                Include your operation reference (correlation ID). Never paste passwords or tokens.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await v2Api.createTicket({
                    subject: ticketSubject,
                    message: ticketMessage,
                    correlation_id: ticketCorr || undefined,
                  });
                  setTicketSubject('');
                  setTicketMessage('');
                  setTicketCorr('');
                  setNotice('Support ticket logged.');
                  await loadAll();
                }}
                className="space-y-3"
              >
                <div>
                  <Label htmlFor="tkt-sub" className="mb-1">Subject</Label>
                  <Input
                    id="tkt-sub"
                    required
                    value={ticketSubject}
                    onChange={(e) => setTicketSubject(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="tkt-corr" className="mb-1">Operation reference (optional)</Label>
                  <Input
                    id="tkt-corr"
                    placeholder="reg-xxxxxxxx"
                    value={ticketCorr}
                    onChange={(e) => setTicketCorr(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="tkt-msg" className="mb-1">Details</Label>
                  <Textarea
                    id="tkt-msg"
                    required
                    value={ticketMessage}
                    onChange={(e) => setTicketMessage(e.target.value)}
                  />
                </div>
                <Button type="submit">Submit Support Ticket</Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Your Tickets ({tickets.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {tickets.map((t) => (
                <div key={String(t.id)} className="rounded-xl border border-[#243049] bg-[#0B1220] p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#F8FAFC]">{String(t.subject)}</span>
                    <Badge variant="cyan">{String(t.status)}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-[#CBD5E1]">{String(t.message)}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
