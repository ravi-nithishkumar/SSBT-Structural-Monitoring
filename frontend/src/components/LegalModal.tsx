import React from 'react';
import { FileText, ShieldCheck, X } from 'lucide-react';

interface LegalModalProps {
  docType: 'terms' | 'privacy' | null;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({ docType, onClose }) => {
  if (!docType) return null;

  const isTerms = docType === 'terms';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
    >
      <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-700 bg-[#0a1628] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            {isTerms ? (
              <FileText className="h-4 w-4 text-cyan-400" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
            )}
            <h2 id="legal-modal-title" className="text-sm font-semibold text-white">
              {isTerms ? 'Terms of Service' : 'Privacy Policy'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal dialog"
            className="rounded-lg border border-slate-700 p-1 text-slate-400 hover:border-cyan-500 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-5 text-xs leading-relaxed text-slate-300">
          {isTerms ? (
            <>
              <p>
                Access to the <strong>SSBT Smart Structural Health Monitoring</strong> dashboard is restricted to
                authorized researchers, engineers, and project reviewers.
              </p>
              <p>
                All structural health datasets, FEM approximations, and baseline transfer outputs marked as{' '}
                <em>SIMULATED</em> are provided strictly for research prototyping and must not be used for real-world
                structural safety certification.
              </p>
              <p>
                You agree not to share account credentials, bypass JWT authentication checks, or transmit unauthorized
                telemetry to backend API endpoints.
              </p>
            </>
          ) : (
            <>
              <p>
                Authentication is powered by <strong>Supabase Auth</strong> using OAuth 2.0 / OpenID Connect (Google,
                GitHub, Microsoft, Apple) or encrypted email/password credentials.
              </p>
              <p>
                When you sign in, only your basic profile attributes (name, email address, and profile avatar URL from
                your chosen identity provider) are read to display your session identity inside the dashboard.
              </p>
              <p>
                Passwords are never stored in plain text or exposed to frontend JavaScript. You may sign out at any
                time to clear your local session token.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
