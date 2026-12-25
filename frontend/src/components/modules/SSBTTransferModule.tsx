import React, { useMemo, useState } from 'react';
import { ArrowRight, GitMerge, Info, Sigma } from 'lucide-react';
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
import { computeSSBTTransferLocal } from '../../services/ssbtMath';
import type { SSBTTransferResult, StructureDashboard } from '../../types/shm';
import { MetricTile, SectionCard } from '../ui';

export const SSBTTransferModule: React.FC<{
  dashboard: StructureDashboard;
  onRefresh: () => Promise<void>;
}> = ({ dashboard, onRefresh }) => {
  const { structure, construction_stages, baseline, deviations, sensor_readings } = dashboard;
  const [gammaDisp, setGammaDisp] = useState<number>(baseline?.params?.gamma_disp ?? 1.05);
  const [gammaStrain, setGammaStrain] = useState<number>(baseline?.params?.gamma_strain ?? 1.04);
  const [deltaDisp, setDeltaDisp] = useState<number>(baseline?.params?.delta_disp_commissioning_mm ?? 0.35);
  const [deltaStrain, setDeltaStrain] = useState<number>(baseline?.params?.delta_strain_commissioning_ue ?? 18.0);
  const [etaBc, setEtaBc] = useState<number>(baseline?.params?.eta_boundary ?? 0.98);
  const [alphaFem, setAlphaFem] = useState<number>(baseline?.params?.fem_penalty_alpha ?? 1.5);
  const [lastExecuted, setLastExecuted] = useState<SSBTTransferResult | null>(null);
  const [running, setRunning] = useState(false);

  // Live preview of SSBT math + validation benchmark for New Structures
  const liveValidation = useMemo(() => {
    if (structure.structure_type !== 'new' || construction_stages.length === 0) return null;
    return computeSSBTTransferLocal(
      construction_stages,
      structure.thermal_ref_c,
      structure.thermal_beta_disp,
      structure.thermal_beta_strain,
      {
        gamma_disp: gammaDisp,
        gamma_strain: gammaStrain,
        delta_disp_commissioning_mm: deltaDisp,
        delta_strain_commissioning_ue: deltaStrain,
        eta_boundary: etaBc,
        fem_penalty_alpha: alphaFem,
      },
      sensor_readings
    );
  }, [
    structure,
    construction_stages,
    sensor_readings,
    gammaDisp,
    gammaStrain,
    deltaDisp,
    deltaStrain,
    etaBc,
    alphaFem,
  ]);

  const activeAnalysis = lastExecuted ?? liveValidation;
  const benchmark = activeAnalysis?.validation_benchmark;

  const handleRunSSBT = async () => {
    setRunning(true);
    try {
      const res = await shmApi.runSSBTTransfer(structure.id, {
        gamma_disp: gammaDisp,
        gamma_strain: gammaStrain,
        delta_disp_commissioning_mm: deltaDisp,
        delta_strain_commissioning_ue: deltaStrain,
        eta_boundary: etaBc,
        fem_penalty_alpha: alphaFem,
      });
      setLastExecuted(res);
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
              (sensor_readings[sensor_readings.length - 1]?.strain_ue ?? baseline.op_strain_ue) / 50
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

  const benchmarkChartData = benchmark
    ? [
        {
          method: 'Proposed SSBT',
          BaselineMm: benchmark.ssbt_baseline_disp_mm,
          InitErrorPct: benchmark.ssbt_init_error_pct,
        },
        {
          method: 'OMA-Only (1st Sample)',
          BaselineMm: benchmark.oma_only_baseline_disp_mm,
          InitErrorPct: benchmark.oma_init_error_pct,
        },
        {
          method: 'Nominal FEM Only',
          BaselineMm: benchmark.fem_nominal_baseline_disp_mm,
          InitErrorPct: benchmark.fem_init_error_pct,
        },
      ]
    : [];

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-xl border border-cyan-500/30 bg-cyan-950/20 p-4 text-xs text-cyan-100">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
        <div>
          <strong className="text-cyan-300">Proposed Algorithmic Prototype vs. Established Methods:</strong>{' '}
          Conventional SHM initializes baselines via post-commissioning Operational Modal Analysis (OMA), discarding
          locked-in construction history. The <strong>SSBT Transfer Operator</strong> implemented here combines thermal
          normalization, concrete maturity scaling, and FEM-consistency weighting as a{' '}
          <em>proposed mathematical prototype</em> with live benchmark ablation — experimental field validation is not
          claimed.
        </div>
      </div>

      {/* 5-Stage SSBT Core Methodology Flow */}
      {(() => {
        const refConstructionMm = 2.222222;
        const refCommissioningMm = 2.3287;
        const refCalFactor = refCommissioningMm / refConstructionMm;
        const refTransferredMm = refConstructionMm * refCalFactor;
        const latestOpDisp = deviations[deviations.length - 1]?.displacement_mm;
        const activeOpDisp = activeAnalysis?.op_disp_mm ?? baseline?.op_disp_mm;

        return (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
              {[
                {
                  step: '01',
                  title: 'Construction',
                  desc: activeAnalysis ? `δ_const = ${activeAnalysis.const_disp_mm} mm` : `${construction_stages.length} stages`,
                  sub: `Ref FEM: ${refConstructionMm.toFixed(6)} mm`,
                },
                {
                  step: '02',
                  title: 'Commissioning',
                  desc: benchmark ? `Mean = ${benchmark.commissioning_window_mean_mm} mm` : `Ref Mean = ${refCommissioningMm.toFixed(4)} mm`,
                  sub: 'Post-completion window',
                },
                {
                  step: '03',
                  title: 'Calibration',
                  desc: `γ_cal = ${refCalFactor.toFixed(6)}`,
                  sub: `${refCommissioningMm} / ${refConstructionMm}`,
                },
                {
                  step: '04',
                  title: 'Transferred Baseline',
                  desc: activeOpDisp !== undefined ? `δ_0,op = ${activeOpDisp} mm` : `Ref = ${refTransferredMm.toFixed(4)} mm`,
                  sub: `γ_δ=${gammaDisp}, η_bc=${etaBc}`,
                },
                {
                  step: '05',
                  title: 'Operational Monitoring',
                  desc: latestOpDisp !== undefined ? `Current = ${latestOpDisp.toFixed(2)} mm` : 'Awaiting stream',
                  sub: `${sensor_readings.length} readings logged`,
                },
              ].map((item, i) => (
                <div key={item.step} className="relative rounded-xl border border-slate-800 bg-[#0a1628] p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] font-semibold text-cyan-400">STAGE {item.step}</span>
                    {i < 4 && <ArrowRight className="hidden h-3.5 w-3.5 text-slate-600 xl:block" />}
                  </div>
                  <div className="mt-1 text-xs font-semibold text-white">{item.title}</div>
                  <div className="mt-1 font-mono text-[11px] text-cyan-200">{item.desc}</div>
                  <div className="mt-0.5 font-mono text-[10px] text-slate-400">{item.sub}</div>
                </div>
              ))}
            </div>

            {/* Live Commissioning Calibration Equation Verification */}
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/15 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-emerald-300">
                  Commissioning Calibration Verification (Analytical Cantilever Reference)
                </div>
                <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] text-emerald-300">
                  LIVE COMPUTED
                </span>
              </div>
              <div className="mt-2.5 grid grid-cols-1 gap-2 font-mono text-[11px] text-slate-200 md:grid-cols-3">
                <div className="rounded-lg border border-slate-800 bg-[#060d1a] px-3 py-2">
                  <div className="text-[10px] text-slate-400">Calibration Factor</div>
                  <div className="mt-0.5 text-cyan-300">
                    {refCommissioningMm} / {refConstructionMm} = <strong>{refCalFactor.toFixed(6)}</strong>
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#060d1a] px-3 py-2">
                  <div className="text-[10px] text-slate-400">Transferred Baseline</div>
                  <div className="mt-0.5 text-emerald-300">
                    {refConstructionMm} × {refCalFactor.toFixed(6)} = <strong>{refTransferredMm.toFixed(6)} mm</strong>
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#060d1a] px-3 py-2">
                  <div className="text-[10px] text-slate-400">Shift vs. Construction</div>
                  <div className="mt-0.5 text-amber-300">
                    +{(refTransferredMm - refConstructionMm).toFixed(6)} mm (+
                    {(((refTransferredMm - refConstructionMm) / refConstructionMm) * 100).toFixed(4)}%)
                  </div>
                </div>
              </div>
            </div>
          </>
        );
      })()}

      {/* Mathematical Validation KPIs */}
      {benchmark && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricTile
            label="Baseline Transfer Accuracy"
            value={`${(100 - benchmark.ssbt_init_error_pct).toFixed(2)}%`}
            subtext={`95% CI: [${benchmark.confidence_interval_95_mm[0]}, ${benchmark.confidence_interval_95_mm[1]}] mm`}
            accent="cyan"
            icon={<Sigma className="h-4 w-4" />}
          />
          <MetricTile
            label="SSBT vs. OMA-Only Error"
            value={`${benchmark.ssbt_init_error_pct}% vs ${benchmark.oma_init_error_pct}%`}
            subtext={`SSBT Δ=${benchmark.ssbt_init_error_mm} mm | OMA Δ=${benchmark.oma_init_error_mm} mm`}
            accent="emerald"
          />
          <MetricTile
            label="Strain & Freq Continuity Err"
            value={`${benchmark.ssbt_strain_error_pct}% / ${benchmark.ssbt_freq_error_pct}%`}
            subtext={`Nominal FEM Disp Err: ${benchmark.fem_init_error_pct}%`}
            accent="amber"
          />
          <MetricTile
            label="Thermal Residual Reduction"
            value={`${benchmark.thermal_variance_reduction_pct}%`}
            subtext={`Transfer Confidence C_SSBT: ${((activeAnalysis?.transfer_confidence ?? 0) * 100).toFixed(1)}%`}
            accent="cyan"
          />
        </div>
      )}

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
              inspection condition factor + FEM + initial operational window. Switch to a New Structure in Module 9 to
              run full construction-to-service SSBT transfer and ablation.
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-slate-400">Disp. Factor γ_δ</label>
                  <input
                    type="number"
                    step="0.01"
                    value={gammaDisp}
                    onChange={(e) => setGammaDisp(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-1.5 font-mono text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-400">Strain Factor γ_ε</label>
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
                  min={0.85}
                  max={1.12}
                  step={0.01}
                  value={etaBc}
                  onChange={(e) => setEtaBc(Number(e.target.value))}
                  className="w-full accent-cyan-400"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">
                  FEM Consistency Penalty α_FEM ({alphaFem.toFixed(1)})
                </label>
                <input
                  type="range"
                  min={0}
                  max={4}
                  step={0.25}
                  value={alphaFem}
                  onChange={(e) => setAlphaFem(Number(e.target.value))}
                  className="w-full accent-cyan-400"
                />
              </div>
              <button
                onClick={handleRunSSBT}
                disabled={running || construction_stages.length === 0}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2.5 font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
              >
                <GitMerge className="h-4 w-4" />
                {running ? 'Applying Transfer...' : 'Commit SSBT Operational Baseline'}
              </button>
            </div>
          )}
        </SectionCard>

        {/* Baseline Comparison Chart */}
        <SectionCard
          title="Baseline Comparison & Transfer Alignment"
          subtitle="Construction baseline vs. Transferred operational baseline vs. Latest service reading"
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

      {/* Benchmark & Sensitivity Validation Row */}
      {benchmark && (
        <>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <SectionCard
              title="Baseline Transfer Accuracy: SSBT vs. OMA vs. FEM"
              subtitle={`Initialization error (%) relative to commissioning window mean (${benchmark.commissioning_window_mean_mm} mm)`}
              badge="Simulated Benchmark"
            >
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={benchmarkChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="method" stroke="#94a3b8" fontSize={11} />
                    <YAxis stroke="#94a3b8" fontSize={11} unit="%" />
                    <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
                    <Bar dataKey="InitErrorPct" name="Initialization Error (%)" fill="#22d3ee" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </SectionCard>

            <SectionCard
              title="Boundary Stiffness Sensitivity Sweep (η_bc)"
              subtitle="Transferred displacement and SSBT confidence across η_bc ∈ [0.88, 1.08]"
            >
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={benchmark.sensitivity_sweep}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="eta_boundary" stroke="#94a3b8" fontSize={11} />
                    <YAxis yAxisId="left" stroke="#22d3ee" fontSize={11} unit=" mm" domain={['auto', 'auto']} />
                    <YAxis yAxisId="right" orientation="right" stroke="#10b981" fontSize={11} domain={[0, 1]} />
                    <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line yAxisId="left" type="monotone" dataKey="op_disp_mm" name="Op. Baseline (mm)" stroke="#22d3ee" strokeWidth={2} />
                    <Line yAxisId="right" type="monotone" dataKey="transfer_confidence" name="Confidence C_SSBT" stroke="#10b981" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </SectionCard>
          </div>

          {/* 4-Scenario Numerical Validation Matrix */}
          <SectionCard
            title="SSBT Multi-Scenario Numerical Validation Matrix"
            subtitle="Controlled synthetic stress-tests separating numerical verification from physical field validation (Pending)"
            badge="Simulated Numerical Results"
          >
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={benchmark.numerical_scenarios}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="scenario_id" stroke="#94a3b8" fontSize={11} />
                    <YAxis stroke="#94a3b8" fontSize={11} unit="%" />
                    <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="ssbt_error_pct" name="Proposed SSBT (%)" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="oma_error_pct" name="OMA-Only (%)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="fem_error_pct" name="Nominal FEM (%)" fill="#64748b" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-800 lg:col-span-2">
                <table className="w-full text-left font-mono text-xs">
                  <thead className="bg-[#060d1a] text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Scenario</th>
                      <th className="px-3 py-2">Condition (Simulated)</th>
                      <th className="px-3 py-2">SSBT Err</th>
                      <th className="px-3 py-2">OMA Err</th>
                      <th className="px-3 py-2">FEM Err</th>
                      <th className="px-3 py-2">Δ vs OMA</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 text-slate-200">
                    {benchmark.numerical_scenarios.map((scn) => (
                      <tr key={scn.scenario_id}>
                        <td className="px-3 py-2 text-cyan-300">{scn.scenario_id}</td>
                        <td className="px-3 py-2 font-sans">
                          <div className="font-medium text-white">{scn.scenario_name}</div>
                          <div className="text-[11px] text-slate-400">{scn.description}</div>
                        </td>
                        <td className="px-3 py-2 text-cyan-300">{scn.ssbt_error_pct}%</td>
                        <td className="px-3 py-2 text-amber-300">{scn.oma_error_pct}%</td>
                        <td className="px-3 py-2">{scn.fem_error_pct}%</td>
                        <td className="px-3 py-2 text-emerald-300">
                          {scn.ssbt_advantage_vs_oma_pct >= 0
                            ? `+${scn.ssbt_advantage_vs_oma_pct}% better`
                            : `${scn.ssbt_advantage_vs_oma_pct}%`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="mt-4 rounded-lg border border-slate-800 bg-[#060d1a] p-3.5 font-mono text-[11px] text-slate-300">
              <span className="text-cyan-400">Formulation:</span> δ̃_s = δ_s − β_δ(T_s − T_ref) | w_s^eff ∝ w_s·(0.65 + 0.35·Mat_s)·exp(−α_FEM·|e_FEM,s|) | δ_0,op = γ_δ·Σ(w_s^eff·δ̃_s) + Δδ_SDL | CI_95% = δ_0,op ± 1.96·σ_transfer
            </div>
          </SectionCard>
        </>
      )}

      {/* Deviation Analysis + Stage Breakdown */}
      <SectionCard
        title="Structural Response Deviation & Stage-Wise Bayesian Prior Breakdown"
        subtitle="Operational deviation relative to transferred baseline and maturity-weighted stage priors"
      >
        <div className="h-56 w-full">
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

        {activeAnalysis && (
          <div className="mt-4 overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left font-mono text-xs">
              <thead className="bg-[#060d1a] text-slate-400">
                <tr>
                  <th className="px-3 py-2">Stage</th>
                  <th className="px-3 py-2">Raw Disp</th>
                  <th className="px-3 py-2">Thermal Norm</th>
                  <th className="px-3 py-2">Maturity ϕ</th>
                  <th className="px-3 py-2">FEM Err %</th>
                  <th className="px-3 py-2">Prior Weight w</th>
                  <th className="px-3 py-2">Stiffness Ratio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-200">
                {activeAnalysis.stage_breakdown.map((row) => (
                  <tr key={row.stage_order}>
                    <td className="px-3 py-2 font-sans">{row.stage_name}</td>
                    <td className="px-3 py-2">{row.raw_disp_mm} mm</td>
                    <td className="px-3 py-2 text-cyan-300">{row.thermal_norm_disp_mm} mm</td>
                    <td className="px-3 py-2">{row.maturity_factor}</td>
                    <td className="px-3 py-2">{row.fem_disp_error_pct}%</td>
                    <td className="px-3 py-2 text-emerald-300">{row.weight_norm}</td>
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
