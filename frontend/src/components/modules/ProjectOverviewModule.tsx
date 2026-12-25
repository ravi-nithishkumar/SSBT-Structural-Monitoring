import React, { useState } from 'react';
import {
  Activity,
  ArrowRight,
  Box,
  CheckCircle2,
  Cpu,
  Database,
  FileDown,
  Gauge,
  GitBranch,
  Layers,
  Radio,
  ShieldCheck,
} from 'lucide-react';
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

  const [chartChannel, setChartChannel] = useState<'displacement' | 'strain' | 'vibration' | 'temperature'>('displacement');

  const chartData = sensor_readings.map((r, i) => ({
    date: r.timestamp_utc.slice(0, 10),
    displacement: r.displacement_mm,
    strain: r.strain_ue,
    vibration: r.vibration_hz,
    temperature: r.temperature_c,
    baseline: deviations[i]?.baseline_disp_mm ?? baseline?.op_disp_mm,
  }));

  const channelMeta = {
    displacement: { label: 'Displacement', unit: ' mm', color: '#06b6d4', ref: baseline?.op_disp_mm, refLabel: 'Baseline' },
    strain: { label: 'Strain', unit: ' με', color: '#10b981', ref: baseline?.op_strain_ue, refLabel: 'Baseline' },
    vibration: { label: 'Vibration f₁', unit: ' Hz', color: '#f59e0b', ref: baseline?.op_freq_hz, refLabel: 'Baseline' },
    temperature: { label: 'Temperature', unit: ' °C', color: '#a78bfa', ref: structure.thermal_ref_c, refLabel: 'T_ref' },
  }[chartChannel];

  const hasFem = Boolean(dashboard.fem_model);
  const hasStages = construction_stages.length > 0;
  const hasBaseline = Boolean(baseline);
  const hasReadings = sensor_readings.length > 0;
  const quarantinedCount = dashboard.self_learning_queue.length;

  const lifecycleSteps = [
    {
      step: '01',
      title: 'FEM Baseline',
      status: hasFem ? 'Ready' : 'Pending',
      tone: hasFem ? 'emerald' : 'slate',
      tab: 'fem',
    },
    {
      step: '02',
      title: 'Commissioning',
      status: structure.structure_type === 'new' ? `${construction_stages.length}/4 Stages` : hasStages ? 'Logged' : 'Existing Init',
      tone: hasStages || structure.structure_type === 'existing' ? 'cyan' : 'amber',
      tab: 'construction',
    },
    {
      step: '03',
      title: 'Baseline Transfer',
      status: hasBaseline ? 'Transferred' : 'Pending',
      tone: hasBaseline ? 'emerald' : 'amber',
      tab: 'ssbt',
    },
    {
      step: '04',
      title: 'Monitoring',
      status: hasReadings ? `${sensor_readings.length} Readings` : 'No Data',
      tone: hasReadings ? 'cyan' : 'slate',
      tab: 'sensors',
    },
    {
      step: '05',
      title: 'Anomaly Detect',
      status: health_summary.condition,
      tone:
        health_summary.condition === 'Normal'
          ? 'emerald'
          : health_summary.condition === 'Warning'
          ? 'amber'
          : 'rose',
      tab: 'health',
    },
    {
      step: '06',
      title: 'Fault Separation',
      status: '10-Ch Ready',
      tone: 'cyan',
      tab: 'fem',
    },
  ] as const;

  const toneBadgeClass = (tone: string) => {
    if (tone === 'emerald') return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    if (tone === 'amber') return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    if (tone === 'rose') return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
    if (tone === 'cyan') return 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30';
    return 'bg-slate-800 text-slate-400 border-slate-700';
  };

  return (
    <div className="space-y-5">
      <SimulatedBanner />
      <SafetyDisclaimerBanner text={health_summary.disclaimer} />

      {/* System Status Indicators Strip */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-[#0a1628]/80 px-3.5 py-2.5 text-[11px]">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 font-semibold text-amber-300">
          <Database className="h-3 w-3" /> Simulated Dataset
        </span>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold ${toneBadgeClass(
            hasBaseline ? 'emerald' : 'amber'
          )}`}
        >
          <GitBranch className="h-3 w-3" />
          Baseline: {hasBaseline ? (baseline?.workflow_mode === 'ssbt_new' ? 'SSBT Transferred' : 'Existing Init') : 'Pending'}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-0.5 font-semibold text-cyan-300">
          <ShieldCheck className="h-3 w-3" /> 10-Ch Diagnostics Ready (Fault ≠ Defect)
        </span>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold ${toneBadgeClass(
            quarantinedCount > 0 ? 'amber' : 'emerald'
          )}`}
        >
          <CheckCircle2 className="h-3 w-3" /> Quarantine: {quarantinedCount} Pending
        </span>
      </div>

      {/* Clickable 6-Step SSBT Lifecycle Progress Strip */}
      <SectionCard
        title="SSBT Lifecycle Workflow"
        subtitle="Click any stage to open the corresponding live module"
        badge="6-Stage Pipeline"
      >
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
          {lifecycleSteps.map((item, idx) => (
            <button
              key={item.step}
              type="button"
              onClick={() => onNavigate(item.tab)}
              className="group relative flex flex-col items-start rounded-xl border border-slate-800 bg-[#060d1a] p-3 text-left transition hover:border-cyan-500/60 hover:bg-slate-900/80 focus:border-cyan-400 focus:outline-none"
            >
              <div className="flex w-full items-center justify-between">
                <span className="font-mono text-[10px] font-bold text-cyan-400">STEP {item.step}</span>
                {idx < lifecycleSteps.length - 1 && (
                  <ArrowRight className="hidden h-3 w-3 text-slate-600 transition group-hover:translate-x-0.5 group-hover:text-cyan-400 xl:block" />
                )}
              </div>
              <div className="mt-1.5 text-xs font-semibold text-white">{item.title}</div>
              <span
                className={`mt-2 inline-flex rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium ${toneBadgeClass(
                  item.tone
                )}`}
              >
                {item.status}
              </span>
            </button>
          ))}
        </div>
      </SectionCard>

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
          title={`Operational ${channelMeta.label} Trend`}
          subtitle="Interactive time-series sensor readings against baseline reference"
          badge="Simulated Telemetry"
          className="lg:col-span-2"
          rightSlot={
            <div className="flex flex-wrap gap-1">
              {(['displacement', 'strain', 'vibration', 'temperature'] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChartChannel(ch)}
                  className={`rounded-md border px-2 py-1 text-[10px] font-semibold capitalize transition ${
                    chartChannel === ch
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300'
                      : 'border-slate-700 bg-[#060d1a] text-slate-400 hover:text-white'
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>
          }
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="overviewGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={channelMeta.color} stopOpacity={0.35} />
                    <stop offset="95%" stopColor={channelMeta.color} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} unit={channelMeta.unit} domain={['auto', 'auto']} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', color: '#f8fafc', fontSize: 12 }}
                />
                {channelMeta.ref !== undefined && (
                  <ReferenceLine
                    y={channelMeta.ref}
                    stroke={channelMeta.color}
                    strokeDasharray="5 5"
                    label={{
                      value: `${channelMeta.refLabel} (${channelMeta.ref.toFixed(2)}${channelMeta.unit})`,
                      fill: channelMeta.color,
                      fontSize: 11,
                    }}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey={chartChannel}
                  name={`${channelMeta.label} (${channelMeta.unit.trim()})`}
                  stroke={channelMeta.color}
                  strokeWidth={2}
                  fill="url(#overviewGrad)"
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
                type="button"
                onClick={() => onNavigate('ssbt')}
                className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-300 transition hover:bg-cyan-500/20"
              >
                Open SSBT Module
              </button>
              <button
                type="button"
                onClick={() => onNavigate('ai')}
                className="rounded-lg border border-slate-700 bg-slate-800/60 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-cyan-500/40"
              >
                Run AI Forecast
              </button>
              <button
                type="button"
                onClick={() => onNavigate('fem')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-2 text-[11px] font-medium text-slate-200 transition hover:border-cyan-500/40"
              >
                <Box className="h-3.5 w-3.5 text-cyan-400" />
                3D Twin &amp; 10-Ch
              </button>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-2 text-[11px] font-medium text-slate-200 transition hover:border-emerald-500/40"
              >
                <FileDown className="h-3.5 w-3.5 text-emerald-400" />
                PDF &amp; CSV Reports
              </button>
              <button
                type="button"
                onClick={() => onNavigate('sensors')}
                className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-2 text-[11px] font-medium text-slate-200 transition hover:border-amber-500/40"
              >
                <Radio className="h-3.5 w-3.5 text-amber-400" />
                Open Sensor Monitoring &amp; ESP32 Interface
              </button>
            </div>
          </div>
        </SectionCard>
      </div>
    </div>
  );
};
