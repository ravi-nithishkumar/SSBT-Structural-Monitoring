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
  onEnterDemo: () => void;
  initialMode?: AuthMode;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onAuthenticated, onEnterDemo, initialMode }) => {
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
    setActiveOAuth(provider);
    try {
      const { error } = await signInWithOAuthProvider(provider);
      if (error) {
        setErrorMsg(error);
        setActiveOAuth(null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to initiate OAuth sign-in.');
      setActiveOAuth(null);
    }
  };
  void handleOAuthSignIn;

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
              {configured ? 'Supabase Auth' : 'Demo Mode'}
            </span>
          </div>

          {/* Demo Mode Notice + Direct Demo Login Button (No external credentials required) */}
          <div className="mb-5 rounded-xl border border-amber-500/35 bg-amber-950/30 p-3.5 text-xs leading-relaxed text-amber-200">
            <div className="mb-1 flex items-center gap-1.5 font-semibold text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Demo Mode – Not Secure Authentication
            </div>
            <p className="mb-3 text-[11px] text-amber-100/90">
              Google OAuth is temporarily removed while external credentials are not configured. Click{' '}
              <strong>Demo Login</strong> below to open the full SSBT Structural Monitoring Dashboard directly with
              simulated datasets.
            </p>
            <button
              type="button"
              onClick={onEnterDemo}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/15 transition hover:bg-amber-300"
            >
              <LogIn className="h-4 w-4" />
              Demo Login (Open SSBT Dashboard)
            </button>
          </div>

          {!configured && (
            <div className="mb-4 rounded-xl border border-slate-800 bg-[#060d1a] p-2.5 text-[11px] text-slate-400">
              Optional Supabase Email/Password sign-in is available once{' '}
              <code className="font-mono text-slate-200">{authConfig.missingKeys.join(', ')}</code> are configured (see{' '}
              <code className="font-mono text-slate-200">docs/AUTH_SETUP.md</code>).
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

          {/* Email / Password divider */}
          {mode === 'signin' && (
            <div className="my-4 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-800" />
              <span className="text-[10px] font-medium tracking-wider text-slate-500 uppercase">
                or email sign-in (supabase)
              </span>
              <div className="h-px flex-1 bg-slate-800" />
            </div>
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
