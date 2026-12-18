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
  Dialog,
  EmptyState,
  Input,
  Label,
  Select,
  SkeletonBlock,
  Switch,
  Textarea,
  cn,
} from '@regina/ui';
import { formatGbpMinor } from '@regina/validation/client';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  CreditCard,
  HelpCircle,
  KeyRound,
  LogOut,
  Menu,
  Plus,
  Power,
  RefreshCw,
  Server,
  Shield,
  Sliders,
  Trash2,
  X,
} from 'lucide-react';
import * as React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError } from '../lib/api';
import { getRouteMeta } from '../lib/brand';
import { formatLocationName } from '../lib/catalog-adapter';
import { useDocumentMeta } from '../lib/seo';
import { setV2SessionToken, v2Api } from '../lib/v2-api';

type DashTab = 'create' | 'servers' | 'keys' | 'billing' | 'account' | 'support';

export function DashboardPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialPlanParam = searchParams.get('plan');

  const [tab, setTab] = React.useState<DashTab>('create');
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);
  const mobileNavBtnRef = React.useRef<HTMLButtonElement>(null);

  const [loading, setLoading] = React.useState(true);
  const [busyAction, setBusyAction] = React.useState<string | null>(null);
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
  const [aiProvider, setAiProvider] = React.useState<'auto' | 'openai' | 'deepseek' | 'simulated'>(
    'auto',
  );
  const [aiProposal, setAiProposal] = React.useState<{
    proposal: V2AiProposal;
    preview_breakdown: V2QuoteBreakdown;
    formatted_total: string;
  } | null>(null);

  const [planSlug, setPlanSlug] = React.useState(
    initialPlanParam && ['starter', 'developer', 'professional', 'business'].includes(initialPlanParam)
      ? initialPlanParam
      : 'starter',
  );
  const [location, setLocation] = React.useState('nbg1');
  const [image, setImage] = React.useState('ubuntu-24.04');
  const [selectedTemplates, setSelectedTemplates] = React.useState<string[]>([
    'docker',
    'postgresql',
    'java',
  ]);
  const [managedStack, setManagedStack] = React.useState(true);
  const [backup, setBackup] = React.useState(false);
  const [includeIpv4, setIncludeIpv4] = React.useState(false);

  const [activeQuote, setActiveQuote] = React.useState<
    (V2Quote & { formatted_total: string }) | null
  >(null);
  const [selectedSshKeyId, setSelectedSshKeyId] = React.useState('');
  const [serverName, setServerName] = React.useState('');
  const [acceptTerms, setAcceptTerms] = React.useState(false);

  // Observed backend provisioning tracker
  const [observedOrderStatus, setObservedOrderStatus] = React.useState<{
    orderId: string;
    correlationId: string;
    orderStatus: string;
    serverState?: string;
    checkedAt: string;
  } | null>(null);

  // Delete server modal dialog (requires explicit resource identification + consequence review)
  const [deleteDialogServer, setDeleteDialogServer] = React.useState<{
    id: string;
    name: string;
    planSlug: string;
    location: string;
    token: string;
  } | null>(null);
  const [deleteConfirmName, setDeleteConfirmName] = React.useState('');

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

  const meta = getRouteMeta('/dashboard');
  useDocumentMeta({
    title: meta.title,
    description: meta.description,
    canonicalPath: '/dashboard',
    noindex: true,
  });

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
      return { orders: ordRes.orders, servers: srvRes.servers };
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setV2SessionToken(null);
        navigate('/auth?reason=expired', { replace: true });
        return null;
      }
      setError(err instanceof ApiError ? err.message : 'Unable to load workspace.');
      return null;
    } finally {
      setLoading(false);
    }
  }, [navigate, selectedSshKeyId]);

  React.useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const currentPlan = React.useMemo(
    () => plans.find((p) => p.slug === planSlug) || plans[0] || null,
    [plans, planSlug],
  );

  // Live estimated breakdown (synchronized with V2 catalog minor units)
  const draftEstimate = React.useMemo(() => {
    if (!currentPlan) return null;
    const base = currentPlan.monthly_price_gbp_minor;
    const managed = managedStack ? currentPlan.managed_stack_gbp_minor : 0;
    const backupsCost = backup ? currentPlan.backup_gbp_minor : 0;
    const ipv4Cost = includeIpv4 ? currentPlan.ipv4_gbp_minor : 0;
    const total = base + managed + backupsCost + ipv4Cost;
    return { base, managed, backupsCost, ipv4Cost, total };
  }, [currentPlan, managedStack, backup, includeIpv4]);

  const activeServersCount = servers.filter((s) => String(s.observed_state) !== 'deleted').length;
  const monthlySimulatedMinor = servers
    .filter((s) => String(s.observed_state) !== 'deleted')
    .reduce((acc, s) => acc + Number(s.monthly_price_gbp_minor || 0), 0);

  const handleAskAi = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusyAction('ai');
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
      setError(
        err instanceof ApiError
          ? err.message
          : 'AI proposal failed—adjust specs using the manual configurator below.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateQuote = async () => {
    setError(null);
    setNotice(null);
    setBusyAction('quote');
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
      setError(err instanceof ApiError ? err.message : 'Could not lock official GBP quote.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmOrder = async () => {
    if (!activeQuote) return;
    setError(null);
    setNotice(null);
    if (!selectedSshKeyId) {
      setError('Add and select an SSH public key first in the SSH Keys section.');
      return;
    }
    if (!acceptTerms) {
      setError('Confirm the quoted GBP total, monthly renewal schedule, and cancellation policy.');
      return;
    }
    setBusyAction('order');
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
        'Simulated order created and Checkout session prepared. Complete the simulated payment in Usage & Billing to trigger provisioning.',
      );
      setActiveQuote(null);
      setTab('billing');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Order creation failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const observeOrderBackendState = async (orderId: string) => {
    const fresh = await loadAll();
    if (!fresh) return;
    const ord = fresh.orders.find((o) => String(o.id) === orderId);
    const srv = fresh.servers.find((s) => String(s.order_id) === orderId);
    if (ord) {
      setObservedOrderStatus({
        orderId,
        correlationId: String(ord.correlation_id || orderId.slice(0, 8)),
        orderStatus: String(ord.status),
        serverState: srv ? String(srv.observed_state) : undefined,
        checkedAt: new Date().toLocaleTimeString('en-GB'),
      });
      if (String(ord.status) === 'active' && srv && String(srv.observed_state) === 'active') {
        setNotice(
          `Backend confirmed simulated server "${String(srv.name)}" is active (Ref: ${String(ord.correlation_id)}). No live server was launched.`,
        );
      } else {
        setNotice(
          `Backend observed order status "${String(ord.status)}". Refresh status below to check provisioning progress.`,
        );
      }
    }
  };

  const handleSimulatePay = async (orderId: string) => {
    setError(null);
    setNotice(null);
    setBusyAction(`pay-${orderId}`);
    try {
      await v2Api.simulatePayment(orderId);
      await observeOrderBackendState(orderId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Simulated payment failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusyAction('ssh');
    try {
      const res = await v2Api.createSshKey(newKeyName, newKeyPublic);
      setNewKeyName('');
      setNewKeyPublic('');
      setSelectedSshKeyId(res.ssh_key.id);
      setNotice(`SSH public key saved (${res.ssh_key.fingerprint}).`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save SSH key.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleServerAction = async (
    srv: Record<string, unknown>,
    action: string,
    token?: string,
  ) => {
    const serverId = String(srv.id);
    setError(null);
    setNotice(null);
    setBusyAction(`${action}-${serverId}`);
    try {
      const res = await v2Api.serverAction(serverId, { action, confirmation_token: token });
      if (action === 'request_delete' && typeof res.confirmation_token === 'string') {
        setDeleteConfirmName('');
        setDeleteDialogServer({
          id: serverId,
          name: String(srv.name),
          planSlug: String(srv.plan_slug),
          location: String(srv.location),
          token: String(res.confirmation_token),
        });
      } else if (typeof res.billing_notice === 'string') {
        setNotice(res.billing_notice);
        await loadAll();
      } else {
        setNotice(`Simulated action "${action}" confirmed by backend.`);
        await loadAll();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Server action failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmDeleteDialog = async () => {
    if (!deleteDialogServer) return;
    setError(null);
    setBusyAction(`confirm_delete-${deleteDialogServer.id}`);
    try {
      await v2Api.serverAction(deleteDialogServer.id, {
        action: 'confirm_delete',
        confirmation_token: deleteDialogServer.token,
      });
      setNotice(
        `Final simulated backup recorded and server "${deleteDialogServer.name}" deleted.`,
      );
      setDeleteDialogServer(null);
      setDeleteConfirmName('');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Deletion confirmation failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleLogout = async () => {
    await v2Api.logout().catch(() => undefined);
    setV2SessionToken(null);
    navigate('/auth');
  };

  const NAV_SECTIONS = [
    { id: 'create' as const, label: 'Plan a server', icon: Bot },
    { id: 'servers' as const, label: `Servers (${activeServersCount})`, icon: Server },
    { id: 'keys' as const, label: `SSH Keys (${sshKeys.length})`, icon: KeyRound },
    { id: 'billing' as const, label: `Billing (${orders.length})`, icon: CreditCard },
    { id: 'account' as const, label: 'Account & 2FA', icon: Shield },
    { id: 'support' as const, label: `Support (${tickets.length})`, icon: HelpCircle },
  ];

  if (loading || !me) {
    return (
      <div className="df-container py-12" aria-busy="true" aria-label="Loading workspace">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <SkeletonBlock className="h-28 w-full" />
          <SkeletonBlock className="h-28 w-full" />
          <SkeletonBlock className="h-28 w-full" />
        </div>
        <SkeletonBlock className="mt-6 h-80 w-full" />
      </div>
    );
  }

  return (
    <div className="df-container py-8 lg:py-10">
      {/* TOP OVERVIEW STRIP (Section 02: Servers, Monthly Spend, "Plan a server") */}
      <section
        aria-label="Workspace overview"
        className="mb-8 rounded-[18px] border border-[#42606A] bg-[#112A32] p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#335058] pb-5">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={me.runtime_mode === 'simulation' ? 'mint' : 'warn'}>
                {me.runtime_mode === 'simulation'
                  ? 'Simulation only · No live billing'
                  : `Environment: ${me.runtime_mode}`}
              </Badge>
              {me.kill_switch && <Badge variant="danger">Kill switch active</Badge>}
              {!me.user.email_verified_at && <Badge variant="warn">Email unverified</Badge>}
            </div>
            <h1 className="text-2xl font-bold tracking-[-0.03em] text-[#F3F9F7]">
              {me.organization.name}
            </h1>
            <p className="text-xs text-[#BDD1D6]">
              Signed in as {me.user.email} ({me.organization.role})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {me.user.platform_role !== 'customer' && (
              <Link
                to="/admin/integrations"
                className="inline-flex min-h-12 items-center gap-2 rounded-[10px] border border-[#80F1CC]/50 bg-[#80F1CC]/10 px-4 text-sm font-semibold text-[#80F1CC] hover:bg-[#80F1CC]/20"
              >
                <Shield className="h-4 w-4" aria-hidden="true" />
                Admin Integrations
              </Link>
            )}
            <Button type="button" variant="outline" size="sm" onClick={() => void loadAll()}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Refresh
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => void handleLogout()}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign out
            </Button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-[12px] border border-[#335058] bg-[#07191F] p-4">
            <div className="df-tag text-[#BDD1D6]">Simulated servers</div>
            <div className="df-tabular mt-1.5 text-3xl font-bold text-[#F3F9F7]">
              {activeServersCount}
            </div>
          </div>
          <div className="rounded-[12px] border border-[#335058] bg-[#07191F] p-4">
            <div className="df-tag text-[#BDD1D6]">Monthly simulated spend</div>
            <div className="df-tabular mt-1.5 text-3xl font-bold text-[#80F1CC]">
              {formatGbpMinor(monthlySimulatedMinor)}
              <span className="ml-1 text-sm font-normal text-[#BDD1D6]">/ mo</span>
            </div>
          </div>
          <div className="flex flex-col justify-between rounded-[12px] border border-[#335058] bg-[#07191F] p-4">
            <div className="df-tag text-[#BDD1D6]">Quick action</div>
            <Button
              type="button"
              className="mt-2 w-full"
              onClick={() => setTab('create')}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Plan a server
            </Button>
          </div>
        </div>
      </section>

      {!me.user.email_verified_at && (
        <Alert variant="warn" className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <span>
            Email verification is required before creating simulated servers. Open{' '}
            <Link to="/auth?mode=verify" className="font-semibold underline">
              Verify email
            </Link>{' '}
            to complete verification.
          </span>
        </Alert>
      )}

      {error && (
        <Alert variant="error" className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <span>{error}</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => void loadAll()}>
            Retry
          </Button>
        </Alert>
      )}

      {notice && <Alert variant="success" className="mb-6">{notice}</Alert>}

      {/* Observed Backend Provisioning Status Strip */}
      {observedOrderStatus && (
        <Alert variant="info" className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="text-[#F3F9F7]">
                Observed backend status ({observedOrderStatus.correlationId})
              </strong>
              <Badge
                variant={observedOrderStatus.orderStatus === 'active' ? 'mint' : 'warn'}
              >
                Order: {observedOrderStatus.orderStatus}
              </Badge>
              {observedOrderStatus.serverState && (
                <Badge variant="mint">Server: {observedOrderStatus.serverState}</Badge>
              )}
            </div>
            <p className="text-xs text-[#BDD1D6]">
              Last verified from API at {observedOrderStatus.checkedAt}. Simulated execution only.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void observeOrderBackendState(observedOrderStatus.orderId)}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Check backend status
            </Button>
            {observedOrderStatus.serverState === 'active' && (
              <Button type="button" size="sm" onClick={() => setTab('servers')}>
                View server
              </Button>
            )}
          </div>
        </Alert>
      )}

      {/* RESPONSIVE CONSOLE SHELL:
          <900px: drawer toggle | 900–1199px: compact horizontal nav | >=1200px: 224px left sidebar */}
      <div className="mb-6 flex items-center justify-between gap-3 min-[900px]:hidden">
        <span className="df-tag text-[#80F1CC]">
          Section: {NAV_SECTIONS.find((s) => s.id === tab)?.label}
        </span>
        <Button
          ref={mobileNavBtnRef}
          type="button"
          variant="outline"
          size="sm"
          aria-expanded={mobileNavOpen}
          aria-controls="workspace-drawer"
          onClick={() => setMobileNavOpen((prev) => !prev)}
        >
          {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          Workspace menu
        </Button>
      </div>

      {mobileNavOpen && (
        <nav
          id="workspace-drawer"
          aria-label="Workspace sections"
          className="df-panel-enter mb-6 grid grid-cols-1 gap-2 rounded-[18px] border border-[#42606A] bg-[#112A32] p-3 min-[600px]:grid-cols-2 min-[900px]:hidden"
        >
          {NAV_SECTIONS.map((sec) => {
            const Icon = sec.icon;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => {
                  setTab(sec.id);
                  setMobileNavOpen(false);
                  mobileNavBtnRef.current?.focus();
                }}
                className={cn(
                  'inline-flex min-h-12 items-center gap-2.5 rounded-[10px] px-4 text-left text-sm font-semibold',
                  tab === sec.id
                    ? 'bg-[#80F1CC] text-[#07191F]'
                    : 'bg-[#07191F] text-[#BDD1D6] hover:text-[#F3F9F7]',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{sec.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Compact Horizontal Nav for 900px–1199px */}
      <nav
        aria-label="Workspace sections"
        className="mb-6 hidden flex-wrap gap-2 border-b border-[#335058] pb-4 min-[900px]:flex min-[1200px]:hidden"
      >
        {NAV_SECTIONS.map((sec) => {
          const Icon = sec.icon;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => setTab(sec.id)}
              className={cn(
                'inline-flex min-h-12 items-center gap-2 rounded-[10px] px-4 text-sm font-semibold transition-colors',
                tab === sec.id
                  ? 'bg-[#80F1CC] text-[#07191F]'
                  : 'border border-[#42606A] bg-[#112A32] text-[#BDD1D6] hover:text-[#F3F9F7]',
              )}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{sec.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Main Content Layout: 224px sidebar from >= 1200px */}
      <div className="grid grid-cols-1 gap-6 min-[1200px]:grid-cols-[224px_minmax(0,1fr)]">
        {/* Desktop 224px Sidebar (>=1200px) */}
        <aside aria-label="Workspace sidebar" className="hidden min-[1200px]:block">
          <nav className="sticky top-24 space-y-2 rounded-[18px] border border-[#42606A] bg-[#112A32] p-3">
            {NAV_SECTIONS.map((sec) => {
              const Icon = sec.icon;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setTab(sec.id)}
                  className={cn(
                    'flex min-h-12 w-full items-center gap-3 rounded-[10px] px-3.5 text-left text-sm font-semibold transition-colors',
                    tab === sec.id
                      ? 'bg-[#80F1CC] text-[#07191F]'
                      : 'text-[#BDD1D6] hover:bg-[#173640] hover:text-[#F3F9F7]',
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{sec.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Active Workspace Pane */}
        <div className="min-w-0">
          {/* TAB 1: PLAN A SERVER (Flexible Editor + 320px Cost Summary when >=1200px) */}
          {tab === 'create' && (
            <div className="grid grid-cols-1 gap-6 min-[1200px]:grid-cols-[minmax(0,1fr)_320px]">
              {/* Left: AI Request + Editable Manual Setup */}
              <div className="min-w-0 space-y-6">
                {/* 01 / AI Request */}
                <Card>
                  <CardHeader>
                    <p className="df-tag text-[#80F1CC]">01 / Describe your workload</p>
                    <CardTitle>AI Server Proposal Assistant</CardTitle>
                    <CardDescription>
                      Describe your stack and monthly GBP ceiling. The assistant produces an
                      editable setup validated by the backend—it never charges or provisions
                      automatically.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <form onSubmit={(e) => void handleAskAi(e)} className="df-safe-bottom space-y-4">
                      <div>
                        <Label htmlFor="ai-prompt" className="mb-2">
                          Requirements &amp; monthly GBP budget
                        </Label>
                        <Textarea
                          id="ai-prompt"
                          value={aiPrompt}
                          onChange={(e) => setAiPrompt(e.target.value)}
                          placeholder="e.g. I need Spring Boot, PostgreSQL and Docker for under £20/month"
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <Label htmlFor="ai-prov" className="mb-2">
                            Model adapter
                          </Label>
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
                        <div className="flex items-end">
                          <Button
                            type="submit"
                            className="w-full"
                            disabled={busyAction === 'ai'}
                          >
                            <Bot className="h-4 w-4" aria-hidden="true" />
                            {busyAction === 'ai' ? 'Generating proposal...' : 'Propose Server'}
                          </Button>
                        </div>
                      </div>
                    </form>

                    {aiProposal && (
                      <div
                        aria-live="polite"
                        className="space-y-2.5 rounded-[12px] border border-[#80F1CC]/45 bg-[#07191F] p-4 text-sm"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#80F1CC]">
                            {aiProposal.proposal.action === 'propose_server'
                              ? 'Validated Proposal Applied Below'
                              : 'Clarification Needed'}
                          </span>
                          <Badge variant="mint" className="df-tabular">
                            Est. {aiProposal.formatted_total}/mo
                          </Badge>
                        </div>
                        <p className="text-[#F3F9F7]">{aiProposal.proposal.summary}</p>
                        {aiProposal.proposal.missing_fields.length > 0 && (
                          <div className="text-xs text-[#FFCD88]">
                            Missing inputs requested: {aiProposal.proposal.missing_fields.join(', ')}
                          </div>
                        )}
                        {aiProposal.proposal.warnings.map((w, idx) => (
                          <div key={idx} className="text-xs text-[#BDD1D6]">
                            • {w}
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* 02 / Manual Editable Proposal */}
                <Card>
                  <CardHeader>
                    <p className="df-tag inline-flex items-center gap-1.5 text-[#80F1CC]">
                      <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                      02 / Editable Configuration (Manual Fallback Included)
                    </p>
                    <CardTitle>Adjust plan, region, image, and add-ons</CardTitle>
                    <CardDescription>
                      Every manual adjustment uses the exact same V2 catalogue rules and quotas.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <Label htmlFor="v2-plan" className="mb-2">
                          VPS Plan
                        </Label>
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
                              {p.name} ({p.vcpu} vCPU · {p.ram_gb} GB · {p.disk_gb} GB SSD ·{' '}
                              {formatGbpMinor(p.monthly_price_gbp_minor)}/mo)
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div>
                        <Label htmlFor="v2-loc" className="mb-2">
                          Region
                        </Label>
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
                        <Label htmlFor="v2-img" className="mb-2">
                          OS Image
                        </Label>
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
                        <Label htmlFor="v2-srv-name" className="mb-2">
                          Server hostname (optional)
                        </Label>
                        <Input
                          id="v2-srv-name"
                          placeholder="spring-prod-01"
                          value={serverName}
                          onChange={(e) => setServerName(e.target.value)}
                        />
                      </div>
                    </div>

                    <div>
                      <Label className="mb-2">Hardened software templates</Label>
                      <div className="flex flex-wrap gap-2">
                        {templates
                          .filter((t) => t.pilot_enabled)
                          .map((tpl) => {
                            const active = selectedTemplates.includes(tpl.slug);
                            return (
                              <button
                                key={tpl.slug}
                                type="button"
                                aria-pressed={active}
                                onClick={() => {
                                  setSelectedTemplates((prev) =>
                                    active
                                      ? prev.filter((x) => x !== tpl.slug)
                                      : [...prev, tpl.slug],
                                  );
                                  setActiveQuote(null);
                                }}
                                className={cn(
                                  'min-h-12 rounded-[10px] border px-4 text-sm font-semibold transition-colors',
                                  active
                                    ? 'border-[#80F1CC] bg-[#80F1CC]/15 text-[#F3F9F7]'
                                    : 'border-[#42606A] bg-[#07191F] text-[#BDD1D6] hover:border-[#71949C]',
                                )}
                              >
                                {tpl.name}
                              </button>
                            );
                          })}
                      </div>
                    </div>

                    <div className="space-y-3 rounded-[12px] border border-[#335058] bg-[#07191F] p-4 text-sm">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="font-semibold text-[#F3F9F7]">Managed software stack</div>
                          <div className="df-tabular text-xs text-[#BDD1D6]">
                            +{formatGbpMinor(currentPlan?.managed_stack_gbp_minor ?? 500)} / month
                          </div>
                        </div>
                        <Switch
                          checked={managedStack}
                          aria-label="Include managed software stack"
                          onCheckedChange={(v) => {
                            setManagedStack(v);
                            setActiveQuote(null);
                          }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-4 border-t border-[#335058] pt-3">
                        <div>
                          <div className="font-semibold text-[#F3F9F7]">Automated backups</div>
                          <div className="df-tabular text-xs text-[#BDD1D6]">
                            +{formatGbpMinor(currentPlan?.backup_gbp_minor ?? 200)} / month
                          </div>
                        </div>
                        <Switch
                          checked={backup}
                          aria-label="Include automated backups"
                          onCheckedChange={(v) => {
                            setBackup(v);
                            setActiveQuote(null);
                          }}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-4 border-t border-[#335058] pt-3">
                        <div>
                          <div className="font-semibold text-[#F3F9F7]">Dedicated IPv4</div>
                          <div className="df-tabular text-xs text-[#BDD1D6]">
                            +{formatGbpMinor(currentPlan?.ipv4_gbp_minor ?? 150)} / month
                          </div>
                        </div>
                        <Switch
                          checked={includeIpv4}
                          aria-label="Include dedicated IPv4"
                          onCheckedChange={(v) => {
                            setIncludeIpv4(v);
                            setActiveQuote(null);
                          }}
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Right (320px sticky summary on >=1200px, stacked below on smaller viewports) */}
              <aside aria-label="Cost summary and quote confirmation" className="min-w-0">
                <Card
                  aria-live="polite"
                  className="df-tabular sticky top-24 border-[#42606A] bg-[#112A32]"
                >
                  <CardHeader>
                    <p className="df-tag text-[#80F1CC]">03 / Cost Summary (GBP)</p>
                    <CardTitle className="mt-1">
                      {currentPlan ? currentPlan.name : 'Selected server'}
                    </CardTitle>
                    {currentPlan && (
                      <CardDescription>
                        {currentPlan.vcpu} vCPU · {currentPlan.ram_gb} GB RAM ·{' '}
                        {currentPlan.disk_gb} GB SSD · {formatLocationName(location)}
                      </CardDescription>
                    )}
                  </CardHeader>
                  <CardContent className="space-y-5">
                    {draftEstimate && (
                      <div className="rounded-[12px] border border-[#335058] bg-[#07191F] p-4">
                        <dl className="space-y-2.5 text-sm">
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#BDD1D6]">Base server</dt>
                            <dd className="font-semibold text-[#F3F9F7]">
                              {formatGbpMinor(draftEstimate.base)}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#BDD1D6]">Managed stack</dt>
                            <dd className="font-semibold text-[#F3F9F7]">
                              {formatGbpMinor(draftEstimate.managed)}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#BDD1D6]">Backups</dt>
                            <dd className="font-semibold text-[#F3F9F7]">
                              {formatGbpMinor(draftEstimate.backupsCost)}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#BDD1D6]">Dedicated IPv4</dt>
                            <dd className="font-semibold text-[#F3F9F7]">
                              {formatGbpMinor(draftEstimate.ipv4Cost)}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-2 border-t border-[#335058] pt-3 text-base">
                            <dt className="font-bold text-[#F3F9F7]">Estimated total</dt>
                            <dd className="font-bold text-[#80F1CC]">
                              {formatGbpMinor(draftEstimate.total)} / mo
                            </dd>
                          </div>
                        </dl>
                      </div>
                    )}

                    <Button
                      type="button"
                      variant={activeQuote ? 'secondary' : 'primary'}
                      className="w-full"
                      disabled={busyAction === 'quote'}
                      onClick={() => void handleCreateQuote()}
                    >
                      {busyAction === 'quote'
                        ? 'Locking quote...'
                        : activeQuote
                          ? 'Refresh Official Quote'
                          : 'Lock Official GBP Quote'}
                    </Button>

                    {activeQuote && (
                      <div className="space-y-4 rounded-[12px] border border-[#80F1CC]/60 bg-[#07191F] p-4 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="mint">Quote v{activeQuote.version}</Badge>
                          <strong className="text-lg text-[#F3F9F7]">
                            {activeQuote.formatted_total}/mo
                          </strong>
                        </div>
                        <p className="text-xs leading-relaxed text-[#BDD1D6]">
                          Tax: {formatGbpMinor(activeQuote.breakdown.tax_gbp_minor)} ·{' '}
                          {activeQuote.cancellation_policy}
                        </p>

                        <div>
                          <Label htmlFor="v2-ssh-pick" className="mb-2">
                            SSH Public Key
                          </Label>
                          <Select
                            id="v2-ssh-pick"
                            value={selectedSshKeyId}
                            onChange={(e) => setSelectedSshKeyId(e.target.value)}
                          >
                            <option value="">Select an SSH key...</option>
                            {sshKeys.map((k) => (
                              <option key={k.id} value={k.id}>
                                {k.name} ({k.fingerprint.slice(0, 18)}…)
                              </option>
                            ))}
                          </Select>
                          {sshKeys.length === 0 && (
                            <button
                              type="button"
                              onClick={() => setTab('keys')}
                              className="mt-2 text-xs font-semibold text-[#80F1CC] underline"
                            >
                              Add an SSH public key first →
                            </button>
                          )}
                        </div>

                        <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[#F3F9F7]">
                          <input
                            type="checkbox"
                            checked={acceptTerms}
                            onChange={(e) => setAcceptTerms(e.target.checked)}
                            className="mt-0.5 h-5 w-5 shrink-0 accent-[#80F1CC]"
                          />
                          <span>
                            I confirm this simulated GBP quote, renewal period, and cancellation
                            policy (no real payment will be charged).
                          </span>
                        </label>

                        <Button
                          type="button"
                          className="w-full"
                          disabled={busyAction === 'order'}
                          onClick={() => void handleConfirmOrder()}
                        >
                          {busyAction === 'order'
                            ? 'Creating simulated order...'
                            : 'Confirm & Open Simulated Checkout'}
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </aside>
            </div>
          )}

          {/* TAB 2: SERVERS */}
          {tab === 'servers' && (
            <div className="space-y-4">
              {servers.length === 0 ? (
                <EmptyState
                  title="No simulated servers yet"
                  description="Describe your stack or use the manual configurator to lock an official GBP quote and test the provisioning lifecycle."
                  action={
                    <Button type="button" onClick={() => setTab('create')}>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Plan a server
                    </Button>
                  }
                />
              ) : (
                servers.map((srv) => {
                  const id = String(srv.id);
                  const state = String(srv.observed_state);
                  return (
                    <Card key={id}>
                      <CardHeader>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <CardTitle className="break-all">{String(srv.name)}</CardTitle>
                            <Badge variant={state === 'active' ? 'mint' : 'warn'}>{state}</Badge>
                            {Boolean(srv.is_simulated) && <Badge variant="neutral">Simulation</Badge>}
                            {Boolean(srv.dispute_hold) && <Badge variant="danger">Dispute hold</Badge>}
                          </div>
                          <span className="df-tabular font-mono text-base font-bold text-[#80F1CC]">
                            {formatGbpMinor(Number(srv.monthly_price_gbp_minor))} / mo
                          </span>
                        </div>
                        <CardDescription>
                          Plan: {String(srv.plan_slug)} · Region:{' '}
                          {formatLocationName(String(srv.location))} · Image: {String(srv.image)} ·
                          Ref: {String(srv.external_order_ref)}
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <details className="rounded-[12px] border border-[#335058] bg-[#07191F] p-4">
                          <summary className="cursor-pointer font-mono text-xs font-bold uppercase tracking-wider text-[#80F1CC]">
                            Connection &amp; SSH details
                          </summary>
                          <div className="mt-3 space-y-1.5 font-mono text-xs text-[#F3F9F7]">
                            <div className="break-all">
                              SSH:{' '}
                              <span className="text-[#80F1CC]">
                                ssh {String(srv.ssh_user)}@{String(srv.ip_address)}
                              </span>
                            </div>
                            <div className="break-all text-[#BDD1D6]">
                              Host fingerprint: {String(srv.ssh_host_fingerprint || 'pending')}
                            </div>
                          </div>
                        </details>

                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => void handleServerAction(srv, 'reboot')}
                            >
                              <RefreshCw className="h-4 w-4" aria-hidden="true" />
                              Reboot
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => void handleServerAction(srv, 'power_off')}
                            >
                              <Power className="h-4 w-4" aria-hidden="true" />
                              Power Off
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => void handleServerAction(srv, 'power_on')}
                            >
                              Power On
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={async () => {
                                await v2Api.createBackup(id);
                                setNotice('Simulated backup snapshot recorded.');
                              }}
                            >
                              Create Backup
                            </Button>
                          </div>

                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            onClick={() => void handleServerAction(srv, 'request_delete')}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                            Delete Server
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 3: SSH KEYS */}
          {tab === 'keys' && (
            <div className="grid grid-cols-1 gap-6 min-[900px]:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Add SSH Public Key</CardTitle>
                  <CardDescription>
                    Only OpenSSH public keys (.pub) are accepted. Private keys are rejected and
                    never logged.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={(e) => void handleAddKey(e)} className="space-y-4">
                    <div>
                      <Label htmlFor="ssh-name" className="mb-2">
                        Key label
                      </Label>
                      <Input
                        id="ssh-name"
                        required
                        placeholder="Workstation ed25519"
                        value={newKeyName}
                        onChange={(e) => setNewKeyName(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label htmlFor="ssh-pub" className="mb-2">
                        Public key (.pub)
                      </Label>
                      <Textarea
                        id="ssh-pub"
                        required
                        placeholder="ssh-ed25519 AAAA... user@host"
                        value={newKeyPublic}
                        onChange={(e) => setNewKeyPublic(e.target.value)}
                      />
                    </div>
                    <Button type="submit" disabled={busyAction === 'ssh'}>
                      Save SSH Public Key
                    </Button>
                  </form>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Registered SSH Keys ({sshKeys.length})</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {sshKeys.length === 0 ? (
                    <EmptyState
                      title="No SSH keys registered"
                      description="Add an OpenSSH public key on the left so simulated orders can attach key-only authentication."
                    />
                  ) : (
                    sshKeys.map((k) => (
                      <div
                        key={k.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#335058] bg-[#07191F] p-4"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#F3F9F7]">{k.name}</div>
                          <div className="break-all font-mono text-xs text-[#BDD1D6]">
                            {k.key_type} · {k.fingerprint}
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          onClick={async () => {
                            await v2Api.deleteSshKey(k.id);
                            setNotice(`SSH key "${k.name}" removed.`);
                            await loadAll();
                          }}
                        >
                          Remove
                        </Button>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* TAB 4: USAGE & BILLING */}
          {tab === 'billing' && (
            <div className="space-y-4">
              <Alert variant="info">
                Simulation mode active: no real cards are charged. In live deployments, powered-off
                virtual servers retain attached storage and IPv4 allocations until cancelled.
              </Alert>
              {orders.length === 0 ? (
                <EmptyState
                  title="No simulated orders yet"
                  description="Lock a GBP quote in Plan a server to test the checkout and provisioning sequence."
                  action={
                    <Button type="button" onClick={() => setTab('create')}>
                      Plan a server
                    </Button>
                  }
                />
              ) : (
                orders.map((ord) => {
                  const ordId = String(ord.id);
                  const subId = ord.subscription_id ? String(ord.subscription_id) : null;
                  const status = String(ord.status);
                  return (
                    <Card key={ordId}>
                      <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold text-[#F3F9F7]">
                              {String(ord.correlation_id)}
                            </span>
                            <Badge variant={status === 'active' ? 'mint' : 'warn'}>{status}</Badge>
                            {Boolean(ord.subscription_status) && (
                              <Badge variant="neutral">
                                Sub: {String(ord.subscription_status)}
                              </Badge>
                            )}
                          </div>
                          <div className="df-tabular text-xs text-[#BDD1D6]">
                            {String(ord.server_name)} ·{' '}
                            {formatGbpMinor(Number(ord.total_gbp_minor))}/month · Environment:{' '}
                            {String(ord.environment)}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {me.runtime_mode === 'simulation' &&
                            ['pending_payment', 'checkout_created'].includes(status) && (
                              <Button
                                type="button"
                                size="sm"
                                disabled={busyAction === `pay-${ordId}`}
                                onClick={() => void handleSimulatePay(ordId)}
                              >
                                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                                {busyAction === `pay-${ordId}`
                                  ? 'Processing webhook...'
                                  : 'Complete Simulated Payment'}
                              </Button>
                            )}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void observeOrderBackendState(ordId)}
                          >
                            Check Status
                          </Button>
                          {subId && !ord.cancel_at_period_end && (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={async () => {
                                await v2Api.cancelSubscription(subId);
                                setNotice('Simulated subscription scheduled to cancel at period end.');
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
                })
              )}
            </div>
          )}

          {/* TAB 5: ACCOUNT & 2FA */}
          {tab === 'account' && (
            <div className="grid grid-cols-1 gap-6 min-[900px]:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Two-Factor Authentication (TOTP 2FA)</CardTitle>
                  <CardDescription>
                    Required for platform administrators accessing /admin/integrations and
                    recommended for all organisation owners.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center gap-2 text-sm text-[#BDD1D6]">
                    <span>Status:</span>
                    <Badge variant={me.user.mfa_enabled ? 'mint' : 'warn'}>
                      {me.user.mfa_enabled ? 'Enabled' : 'Not configured'}
                    </Badge>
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
                    <div className="space-y-3 rounded-[12px] border border-[#335058] bg-[#07191F] p-4 text-xs">
                      <div className="text-[#BDD1D6]">Base32 Secret (authenticator app):</div>
                      <code className="block break-all font-mono text-sm font-bold text-[#80F1CC]">
                        {totpSecret}
                      </code>
                      <div className="flex flex-wrap gap-2">
                        <Input
                          placeholder="6-digit code"
                          inputMode="numeric"
                          value={totpVerifyCode}
                          onChange={(e) => setTotpVerifyCode(e.target.value)}
                          className="min-w-0 flex-1"
                        />
                        <Button
                          type="button"
                          onClick={async () => {
                            await v2Api.verify2fa(totpVerifyCode);
                            setNotice('2FA enabled and current session upgraded.');
                            setTotpSecret(null);
                            setTotpVerifyCode('');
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
                <CardContent className="space-y-2.5 text-sm">
                  {members.map((m) => (
                    <div
                      key={String(m.user_id)}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[#335058] bg-[#07191F] px-4 py-3"
                    >
                      <span className="break-all text-[#F3F9F7]">{String(m.email)}</span>
                      <Badge variant="neutral">{String(m.role)}</Badge>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          )}

          {/* TAB 6: SUPPORT */}
          {tab === 'support' && (
            <div className="grid grid-cols-1 gap-6 min-[900px]:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Open Support Incident</CardTitle>
                  <CardDescription>
                    Include your operation reference (correlation ID). Never paste passwords or
                    private keys.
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
                    className="space-y-4"
                  >
                    <div>
                      <Label htmlFor="tkt-sub" className="mb-2">
                        Subject
                      </Label>
                      <Input
                        id="tkt-sub"
                        required
                        value={ticketSubject}
                        onChange={(e) => setTicketSubject(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label htmlFor="tkt-corr" className="mb-2">
                        Operation reference (optional)
                      </Label>
                      <Input
                        id="tkt-corr"
                        placeholder="reg-xxxxxxxx"
                        value={ticketCorr}
                        onChange={(e) => setTicketCorr(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label htmlFor="tkt-msg" className="mb-2">
                        Details
                      </Label>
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
                  {tickets.length === 0 ? (
                    <EmptyState
                      title="No open tickets"
                      description="If an order or simulated server encounters an issue, log its correlation ID on the left."
                    />
                  ) : (
                    tickets.map((t) => (
                      <div
                        key={String(t.id)}
                        className="rounded-[12px] border border-[#335058] bg-[#07191F] p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#F3F9F7]">{String(t.subject)}</span>
                          <Badge variant="mint">{String(t.status)}</Badge>
                        </div>
                        <p className="mt-2 text-xs text-[#BDD1D6]">{String(t.message)}</p>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </div>

      {/* Destructive Server Deletion Dialog (Section 02: identify resource & review consequences) */}
      <Dialog
        open={Boolean(deleteDialogServer)}
        onClose={() => {
          setDeleteDialogServer(null);
          setDeleteConfirmName('');
        }}
        title="Confirm server deletion"
        description="Review the resource details and consequences below before removing this simulated server."
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setDeleteDialogServer(null);
                setDeleteConfirmName('');
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={
                !deleteDialogServer ||
                deleteConfirmName.trim() !== deleteDialogServer.name ||
                busyAction === `confirm_delete-${deleteDialogServer.id}`
              }
              onClick={() => void handleConfirmDeleteDialog()}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Take Final Backup &amp; Delete
            </Button>
          </>
        }
      >
        {deleteDialogServer && (
          <div className="space-y-4">
            <div className="rounded-[12px] border border-[#335058] bg-[#07191F] p-4 text-sm">
              <div className="font-semibold text-[#F3F9F7]">{deleteDialogServer.name}</div>
              <div className="mt-1 text-xs text-[#BDD1D6]">
                Plan: {deleteDialogServer.planSlug} · Region:{' '}
                {formatLocationName(deleteDialogServer.location)}
              </div>
            </div>

            <Alert variant="warn">
              <ul className="list-disc space-y-1 pl-4 text-xs">
                <li>A final backup snapshot metadata entry will be recorded first.</li>
                <li>The server record will be marked deleted and can no longer be booted.</li>
                <li>
                  Check Usage &amp; Billing separately if you also want to cancel the monthly
                  subscription.
                </li>
              </ul>
            </Alert>

            <div>
              <Label htmlFor="confirm-del-name" className="mb-2">
                Type <code className="text-[#80F1CC]">{deleteDialogServer.name}</code> to confirm
              </Label>
              <Input
                id="confirm-del-name"
                value={deleteConfirmName}
                placeholder={deleteDialogServer.name}
                onChange={(e) => setDeleteConfirmName(e.target.value)}
              />
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
