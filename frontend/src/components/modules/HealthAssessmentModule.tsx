import React from 'react';
import { Bell, CheckCircle2, ShieldAlert } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { shmApi } from '../../services/apiClient';
import type { StructureDashboard } from '../../types/shm';
import { ConditionBadge, MetricTile, SafetyDisclaimerBanner, SectionCard } from '../ui';

export const HealthAssessmentModule: React.FC<{
  dashboard: StructureDashboard;
  onRefresh: () => Promise<void>;
}> = ({ dashboard, onRefresh }) => {
  const { health_summary, deviations, alerts, structure } = dashboard;

  const handleAck = async (alertId: number) => {
    await shmApi.acknowledgeAlert(structure.id, alertId);
    await onRefresh();
  };

  return (
    <div className="space-y-5">
      <SafetyDisclaimerBanner text={health_summary.disclaimer} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricTile
          label="Simulated Health Condition"
          value={health_summary.condition}
          subtext="Threshold Classification (Simulated)"
          accent={
            health_summary.condition === 'Normal'
              ? 'emerald'
              : health_summary.condition === 'Warning'
              ? 'amber'
              : 'rose'
          }
          icon={<ShieldAlert className="h-4 w-4" />}
        />
        <MetricTile
          label="Response Deviation"
          value={`${health_summary.latest_disp_deviation_pct}%`}
          subtext="Warn ≥ ±10% | Critical ≥ ±20%"
          accent="cyan"
        />
        <MetricTile
          label="Stiffness Proxy Change"
          value={`${health_summary.latest_stiffness_change_pct}%`}
          subtext="Warn ≤ -10% | Critical ≤ -18%"
          accent="amber"
        />
        <MetricTile
          label="Unacknowledged Alerts"
          value={health_summary.active_alerts_count}
          subtext={`Total Logged: ${alerts.length}`}
          accent={health_summary.active_alerts_count > 0 ? 'rose' : 'emerald'}
          icon={<Bell className="h-4 w-4" />}
        />
      </div>

      {/* Threshold Envelopes */}
      <SectionCard
        title="Baseline Deviation & Stiffness Indicator Envelopes"
        subtitle="Visualizing Normal, Warning, and Critical simulated condition bands"
        rightSlot={<ConditionBadge condition={health_summary.condition} />}
      >
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={deviations.map((d) => ({
                date: d.timestamp_utc.slice(0, 10),
                dispDev: d.disp_deviation_pct,
                strainDev: d.strain_deviation_pct,
                stiffChg: d.stiffness_change_pct,
              }))}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
              <YAxis stroke="#94a3b8" fontSize={11} unit="%" />
              <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <ReferenceLine y={10} stroke="#f59e0b" strokeDasharray="4 4" />
              <ReferenceLine y={20} stroke="#f43f5e" strokeDasharray="4 4" />
              <ReferenceLine y={-10} stroke="#f59e0b" strokeDasharray="4 4" />
              <ReferenceLine y={-18} stroke="#f43f5e" strokeDasharray="4 4" />
              <Line type="monotone" dataKey="dispDev" name="Disp. Deviation (%)" stroke="#22d3ee" strokeWidth={2} />
              <Line type="monotone" dataKey="strainDev" name="Strain Deviation (%)" stroke="#a78bfa" strokeWidth={1.5} />
              <Line type="monotone" dataKey="stiffChg" name="Stiffness ΔK (%)" stroke="#f59e0b" strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </SectionCard>

      {/* Alert History */}
      <SectionCard
        title="Alert History Log"
        subtitle="Simulated threshold excursion events (for software workflow verification only)"
      >
        <div className="overflow-x-auto rounded-lg border border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#060d1a] text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Timestamp (UTC)</th>
                <th className="px-3 py-2.5">Severity</th>
                <th className="px-3 py-2.5">Indicator</th>
                <th className="px-3 py-2.5">Disp Dev</th>
                <th className="px-3 py-2.5">Stiffness ΔK</th>
                <th className="px-3 py-2.5">Details</th>
                <th className="px-3 py-2.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-slate-200">
              {alerts.map((a) => (
                <tr key={a.id}>
                  <td className="px-3 py-2.5 font-mono">{a.created_at.slice(0, 16).replace('T', ' ')}</td>
                  <td className="px-3 py-2.5">
                    <ConditionBadge condition={a.severity} />
                  </td>
                  <td className="px-3 py-2.5 font-medium">{a.metric_name}</td>
                  <td className="px-3 py-2.5 font-mono">{a.deviation_pct}%</td>
                  <td className="px-3 py-2.5 font-mono">{a.stiffness_change_pct}%</td>
                  <td className="px-3 py-2.5 text-slate-300">{a.message}</td>
                  <td className="px-3 py-2.5 text-right">
                    {a.acknowledged ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Ack
                      </span>
                    ) : (
                      <button
                        onClick={() => handleAck(a.id)}
                        className="rounded border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/20"
                      >
                        Acknowledge
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {alerts.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-slate-400">
                    No alerts logged for this structure.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
};
