import React, { useMemo, useState } from 'react';
import { Bell, CheckCircle2, ShieldAlert, Sliders } from 'lucide-react';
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
import { DEFAULT_HEALTH_THRESHOLDS, classifyHealthStatusLocal } from '../../services/ssbtMath';
import type { HealthThresholds, StructureDashboard } from '../../types/shm';
import { ConditionBadge, MetricTile, SafetyDisclaimerBanner, SectionCard } from '../ui';

export const HealthAssessmentModule: React.FC<{
  dashboard: StructureDashboard;
  onRefresh: () => Promise<void>;
}> = ({ dashboard, onRefresh }) => {
  const { health_summary, deviations, alerts, structure } = dashboard;
  const [thresholds, setThresholds] = useState<HealthThresholds>(DEFAULT_HEALTH_THRESHOLDS);

  const liveCondition = useMemo(() => {
    if (deviations.length === 0) return health_summary.condition;
    const latest = deviations[deviations.length - 1];
    return classifyHealthStatusLocal(latest.disp_deviation_pct, latest.stiffness_change_pct, thresholds);
  }, [deviations, health_summary.condition, thresholds]);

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
          value={liveCondition}
          subtext="Evaluated via active thresholds"
          accent={liveCondition === 'Normal' ? 'emerald' : liveCondition === 'Warning' ? 'amber' : 'rose'}
          icon={<ShieldAlert className="h-4 w-4" />}
        />
        <MetricTile
          label="Response Deviation"
          value={`${health_summary.latest_disp_deviation_pct}%`}
          subtext={`Warn ≥ ±${thresholds.warning_disp_pct}% | Crit ≥ ±${thresholds.critical_disp_pct}%`}
          accent="cyan"
        />
        <MetricTile
          label="Stiffness Proxy Change"
          value={`${health_summary.latest_stiffness_change_pct}%`}
          subtext={`Warn ≤ ${thresholds.warning_stiff_pct}% | Crit ≤ ${thresholds.critical_stiff_pct}%`}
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

      {/* Configurable Anomaly Thresholds */}
      <SectionCard
        title="Configurable Anomaly & Alert Thresholds"
        subtitle="Adjust displacement deviation and stiffness loss limits to evaluate sensitivity"
        rightSlot={<Sliders className="h-4 w-4 text-cyan-400" />}
      >
        <div className="grid grid-cols-2 gap-4 text-xs md:grid-cols-4">
          <div>
            <label className="mb-1 block text-slate-400">Warning Disp. Dev (±%)</label>
            <input
              type="number"
              step="1"
              min={2}
              max={30}
              value={thresholds.warning_disp_pct}
              onChange={(e) => setThresholds((t) => ({ ...t, warning_disp_pct: Number(e.target.value) }))}
              className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-3 py-1.5 font-mono text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-slate-400">Critical Disp. Dev (±%)</label>
            <input
              type="number"
              step="1"
              min={5}
              max={50}
              value={thresholds.critical_disp_pct}
              onChange={(e) => setThresholds((t) => ({ ...t, critical_disp_pct: Number(e.target.value) }))}
              className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-3 py-1.5 font-mono text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-slate-400">Warning Stiffness ΔK (%)</label>
            <input
              type="number"
              step="1"
              min={-40}
              max={-2}
              value={thresholds.warning_stiff_pct}
              onChange={(e) => setThresholds((t) => ({ ...t, warning_stiff_pct: Number(e.target.value) }))}
              className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-3 py-1.5 font-mono text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-slate-400">Critical Stiffness ΔK (%)</label>
            <input
              type="number"
              step="1"
              min={-60}
              max={-5}
              value={thresholds.critical_stiff_pct}
              onChange={(e) => setThresholds((t) => ({ ...t, critical_stiff_pct: Number(e.target.value) }))}
              className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-3 py-1.5 font-mono text-white"
            />
          </div>
        </div>
      </SectionCard>

      {/* Threshold Envelopes */}
      <SectionCard
        title="Baseline Deviation & Stiffness Indicator Envelopes"
        subtitle="Visualizing Normal, Warning, and Critical simulated condition bands"
        rightSlot={<ConditionBadge condition={liveCondition} />}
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
              <ReferenceLine y={thresholds.warning_disp_pct} stroke="#f59e0b" strokeDasharray="4 4" />
              <ReferenceLine y={thresholds.critical_disp_pct} stroke="#f43f5e" strokeDasharray="4 4" />
              <ReferenceLine y={thresholds.warning_stiff_pct} stroke="#f59e0b" strokeDasharray="4 4" />
              <ReferenceLine y={thresholds.critical_stiff_pct} stroke="#f43f5e" strokeDasharray="4 4" />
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
