import React, { useState } from 'react';
import { ArrowRight, GitMerge, Info } from 'lucide-react';
import {
  Bar,
  BarChart,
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
import type { SSBTTransferResult, StructureDashboard } from '../../types/shm';
import { MetricTile, SectionCard } from '../ui';

export const SSBTTransferModule: React.FC<{
  dashboard: StructureDashboard;
  onRefresh: () => Promise<void>;
}> = ({ dashboard, onRefresh }) => {
  const { structure, construction_stages, baseline, deviations } = dashboard;
  const [gammaDisp, setGammaDisp] = useState<number>(baseline?.params?.gamma_disp ?? 1.05);
  const [gammaStrain, setGammaStrain] = useState<number>(baseline?.params?.gamma_strain ?? 1.04);
  const [deltaDisp, setDeltaDisp] = useState<number>(baseline?.params?.delta_disp_commissioning_mm ?? 0.35);
  const [deltaStrain, setDeltaStrain] = useState<number>(baseline?.params?.delta_strain_commissioning_ue ?? 18.0);
  const [etaBc, setEtaBc] = useState<number>(baseline?.params?.eta_boundary ?? 0.98);
  const [transferResult, setTransferResult] = useState<SSBTTransferResult | null>(null);
  const [running, setRunning] = useState(false);

  const handleRunSSBT = async () => {
    setRunning(true);
    try {
      const res = await shmApi.runSSBTTransfer(structure.id, {
        gamma_disp: gammaDisp,
        gamma_strain: gammaStrain,
        delta_disp_commissioning_mm: deltaDisp,
        delta_strain_commissioning_ue: deltaStrain,
        eta_boundary: etaBc,
      });
      setTransferResult(res);
      await onRefresh();
    } finally {
      setRunning(false);
    }
  };

  const baselineCompareData = baseline
    ? [
        {
          metric: 'Displacement (mm)',
          Construction: baseline.const_disp_mm ?? 0,
          OperationalInit: baseline.op_disp_mm,
          LatestMeasured: deviations[deviations.length - 1]?.displacement_mm ?? baseline.op_disp_mm,
        },
        {
          metric: 'Strain / 50 (με)',
          Construction: Number(((baseline.const_strain_ue ?? 0) / 50).toFixed(2)),
          OperationalInit: Number((baseline.op_strain_ue / 50).toFixed(2)),
          LatestMeasured: Number(
            (
              (dashboard.sensor_readings[dashboard.sensor_readings.length - 1]?.strain_ue ??
                baseline.op_strain_ue) / 50
            ).toFixed(2)
          ),
        },
        {
          metric: 'Frequency f₁ (Hz)',
          Construction: construction_stages[construction_stages.length - 1]?.vibration_hz ?? baseline.op_freq_hz,
          OperationalInit: baseline.op_freq_hz,
          LatestMeasured: deviations[deviations.length - 1]?.vibration_hz ?? baseline.op_freq_hz,
        },
      ]
    : [];

  return (
    <div className="space-y-5">
      {/* Research Positioning Banner */}
      <div className="flex items-start gap-3 rounded-xl border border-cyan-500/30 bg-cyan-950/20 p-4 text-xs text-cyan-100">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
        <div>
          <strong className="text-cyan-300">Proposed Algorithmic Prototype vs. Established Methods:</strong>{' '}
          Conventional SHM initializes baselines via post-commissioning Operational Modal Analysis (OMA), discarding
          locked-in construction history. The <strong>SSBT Transfer Operator</strong> shown here is a{' '}
          <em>proposed mathematical prototype</em> with documented linear thermal &amp; stiffness-proxy assumptions —
          experimental field validation is not claimed.
        </div>
      </div>

      {/* 4-Step Pipeline Visual */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        {[
          { step: '01', title: 'Construction Input', desc: `${construction_stages.length} stage records + thermal norm` },
          { step: '02', title: 'Initial Const. Baseline', desc: baseline?.const_disp_mm ? `δ_const = ${baseline.const_disp_mm} mm` : 'Awaiting stages / Existing' },
          { step: '03', title: 'SSBT Transfer T(B)', desc: `γ_δ=${gammaDisp}, η_bc=${etaBc}` },
          { step: '04', title: 'Operational Baseline', desc: baseline ? `δ_0,op = ${baseline.op_disp_mm} mm` : 'Not initialized' },
        ].map((item, i) => (
          <div key={item.step} className="relative rounded-xl border border-slate-800 bg-[#0a1628] p-4">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold text-cyan-400">STEP {item.step}</span>
              {i < 3 && <ArrowRight className="hidden h-4 w-4 text-slate-600 md:block" />}
            </div>
            <div className="mt-1 text-sm font-semibold text-white">{item.title}</div>
            <div className="mt-1 font-mono text-xs text-slate-400">{item.desc}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* SSBT Transfer Parameters */}
        <SectionCard
          title="SSBT Transfer Operator Controls"
          subtitle="Proposed prototype parameters mapping B_const → B_service,0"
          badge="Proposed Prototype"
        >
          {structure.structure_type === 'existing' ? (
            <div className="rounded-lg border border-slate-800 bg-[#060d1a] p-4 text-xs text-slate-300">
              Active structure uses <strong>Workflow B (Existing Structure)</strong>. Baseline was initialized via
              inspection condition factor + FEM + initial operational window. Switch to a New Structure (or create one
              in Module 9) to execute full construction-to-service SSBT transfer.
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-slate-400">Disp. Redistribution γ_δ</label>
                  <input
                    type="number"
                    step="0.01"
                    value={gammaDisp}
                    onChange={(e) => setGammaDisp(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-1.5 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-400">Strain Redistribution γ_ε</label>
                  <input
                    type="number"
                    step="0.01"
                    value={gammaStrain}
                    onChange={(e) => setGammaStrain(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-1.5 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-400">SDL Offset Δδ (mm)</label>
                  <input
                    type="number"
                    step="0.05"
                    value={deltaDisp}
                    onChange={(e) => setDeltaDisp(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-1.5 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-400">SDL Strain Δε (με)</label>
                  <input
                    type="number"
                    step="1"
                    value={deltaStrain}
                    onChange={(e) => setDeltaStrain(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-1.5 font-mono text-white"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-slate-400">
                  Boundary Stiffness Factor η_bc ({etaBc.toFixed(2)})
                </label>
                <input
                  type="range"
                  min={0.8}
                  max={1.15}
                  step={0.01}
                  value={etaBc}
                  onChange={(e) => setEtaBc(Number(e.target.value))}
                  className="w-full accent-cyan-400"
                />
              </div>
              <button
                onClick={handleRunSSBT}
                disabled={running || construction_stages.length === 0}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2.5 font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
              >
                <GitMerge className="h-4 w-4" />
                {running ? 'Executing Transfer...' : 'Execute SSBT Baseline Transfer'}
              </button>
            </div>
          )}

          {baseline && (
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <MetricTile
                label="Transfer Confidence"
                value={`${(baseline.transfer_confidence * 100).toFixed(1)}%`}
                accent="cyan"
              />
              <MetricTile
                label="Op. Disp Baseline"
                value={baseline.op_disp_mm.toFixed(2)}
                unit="mm"
                accent="emerald"
              />
            </div>
          )}
        </SectionCard>

        {/* Baseline Comparison Chart */}
        <SectionCard
          title="Baseline Comparison & Transfer Alignment"
          subtitle="Construction baseline vs. Initialized operational baseline vs. Latest service reading"
          className="lg:col-span-2"
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={baselineCompareData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="metric" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Construction" name="Construction Baseline" fill="#475569" radius={[4, 4, 0, 0]} />
                <Bar dataKey="OperationalInit" name="Transferred Op. Baseline" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                <Bar dataKey="LatestMeasured" name="Latest Service Reading" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </div>

      {/* Deviation Analysis */}
      <SectionCard
        title="Structural Response Deviation Analysis"
        subtitle="Percentage deviation of displacement and stiffness proxy relative to transferred operational baseline"
      >
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={deviations.map((d) => ({
                date: d.timestamp_utc.slice(0, 10),
                dispDev: d.disp_deviation_pct,
                stiffChg: d.stiffness_change_pct,
              }))}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
              <YAxis stroke="#94a3b8" fontSize={11} unit="%" />
              <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <ReferenceLine y={10} stroke="#f59e0b" strokeDasharray="4 4" label={{ value: '+10% Warn', fill: '#f59e0b', fontSize: 10 }} />
              <ReferenceLine y={20} stroke="#f43f5e" strokeDasharray="4 4" label={{ value: '+20% Crit', fill: '#f43f5e', fontSize: 10 }} />
              <Line type="monotone" dataKey="dispDev" name="Displacement Deviation (%)" stroke="#22d3ee" strokeWidth={2} />
              <Line type="monotone" dataKey="stiffChg" name="Stiffness Proxy Change (%)" stroke="#f59e0b" strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {transferResult && (
          <div className="mt-4 overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left font-mono text-xs">
              <thead className="bg-[#060d1a] text-slate-400">
                <tr>
                  <th className="px-3 py-2">Stage</th>
                  <th className="px-3 py-2">Raw Disp (mm)</th>
                  <th className="px-3 py-2">Thermal Norm Disp (mm)</th>
                  <th className="px-3 py-2">Norm Weight</th>
                  <th className="px-3 py-2">Stiffness Ratio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-200">
                {transferResult.stage_breakdown.map((row) => (
                  <tr key={row.stage_order}>
                    <td className="px-3 py-2">{row.stage_name}</td>
                    <td className="px-3 py-2">{row.raw_disp_mm}</td>
                    <td className="px-3 py-2 text-cyan-300">{row.thermal_norm_disp_mm}</td>
                    <td className="px-3 py-2">{row.weight_norm}</td>
                    <td className="px-3 py-2">{row.stiffness_ratio}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
};
