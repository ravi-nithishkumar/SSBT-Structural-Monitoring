import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogIn,
  Mail,
  ShieldCheck,
  User as UserIcon,
  UserPlus,
} from 'lucide-react';
import {
  type OAuthProviderId,
  computePasswordStrength,
  getAuthConfigStatus,
  getAuthRouteFromPath,
  navigateAuthRoute,
  parseAuthRedirectError,
  requestPasswordReset,
  signInWithOAuthProvider,
  signInWithPassword,
  signUpWithPassword,
  updateUserPassword,
} from '../services/authService';
import { LegalModal } from './LegalModal';

type AuthMode = 'signin' | 'signup' | 'forgot' | 'recovery';

interface LoginPageProps {
  onAuthenticated: () => void;
  initialMode?: AuthMode;
}

const GoogleIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
    <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.24 1.25-.96 2.31-2.04 3.02l3.3 2.56c1.92-1.77 3.04-4.38 3.04-7.48 0-.72-.06-1.42-.18-2.08H12z" />
    <path fill="#4285F4" d="M12 22c2.7 0 4.96-.9 6.62-2.42l-3.3-2.56c-.9.6-2.06.96-3.32.96-2.56 0-4.72-1.73-5.5-4.05H3.1v2.64A9.99 9.99 0 0 0 12 22z" />
    <path fill="#FBBC05" d="M6.5 13.93A6.01 6.01 0 0 1 6.18 12c0-.67.12-1.32.32-1.93V7.43H3.1A9.99 9.99 0 0 0 2 12c0 1.61.39 3.14 1.1 4.57l3.4-2.64z" />
    <path fill="#34A853" d="M12 6.02c1.47 0 2.78.5 3.82 1.5l2.86-2.86C16.95 2.98 14.7 2 12 2A9.99 9.99 0 0 0 3.1 7.43l3.4 2.64c.78-2.32 2.94-4.05 5.5-4.05z" />
  </svg>
);

const GitHubIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-current" aria-hidden="true">
    <path d="M12 2C6.48 2 2 6.58 2 12.26c0 4.53 2.87 8.37 6.84 9.73.5.1.68-.22.68-.49 0-.24-.01-.88-.01-1.73-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.49-1.11-1.49-.91-.64.07-.63.07-.63 1 .07 1.53 1.05 1.53 1.05.9 1.57 2.35 1.12 2.92.86.09-.67.35-1.12.64-1.38-2.22-.26-4.56-1.14-4.56-5.07 0-1.12.39-2.04 1.03-2.76-.1-.26-.45-1.31.1-2.73 0 0 .84-.27 2.75 1.05a9.33 9.33 0 0 1 5 0c1.91-1.32 2.75-1.05 2.75-1.05.55 1.42.2 2.47.1 2.73.64.72 1.03 1.64 1.03 2.76 0 3.94-2.34 4.81-4.57 5.06.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.82 0 .27.18.6.69.49A10.26 10.26 0 0 0 22 12.26C22 6.58 17.52 2 12 2z" />
  </svg>
);

const MicrosoftIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
    <rect x="2" y="2" width="9.5" height="9.5" fill="#F25022" />
    <rect x="12.5" y="2" width="9.5" height="9.5" fill="#7FBA00" />
    <rect x="2" y="12.5" width="9.5" height="9.5" fill="#00A4EF" />
    <rect x="12.5" y="12.5" width="9.5" height="9.5" fill="#FFB900" />
  </svg>
);

const AppleIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 fill-current" aria-hidden="true">
    <path d="M16.36 12.7c-.03-2.12 1.73-3.15 1.81-3.2-.99-1.45-2.53-1.65-3.07-1.67-1.3-.13-2.55.77-3.21.77-.67 0-1.69-.75-2.79-.73-1.43.02-2.75.83-3.49 2.11-1.5 2.59-.38 6.42 1.07 8.51.71 1.02 1.56 2.17 2.67 2.13 1.07-.04 1.48-.69 2.78-.69 1.29 0 1.66.69 2.79.67 1.16-.02 1.89-1.04 2.59-2.07.82-1.19 1.16-2.34 1.18-2.4-.03-.01-2.3-.88-2.33-3.43zM14.23 6.48c.59-.71.99-1.7.88-2.69-.85.03-1.88.57-2.49 1.28-.55.63-1.03 1.64-.9 2.61.95.07 1.92-.48 2.51-1.2z" />
  </svg>
);

const OAUTH_PROVIDERS: Array<{ id: OAuthProviderId; label: string; icon: React.ReactNode }> = [
  { id: 'google', label: 'Continue with Google', icon: <GoogleIcon /> },
  { id: 'github', label: 'Continue with GitHub', icon: <GitHubIcon /> },
  { id: 'azure', label: 'Continue with Microsoft', icon: <MicrosoftIcon /> },
  { id: 'apple', label: 'Continue with Apple', icon: <AppleIcon /> },
];

export const LoginPage: React.FC<LoginPageProps> = ({ onAuthenticated, initialMode }) => {
  const [mode, setMode] = useState<AuthMode>(() => {
    if (initialMode) return initialMode;
    const pathRoute = getAuthRouteFromPath();
    return pathRoute === 'dashboard' ? 'signin' : pathRoute;
  });
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberSession, setRememberSession] = useState(true);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [activeOAuth, setActiveOAuth] = useState<OAuthProviderId | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [legalDoc, setLegalDoc] = useState<'terms' | 'privacy' | null>(null);

  const authConfig = getAuthConfigStatus();
  const configured = authConfig.configured;

  useEffect(() => {
    if (initialMode) {
      setMode(initialMode);
      navigateAuthRoute(initialMode);
    }
  }, [initialMode]);

  useEffect(() => {
    const redirectErr = parseAuthRedirectError();
    if (redirectErr) {
      setErrorMsg(redirectErr);
    }
  }, []);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    navigateAuthRoute(nextMode);
    setErrorMsg(null);
    setInfoMsg(null);
    setPassword('');
    setConfirmPassword('');
  };

  const passwordStrength = computePasswordStrength(password);

  const handleOAuthSignIn = async (provider: OAuthProviderId) => {
    setErrorMsg(null);
    setInfoMsg(null);

    if (!configured) {
      setErrorMsg(
        'OAuth sign-in requires Supabase Auth configuration (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY). See docs/AUTH_SETUP.md.'
      );
      return;
    }

    setActiveOAuth(provider);
    try {
      const { error } = await signInWithOAuthProvider(provider);
      if (error) {
        setErrorMsg(error);
        setActiveOAuth(null);
      }
      // When successful, browser redirects to the provider's real OAuth consent page
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to initiate OAuth sign-in.');
      setActiveOAuth(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!configured) {
      setErrorMsg(
        'Authentication provider is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable real sign-in.'
      );
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signin') {
        const { session, error } = await signInWithPassword(email, password);
        if (error || !session) {
          setErrorMsg(error || 'Authentication failed. Please check your credentials.');
          return;
        }
        setPassword('');
        navigateAuthRoute('dashboard');
        onAuthenticated();
      } else if (mode === 'signup') {
        if (!acceptedTerms) {
          setErrorMsg('Please accept the Terms of Service and Privacy Policy to create an account.');
          return;
        }
        if (password !== confirmPassword) {
          setErrorMsg('Passwords do not match.');
          return;
        }
        const res = await signUpWithPassword(email, password, fullName);
        if (res.error) {
          setErrorMsg(res.error);
          return;
        }
        setPassword('');
        setConfirmPassword('');
        if (res.needsEmailVerification) {
          setInfoMsg(
            'Account created! Please check your email inbox and click the verification link before signing in.'
          );
          setMode('signin');
        } else if (res.session) {
          onAuthenticated();
        }
      } else if (mode === 'forgot') {
        const res = await requestPasswordReset(email);
        if (res.error) {
          setErrorMsg(res.error);
          return;
        }
        setInfoMsg(
          'Password reset link sent! Check your email inbox to choose a new password.'
        );
      } else if (mode === 'recovery') {
        if (password !== confirmPassword) {
          setErrorMsg('Passwords do not match.');
          return;
        }
        const res = await updateUserPassword(password);
        if (res.error) {
          setErrorMsg(res.error);
          return;
        }
        setPassword('');
        setConfirmPassword('');
        onAuthenticated();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach authentication service.');
    } finally {
      setSubmitting(false);
    }
  };

  const isBusy = submitting || activeOAuth !== null;

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#060d1a] px-4 py-10 text-slate-100">
      {/* Subtle engineering grid background */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(34,211,238,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(34,211,238,0.12) 1px, transparent 1px)',
          backgroundSize: '42px 42px',
        }}
      />

      <div className="relative z-10 w-full max-w-md">
        {/* Brand Header */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-500/40 bg-cyan-500/15 text-cyan-400 shadow-lg shadow-cyan-500/10">
            <Activity className="h-8 w-8" />
          </div>
          <div className="font-mono text-[10px] font-semibold tracking-widest text-cyan-400 uppercase">
            SSBT Smart Structural Health Monitoring
          </div>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Welcome to SSBT
          </h1>
          <p className="mt-1.5 max-w-sm text-xs text-slate-400 sm:text-sm">
            Sign in to access the Structural Health Monitoring Dashboard.
          </p>
        </div>

        {/* Auth Card */}
        <div className="rounded-2xl border border-slate-800 bg-[#0a1628]/95 p-6 shadow-2xl backdrop-blur sm:p-7">
          <div className="mb-5 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">
                {mode === 'signin' && 'Sign in to your account'}
                {mode === 'signup' && 'Create your account'}
                {mode === 'forgot' && 'Reset your password'}
                {mode === 'recovery' && 'Set a new password'}
              </h2>
              <p className="text-[11px] text-slate-400">
                {mode === 'signin' && 'Choose an OAuth provider or continue with email'}
                {mode === 'signup' && 'Register with email verification'}
                {mode === 'forgot' && 'We will send a secure reset link to your email'}
                {mode === 'recovery' && 'Enter a strong new password (8+ characters)'}
              </p>
            </div>
            <span
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold tracking-wide uppercase ${
                configured
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
              }`}
            >
              {configured ? <ShieldCheck className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
              {configured ? 'Supabase Auth' : 'Setup Required'}
            </span>
          </div>

          {!configured && (
            <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-950/30 p-3 text-xs leading-relaxed text-amber-200">
              <div className="mb-0.5 flex items-center gap-1.5 font-semibold text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Authentication Provider Not Configured
              </div>
              {authConfig.message}
              <div className="mt-1.5 text-[11px] text-amber-100/90">
                Missing:{' '}
                <code className="font-mono text-amber-100">{authConfig.missingKeys.join(', ')}</code>. See{' '}
                <code className="font-mono text-amber-100">docs/AUTH_SETUP.md</code> for the exact Google Cloud &amp;
                Supabase setup steps. No fake login bypass is enabled.
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-200"
            >
              {errorMsg}
            </div>
          )}

          {infoMsg && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/35 px-3.5 py-2.5 text-xs text-emerald-200"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <span>{infoMsg}</span>
            </div>
          )}

          {/* OAuth Providers */}
          {mode === 'signin' && (
            <>
              <div className="space-y-2.5">
                {OAUTH_PROVIDERS.map((provider) => {
                  const isLoading = activeOAuth === provider.id;
                  return (
                    <button
                      key={provider.id}
                      type="button"
                      onClick={() => handleOAuthSignIn(provider.id)}
                      disabled={isBusy}
                      className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-slate-700 bg-[#060d1a] px-4 py-2.5 text-xs font-medium text-slate-100 transition hover:border-cyan-500/60 hover:bg-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isLoading ? (
                        <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                      ) : (
                        provider.icon
                      )}
                      <span>{isLoading ? `Redirecting to ${provider.label.replace('Continue with ', '')}...` : provider.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-800" />
                <span className="text-[10px] font-medium tracking-wider text-slate-500 uppercase">
                  or continue with email
                </span>
                <div className="h-px flex-1 bg-slate-800" />
              </div>
            </>
          )}

          {/* Email / Password Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <label htmlFor="ssbt-name" className="mb-1 block text-xs font-medium text-slate-300">
                  Full Name
                </label>
                <div className="relative">
                  <UserIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    id="ssbt-name"
                    name="fullName"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Dr. A. Kumar"
                    className="w-full rounded-lg border border-slate-700 bg-[#060d1a] py-2.5 pr-3 pl-9 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {mode !== 'recovery' && (
              <div>
                <label htmlFor="ssbt-email" className="mb-1 block text-xs font-medium text-slate-300">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    id="ssbt-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="engineer@organization.com"
                    className="w-full rounded-lg border border-slate-700 bg-[#060d1a] py-2.5 pr-3 pl-9 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {mode !== 'forgot' && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor="ssbt-password" className="text-xs font-medium text-slate-300">
                    {mode === 'recovery' ? 'New Password' : 'Password'}
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-[11px] font-medium text-cyan-400 hover:text-cyan-300"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    id="ssbt-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    required
                    minLength={mode === 'signin' ? undefined : 8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signin' ? 'Enter your password' : 'Minimum 8 characters'}
                    className="w-full rounded-lg border border-slate-700 bg-[#060d1a] py-2.5 pr-11 pl-9 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 transition hover:text-cyan-300"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            {(mode === 'signup' || mode === 'recovery') && (
              <>
                {password.length > 0 && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">Password strength</span>
                      <span
                        className={`font-semibold ${
                          passwordStrength.score >= 4
                            ? 'text-emerald-400'
                            : passwordStrength.score >= 3
                            ? 'text-cyan-300'
                            : passwordStrength.score >= 2
                            ? 'text-amber-300'
                            : 'text-rose-300'
                        }`}
                      >
                        {passwordStrength.label}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {[1, 2, 3, 4].map((lvl) => (
                        <div
                          key={lvl}
                          className={`h-1 rounded-full transition ${
                            passwordStrength.score >= lvl
                              ? passwordStrength.score >= 4
                                ? 'bg-emerald-400'
                                : passwordStrength.score >= 3
                                ? 'bg-cyan-400'
                                : passwordStrength.score >= 2
                                ? 'bg-amber-400'
                                : 'bg-rose-400'
                              : 'bg-slate-800'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                )}
                <div>
                  <label htmlFor="ssbt-confirm-password" className="mb-1 block text-xs font-medium text-slate-300">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <input
                      id="ssbt-confirm-password"
                      name="confirmPassword"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full rounded-lg border border-slate-700 bg-[#060d1a] py-2.5 pr-3 pl-9 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 focus:outline-none"
                    />
                  </div>
                </div>
              </>
            )}

            {mode === 'signin' && (
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-400">
                <input
                  type="checkbox"
                  checked={rememberSession}
                  onChange={(e) => setRememberSession(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-600 bg-[#060d1a] accent-cyan-500"
                />
                <span>Remember session on this device</span>
              </label>
            )}

            {mode === 'signup' && (
              <label className="flex cursor-pointer items-start gap-2 text-[11px] text-slate-400">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 rounded border-slate-600 bg-[#060d1a] accent-cyan-500"
                />
                <span>
                  I accept the{' '}
                  <button
                    type="button"
                    onClick={() => setLegalDoc('terms')}
                    className="text-cyan-400 underline underline-offset-2 hover:text-cyan-300"
                  >
                    Terms of Service
                  </button>{' '}
                  and{' '}
                  <button
                    type="button"
                    onClick={() => setLegalDoc('privacy')}
                    className="text-cyan-400 underline underline-offset-2 hover:text-cyan-300"
                  >
                    Privacy Policy
                  </button>
                  .
                </span>
              </label>
            )}

            <button
              type="submit"
              disabled={isBusy}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-500/15 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : mode === 'signup' ? (
                <UserPlus className="h-4 w-4" />
              ) : (
                <LogIn className="h-4 w-4" />
              )}
              {mode === 'signin' && (submitting ? 'Signing In...' : 'Continue with Email and Password')}
              {mode === 'signup' && (submitting ? 'Creating Account...' : 'Create Account')}
              {mode === 'forgot' && (submitting ? 'Sending Reset Link...' : 'Send Password Reset Link')}
              {mode === 'recovery' && (submitting ? 'Updating Password...' : 'Update Password')}
            </button>
          </form>

          {/* Mode Switch Links */}
          <div className="mt-4 text-center text-xs text-slate-400">
            {mode === 'signin' ? (
              <>
                New to SSBT?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className="font-semibold text-cyan-400 hover:text-cyan-300"
                >
                  Create Account / Sign Up
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="inline-flex items-center gap-1 font-semibold text-cyan-400 hover:text-cyan-300"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Sign In
              </button>
            )}
          </div>

          {/* Terms & Privacy Links */}
          <div className="mt-5 border-t border-slate-800 pt-4 text-center text-[11px] text-slate-500">
            By continuing, you agree to our{' '}
            <button
              type="button"
              onClick={() => setLegalDoc('terms')}
              className="underline decoration-slate-600 underline-offset-2 hover:text-cyan-300"
            >
              Terms of Service
            </button>{' '}
            and{' '}
            <button
              type="button"
              onClick={() => setLegalDoc('privacy')}
              className="underline decoration-slate-600 underline-offset-2 hover:text-cyan-300"
            >
              Privacy Policy
            </button>
            .
          </div>
        </div>
      </div>

      <LegalModal docType={legalDoc} onClose={() => setLegalDoc(null)} />
    </div>
  );
};
