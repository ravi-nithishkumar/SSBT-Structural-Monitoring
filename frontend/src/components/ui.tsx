import React from 'react';
import { AlertTriangle, FlaskConical } from 'lucide-react';
import type { HealthCondition } from '../types/shm';

export const SectionCard: React.FC<{
  title: string;
  subtitle?: string;
  badge?: string;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, subtitle, badge, rightSlot, children, className = '' }) => (
  <div
    className={`rounded-xl border border-slate-800/90 bg-[#0a1628]/90 shadow-lg shadow-black/30 backdrop-blur-sm ${className}`}
  >
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-5 py-3.5">
      <div>
        <div className="flex items-center gap-2.5">
          <h3 className="text-sm font-semibold tracking-wide text-white uppercase">{title}</h3>
          {badge && (
            <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-medium text-cyan-300">
              {badge}
            </span>
          )}
        </div>
        {subtitle && <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>}
      </div>
      {rightSlot && <div>{rightSlot}</div>}
    </div>
    <div className="p-5">{children}</div>
  </div>
);

export const MetricTile: React.FC<{
  label: string;
  value: string | number;
  unit?: string;
  subtext?: string;
  accent?: 'cyan' | 'emerald' | 'amber' | 'rose' | 'slate';
  icon?: React.ReactNode;
}> = ({ label, value, unit, subtext, accent = 'cyan', icon }) => {
  const accentMap = {
    cyan: 'text-cyan-400 border-cyan-500/20',
    emerald: 'text-emerald-400 border-emerald-500/20',
    amber: 'text-amber-400 border-amber-500/20',
    rose: 'text-rose-400 border-rose-500/20',
    slate: 'text-slate-200 border-slate-700/60',
  };

  return (
    <div className={`rounded-xl border bg-[#071120] p-4 ${accentMap[accent]}`}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium tracking-wider text-slate-400 uppercase">{label}</span>
        {icon && <span className="text-slate-400">{icon}</span>}
      </div>
      <div className="mt-2 flex items-baseline gap-1.5">
        <span className={`font-mono text-2xl font-bold ${accentMap[accent].split(' ')[0]}`}>{value}</span>
        {unit && <span className="font-mono text-xs text-slate-400">{unit}</span>}
      </div>
      {subtext && <p className="mt-1 text-xs text-slate-400">{subtext}</p>}
    </div>
  );
};

export const ConditionBadge: React.FC<{ condition: HealthCondition }> = ({ condition }) => {
  const styles: Record<HealthCondition, string> = {
    Normal: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    Warning: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    Critical: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${styles[condition]}`}>
      <span
        className={`h-2 w-2 rounded-full ${
          condition === 'Normal' ? 'bg-emerald-400' : condition === 'Warning' ? 'bg-amber-400' : 'bg-rose-400 animate-pulse'
        }`}
      />
      {condition}
    </span>
  );
};

export const SimulatedBanner: React.FC<{ text?: string }> = ({
  text = 'Simulated Research Dataset — Future hardware & real-world validation remain separate stages.',
}) => (
  <div className="flex items-center gap-2.5 rounded-lg border border-amber-500/30 bg-amber-950/25 px-3.5 py-2 text-xs text-amber-200">
    <FlaskConical className="h-4 w-4 shrink-0 text-amber-400" />
    <span>{text}</span>
  </div>
);

export const SafetyDisclaimerBanner: React.FC<{ text: string }> = ({ text }) => (
  <div className="flex items-start gap-2.5 rounded-lg border border-rose-500/30 bg-rose-950/25 px-4 py-3 text-xs text-rose-200">
    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
    <span>{text}</span>
  </div>
);
