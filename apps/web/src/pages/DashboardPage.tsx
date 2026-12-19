import type {
  ServerAccessMethod,
  ServerImageSpec,
  V2AiProposal,
  V2CatalogPlan,
  V2Quote,
  V2QuoteBreakdown,
  V2SshKey,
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
import {
  SERVER_IMAGE_SPECS,
  formatGbpMinor,
  isAccessMethodSupportedForImage,
  validateServerPassword,
} from '@regina/validation/client';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  Lock,
  LogOut,
  MailCheck,
  Menu,
  Plus,
  Power,
  RefreshCw,
  Server,
  Shield,
  Sliders,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import * as React from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError } from '../lib/api';
import { BRAND_NAME, getRouteMeta } from '../lib/brand';
import { formatLocationName } from '../lib/catalog-adapter';
import { useDocumentMeta } from '../lib/seo';
import { getV2SessionToken, setV2SessionToken, v2Api } from '../lib/v2-api';

type DashTab = 'create' | 'servers' | 'keys' | 'billing' | 'account' | 'support';
type WizardStep = 1 | 2 | 3;

const STARTER_EXAMPLES = [
  {
    label: 'Web app (Node.js)',
    prompt: 'I need a Node.js web app with Docker for under £15/month.',
    available: true,
  },
  {
    label: 'Docker + PostgreSQL',
    prompt: 'I need Docker and PostgreSQL for a SaaS API under £20/month.',
    available: true,
  },
  {
    label: 'Spring Boot backend',
    prompt: 'I need Spring Boot, PostgreSQL and Docker for under £20/month.',
    available: true,
  },
] as const;

export function DashboardPage() {
  const navigate = useNavigate();
  const routeLocation = useLocation();
  const [searchParams] = useSearchParams();
  const initialPlanParam = searchParams.get('plan') || '';

  const navState = (routeLocation.state as {
    justRegistered?: boolean;
    simulatedVerificationToken?: string | null;
  } | null) || null;

  const [tab, setTab] = React.useState<DashTab>('create');
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);
  const mobileNavBtnRef = React.useRef<HTMLButtonElement>(null);

  // Welcome vs 3-step wizard state (opens ONLY by explicit user choice when 0 servers!)
  const [wizardOpen, setWizardOpen] = React.useState(false);
  const [wizardMode, setWizardMode] = React.useState<'ai' | 'manual'>('ai');
  const [wizardStep, setWizardStep] = React.useState<WizardStep>(1);

  const [loading, setLoading] = React.useState(true);
  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const [me, setMe] = React.useState<Awaited<ReturnType<typeof v2Api.getMe>> | null>(null);
  const [plans, setPlans] = React.useState<V2CatalogPlan[]>([]);
  const [templates, setTemplates] = React.useState<
    { slug: string; name: string; pilot_enabled: boolean; description: string }[]
  >([]);
  const [imageSpecs, setImageSpecs] = React.useState<readonly ServerImageSpec[]>(SERVER_IMAGE_SPECS);
  const [sshKeys, setSshKeys] = React.useState<V2SshKey[]>([]);
  const [orders, setOrders] = React.useState<Record<string, unknown>[]>([]);
  const [servers, setServers] = React.useState<Record<string, unknown>[]>([]);
  const [members, setMembers] = React.useState<Record<string, unknown>[]>([]);
  const [tickets, setTickets] = React.useState<Record<string, unknown>[]>([]);

  // Unverified email inline verification bar state
  const [showVerifyInline, setShowVerifyInline] = React.useState(false);
  const [verifyTokenInput, setVerifyTokenInput] = React.useState(
    navState?.simulatedVerificationToken || '',
  );

  // Step 1: Configuration (AI + Manual)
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

  const validInitialPlan =
    initialPlanParam && ['starter', 'developer', 'professional', 'business'].includes(initialPlanParam)
      ? initialPlanParam
      : 'starter';

  const [planSlug, setPlanSlug] = React.useState(validInitialPlan);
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
  const [serverName, setServerName] = React.useState('');

  // Step 2: Server Access Method (password | ssh_key) — cleared cleanly on method switch!
  const [accessMethod, setAccessMethod] = React.useState<ServerAccessMethod>('password');
  const [passwordMode, setPasswordMode] = React.useState<'generate' | 'custom'>('generate');
  const [customServerPassword, setCustomServerPassword] = React.useState('');
  const [showServerPassword, setShowServerPassword] = React.useState(false);
  const [selectedSshKeyId, setSelectedSshKeyId] = React.useState('');
  const [showInlineSshAdd, setShowInlineSshAdd] = React.useState(false);
  const [inlineKeyName, setInlineKeyName] = React.useState('');
  const [inlineKeyPublic, setInlineKeyPublic] = React.useState('');
  const [accessFieldError, setAccessFieldError] = React.useState<string | null>(null);

  // Step 3: Official Quote & Review
  const [activeQuote, setActiveQuote] = React.useState<
    (V2Quote & { formatted_total: string }) | null
  >(null);
  const [acceptTerms, setAcceptTerms] = React.useState(false);

  // One-time generated password reveal modal (cleared immediately on dismiss!)
  const [oneTimePasswordDialog, setOneTimePasswordDialog] = React.useState<{
    title: string;
    serverName: string;
    password: string;
    copied: boolean;
  } | null>(null);

  // Reset server password modal (for password-access servers)
  const [resetPasswordServer, setResetPasswordServer] = React.useState<{
    id: string;
    name: string;
  } | null>(null);
  const [resetPwMode, setResetPwMode] = React.useState<'generate' | 'custom'>('generate');
  const [resetPwCustom, setResetPwCustom] = React.useState('');
  const [showResetPwCustom, setShowResetPwCustom] = React.useState(false);
  const [resetPwError, setResetPwError] = React.useState<string | null>(null);

  // Observed backend provisioning tracker
  const [observedOrderStatus, setObservedOrderStatus] = React.useState<{
    orderId: string;
    correlationId: string;
    orderStatus: string;
    serverState?: string;
    checkedAt: string;
  } | null>(null);

  // Delete server modal dialog
  const [deleteDialogServer, setDeleteDialogServer] = React.useState<{
    id: string;
    name: string;
    planSlug: string;
    location: string;
    token: string;
  } | null>(null);
  const [deleteConfirmName, setDeleteConfirmName] = React.useState('');

  // SSH Key tab form
  const [newKeyName, setNewKeyName] = React.useState('');
  const [newKeyPublic, setNewKeyPublic] = React.useState('');

  // Account Profile Settings form (name & workspace moved here from registration!)
  const [profileName, setProfileName] = React.useState('');
  const [profileOrgName, setProfileOrgName] = React.useState('');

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
    const hadLocalToken = Boolean(getV2SessionToken());
    try {
      const meRes = await v2Api.getMe();
      setMe(meRes);
      setProfileName(meRes.user.name || '');
      setProfileOrgName(meRes.organization.name || '');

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
      if (catRes.images && catRes.images.length > 0) {
        setImageSpecs(catRes.images);
      }
      setSshKeys(keysRes.ssh_keys);
      setOrders(ordRes.orders);
      setServers(srvRes.servers);
      setMembers(memRes.members);
      setTickets(tktRes.tickets);
      return { orders: ordRes.orders, servers: srvRes.servers };
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setV2SessionToken(null);
        const query = new URLSearchParams();
        query.set('mode', hadLocalToken ? 'login' : 'register');
        if (hadLocalToken) query.set('reason', 'expired');
        if (initialPlanParam) query.set('plan', initialPlanParam);
        navigate(`/auth?${query.toString()}`, { replace: true });
        return null;
      }
      setError(err instanceof ApiError ? err.message : 'Unable to load workspace.');
      return null;
    } finally {
      setLoading(false);
    }
  }, [navigate, initialPlanParam]);

  React.useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const currentPlan = React.useMemo(
    () => plans.find((p) => p.slug === planSlug) || plans[0] || null,
    [plans, planSlug],
  );

  const suggestedPlanObj = React.useMemo(
    () => (initialPlanParam ? plans.find((p) => p.slug === initialPlanParam) || null : null),
    [plans, initialPlanParam],
  );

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

  const imageSupportsCurrentAccess = React.useMemo(() => {
    const spec = imageSpecs.find((s) => s.slug === image);
    if (!spec) return isAccessMethodSupportedForImage(image, accessMethod);
    return spec.supported_access_methods.includes(accessMethod);
  }, [imageSpecs, image, accessMethod]);

  const customPwValidation = React.useMemo(
    () => validateServerPassword(customServerPassword),
    [customServerPassword],
  );

  // QA #13: Switching access method IMMEDIATELY clears previous secret / selection
  const handleSelectAccessMethod = (next: ServerAccessMethod) => {
    if (next === accessMethod) return;
    setAccessMethod(next);
    setAccessFieldError(null);
    setCustomServerPassword('');
    setShowServerPassword(false);
    setSelectedSshKeyId('');
    setShowInlineSshAdd(false);
    setInlineKeyName('');
    setInlineKeyPublic('');
    setPasswordMode('generate');
  };

  const openWizard = (mode: 'ai' | 'manual', presetPrompt?: string) => {
    setWizardMode(mode);
    setWizardStep(1);
    setWizardOpen(true);
    setTab('create');
    if (presetPrompt) setAiPrompt(presetPrompt);
    setError(null);
  };

  const handleResendVerification = async () => {
    setError(null);
    setNotice(null);
    setBusyAction('resend-verify');
    try {
      const res = await v2Api.resendVerification();
      if (res.simulated_verification_token) {
        setVerifyTokenInput(res.simulated_verification_token);
        setShowVerifyInline(true);
        setNotice(
          'Fresh simulation verification link generated. Confirm the token below to unlock server creation.',
        );
      } else {
        setNotice('A fresh verification link has been sent to your email address.');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not resend verification link.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleInlineVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!verifyTokenInput.trim()) {
      setError('Enter your verification token.');
      return;
    }
    setBusyAction('verify-email');
    try {
      await v2Api.verifyEmail(verifyTokenInput.trim());
      setShowVerifyInline(false);
      setVerifyTokenInput('');
      setNotice('Email verified. You can now create simulated servers.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification token was rejected.');
    } finally {
      setBusyAction(null);
    }
  };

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
          : 'AI proposal failed—adjust specs manually below.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddInlineSshKey = async () => {
    setAccessFieldError(null);
    setError(null);
    if (!inlineKeyName.trim() || !inlineKeyPublic.trim()) {
      setAccessFieldError('Provide both a label and your OpenSSH public key (.pub).');
      return;
    }
    setBusyAction('inline-ssh');
    try {
      const res = await v2Api.createSshKey(inlineKeyName.trim(), inlineKeyPublic.trim());
      setInlineKeyName('');
      setInlineKeyPublic('');
      setShowInlineSshAdd(false);
      setSelectedSshKeyId(res.ssh_key.id);
      setNotice(`SSH public key "${res.ssh_key.name}" added and selected.`);
      await loadAll();
    } catch (err) {
      setAccessFieldError(
        err instanceof ApiError ? err.message : 'Could not validate SSH public key.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleProceedToReview = async () => {
    setAccessFieldError(null);
    setError(null);

    if (!imageSupportsCurrentAccess) {
      setAccessFieldError(
        `${image} does not support ${accessMethod} access. Change the OS image or choose another access method before continuing.`,
      );
      return;
    }

    if (accessMethod === 'ssh_key') {
      if (!selectedSshKeyId) {
        setAccessFieldError('Select an existing SSH public key or add a new .pub key above.');
        return;
      }
    } else if (passwordMode === 'custom') {
      if (!customPwValidation.ok) {
        setAccessFieldError(
          customPwValidation.message || 'Server password does not meet security requirements.',
        );
        return;
      }
    }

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
      setWizardStep(3);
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

    if (!me?.user.email_verified_at) {
      setError('Verify your email address before creating infrastructure.');
      return;
    }
    if (!acceptTerms) {
      setError('Confirm the quoted GBP total, renewal period, and simulation notice before continuing.');
      return;
    }

    setBusyAction('order');
    try {
      const ordRes = await v2Api.createOrder({
        quote_id: activeQuote.id,
        access_method: accessMethod,
        ...(accessMethod === 'ssh_key'
          ? { ssh_key_id: selectedSshKeyId }
          : {
              password_mode: passwordMode,
              ...(passwordMode === 'custom' ? { server_password: customServerPassword } : {}),
            }),
        expected_total_gbp_minor: activeQuote.breakdown.total_gbp_minor,
        expected_quote_version: activeQuote.version,
        accept_terms: true,
        server_name: serverName.trim() || undefined,
      });

      const orderId = String(ordRes.order.id);
      const createdName = String(ordRes.order.server_name || serverName || 'server');
      await v2Api.createCheckout(orderId);

      // Clear custom password from component memory immediately after order creation
      setCustomServerPassword('');
      setActiveQuote(null);
      setAcceptTerms(false);
      setWizardOpen(false);
      setWizardStep(1);
      setTab('billing');

      if (ordRes.one_time_generated_password) {
        setOneTimePasswordDialog({
          title: 'Save your one-time server password',
          serverName: createdName,
          password: ordRes.one_time_generated_password,
          copied: false,
        });
      }

      setNotice(
        'Simulated order created and Checkout prepared (zero real charges). Complete the simulated payment below to trigger provisioning.',
      );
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

  const handleResetServerPassword = async () => {
    if (!resetPasswordServer) return;
    setResetPwError(null);
    if (resetPwMode === 'custom') {
      const check = validateServerPassword(resetPwCustom);
      if (!check.ok) {
        setResetPwError(check.message || 'Password does not meet security requirements.');
        return;
      }
    }
    setBusyAction('reset-server-pw');
    try {
      const res = await v2Api.resetServerPassword(resetPasswordServer.id, {
        password_mode: resetPwMode,
        ...(resetPwMode === 'custom' ? { new_password: resetPwCustom } : {}),
      });
      const srvName = resetPasswordServer.name;
      setResetPasswordServer(null);
      setResetPwCustom('');
      setResetPwMode('generate');
      if (res.one_time_generated_password) {
        setOneTimePasswordDialog({
          title: 'New one-time server password',
          serverName: srvName,
          password: res.one_time_generated_password,
          copied: false,
        });
      } else {
        setNotice(`Server password updated for "${srvName}" (account password unchanged).`);
      }
      await loadAll();
    } catch (err) {
      setResetPwError(err instanceof ApiError ? err.message : 'Could not reset server password.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusyAction('profile');
    try {
      await v2Api.updateProfile({
        name: profileName.trim(),
        organization_name: profileOrgName.trim() || undefined,
      });
      setNotice('Profile and workspace details updated.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update profile.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleLogout = async () => {
    await v2Api.logout().catch(() => undefined);
    setV2SessionToken(null);
    navigate('/auth?mode=login');
  };

  const NAV_SECTIONS = [
    { id: 'create' as const, label: 'Create server', icon: Sparkles },
    { id: 'servers' as const, label: `Servers (${activeServersCount})`, icon: Server },
    { id: 'keys' as const, label: `SSH Keys (${sshKeys.length})`, icon: KeyRound },
    { id: 'billing' as const, label: `Billing (${orders.length})`, icon: CreditCard },
    { id: 'account' as const, label: 'Account & Profile', icon: Shield },
    { id: 'support' as const, label: `Support (${tickets.length})`, icon: HelpCircle },
  ];

  const showEmptyWelcome = tab === 'create' && activeServersCount === 0 && !wizardOpen;
  const showMetricsStrip = activeServersCount > 0 || orders.length > 0 || tab !== 'create';

  if (loading || !me) {
    return (
      <div className="df-container py-12" aria-busy="true" aria-label="Loading workspace">
        <SkeletonBlock className="h-32 w-full" />
        <SkeletonBlock className="mt-6 h-80 w-full" />
      </div>
    );
  }

  return (
    <div className="df-container py-8 lg:py-10">
      {/* Compact Workspace Header (No empty metrics when new user has 0 servers!) */}
      <section
        aria-label="Workspace header"
        className="mb-6 rounded-[18px] border border-[#42606A] bg-[#112A32] p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={me.runtime_mode === 'simulation' ? 'mint' : 'warn'}>
                {me.runtime_mode === 'simulation'
                  ? 'Simulation only · No real billing'
                  : `Environment: ${me.runtime_mode}`}
              </Badge>
              {me.kill_switch && <Badge variant="danger">Kill switch active</Badge>}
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

        {/* Show resource/cost metrics ONLY once user has servers/orders or navigates to management tabs */}
        {showMetricsStrip && (
          <div className="mt-5 grid grid-cols-1 gap-4 border-t border-[#335058] pt-5 sm:grid-cols-3">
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
                onClick={() => openWizard('ai')}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Create server
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* Non-Blocking Email Verification Reminder (explorable before verifying; blocks creation until verified!) */}
      {!me.user.email_verified_at && (
        <Alert variant="warn" className="mb-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <MailCheck className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  Verify your email address before creating infrastructure
                </p>
                <p className="mt-0.5 text-xs text-[#FFCD88]/90">
                  You can explore the workspace, test AI proposals, and inspect GBP pricing freely.
                  Email verification is required only before confirming a server order.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={busyAction === 'resend-verify'}
                onClick={() => void handleResendVerification()}
              >
                {busyAction === 'resend-verify' ? 'Sending...' : 'Resend verification link'}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowVerifyInline((prev) => !prev)}
              >
                {showVerifyInline ? 'Hide token field' : 'Enter verification token'}
              </Button>
            </div>
          </div>

          {showVerifyInline && (
            <form
              onSubmit={(e) => void handleInlineVerifySubmit(e)}
              className="flex flex-wrap items-end gap-3 border-t border-[#FFCD88]/30 pt-3"
            >
              <div className="min-w-0 flex-1">
                <Label htmlFor="inline-verify-tok" className="mb-1.5 text-xs text-[#F3F9F7]">
                  Verification token
                </Label>
                <Input
                  id="inline-verify-tok"
                  value={verifyTokenInput}
                  placeholder="Paste verification token"
                  onChange={(e) => setVerifyTokenInput(e.target.value)}
                />
              </div>
              <Button type="submit" size="sm" disabled={busyAction === 'verify-email'}>
                {busyAction === 'verify-email' ? 'Verifying...' : 'Verify email'}
              </Button>
            </form>
          )}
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
              <Badge variant={observedOrderStatus.orderStatus === 'active' ? 'mint' : 'warn'}>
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

      {/* RESPONSIVE CONSOLE NAVIGATION */}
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

      <div className="grid grid-cols-1 gap-6 min-[1200px]:grid-cols-[224px_minmax(0,1fr)]">
        {/* Desktop 224px Sidebar */}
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
          {/* FIRST-ACCESS WELCOME STATE (Zero servers, wizard opened ONLY by user choice!) */}
          {showEmptyWelcome && (
            <Card className="p-6 sm:p-10">
              <div className="max-w-2xl space-y-5">
                <p className="df-tag text-[#80F1CC]">Welcome to {BRAND_NAME}</p>
                <h2 className="df-h2 text-[#F3F9F7]">What would you like to build?</h2>
                <p className="df-measure text-base leading-relaxed text-[#BDD1D6]">
                  Describe your project and we’ll help you choose a server—or pick your own specs
                  manually. Nothing is billed until you explicitly review and confirm.
                </p>

                {suggestedPlanObj && (
                  <div className="rounded-[12px] border border-[#80F1CC]/45 bg-[#07191F] p-4 text-sm text-[#F3F9F7]">
                    <span className="df-tag text-[#80F1CC]">Suggested plan from Pricing</span>
                    <p className="df-tabular mt-1 text-[#BDD1D6]">
                      <strong className="text-[#F3F9F7]">{suggestedPlanObj.name}</strong> (
                      {suggestedPlanObj.vcpu} vCPU · {suggestedPlanObj.ram_gb} GB RAM ·{' '}
                      {suggestedPlanObj.disk_gb} GB SSD ·{' '}
                      {formatGbpMinor(suggestedPlanObj.monthly_price_gbp_minor)}/mo) is saved as an
                      editable starting point—nothing has been contracted.
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <Button type="button" size="lg" onClick={() => openWizard('ai')}>
                    <Bot className="h-5 w-5" aria-hidden="true" />
                    Create with AI
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="lg"
                    onClick={() => openWizard('manual')}
                  >
                    <Sliders className="h-5 w-5" aria-hidden="true" />
                    Configure manually
                  </Button>
                </div>

                {/* Starter workload examples */}
                <div className="border-t border-[#335058] pt-6">
                  <p className="df-tag text-[#BDD1D6]">Quick starting ideas</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {STARTER_EXAMPLES.map((ex) => (
                      <button
                        key={ex.label}
                        type="button"
                        onClick={() => openWizard('ai', ex.prompt)}
                        className="min-h-12 rounded-[10px] border border-[#42606A] bg-[#07191F] px-4 text-sm font-semibold text-[#F3F9F7] hover:border-[#80F1CC] hover:text-[#80F1CC]"
                      >
                        {ex.label}
                      </button>
                    ))}
                    <Link
                      to="/products/gpu-cloud"
                      className="inline-flex min-h-12 items-center gap-2 rounded-[10px] border border-[#335058] bg-[#0B2027] px-4 text-sm text-[#BDD1D6] hover:border-[#FFCD88] hover:text-[#FFCD88]"
                    >
                      AI model / GPU <span className="df-tag text-[10px] text-[#FFCD88]">Early access</span>
                    </Link>
                    <Link
                      to="/products/android-build-cloud"
                      className="inline-flex min-h-12 items-center gap-2 rounded-[10px] border border-[#335058] bg-[#0B2027] px-4 text-sm text-[#BDD1D6] hover:border-[#FFCD88] hover:text-[#FFCD88]"
                    >
                      Android build <span className="df-tag text-[10px] text-[#FFCD88]">Early access</span>
                    </Link>
                  </div>
                </div>
              </div>
            </Card>
          )}

          {/* 3-STEP SERVER CREATION WIZARD */}
          {tab === 'create' && !showEmptyWelcome && (
            <div className="space-y-6">
              {/* Stepper Header */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-[18px] border border-[#42606A] bg-[#112A32] p-4 sm:p-5">
                <ol
                  aria-label="Server creation steps"
                  className="flex flex-wrap items-center gap-3 text-sm font-semibold"
                >
                  {(
                    [
                      [1, '1. Configuration'],
                      [2, '2. Access'],
                      [3, '3. Review'],
                    ] as const
                  ).map(([num, label]) => (
                    <li key={num}>
                      <span
                        className={cn(
                          'inline-flex min-h-10 items-center rounded-[10px] px-3.5',
                          wizardStep === num
                            ? 'bg-[#80F1CC] text-[#07191F]'
                            : wizardStep > num
                              ? 'border border-[#80F1CC]/50 bg-[#07191F] text-[#80F1CC]'
                              : 'bg-[#07191F] text-[#BDD1D6]',
                        )}
                      >
                        {label}
                      </span>
                    </li>
                  ))}
                </ol>

                {activeServersCount === 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setWizardOpen(false);
                      setWizardStep(1);
                    }}
                  >
                    Back to welcome
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-6 min-[1200px]:grid-cols-[minmax(0,1fr)_320px]">
                {/* Left Step Content */}
                <div className="min-w-0 space-y-6">
                  {/* STEP 1: CONFIGURATION */}
                  {wizardStep === 1 && (
                    <>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant={wizardMode === 'ai' ? 'primary' : 'outline'}
                          size="sm"
                          onClick={() => setWizardMode('ai')}
                        >
                          <Bot className="h-4 w-4" aria-hidden="true" />
                          Create with AI
                        </Button>
                        <Button
                          type="button"
                          variant={wizardMode === 'manual' ? 'primary' : 'outline'}
                          size="sm"
                          onClick={() => setWizardMode('manual')}
                        >
                          <Sliders className="h-4 w-4" aria-hidden="true" />
                          Configure manually
                        </Button>
                      </div>

                      {wizardMode === 'ai' && (
                        <Card>
                          <CardHeader>
                            <p className="df-tag text-[#80F1CC]">AI Server Assistant</p>
                            <CardTitle>Describe your workload and monthly budget</CardTitle>
                            <CardDescription>
                              Proposes an editable configuration validated by our backend. Never
                              paste passwords or private keys into the assistant.
                            </CardDescription>
                          </CardHeader>
                          <CardContent className="space-y-4">
                            <form onSubmit={(e) => void handleAskAi(e)} className="space-y-4">
                              <div>
                                <Label htmlFor="ai-prompt" className="mb-2">
                                  Project requirements &amp; GBP budget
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
                                    onChange={(e) =>
                                      setAiProvider(e.target.value as typeof aiProvider)
                                    }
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
                                    {busyAction === 'ai' ? 'Proposing...' : 'Propose Server'}
                                  </Button>
                                </div>
                              </div>
                            </form>

                            {aiProposal && (
                              <div
                                aria-live="polite"
                                className="space-y-2 rounded-[12px] border border-[#80F1CC]/45 bg-[#07191F] p-4 text-sm"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-semibold text-[#80F1CC]">
                                    Proposal applied to configuration below
                                  </span>
                                  <Badge variant="mint" className="df-tabular">
                                    Est. {aiProposal.formatted_total}/mo
                                  </Badge>
                                </div>
                                <p className="text-[#F3F9F7]">{aiProposal.proposal.summary}</p>
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      )}

                      <Card>
                        <CardHeader>
                          <p className="df-tag text-[#80F1CC]">Step 1 / Server Configuration</p>
                          <CardTitle>Choose plan, region, OS image, and extras</CardTitle>
                          <CardDescription>
                            Monthly GBP cost updates immediately as you edit.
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
                                Operating System
                              </Label>
                              <Select
                                id="v2-img"
                                value={image}
                                onChange={(e) => {
                                  setImage(e.target.value);
                                  setActiveQuote(null);
                                }}
                              >
                                {imageSpecs.map((spec) => (
                                  <option key={spec.slug} value={spec.slug}>
                                    {spec.label}
                                  </option>
                                ))}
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
                            <Label className="mb-2">Hardened software stack</Label>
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
                                  +{formatGbpMinor(currentPlan?.backup_gbp_minor ?? 500)} / month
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
                                  +{formatGbpMinor(currentPlan?.ipv4_gbp_minor ?? 50)} / month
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

                          <div className="flex justify-end pt-2">
                            <Button type="button" onClick={() => setWizardStep(2)}>
                              Continue to Access
                              <ArrowRight className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    </>
                  )}

                  {/* STEP 2: SERVER ACCESS METHOD (PASSWORD OR SSH KEY) */}
                  {wizardStep === 2 && (
                    <Card>
                      <CardHeader>
                        <p className="df-tag text-[#80F1CC]">Step 2 / Server Access Method</p>
                        <CardTitle>Choose how you will log in to your server</CardTitle>
                        <CardDescription>
                          Direct root SSH login is always disabled. Authentication applies to the
                          system user <code className="text-[#80F1CC]">regina</code> with
                          brute-force protection enabled.
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-6">
                        <fieldset className="space-y-3">
                          <legend className="text-sm font-semibold text-[#F3F9F7]">
                            Authentication method
                          </legend>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <label
                              className={cn(
                                'flex cursor-pointer flex-col gap-2 rounded-[14px] border p-4 transition-colors',
                                accessMethod === 'password'
                                  ? 'border-[#80F1CC] bg-[#80F1CC]/12'
                                  : 'border-[#42606A] bg-[#07191F] hover:border-[#71949C]',
                              )}
                            >
                              <div className="flex items-center gap-2.5">
                                <input
                                  type="radio"
                                  name="server_access_method"
                                  value="password"
                                  checked={accessMethod === 'password'}
                                  onChange={() => handleSelectAccessMethod('password')}
                                  className="h-5 w-5 accent-[#80F1CC]"
                                />
                                <Lock className="h-4 w-4 text-[#80F1CC]" aria-hidden="true" />
                                <span className="font-semibold text-[#F3F9F7]">Server password</span>
                              </div>
                              <p className="text-xs leading-relaxed text-[#BDD1D6]">
                                No SSH key needed. Generate a secure one-time password or set your
                                own—independent from your account password.
                              </p>
                            </label>

                            <label
                              className={cn(
                                'flex cursor-pointer flex-col gap-2 rounded-[14px] border p-4 transition-colors',
                                accessMethod === 'ssh_key'
                                  ? 'border-[#80F1CC] bg-[#80F1CC]/12'
                                  : 'border-[#42606A] bg-[#07191F] hover:border-[#71949C]',
                              )}
                            >
                              <div className="flex items-center gap-2.5">
                                <input
                                  type="radio"
                                  name="server_access_method"
                                  value="ssh_key"
                                  checked={accessMethod === 'ssh_key'}
                                  onChange={() => handleSelectAccessMethod('ssh_key')}
                                  className="h-5 w-5 accent-[#80F1CC]"
                                />
                                <KeyRound className="h-4 w-4 text-[#80F1CC]" aria-hidden="true" />
                                <span className="font-semibold text-[#F3F9F7]">SSH public key</span>
                              </div>
                              <p className="text-xs leading-relaxed text-[#BDD1D6]">
                                Key-only access. Password authentication stays completely disabled
                                on the server.
                              </p>
                            </label>
                          </div>
                        </fieldset>

                        {!imageSupportsCurrentAccess && (
                          <Alert variant="error">
                            The selected image ({image}) does not support{' '}
                            <strong>{accessMethod}</strong> access. Return to Step 1 to change the
                            image or select a supported access method before proceeding.
                          </Alert>
                        )}

                        {/* PASSWORD FIELDS ONLY */}
                        {accessMethod === 'password' && (
                          <div className="space-y-4 rounded-[14px] border border-[#335058] bg-[#07191F] p-5">
                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant={passwordMode === 'generate' ? 'primary' : 'outline'}
                                onClick={() => {
                                  setPasswordMode('generate');
                                  setCustomServerPassword('');
                                  setAccessFieldError(null);
                                }}
                              >
                                Generate secure password (recommended)
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant={passwordMode === 'custom' ? 'primary' : 'outline'}
                                onClick={() => {
                                  setPasswordMode('custom');
                                  setAccessFieldError(null);
                                }}
                              >
                                Set my own password
                              </Button>
                            </div>

                            {passwordMode === 'generate' ? (
                              <p className="text-sm leading-relaxed text-[#BDD1D6]">
                                A 20-character high-entropy server password will be generated on
                                confirmation and displayed <strong className="text-[#F3F9F7]">once</strong>{' '}
                                with a Copy button. It is hashed as Linux SHA-512 crypt and never
                                stored or logged in plaintext. You can reset it anytime later.
                              </p>
                            ) : (
                              <div className="space-y-3">
                                <div>
                                  <Label htmlFor="srv-custom-pw" className="mb-2">
                                    Server password (separate from your account password)
                                  </Label>
                                  <div className="relative">
                                    <Input
                                      id="srv-custom-pw"
                                      type={showServerPassword ? 'text' : 'password'}
                                      autoComplete="new-password"
                                      placeholder="Minimum 14 characters with upper, lower, digit & symbol"
                                      value={customServerPassword}
                                      aria-invalid={Boolean(accessFieldError)}
                                      onChange={(e) => {
                                        setCustomServerPassword(e.target.value);
                                        setAccessFieldError(null);
                                      }}
                                      className="pr-14"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setShowServerPassword((prev) => !prev)}
                                      aria-label={
                                        showServerPassword
                                          ? 'Hide server password'
                                          : 'Show server password'
                                      }
                                      className="absolute right-1 top-1/2 inline-flex min-h-10 min-w-10 -translate-y-1/2 items-center justify-center rounded-[8px] text-[#BDD1D6] hover:bg-[#173640] hover:text-[#F3F9F7]"
                                    >
                                      {showServerPassword ? (
                                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                                      ) : (
                                        <Eye className="h-4 w-4" aria-hidden="true" />
                                      )}
                                    </button>
                                  </div>
                                </div>

                                <ul className="grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-2">
                                  {(
                                    [
                                      [customPwValidation.checks.minLength, '14–128 characters'],
                                      [
                                        customPwValidation.checks.hasUpper &&
                                          customPwValidation.checks.hasLower,
                                        'Uppercase & lowercase',
                                      ],
                                      [
                                        customPwValidation.checks.hasDigit &&
                                          customPwValidation.checks.hasSymbol,
                                        'Number & symbol (!@#%)',
                                      ],
                                      [
                                        customPwValidation.checks.noWhitespace &&
                                          customPwValidation.checks.notCommonWeak,
                                        'No spaces or weak words',
                                      ],
                                    ] as const
                                  ).map(([ok, label]) => (
                                    <li
                                      key={label}
                                      className={cn(
                                        'flex items-center gap-1.5',
                                        ok ? 'text-[#80F1CC]' : 'text-[#BDD1D6]',
                                      )}
                                    >
                                      <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                      <span>{label}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        )}

                        {/* SSH KEY FIELDS ONLY */}
                        {accessMethod === 'ssh_key' && (
                          <div className="space-y-4 rounded-[14px] border border-[#335058] bg-[#07191F] p-5">
                            <div>
                              <Label htmlFor="v2-ssh-pick" className="mb-2">
                                Select SSH public key
                              </Label>
                              <Select
                                id="v2-ssh-pick"
                                value={selectedSshKeyId}
                                onChange={(e) => {
                                  setSelectedSshKeyId(e.target.value);
                                  setAccessFieldError(null);
                                }}
                              >
                                <option value="">Choose a saved SSH public key...</option>
                                {sshKeys.map((k) => (
                                  <option key={k.id} value={k.id}>
                                    {k.name} ({k.fingerprint.slice(0, 22)}…)
                                  </option>
                                ))}
                              </Select>
                            </div>

                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setShowInlineSshAdd((prev) => !prev)}
                            >
                              <Plus className="h-4 w-4" aria-hidden="true" />
                              {showInlineSshAdd ? 'Cancel new key' : 'Add a new SSH public key (.pub)'}
                            </Button>

                            {showInlineSshAdd && (
                              <div className="space-y-3 border-t border-[#335058] pt-4">
                                <div>
                                  <Label htmlFor="inline-ssh-name" className="mb-1.5">
                                    Key label
                                  </Label>
                                  <Input
                                    id="inline-ssh-name"
                                    placeholder="Laptop ed25519"
                                    value={inlineKeyName}
                                    onChange={(e) => setInlineKeyName(e.target.value)}
                                  />
                                </div>
                                <div>
                                  <Label htmlFor="inline-ssh-pub" className="mb-1.5">
                                    Public key (.pub only — private keys are rejected)
                                  </Label>
                                  <Textarea
                                    id="inline-ssh-pub"
                                    placeholder="ssh-ed25519 AAAA... dev@host"
                                    value={inlineKeyPublic}
                                    onChange={(e) => setInlineKeyPublic(e.target.value)}
                                  />
                                </div>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  disabled={busyAction === 'inline-ssh'}
                                  onClick={() => void handleAddInlineSshKey()}
                                >
                                  {busyAction === 'inline-ssh' ? 'Validating...' : 'Save & Select Key'}
                                </Button>
                              </div>
                            )}
                          </div>
                        )}

                        {accessFieldError && (
                          <Alert variant="error">{accessFieldError}</Alert>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#335058] pt-4">
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setWizardStep(1)}
                          >
                            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                            Back to Configuration
                          </Button>
                          <Button
                            type="button"
                            disabled={busyAction === 'quote' || !imageSupportsCurrentAccess}
                            onClick={() => void handleProceedToReview()}
                          >
                            {busyAction === 'quote' ? 'Calculating GBP quote...' : 'Continue to Review'}
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  )}

                  {/* STEP 3: REVIEW & CONFIRM */}
                  {wizardStep === 3 && activeQuote && (
                    <Card>
                      <CardHeader>
                        <p className="df-tag text-[#80F1CC]">Step 3 / Review &amp; Confirm</p>
                        <CardTitle>Verify specs, access, and monthly GBP total</CardTitle>
                        <CardDescription>
                          Immutable Quote v{activeQuote.version} · Renewal: monthly ·{' '}
                          {activeQuote.cancellation_policy}
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-5">
                        <Alert variant="warn" className="text-xs leading-relaxed">
                          <strong>Simulation only:</strong> Confirming prepares a fictitious
                          simulated checkout with <strong>£0.00 real charges</strong> and no live
                          cloud infrastructure.
                        </Alert>

                        <dl className="df-tabular divide-y divide-[#335058] rounded-[12px] border border-[#335058] bg-[#07191F] px-4 text-sm">
                          <div className="flex justify-between gap-2 py-3">
                            <dt className="text-[#BDD1D6]">Plan &amp; Region</dt>
                            <dd className="font-semibold text-[#F3F9F7]">
                              {currentPlan?.name || planSlug} · {formatLocationName(location)}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-2 py-3">
                            <dt className="text-[#BDD1D6]">OS Image &amp; Stack</dt>
                            <dd className="text-right font-semibold text-[#F3F9F7]">
                              {image}
                              {selectedTemplates.length > 0
                                ? ` · ${selectedTemplates.join(', ')}`
                                : ''}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-2 py-3">
                            <dt className="text-[#BDD1D6]">Access method (user: regina)</dt>
                            <dd className="text-right font-semibold text-[#80F1CC]">
                              {accessMethod === 'password'
                                ? passwordMode === 'generate'
                                  ? 'Server password (auto-generated once)'
                                  : 'Server password (custom — hashed)'
                                : `SSH public key (${sshKeys.find((k) => k.id === selectedSshKeyId)?.name || 'selected'})`}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-2 py-3">
                            <dt className="text-[#BDD1D6]">Base server</dt>
                            <dd>{formatGbpMinor(activeQuote.breakdown.base_monthly_gbp_minor)}</dd>
                          </div>
                          <div className="flex justify-between gap-2 py-3">
                            <dt className="text-[#BDD1D6]">Extras (managed stack, backups, IPv4)</dt>
                            <dd>
                              {formatGbpMinor(
                                activeQuote.breakdown.managed_stack_gbp_minor +
                                  activeQuote.breakdown.backup_gbp_minor +
                                  activeQuote.breakdown.ipv4_gbp_minor,
                              )}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-2 py-3">
                            <dt className="text-[#BDD1D6]">Tax ({activeQuote.breakdown.tax_bps / 100}%)</dt>
                            <dd>{formatGbpMinor(activeQuote.breakdown.tax_gbp_minor)}</dd>
                          </div>
                          <div className="flex justify-between gap-2 py-3.5 text-base font-bold">
                            <dt className="text-[#F3F9F7]">Total monthly renewal</dt>
                            <dd className="text-[#80F1CC]">{activeQuote.formatted_total} / month</dd>
                          </div>
                        </dl>

                        {!me.user.email_verified_at && (
                          <Alert variant="error" className="flex flex-wrap items-center justify-between gap-3">
                            <span className="text-xs">
                              <strong>Email verification required:</strong> Verify your email address
                              using the reminder banner above before creating a server.
                            </span>
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => void handleResendVerification()}
                            >
                              Resend link
                            </Button>
                          </Alert>
                        )}

                        <label className="flex cursor-pointer items-start gap-3 text-sm text-[#F3F9F7]">
                          <input
                            type="checkbox"
                            checked={acceptTerms}
                            onChange={(e) => setAcceptTerms(e.target.checked)}
                            className="mt-0.5 h-5 w-5 shrink-0 accent-[#80F1CC]"
                          />
                          <span className="text-xs leading-relaxed">
                            I confirm this simulated GBP quote ({activeQuote.formatted_total}/mo),
                            monthly renewal period, and cancellation policy (no live card charge).
                          </span>
                        </label>

                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#335058] pt-4">
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setWizardStep(2)}
                          >
                            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                            Back to Access
                          </Button>
                          <Button
                            type="button"
                            disabled={
                              busyAction === 'order' ||
                              !me.user.email_verified_at ||
                              !acceptTerms
                            }
                            onClick={() => void handleConfirmOrder()}
                          >
                            {busyAction === 'order'
                              ? 'Preparing simulated checkout...'
                              : 'Confirm & Open Simulated Checkout'}
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  )}
                </div>

                {/* Right Sticky Cost Summary (320px on >= 1200px) */}
                <aside aria-label="Live GBP estimate" className="min-w-0">
                  <Card
                    aria-live="polite"
                    className="df-tabular sticky top-24 border-[#42606A] bg-[#112A32]"
                  >
                    <CardHeader>
                      <p className="df-tag text-[#80F1CC]">Monthly Estimate (GBP)</p>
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
                    <CardContent className="space-y-4">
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
                      <p className="text-xs leading-relaxed text-[#BDD1D6]">
                        Simulation only · Checkout initiates only after you confirm Step 3.
                      </p>
                    </CardContent>
                  </Card>
                </aside>
              </div>
            </div>
          )}

          {/* TAB 2: SERVERS */}
          {tab === 'servers' && (
            <div className="space-y-4">
              {servers.length === 0 ? (
                <EmptyState
                  title="No simulated servers yet"
                  description="Choose Create with AI or Configure manually to plan your first server in GBP."
                  action={
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" onClick={() => openWizard('ai')}>
                        Create with AI
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => openWizard('manual')}
                      >
                        Configure manually
                      </Button>
                    </div>
                  }
                />
              ) : (
                servers.map((srv) => {
                  const id = String(srv.id);
                  const state = String(srv.observed_state);
                  const srvAccess = String(srv.access_method || 'ssh_key');
                  return (
                    <Card key={id}>
                      <CardHeader>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <CardTitle className="break-all">{String(srv.name)}</CardTitle>
                            <Badge variant={state === 'active' ? 'mint' : 'warn'}>{state}</Badge>
                            <Badge variant="neutral">
                              {srvAccess === 'password' ? 'Password access' : 'SSH key only'}
                            </Badge>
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
                            Connection &amp; access details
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
                            <div className="text-[#BDD1D6]">
                              Method:{' '}
                              {srvAccess === 'password'
                                ? 'Server password (non-root user regina; root login disabled)'
                                : 'SSH public key only (password authentication disabled)'}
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
                            {srvAccess === 'password' && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setResetPwMode('generate');
                                  setResetPwCustom('');
                                  setResetPwError(null);
                                  setResetPasswordServer({ id, name: String(srv.name) });
                                }}
                              >
                                <Lock className="h-4 w-4" aria-hidden="true" />
                                Reset Server Password
                              </Button>
                            )}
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
                    Optional—needed only if you choose SSH key access when creating a server.
                    Private keys are strictly rejected.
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
                      description="SSH keys are optional. Add a public key here or directly inside Step 2 of server creation."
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
                Simulation mode active: no real cards are charged. Checkout starts only after you
                confirm a server configuration.
              </Alert>
              {orders.length === 0 ? (
                <EmptyState
                  title="No simulated orders yet"
                  description="Create a server using AI or manual configuration to review a GBP quote."
                  action={
                    <Button type="button" onClick={() => openWizard('ai')}>
                      Create with AI
                    </Button>
                  }
                />
              ) : (
                orders.map((ord) => {
                  const ordId = String(ord.id);
                  const subId = ord.subscription_id ? String(ord.subscription_id) : null;
                  const status = String(ord.status);
                  const ordAccess = String(ord.access_method || 'ssh_key');
                  return (
                    <Card key={ordId}>
                      <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-bold text-[#F3F9F7]">
                              {String(ord.correlation_id)}
                            </span>
                            <Badge variant={status === 'active' ? 'mint' : 'warn'}>{status}</Badge>
                            <Badge variant="neutral">
                              {ordAccess === 'password' ? 'Password' : 'SSH key'}
                            </Badge>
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

          {/* TAB 5: ACCOUNT, PROFILE SETTINGS & 2FA */}
          {tab === 'account' && (
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Profile &amp; Workspace Details</CardTitle>
                  <CardDescription>
                    Optional details kept out of signup so you can customise your workspace anytime.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form
                    onSubmit={(e) => void handleSaveProfile(e)}
                    className="grid grid-cols-1 gap-4 sm:grid-cols-2"
                  >
                    <div>
                      <Label htmlFor="prof-name" className="mb-2">
                        Display name (optional)
                      </Label>
                      <Input
                        id="prof-name"
                        placeholder="Alex Taylor"
                        value={profileName}
                        onChange={(e) => setProfileName(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label htmlFor="prof-org" className="mb-2">
                        Workspace or company name
                      </Label>
                      <Input
                        id="prof-org"
                        placeholder="Personal Workspace"
                        value={profileOrgName}
                        onChange={(e) => setProfileOrgName(e.target.value)}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <Button type="submit" disabled={busyAction === 'profile'}>
                        {busyAction === 'profile' ? 'Saving...' : 'Save profile details'}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>

              <div className="grid grid-cols-1 gap-6 min-[900px]:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>Two-Factor Authentication (TOTP 2FA)</CardTitle>
                    <CardDescription>
                      Required for platform administrators accessing /admin/integrations and
                      recommended for all workspace owners.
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
                    <CardTitle>Workspace Members ({members.length})</CardTitle>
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

      {/* ONE-TIME GENERATED SERVER PASSWORD MODAL (SHOWN ONCE ONLY) */}
      <Dialog
        open={Boolean(oneTimePasswordDialog)}
        onClose={() => setOneTimePasswordDialog(null)}
        title={oneTimePasswordDialog?.title || 'One-time server password'}
        description={`For non-root system user "regina" on ${oneTimePasswordDialog?.serverName || 'your server'}. This password is shown once only and is never stored in plaintext.`}
        footer={
          <Button type="button" onClick={() => setOneTimePasswordDialog(null)}>
            I have saved this password
          </Button>
        }
      >
        {oneTimePasswordDialog && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-[12px] border border-[#80F1CC]/55 bg-[#07191F] p-4">
              <code className="break-all font-mono text-base font-bold text-[#80F1CC]">
                {oneTimePasswordDialog.password}
              </code>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(oneTimePasswordDialog.password);
                    setOneTimePasswordDialog((prev) => (prev ? { ...prev, copied: true } : null));
                  } catch {
                    // clipboard fallback unavailable in non-secure context
                  }
                }}
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                {oneTimePasswordDialog.copied ? 'Copied' : 'Copy'}
              </Button>
            </div>
            <Alert variant="warn" className="text-xs">
              Store this in your password manager now. If you lose it later, use{' '}
              <strong>Reset Server Password</strong> on your server card.
            </Alert>
          </div>
        )}
      </Dialog>

      {/* RESET SERVER PASSWORD DIALOG */}
      <Dialog
        open={Boolean(resetPasswordServer)}
        onClose={() => {
          setResetPasswordServer(null);
          setResetPwCustom('');
          setResetPwError(null);
        }}
        title="Reset server password"
        description={`Update the password for user "regina" on ${resetPasswordServer?.name || 'this server'}. Your account password will not change.`}
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setResetPasswordServer(null);
                setResetPwCustom('');
                setResetPwError(null);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={busyAction === 'reset-server-pw'}
              onClick={() => void handleResetServerPassword()}
            >
              {busyAction === 'reset-server-pw' ? 'Resetting...' : 'Reset Server Password'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant={resetPwMode === 'generate' ? 'primary' : 'outline'}
              onClick={() => {
                setResetPwMode('generate');
                setResetPwCustom('');
                setResetPwError(null);
              }}
            >
              Generate secure password
            </Button>
            <Button
              type="button"
              size="sm"
              variant={resetPwMode === 'custom' ? 'primary' : 'outline'}
              onClick={() => {
                setResetPwMode('custom');
                setResetPwError(null);
              }}
            >
              Set custom password
            </Button>
          </div>

          {resetPwMode === 'custom' && (
            <div>
              <Label htmlFor="reset-srv-pw" className="mb-2">
                New server password (min 14 chars, upper/lower/digit/symbol)
              </Label>
              <div className="relative">
                <Input
                  id="reset-srv-pw"
                  type={showResetPwCustom ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={resetPwCustom}
                  onChange={(e) => {
                    setResetPwCustom(e.target.value);
                    setResetPwError(null);
                  }}
                  className="pr-14"
                />
                <button
                  type="button"
                  onClick={() => setShowResetPwCustom((prev) => !prev)}
                  aria-label={showResetPwCustom ? 'Hide password' : 'Show password'}
                  className="absolute right-1 top-1/2 inline-flex min-h-10 min-w-10 -translate-y-1/2 items-center justify-center rounded-[8px] text-[#BDD1D6]"
                >
                  {showResetPwCustom ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          )}

          {resetPwError && <Alert variant="error">{resetPwError}</Alert>}
        </div>
      </Dialog>

      {/* DESTRUCTIVE SERVER DELETION DIALOG */}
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
