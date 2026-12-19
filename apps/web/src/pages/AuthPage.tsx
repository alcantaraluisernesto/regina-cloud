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
  cn,
} from '@regina/ui';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MailCheck,
  ShieldAlert,
  UserPlus,
} from 'lucide-react';
import * as React from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useCatalogue } from '../context/CatalogueContext';
import { ApiError } from '../lib/api';
import { BRAND_NAME, getRouteMeta } from '../lib/brand';
import { useDocumentMeta } from '../lib/seo';
import { setV2SessionToken, v2Api } from '../lib/v2-api';

type AuthMode = 'login' | 'register' | 'verify' | 'recover';

export function AuthPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { privacyNoticeVersion } = useCatalogue();

  const modeParam = searchParams.get('mode') as AuthMode | null;
  const planSuggestion = searchParams.get('plan') || '';
  const sessionExpired = searchParams.get('reason') === 'expired';

  const [mode, setMode] = React.useState<AuthMode>(
    modeParam && ['login', 'register', 'verify', 'recover'].includes(modeParam)
      ? modeParam
      : 'register',
  );

  React.useEffect(() => {
    if (modeParam && ['login', 'register', 'verify', 'recover'].includes(modeParam)) {
      setMode(modeParam);
    }
  }, [modeParam]);

  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [acceptTerms, setAcceptTerms] = React.useState(false);
  const [marketingConsent, setMarketingConsent] = React.useState(false);
  const [totpCode, setTotpCode] = React.useState('');
  const [showTotpField, setShowTotpField] = React.useState(false);
  const [tokenInput, setTokenInput] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [showNewPassword, setShowNewPassword] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [info, setInfo] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  const meta = getRouteMeta('/auth');
  useDocumentMeta({
    title: meta.title,
    description: meta.description,
    canonicalPath: '/auth',
    noindex: true,
  });

  const dashboardTarget = planSuggestion
    ? `/dashboard?plan=${encodeURIComponent(planSuggestion)}`
    : '/dashboard';

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setFieldErrors({});
  };

  const clearFieldError = (field: string) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const validateEmail = (value: string) => {
    const trimmed = value.trim();
    return Boolean(trimmed && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed));
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    const errs: Record<string, string> = {};
    if (!validateEmail(email)) errs.email = 'Enter a valid email address.';
    if (password.length < 10) errs.password = 'Use at least 10 characters for your account password.';
    if (!acceptTerms) {
      errs.acceptTerms = 'Accept the Terms and Privacy Notice to create your account.';
    }
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setLoading(true);
    try {
      const res = await v2Api.register({
        email: email.trim(),
        password,
        accept_terms: true,
        privacy_notice_version: privacyNoticeVersion,
        marketing_consent: marketingConsent,
      });
      setV2SessionToken(res.session_token);
      navigate(dashboardTarget, {
        replace: true,
        state: {
          justRegistered: true,
          simulatedVerificationToken: res.simulated_verification_token || null,
        },
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    const errs: Record<string, string> = {};
    if (!validateEmail(email)) errs.email = 'Enter your account email address.';
    if (!password) errs.password = 'Enter your account password.';
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setLoading(true);
    try {
      const res = await v2Api.login({
        email: email.trim(),
        password,
        totp_code: totpCode.trim() || undefined,
      });
      setV2SessionToken(res.session_token);
      navigate(dashboardTarget, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'MFA_REQUIRED') {
        setShowTotpField(true);
      }
      setError(err instanceof ApiError ? err.message : 'Sign-in failed. Check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!tokenInput.trim()) {
      setFieldErrors({ token: 'Enter the verification token.' });
      return;
    }
    setLoading(true);
    try {
      await v2Api.verifyEmail(tokenInput.trim());
      navigate(dashboardTarget, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRecoverRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!validateEmail(email)) {
      setFieldErrors({ email: 'Enter the account email to request recovery.' });
      return;
    }
    setLoading(true);
    try {
      await v2Api.requestRecovery(email.trim());
      setInfo(
        'If an account matches that address, a reset request has been recorded. Reset tokens are never returned in HTTP responses—in Simulation mode they are captured server-side only.',
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Recovery request failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRecoverConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const errs: Record<string, string> = {};
    if (!tokenInput.trim()) errs.token = 'Enter a valid reset token.';
    if (newPassword.length < 10) errs.newPassword = 'Use at least 10 characters.';
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setLoading(true);
    try {
      await v2Api.confirmRecovery(tokenInput.trim(), newPassword);
      setInfo(
        'Account password updated and all prior sessions revoked (existing server passwords remain unchanged). Sign in with your new account password.',
      );
      setMode('login');
      setPassword('');
      setNewPassword('');
      setTokenInput('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="df-container max-w-lg py-10 lg:py-16">
      <div className="mb-6 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="mint">Free workspace · No card required</Badge>
          <Badge variant="warn">Simulation only</Badge>
        </div>
        <h1 className="df-h2 text-[#F3F9F7]">
          {mode === 'login' ? `Sign in to ${BRAND_NAME}` : `Start free with ${BRAND_NAME}`}
        </h1>
        <p className="df-measure text-sm leading-relaxed text-[#BDD1D6]">
          Create your account first—choose a server later. No payment details, SSH keys, or
          infrastructure choices needed to enter your workspace.
        </p>
      </div>

      {/* Explicit simulation demo warning */}
      <Alert variant="warn" className="mb-5 flex items-start gap-3">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div className="text-xs leading-relaxed">
          <strong className="font-bold">Simulation demo — use synthetic credentials only.</strong>{' '}
          V1 waitlist signups never create accounts automatically.
        </div>
      </Alert>

      {sessionExpired && (
        <Alert variant="info" className="mb-5 flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#FFCD88]" aria-hidden="true" />
          <span>Your previous session expired or was signed out. Sign in again to continue.</span>
        </Alert>
      )}

      {/* Primary Two-Choice Switcher: Create account vs Sign in */}
      <div
        role="tablist"
        aria-label="Account access mode"
        className="mb-4 grid grid-cols-2 gap-2 rounded-[14px] border border-[#42606A] bg-[#0B2027] p-1.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'register'}
          onClick={() => switchMode('register')}
          className={cn(
            'inline-flex min-h-12 items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-semibold transition-colors',
            mode === 'register'
              ? 'bg-[#80F1CC] text-[#07191F]'
              : 'text-[#BDD1D6] hover:bg-[#112A32] hover:text-[#F3F9F7]',
          )}
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          Create account
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'login'}
          onClick={() => switchMode('login')}
          className={cn(
            'inline-flex min-h-12 items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-semibold transition-colors',
            mode === 'login'
              ? 'bg-[#80F1CC] text-[#07191F]'
              : 'text-[#BDD1D6] hover:bg-[#112A32] hover:text-[#F3F9F7]',
          )}
        >
          <Lock className="h-4 w-4" aria-hidden="true" />
          Sign in
        </button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            {mode === 'register' && `Create your ${BRAND_NAME} account`}
            {mode === 'login' && 'Sign in to your workspace'}
            {mode === 'verify' && 'Verify your email address'}
            {mode === 'recover' && 'Recover account password'}
          </CardTitle>
          <CardDescription>
            {mode === 'register' &&
              'Just your email and a password. A personal workspace is created automatically—you can add profile details anytime in Settings.'}
            {mode === 'login' &&
              'Use your account email and password. Password managers are supported.'}
            {mode === 'verify' &&
              'Confirm your single-use expiring verification token to unlock server creation.'}
            {mode === 'recover' &&
              'Resetting your account password revokes active sessions and never alters any server passwords.'}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {error && <Alert variant="error">{error}</Alert>}
          {info && <Alert variant="info">{info}</Alert>}

          {/* REGISTER: STRICTLY 2 TEXT INPUTS + CONSENT CHECKBOXES */}
          {mode === 'register' && (
            <form onSubmit={(e) => void handleRegister(e)} noValidate className="space-y-4">
              <div>
                <Label htmlFor="v2-reg-email" className="mb-2">
                  Email address
                </Label>
                <Input
                  id="v2-reg-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="developer@example.co.uk"
                  value={email}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? 'v2-reg-email-err' : undefined}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearFieldError('email');
                  }}
                />
                {fieldErrors.email && (
                  <p id="v2-reg-email-err" role="alert" className="mt-1.5 text-xs text-[#FECACA]">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div>
                <Label htmlFor="v2-reg-pw" className="mb-2">
                  Account password <span className="text-xs font-normal text-[#BDD1D6]">(minimum 10 characters)</span>
                </Label>
                <div className="relative">
                  <Input
                    id="v2-reg-pw"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={10}
                    autoComplete="new-password"
                    value={password}
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={fieldErrors.password ? 'v2-reg-pw-err' : undefined}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      clearFieldError('password');
                    }}
                    className="pr-14"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute right-1 top-1/2 inline-flex min-h-10 min-w-10 -translate-y-1/2 items-center justify-center rounded-[8px] text-[#BDD1D6] hover:bg-[#173640] hover:text-[#F3F9F7]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p id="v2-reg-pw-err" role="alert" className="mt-1.5 text-xs text-[#FECACA]">
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              {/* Required Terms & Privacy Notice + Separate Optional Marketing Consent */}
              <div className="space-y-3 rounded-[12px] border border-[#335058] bg-[#07191F] p-4">
                <label className="flex cursor-pointer items-start gap-3 text-sm text-[#F3F9F7]">
                  <input
                    id="v2-reg-terms"
                    type="checkbox"
                    checked={acceptTerms}
                    aria-invalid={Boolean(fieldErrors.acceptTerms)}
                    aria-describedby={fieldErrors.acceptTerms ? 'v2-reg-terms-err' : undefined}
                    onChange={(e) => {
                      setAcceptTerms(e.target.checked);
                      clearFieldError('acceptTerms');
                    }}
                    className="mt-0.5 h-5 w-5 shrink-0 accent-[#80F1CC]"
                  />
                  <span className="leading-snug">
                    I accept the workspace Terms and acknowledge the{' '}
                    <Link
                      to="/privacy"
                      className="font-semibold text-[#80F1CC] underline hover:text-[#F3F9F7]"
                    >
                      Privacy Notice ({privacyNoticeVersion})
                    </Link>
                    . <span className="text-[#80F1CC]">*</span>
                  </span>
                </label>
                {fieldErrors.acceptTerms && (
                  <p id="v2-reg-terms-err" role="alert" className="text-xs text-[#FECACA]">
                    {fieldErrors.acceptTerms}
                  </p>
                )}

                <label className="flex cursor-pointer items-start gap-3 border-t border-[#335058] pt-3 text-xs text-[#BDD1D6]">
                  <input
                    id="v2-reg-marketing"
                    type="checkbox"
                    checked={marketingConsent}
                    onChange={(e) => setMarketingConsent(e.target.checked)}
                    className="mt-0.5 h-5 w-5 shrink-0 accent-[#80F1CC]"
                  />
                  <span className="leading-relaxed">
                    Optional: send me product updates and early-access news. You can opt out at any
                    time.
                  </span>
                </label>
              </div>

              <Button type="submit" disabled={loading} className="w-full">
                {loading ? 'Creating personal workspace...' : 'Create free account'}
              </Button>
            </form>
          )}

          {/* SIGN IN */}
          {mode === 'login' && (
            <form onSubmit={(e) => void handleLogin(e)} noValidate className="space-y-4">
              <div>
                <Label htmlFor="v2-login-email" className="mb-2">
                  Email address
                </Label>
                <Input
                  id="v2-login-email"
                  name="username"
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? 'v2-login-email-err' : undefined}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearFieldError('email');
                  }}
                />
                {fieldErrors.email && (
                  <p id="v2-login-email-err" role="alert" className="mt-1.5 text-xs text-[#FECACA]">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div>
                <Label htmlFor="v2-login-pw" className="mb-2">
                  Account password
                </Label>
                <div className="relative">
                  <Input
                    id="v2-login-pw"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={fieldErrors.password ? 'v2-login-pw-err' : undefined}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      clearFieldError('password');
                    }}
                    className="pr-14"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute right-1 top-1/2 inline-flex min-h-10 min-w-10 -translate-y-1/2 items-center justify-center rounded-[8px] text-[#BDD1D6] hover:bg-[#173640] hover:text-[#F3F9F7]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p id="v2-login-pw-err" role="alert" className="mt-1.5 text-xs text-[#FECACA]">
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              {showTotpField ? (
                <div>
                  <Label htmlFor="v2-login-totp" className="mb-2">
                    2FA TOTP code
                  </Label>
                  <Input
                    id="v2-login-totp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="123456"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowTotpField(true)}
                  className="text-xs font-semibold text-[#BDD1D6] underline decoration-[#42606A] underline-offset-4 hover:text-[#80F1CC]"
                >
                  Have 2FA enabled? Enter TOTP code
                </button>
              )}

              <Button type="submit" disabled={loading} className="w-full">
                {loading ? 'Signing in...' : 'Sign in'}
              </Button>
            </form>
          )}

          {/* VERIFY EMAIL */}
          {mode === 'verify' && (
            <form onSubmit={(e) => void handleVerify(e)} noValidate className="space-y-4">
              <div>
                <Label htmlFor="v2-ver-tok" className="mb-2">
                  Verification token
                </Label>
                <Input
                  id="v2-ver-tok"
                  type="text"
                  required
                  value={tokenInput}
                  aria-invalid={Boolean(fieldErrors.token)}
                  aria-describedby={fieldErrors.token ? 'v2-ver-tok-err' : undefined}
                  onChange={(e) => {
                    setTokenInput(e.target.value);
                    clearFieldError('token');
                  }}
                />
                {fieldErrors.token && (
                  <p id="v2-ver-tok-err" role="alert" className="mt-1.5 text-xs text-[#FECACA]">
                    {fieldErrors.token}
                  </p>
                )}
              </div>
              <Button type="submit" disabled={loading} className="w-full">
                {loading ? 'Verifying...' : 'Verify Email & Open Workspace'}
              </Button>
            </form>
          )}

          {/* ACCOUNT PASSWORD RECOVERY (INDEPENDENT OF SERVER PASSWORDS) */}
          {mode === 'recover' && (
            <div className="space-y-6">
              <form onSubmit={(e) => void handleRecoverRequest(e)} noValidate className="space-y-3">
                <div>
                  <Label htmlFor="v2-rec-email" className="mb-2">
                    Account email
                  </Label>
                  <Input
                    id="v2-rec-email"
                    type="email"
                    required
                    value={email}
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? 'v2-rec-email-err' : undefined}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      clearFieldError('email');
                    }}
                  />
                  {fieldErrors.email && (
                    <p id="v2-rec-email-err" role="alert" className="mt-1.5 text-xs text-[#FECACA]">
                      {fieldErrors.email}
                    </p>
                  )}
                </div>
                <Button type="submit" variant="secondary" disabled={loading} className="w-full">
                  Request Password Reset
                </Button>
              </form>

              <form
                onSubmit={(e) => void handleRecoverConfirm(e)}
                noValidate
                className="space-y-3 border-t border-[#335058] pt-5"
              >
                <div>
                  <Label htmlFor="v2-rec-tok" className="mb-2">
                    Reset token
                  </Label>
                  <Input
                    id="v2-rec-tok"
                    type="text"
                    required
                    value={tokenInput}
                    aria-invalid={Boolean(fieldErrors.token)}
                    aria-describedby={fieldErrors.token ? 'v2-rec-tok-err' : undefined}
                    onChange={(e) => {
                      setTokenInput(e.target.value);
                      clearFieldError('token');
                    }}
                  />
                  {fieldErrors.token && (
                    <p id="v2-rec-tok-err" role="alert" className="mt-1.5 text-xs text-[#FECACA]">
                      {fieldErrors.token}
                    </p>
                  )}
                </div>
                <div>
                  <Label htmlFor="v2-rec-pw" className="mb-2">
                    New account password (minimum 10 characters)
                  </Label>
                  <div className="relative">
                    <Input
                      id="v2-rec-pw"
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      minLength={10}
                      autoComplete="new-password"
                      value={newPassword}
                      aria-invalid={Boolean(fieldErrors.newPassword)}
                      aria-describedby={fieldErrors.newPassword ? 'v2-rec-pw-err' : undefined}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        clearFieldError('newPassword');
                      }}
                      className="pr-14"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                      className="absolute right-1 top-1/2 inline-flex min-h-10 min-w-10 -translate-y-1/2 items-center justify-center rounded-[8px] text-[#BDD1D6] hover:bg-[#173640] hover:text-[#F3F9F7]"
                    >
                      {showNewPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {fieldErrors.newPassword && (
                    <p id="v2-rec-pw-err" role="alert" className="mt-1.5 text-xs text-[#FECACA]">
                      {fieldErrors.newPassword}
                    </p>
                  )}
                </div>
                <Button type="submit" disabled={loading} className="w-full">
                  Confirm Reset &amp; Revoke Prior Sessions
                </Button>
              </form>
            </div>
          )}

          {/* Secondary options */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#335058] pt-4 text-xs">
            <button
              type="button"
              onClick={() => switchMode(mode === 'recover' ? 'login' : 'recover')}
              className="inline-flex min-h-10 items-center gap-1.5 font-semibold text-[#BDD1D6] hover:text-[#80F1CC]"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              {mode === 'recover' ? 'Back to Sign in' : 'Forgot password?'}
            </button>
            <button
              type="button"
              onClick={() => switchMode(mode === 'verify' ? 'login' : 'verify')}
              className="inline-flex min-h-10 items-center gap-1.5 font-semibold text-[#BDD1D6] hover:text-[#80F1CC]"
            >
              <MailCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {mode === 'verify' ? 'Back to Sign in' : 'Have a verification token?'}
            </button>
          </div>

          <p className="border-t border-[#335058] pt-3 text-center text-xs text-[#BDD1D6]">
            Just interested in launch updates?{' '}
            <Link
              to="/waitlist"
              className="font-semibold text-[#80F1CC] underline hover:text-[#F3F9F7]"
            >
              Join the V1 early-access waitlist instead
            </Link>
            .
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
