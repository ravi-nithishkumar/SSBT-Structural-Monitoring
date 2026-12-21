import React, { useState } from 'react';
import { Activity, AlertTriangle, Eye, EyeOff, Lock, LogIn, Mail, ShieldCheck } from 'lucide-react';
import { isAuthConfigured, signInWithPassword } from '../services/authService';

interface LoginPageProps {
  onAuthenticated: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onAuthenticated }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const configured = isAuthConfigured();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!configured) {
      setErrorMsg(
        'Secure sign-in is disabled until Supabase Auth environment variables (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY) are configured.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const { session, error } = await signInWithPassword(email, password);
      if (error || !session) {
        setErrorMsg(error || 'Authentication failed. Please check your credentials.');
        return;
      }
      setPassword('');
      onAuthenticated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach authentication service.');
    } finally {
      setSubmitting(false);
    }
  };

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
          <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
            SSBT Smart Structural Monitoring
          </h1>
          <p className="mt-1.5 max-w-sm text-xs text-slate-400 sm:text-sm">
            Welcome to the Construction-to-Operation Baseline Transfer &amp; Self-Learning SHM Platform. Sign in to
            access protected monitoring dashboards.
          </p>
        </div>

        {/* Auth Card */}
        <div className="rounded-2xl border border-slate-800 bg-[#0a1628]/95 p-6 shadow-2xl backdrop-blur sm:p-8">
          <div className="mb-5 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white">Sign In</h2>
              <p className="text-xs text-slate-400">Authorized engineering access only</p>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold tracking-wide uppercase ${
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
            <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-950/30 p-3.5 text-xs leading-relaxed text-amber-200">
              <div className="mb-1 flex items-center gap-1.5 font-semibold text-amber-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Authentication Provider Not Configured
              </div>
              This deployment enforces fail-closed security — no hardcoded passwords or fake frontend-only login bypass
              exist. Configure <code className="font-mono text-amber-100">VITE_SUPABASE_URL</code> and{' '}
              <code className="font-mono text-amber-100">VITE_SUPABASE_ANON_KEY</code> (see{' '}
              <code className="font-mono text-amber-100">docs/AUTH_SETUP.md</code>) to enable real Sign In.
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

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="ssbt-email" className="mb-1.5 block text-xs font-medium text-slate-300">
                Email / Username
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

            <div>
              <label htmlFor="ssbt-password" className="mb-1.5 block text-xs font-medium text-slate-300">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  id="ssbt-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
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

            <button
              type="submit"
              disabled={submitting || !configured}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-500/15 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <LogIn className="h-4 w-4" />
              {submitting ? 'Verifying Credentials...' : 'Sign In'}
            </button>
          </form>

          <div className="mt-5 border-t border-slate-800 pt-4 text-center text-[11px] text-slate-500">
            Sessions are cryptographically verified via JWT on both the authentication provider and backend API.
          </div>
        </div>

        <p className="mt-5 text-center text-[11px] text-slate-500">
          SSBT Smart SHM Research Prototype &bull; Protected Dashboard Access
        </p>
      </div>
    </div>
  );
};
