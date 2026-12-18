import React from 'react';
import { Activity, Cpu, Database, Gauge, GitBranch, Layers } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { StructureDashboard } from '../../types/shm';
import { ConditionBadge, MetricTile, SafetyDisclaimerBanner, SectionCard, SimulatedBanner } from '../ui';

export const ProjectOverviewModule: React.FC<{
  dashboard: StructureDashboard;
  onNavigate: (tab: string) => void;
}> = ({ dashboard, onNavigate }) => {
  const { structure, construction_stages, baseline, sensor_readings, deviations, ai_runs, health_summary } = dashboard;
  const latestReading = sensor_readings[sensor_readings.length - 1];
  const latestAi = ai_runs[0];
  const validatedCount = sensor_readings.filter((r) => Boolean(r.validated)).length;

  const chartData = deviations.map((d) => ({
    date: d.timestamp_utc.slice(0, 10),
    displacement: d.displacement_mm,
    baseline: d.baseline_disp_mm,
    deviationPct: d.disp_deviation_pct,
  }));

  return (
    <div className="space-y-5">
      <SimulatedBanner />
      <SafetyDisclaimerBanner text={health_summary.disclaimer} />

      {/* Top KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricTile
          label="Structural Health Indicator"
          value={health_summary.condition}
          subtext={`Disp. Dev: ${health_summary.latest_disp_deviation_pct}% | Stiffness ΔK: ${health_summary.latest_stiffness_change_pct}%`}
          accent={
            health_summary.condition === 'Normal'
              ? 'emerald'
              : health_summary.condition === 'Warning'
              ? 'amber'
              : 'rose'
          }
          icon={<Activity className="h-4 w-4" />}
        />
        <MetricTile
          label="Operational Deformation"
          value={latestReading ? latestReading.displacement_mm.toFixed(2) : '—'}
          unit="mm"
          subtext={baseline ? `SSBT/Init Baseline: ${baseline.op_disp_mm.toFixed(2)} mm` : 'Baseline not initialized'}
          accent="cyan"
          icon={<Gauge className="h-4 w-4" />}
        />
        <MetricTile
          label="Baseline & Stage Status"
          value={structure.structure_type === 'new' ? `${construction_stages.length}/4 Stages` : 'Existing Init'}
          subtext={
            baseline
              ? `Mode: ${baseline.workflow_mode === 'ssbt_new' ? 'SSBT Transferred' : 'Inspection + FEM'} (Conf ${(
                  baseline.transfer_confidence * 100
                ).toFixed(0)}%)`
              : 'Pending baseline transfer'
          }
          accent="cyan"
          icon={<GitBranch className="h-4 w-4" />}
        />
        <MetricTile
          label="AI Prediction Summary"
          value={latestAi ? `${latestAi.mae.toFixed(3)}` : 'No Run'}
          unit={latestAi ? 'mm MAE' : ''}
          subtext={
            latestAi
              ? `${latestAi.model_type} (${latestAi.engine_mode}) | RMSE: ${latestAi.rmse.toFixed(3)} mm`
              : 'Run LSTM or GRU in AI module'
          }
          accent="slate"
          icon={<Cpu className="h-4 w-4" />}
        />
      </div>

      {/* Main Overview Charts & Status */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <SectionCard
          title="Operational Structural Deformation vs. Baseline"
          subtitle="Time-series displacement trajectory against initialized operational baseline"
          badge="Simulated Telemetry"
          className="lg:col-span-2"
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="cyanGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} unit=" mm" domain={['auto', 'auto']} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', color: '#f8fafc', fontSize: 12 }}
                />
                {baseline && (
                  <ReferenceLine
                    y={baseline.op_disp_mm}
                    stroke="#22d3ee"
                    strokeDasharray="5 5"
                    label={{ value: `Baseline (${baseline.op_disp_mm.toFixed(2)} mm)`, fill: '#22d3ee', fontSize: 11 }}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey="displacement"
                  name="Measured Disp (mm)"
                  stroke="#06b6d4"
                  strokeWidth={2}
                  fill="url(#cyanGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard
          title="Lifecycle & Connectivity Matrix"
          subtitle="Construction-to-Operation readiness & ESP32 channel summary"
          rightSlot={<ConditionBadge condition={health_summary.condition} />}
        >
          <div className="space-y-4 text-xs">
            <div className="rounded-lg border border-slate-800 bg-[#060d1a] p-3.5">
              <div className="flex items-center justify-between text-slate-400">
                <span className="flex items-center gap-1.5 font-medium text-white">
                  <Layers className="h-3.5 w-3.5 text-cyan-400" /> Lifecycle Pathway
                </span>
                <span className="font-mono text-cyan-300">
                  {structure.structure_type === 'new' ? 'Workflow A (New)' : 'Workflow B (Existing)'}
                </span>
              </div>
              <p className="mt-1.5 text-slate-400">{structure.typology}</p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#060d1a] p-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-medium text-white">
                  <Database className="h-3.5 w-3.5 text-cyan-400" /> Sensor Telemetry Buffer
                </span>
                <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] text-emerald-300">
                  4 Channels Active (Sim)
                </span>
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-2 font-mono text-[11px]">
                <div className="rounded bg-slate-900/80 px-2.5 py-1.5">
                  Disp: <span className="text-cyan-300">{latestReading?.displacement_mm.toFixed(2) ?? '—'} mm</span>
                </div>
                <div className="rounded bg-slate-900/80 px-2.5 py-1.5">
                  Strain: <span className="text-cyan-300">{latestReading?.strain_ue.toFixed(1) ?? '—'} με</span>
                </div>
                <div className="rounded bg-slate-900/80 px-2.5 py-1.5">
                  Vib: <span className="text-cyan-300">{latestReading?.vibration_hz.toFixed(2) ?? '—'} Hz</span>
                </div>
                <div className="rounded bg-slate-900/80 px-2.5 py-1.5">
                  Temp: <span className="text-cyan-300">{latestReading?.temperature_c.toFixed(1) ?? '—'} °C</span>
                </div>
              </div>
              <p className="mt-2 text-[11px] text-slate-400">
                Validated: {validatedCount}/{sensor_readings.length} | Quarantined:{' '}
                {dashboard.self_learning_queue.length}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                onClick={() => onNavigate('ssbt')}
                className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-300 transition hover:bg-cyan-500/20"
              >
                Open SSBT Module
              </button>
              <button
                onClick={() => onNavigate('ai')}
                className="rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-cyan-500/40"
              >
                Run AI Forecast
              </button>
            </div>
          </div>
        </SectionCard>
      </div>
    </div>
  );
};
