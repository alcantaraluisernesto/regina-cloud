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
import { KeyRound, Lock, MailCheck, UserPlus } from 'lucide-react';
import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../lib/api';
import { useDocumentMeta } from '../lib/seo';
import { setV2SessionToken, v2Api } from '../lib/v2-api';

type AuthMode = 'login' | 'register' | 'verify' | 'recover';

export function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = React.useState<AuthMode>('register');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [name, setName] = React.useState('');
  const [orgName, setOrgName] = React.useState('');
  const [totpCode, setTotpCode] = React.useState('');
  const [tokenInput, setTokenInput] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [info, setInfo] = React.useState<string | null>(null);

  useDocumentMeta(
    'Account Access · Regina Cloud V2',
    'Register, verify email, sign in, or recover access to the Regina Cloud V2 managed server console.',
  );

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await v2Api.register({
        email,
        password,
        name: name || undefined,
        organization_name: orgName || undefined,
      });
      setV2SessionToken(res.session_token);
      if (res.simulated_verification_token) {
        setTokenInput(res.simulated_verification_token);
        setInfo(
          'Account created in Simulation mode. Your verification token has been pre-filled below—verify your email to unlock server creation.',
        );
        setMode('verify');
      } else {
        navigate('/dashboard');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await v2Api.login({
        email,
        password,
        totp_code: totpCode.trim() || undefined,
      });
      setV2SessionToken(res.session_token);
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await v2Api.verifyEmail(tokenInput);
      navigate('/dashboard');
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
    setLoading(true);
    try {
      const res = await v2Api.requestRecovery(email);
      if (res.simulated_reset_token) {
        setTokenInput(res.simulated_reset_token);
        setInfo('Simulated reset token pre-filled below. Confirm to reset password and revoke all prior sessions.');
      } else {
        setInfo('If an account exists for that email, a reset link has been sent.');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Recovery request failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRecoverConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await v2Api.confirmRecovery(tokenInput, newPassword);
      setInfo('Password updated and all prior sessions revoked. Sign in with your new password.');
      setMode('login');
      setPassword('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg px-4 py-14 sm:px-6">
      <div className="mb-6 text-center">
        <Badge variant="cyan">Regina Cloud V2 · Pilot &amp; Simulation</Badge>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#F8FAFC]">
          Manage your servers in /dashboard
        </h1>
        <p className="mt-2 text-sm text-[#CBD5E1]">
          Accounts are created only through explicit registration—V1 waitlist signups never create
          accounts automatically.
        </p>
      </div>

      <div className="mb-4 grid grid-cols-4 gap-1.5 rounded-xl border border-[#243049] bg-[#0B1220] p-1">
        {(
          [
            ['register', 'Register', UserPlus],
            ['login', 'Sign In', Lock],
            ['verify', 'Verify', MailCheck],
            ['recover', 'Recover', KeyRound],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setMode(id);
              setError(null);
            }}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors',
              mode === id ? 'bg-[#5146CE] text-white' : 'text-[#CBD5E1] hover:bg-[#111827]',
            )}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            {mode === 'register' && 'Create a Regina Cloud V2 account'}
            {mode === 'login' && 'Sign in to your workspace'}
            {mode === 'verify' && 'Verify your email address'}
            {mode === 'recover' && 'Reset your password'}
          </CardTitle>
          <CardDescription>
            {mode === 'register' &&
              'Initialises a dedicated organisation workspace. Email verification is required before creating servers.'}
            {mode === 'login' && 'Platform administrators require a valid 6-digit TOTP 2FA code.'}
            {mode === 'verify' && 'Single-use expiring verification token.'}
            {mode === 'recover' && 'Resetting your password immediately revokes all prior sessions.'}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {error && <Alert variant="error">{error}</Alert>}
          {info && <Alert variant="info">{info}</Alert>}

          {mode === 'register' && (
            <form onSubmit={(e) => void handleRegister(e)} className="space-y-4">
              <div>
                <Label htmlFor="v2-reg-email" className="mb-1.5">Email address</Label>
                <Input
                  id="v2-reg-email"
                  type="email"
                  required
                  placeholder="developer@company.co.uk"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="v2-reg-pw" className="mb-1.5">Password (min 10 characters)</Label>
                <Input
                  id="v2-reg-pw"
                  type="password"
                  required
                  minLength={10}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="v2-reg-name" className="mb-1.5">Your name</Label>
                  <Input
                    id="v2-reg-name"
                    type="text"
                    placeholder="Alex"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="v2-reg-org" className="mb-1.5">Organisation</Label>
                  <Input
                    id="v2-reg-org"
                    type="text"
                    placeholder="Northgate Labs Ltd"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                  />
                </div>
              </div>
              <Button type="submit" disabled={loading} className="w-full">
                {loading ? 'Creating workspace...' : 'Create Account & Continue'}
              </Button>
            </form>
          )}

          {mode === 'login' && (
            <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
              <div>
                <Label htmlFor="v2-login-email" className="mb-1.5">Email address</Label>
                <Input
                  id="v2-login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="v2-login-pw" className="mb-1.5">Password</Label>
                <Input
                  id="v2-login-pw"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="v2-login-totp" className="mb-1.5">
                  2FA TOTP code <span className="text-xs text-[#94A3B8]">(if enabled)</span>
                </Label>
                <Input
                  id="v2-login-totp"
                  type="text"
                  inputMode="numeric"
                  placeholder="123456"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                />
              </div>
              <Button type="submit" disabled={loading} className="w-full">
                {loading ? 'Signing in...' : 'Sign In'}
              </Button>
            </form>
          )}

          {mode === 'verify' && (
            <form onSubmit={(e) => void handleVerify(e)} className="space-y-4">
              <div>
                <Label htmlFor="v2-ver-tok" className="mb-1.5">Verification token</Label>
                <Input
                  id="v2-ver-tok"
                  type="text"
                  required
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                />
              </div>
              <Button type="submit" disabled={loading} className="w-full">
                {loading ? 'Verifying...' : 'Verify Email & Open Dashboard'}
              </Button>
            </form>
          )}

          {mode === 'recover' && (
            <div className="space-y-5">
              <form onSubmit={(e) => void handleRecoverRequest(e)} className="space-y-3">
                <div>
                  <Label htmlFor="v2-rec-email" className="mb-1.5">Account email</Label>
                  <Input
                    id="v2-rec-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                <Button type="submit" variant="secondary" disabled={loading} className="w-full">
                  Send Reset Token
                </Button>
              </form>

              <form
                onSubmit={(e) => void handleRecoverConfirm(e)}
                className="space-y-3 border-t border-[#1E293B] pt-4"
              >
                <div>
                  <Label htmlFor="v2-rec-tok" className="mb-1.5">Reset token</Label>
                  <Input
                    id="v2-rec-tok"
                    type="text"
                    required
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="v2-rec-pw" className="mb-1.5">New password (min 10 chars)</Label>
                  <Input
                    id="v2-rec-pw"
                    type="password"
                    required
                    minLength={10}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </div>
                <Button type="submit" disabled={loading} className="w-full">
                  Confirm Reset &amp; Revoke Old Sessions
                </Button>
              </form>
            </div>
          )}

          <p className="border-t border-[#1E293B] pt-3 text-center text-xs text-[#94A3B8]">
            Just exploring without creating an account?{' '}
            <Link to="/waitlist" className="text-[#22D3EE] underline">
              Join the V1 early-access waitlist instead
            </Link>
            .
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
