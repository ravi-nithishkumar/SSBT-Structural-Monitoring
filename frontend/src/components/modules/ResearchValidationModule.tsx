import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BrainCircuit,
  CheckCircle2,
  Database,
  FileDown,
  FlaskConical,
  GitCompare,
  GitMerge,
  Scale,
  Sigma,
} from 'lucide-react';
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
import { type BackendMode, shmApi } from '../../services/apiClient';
import { exportDashboardPdf } from '../../services/pdfExport';
import { computeSSBTTransferLocal } from '../../services/ssbtMath';
import type { StructureDashboard } from '../../types/shm';
import { MetricTile, SectionCard, SimulatedBanner } from '../ui';

export const ResearchValidationModule: React.FC<{
  dashboard: StructureDashboard;
  backendMode: BackendMode;
  onRefresh: () => Promise<void>;
}> = ({ dashboard, backendMode, onRefresh }) => {
  const { structure, construction_stages, baseline, sensor_readings, fem_model, ai_runs, deviations } = dashboard;
  const [runningAi, setRunningAi] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const validatedReadings = useMemo(
    () => sensor_readings.filter((r) => Boolean(r.validated)),
    [sensor_readings]
  );
  const pendingCount = useMemo(
    () => sensor_readings.filter((r) => r.quarantine_status === 'pending_review').length,
    [sensor_readings]
  );
  const rejectedCount = useMemo(
    () => sensor_readings.filter((r) => r.quarantine_status === 'rejected').length,
    [sensor_readings]
  );

  const ssbtEval = useMemo(() => {
    if (structure.structure_type !== 'new' || construction_stages.length === 0) return null;
    return computeSSBTTransferLocal(
      construction_stages,
      structure.thermal_ref_c,
      structure.thermal_beta_disp,
      structure.thermal_beta_strain,
      {
        gamma_disp: baseline?.params?.gamma_disp ?? 1.05,
        gamma_strain: baseline?.params?.gamma_strain ?? 1.04,
        delta_disp_commissioning_mm: baseline?.params?.delta_disp_commissioning_mm ?? 0.35,
        delta_strain_commissioning_ue: baseline?.params?.delta_strain_commissioning_ue ?? 18.0,
        eta_boundary: baseline?.params?.eta_boundary ?? 0.98,
        fem_penalty_alpha: baseline?.params?.fem_penalty_alpha ?? 1.5,
      },
      sensor_readings
    );
  }, [structure, construction_stages, baseline, sensor_readings]);

  const benchmark = ssbtEval?.validation_benchmark;
  const lstmRun = ai_runs.find((r) => r.model_type === 'LSTM');
  const gruRun = ai_runs.find((r) => r.model_type === 'GRU');

  // Combine LSTM vs GRU actual & predicted points for side-by-side overlay
  const combinedPredData = useMemo(() => {
    const baseRun = lstmRun ?? gruRun;
    if (!baseRun) return [];
    return baseRun.predictions.map((pt, idx) => ({
      step: pt.step,
      split: pt.split ?? 'train',
      actual_mm: pt.actual_mm,
      lstm_mm: lstmRun?.predictions[idx]?.predicted_mm ?? null,
      gru_mm: gruRun?.predictions[idx]?.predicted_mm ?? null,
    }));
  }, [lstmRun, gruRun]);

  const splitStep = combinedPredData.find((p) => p.split === 'test')?.step;

  const tempRange = useMemo(() => {
    if (sensor_readings.length === 0) return { min: 0, max: 0 };
    const temps = sensor_readings.map((r) => r.temperature_c);
    return { min: Math.min(...temps), max: Math.max(...temps) };
  }, [sensor_readings]);

  const dispRange = useMemo(() => {
    if (sensor_readings.length === 0) return { min: 0, max: 0 };
    const disps = sensor_readings.map((r) => r.displacement_mm);
    return { min: Math.min(...disps), max: Math.max(...disps) };
  }, [sensor_readings]);

  const handleRunBothModels = async () => {
    setRunningAi(true);
    setStatusNote(null);
    try {
      await shmApi.trainAIModel(structure.id, {
        model_type: 'LSTM',
        seq_length: 4,
        hidden_units: 12,
        epochs: 30,
      });
      await shmApi.trainAIModel(structure.id, {
        model_type: 'GRU',
        seq_length: 4,
        hidden_units: 12,
        epochs: 30,
      });
      await onRefresh();
      setStatusNote(
        'Completed live BPTT training and chronological 70/30 holdout evaluation for both LSTM and GRU on validated data.'
      );
    } catch (err) {
      setStatusNote(err instanceof Error ? err.message : 'Unable to execute AI evaluation.');
    } finally {
      setRunningAi(false);
    }
  };

  const handleDownloadPdf = async () => {
    setExportingPdf(true);
    try {
      await exportDashboardPdf(dashboard, backendMode);
    } finally {
      setExportingPdf(false);
    }
  };

  const baselineCompareRows = benchmark
    ? [
        {
          method: 'Proposed SSBT Transfer',
          baseline_mm: benchmark.ssbt_baseline_disp_mm,
          ref_mm: benchmark.commissioning_window_mean_mm,
          abs_err_mm: benchmark.ssbt_init_error_mm,
          err_pct: benchmark.ssbt_init_error_pct,
          notes: 'Uses thermal-normalized construction priors + maturity + FEM consistency weights',
        },
        {
          method: 'OMA-Only (1st Operational Sample)',
          baseline_mm: benchmark.oma_only_baseline_disp_mm,
          ref_mm: benchmark.commissioning_window_mean_mm,
          abs_err_mm: benchmark.oma_init_error_mm,
          err_pct: benchmark.oma_init_error_pct,
          notes: 'Conventional post-commissioning initialization; ignores prior construction history',
        },
        {
          method: 'Nominal Design FEM Only',
          baseline_mm: benchmark.fem_nominal_baseline_disp_mm,
          ref_mm: benchmark.commissioning_window_mean_mm,
          abs_err_mm: benchmark.fem_init_error_mm,
          err_pct: benchmark.fem_init_error_pct,
          notes: 'Uncalibrated design-stage finite element displacement target',
        },
      ]
    : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SimulatedBanner text="SIMULATED RESEARCH VALIDATION — All metrics below are computed live on simulated datasets. No physical field validation or fabricated benchmark accuracy is claimed." />
        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleRunBothModels}
            disabled={runningAi}
            className="flex items-center gap-2 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            <GitCompare className="h-3.5 w-3.5" />
            {runningAi ? 'Evaluating LSTM & GRU...' : 'Re-Run LSTM vs. GRU Validation'}
          </button>
          <button
            onClick={handleDownloadPdf}
            disabled={exportingPdf}
            className="flex items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50"
          >
            <FileDown className="h-3.5 w-3.5" />
            {exportingPdf ? 'Exporting PDF...' : 'Export Validation PDF'}
          </button>
        </div>
      </div>

      {statusNote && (
        <div className="rounded-lg border border-cyan-500/30 bg-cyan-950/30 px-4 py-2.5 text-xs text-cyan-200">
          {statusNote}
        </div>
      )}

      {/* Summary KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricTile
          label="Data Provenance"
          value={structure.is_simulated ? 'SIMULATED' : 'FIELD'}
          subtext={`${sensor_readings.length} total | ${validatedReadings.length} validated | ${pendingCount} quarantined`}
          accent="amber"
          icon={<Database className="h-4 w-4" />}
        />
        <MetricTile
          label="SSBT Transfer Error"
          value={benchmark ? `${benchmark.ssbt_init_error_pct}%` : 'N/A (Workflow B)'}
          subtext={
            benchmark
              ? `vs OMA-Only: ${benchmark.oma_init_error_pct}% | FEM: ${benchmark.fem_init_error_pct}%`
              : 'Existing structure uses inspection-based baseline'
          }
          accent="cyan"
          icon={<GitMerge className="h-4 w-4" />}
        />
        <MetricTile
          label="FEM MAC Score"
          value={fem_model?.mac_score !== undefined ? fem_model.mac_score.toFixed(4) : '—'}
          subtext={`Mode 1 Err: ${fem_model?.modal_frequency_error_pct ?? '—'}% | Worst ΔEI: ${
            fem_model?.worst_stiffness_degradation_pct ?? '—'
          }%`}
          accent="emerald"
          icon={<Scale className="h-4 w-4" />}
        />
        <MetricTile
          label="Best Holdout Test R²"
          value={
            lstmRun || gruRun
              ? Math.max(lstmRun?.r2_score ?? -99, gruRun?.r2_score ?? -99).toFixed(3)
              : 'Not Run'
          }
          subtext={`LSTM R²: ${lstmRun?.r2_score?.toFixed(3) ?? '—'} | GRU R²: ${gruRun?.r2_score?.toFixed(3) ?? '—'}`}
          accent="slate"
          icon={<BrainCircuit className="h-4 w-4" />}
        />
      </div>

      {/* 1. Experimental Dataset Details */}
      <SectionCard
        title="1. Dataset Details & Provenance (Simulated)"
        subtitle="Exact inventory of active structure inputs, channel bounds, and quality gate distribution"
        badge="SIMULATED DATASET"
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#060d1a] text-slate-400">
                <tr>
                  <th className="px-3 py-2">Property</th>
                  <th className="px-3 py-2">Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 font-mono text-slate-200">
                <tr>
                  <td className="px-3 py-2 font-sans text-slate-400">Structure ID / Name</td>
                  <td className="px-3 py-2">{structure.id} — {structure.name}</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-sans text-slate-400">Typology & Location</td>
                  <td className="px-3 py-2">{structure.typology} ({structure.location})</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-sans text-slate-400">Source Type</td>
                  <td className="px-3 py-2 text-amber-300">
                    {structure.is_simulated ? 'Synthetic / Simulated Benchmark Stream' : 'Field Sensor Stream'}
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-sans text-slate-400">Construction Stage Records</td>
                  <td className="px-3 py-2">{construction_stages.length} stages</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-sans text-slate-400">Operational Sensor Packets</td>
                  <td className="px-3 py-2">
                    {sensor_readings.length} total ({validatedReadings.length} validated, {pendingCount} pending,{' '}
                    {rejectedCount} rejected)
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-sans text-slate-400">Displacement Envelope</td>
                  <td className="px-3 py-2">{dispRange.min.toFixed(2)} – {dispRange.max.toFixed(2)} mm</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-sans text-slate-400">Temperature Envelope</td>
                  <td className="px-3 py-2">
                    {tempRange.min.toFixed(1)} – {tempRange.max.toFixed(1)} °C (T_ref = {structure.thermal_ref_c} °C)
                  </td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-sans text-slate-400">Thermal Coefficients</td>
                  <td className="px-3 py-2">
                    β_δ = {structure.thermal_beta_disp} mm/°C, β_ε = {structure.thermal_beta_strain} με/°C
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#060d1a] p-4 text-xs text-slate-300">
            <div className="mb-2 flex items-center gap-2 font-semibold text-cyan-300">
              <FlaskConical className="h-4 w-4" />
              Monitored Channel Definitions
            </div>
            <ul className="space-y-2">
              <li>
                <span className="font-mono text-white">displacement_mm</span> — Mid-span / nodal lateral deflection
                proxy (LVDT / laser displacement sensor schema).
              </li>
              <li>
                <span className="font-mono text-white">strain_ue</span> — Axial/flexural microstrain proxy (Wheatstone
                bridge / HX711 schema).
              </li>
              <li>
                <span className="font-mono text-white">vibration_hz</span> — First modal natural frequency f₁ used in
                stiffness proxy ΔK/K₀ ≈ (f / f₀)² - 1.
              </li>
              <li>
                <span className="font-mono text-white">temperature_c</span> — Ambient thermal channel for linear
                normalization relative to T_ref = {structure.thermal_ref_c}°C.
              </li>
            </ul>
            <div className="mt-4 rounded border border-amber-500/30 bg-amber-950/20 p-2.5 text-[11px] text-amber-200">
              <strong>Real Data Disclaimer:</strong> No live bridge or building field telemetry is connected in this
              static prototype deployment. Replace simulated feeds with calibrated ESP32 hardware packets via Module 4
              or the FastAPI ingest endpoint before conducting physical validation.
            </div>
          </div>
        </div>
      </SectionCard>

      {/* 2. Test Methodology */}
      <SectionCard
        title="2. Validation & Test Methodology"
        subtitle="Reproducible evaluation pipeline separating established techniques from the proposed SSBT operator"
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4 text-xs">
          {[
            {
              title: 'SSBT Baseline Ablation',
              detail:
                'Compares Proposed SSBT against OMA-Only (first operational reading) and Nominal Design FEM relative to the healthy commissioning window mean (first ≤4 validated operational samples).',
            },
            {
              title: 'Chronological AI Split',
              detail:
                'LSTM & GRU models are trained via Backpropagation Through Time (BPTT) with deterministic PRNG seeds on the first 70% of sequences and evaluated on the remaining 30% holdout test window (no shuffling / no leakage).',
            },
            {
              title: 'FEM Calibration & MAC',
              detail:
                'Evaluates Young’s modulus scaling α ∈ [0.76, 1.08], Mode 1 frequency error, mean nodal displacement error, member ΔEI degradation, and Modal Assurance Criterion (MAC).',
            },
            {
              title: 'Human-Gated Retraining',
              detail:
                'Quarantine gate computes z-score and thermal bounds ([-10°C, 60°C]). Unverified ESP32 packets are strictly excluded from AI training until explicitly approved by an engineer.',
            },
          ].map((item) => (
            <div key={item.title} className="rounded-lg border border-slate-800 bg-[#060d1a] p-3.5">
              <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-cyan-300">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                {item.title}
              </div>
              <p className="leading-relaxed text-slate-400">{item.detail}</p>
            </div>
          ))}
        </div>
      </SectionCard>

      {/* 3. Baseline Transfer Performance */}
      <SectionCard
        title="3. Baseline Transfer Performance & Numerical Error"
        subtitle="Live ablation table comparing SSBT, OMA-Only, and Nominal FEM initialization error"
        badge={benchmark ? 'LIVE COMPUTED' : 'WORKFLOW B'}
      >
        {!benchmark ? (
          <div className="rounded-lg border border-slate-800 bg-[#060d1a] p-5 text-xs text-slate-300">
            The active structure (<strong>{structure.id}</strong>) uses <strong>Workflow B (Existing Structure)</strong>{' '}
            and has no construction-stage history. Select a <strong>New Structure (STR-NEW-001)</strong> from the
            sidebar to inspect construction-to-operational SSBT baseline transfer ablation.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="space-y-3">
              <div className="overflow-x-auto rounded-lg border border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#060d1a] text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Method</th>
                      <th className="px-3 py-2">Baseline (mm)</th>
                      <th className="px-3 py-2">Abs Err (mm)</th>
                      <th className="px-3 py-2">Error %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 font-mono text-slate-200">
                    {baselineCompareRows.map((row, idx) => (
                      <tr key={row.method} className={idx === 0 ? 'bg-cyan-950/20' : ''}>
                        <td className="px-3 py-2 font-sans text-white">
                          {row.method}
                          <div className="mt-0.5 text-[10px] text-slate-400">{row.notes}</div>
                        </td>
                        <td className="px-3 py-2">{row.baseline_mm.toFixed(4)}</td>
                        <td className="px-3 py-2">{row.abs_err_mm.toFixed(4)}</td>
                        <td className={`px-3 py-2 font-semibold ${idx === 0 ? 'text-cyan-300' : 'text-amber-300'}`}>
                          {row.err_pct.toFixed(2)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg border border-slate-800 bg-[#060d1a] p-3">
                  <div className="text-slate-400">Thermal Residual Reduction</div>
                  <div className="mt-1 font-mono text-lg font-bold text-emerald-400">
                    {benchmark.thermal_variance_reduction_pct}%
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#060d1a] p-3">
                  <div className="text-slate-400">SSBT Transfer Confidence C_SSBT</div>
                  <div className="mt-1 font-mono text-lg font-bold text-cyan-400">
                    {((ssbtEval?.transfer_confidence ?? 0) * 100).toFixed(1)}%
                  </div>
                </div>
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={baselineCompareRows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="method" stroke="#94a3b8" fontSize={10} />
                  <YAxis stroke="#94a3b8" fontSize={11} unit="%" />
                  <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
                  <Bar dataKey="err_pct" name="Initialization Error (%)" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </SectionCard>

      {/* 4. AI Model Evaluation */}
      <SectionCard
        title="4. AI Model Evaluation (LSTM vs. GRU — Real Computed Metrics)"
        subtitle="Metrics derived directly from live BPTT forward predictions on validated data (no hardcoded accuracy)"
        badge={`${ai_runs.length} recorded run${ai_runs.length === 1 ? '' : 's'}`}
      >
        <div className="overflow-x-auto rounded-lg border border-slate-800">
          <table className="w-full text-left font-mono text-xs">
            <thead className="bg-[#060d1a] text-slate-400">
              <tr>
                <th className="px-3 py-2">Model</th>
                <th className="px-3 py-2">Engine</th>
                <th className="px-3 py-2">Seq / H / Ep</th>
                <th className="px-3 py-2">Train MAE</th>
                <th className="px-3 py-2">Test MAE</th>
                <th className="px-3 py-2">Test RMSE</th>
                <th className="px-3 py-2">Overall MAE</th>
                <th className="px-3 py-2">Overall RMSE</th>
                <th className="px-3 py-2">MAPE %</th>
                <th className="px-3 py-2">R²</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-slate-200">
              {ai_runs.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-3 py-4 text-center font-sans text-slate-400">
                    No model evaluations recorded yet. Click &quot;Re-Run LSTM vs. GRU Validation&quot; above.
                  </td>
                </tr>
              ) : (
                ai_runs.slice(0, 6).map((r, i) => (
                  <tr key={`${r.model_type}-${i}`}>
                    <td className="px-3 py-2 font-semibold text-cyan-300">{r.model_type}</td>
                    <td className="px-3 py-2 text-[11px] text-slate-400">{r.engine_mode}</td>
                    <td className="px-3 py-2">
                      {r.seq_length} / {r.hidden_units} / {r.epochs}
                    </td>
                    <td className="px-3 py-2">{r.train_mae !== undefined ? r.train_mae.toFixed(4) : '—'}</td>
                    <td className="px-3 py-2">{r.test_mae !== undefined ? r.test_mae.toFixed(4) : '—'}</td>
                    <td className="px-3 py-2">{r.test_rmse !== undefined ? r.test_rmse.toFixed(4) : '—'}</td>
                    <td className="px-3 py-2">{r.mae.toFixed(4)}</td>
                    <td className="px-3 py-2">{r.rmse.toFixed(4)}</td>
                    <td className="px-3 py-2">{r.mape_pct !== undefined ? `${r.mape_pct.toFixed(2)}%` : '—'}</td>
                    <td
                      className={`px-3 py-2 font-semibold ${
                        (r.r2_score ?? 0) >= 0.7
                          ? 'text-emerald-400'
                          : (r.r2_score ?? 0) >= 0.3
                          ? 'text-amber-300'
                          : 'text-rose-300'
                      }`}
                    >
                      {r.r2_score !== undefined ? r.r2_score.toFixed(4) : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {combinedPredData.length > 0 && (
          <div className="mt-5 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={combinedPredData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="step" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} unit=" mm" domain={['auto', 'auto']} />
                <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {splitStep && (
                  <ReferenceLine
                    x={splitStep}
                    stroke="#10b981"
                    strokeDasharray="4 4"
                    label={{ value: 'Holdout Test Start', fill: '#10b981', fontSize: 10 }}
                  />
                )}
                <Line type="monotone" dataKey="actual_mm" name="Actual (mm)" stroke="#22d3ee" strokeWidth={2.5} />
                {lstmRun && (
                  <Line
                    type="monotone"
                    dataKey="lstm_mm"
                    name="LSTM Predicted (mm)"
                    stroke="#f59e0b"
                    strokeWidth={2}
                    strokeDasharray="5 5"
                  />
                )}
                {gruRun && (
                  <Line
                    type="monotone"
                    dataKey="gru_mm"
                    name="GRU Predicted (mm)"
                    stroke="#a78bfa"
                    strokeWidth={2}
                    strokeDasharray="3 3"
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-400">
          <Sigma className="h-3.5 w-3.5 text-cyan-400" />
          Note: Small simulated sample sizes ({deviations.length} operational steps) naturally yield modest or negative
          R² on short holdout windows; this is reported transparently without tuning or fabrication.
        </p>
      </SectionCard>

      {/* 4B. Verified FEM Mesh Convergence & Stiffness Degradation (from docs/VALIDATION_RESULTS.md) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <SectionCard
          title="4B. FEM Mesh Convergence (Euler-Bernoulli Cantilever)"
          subtitle="Verified L=0.5 m, E=30 GPa, P=500 N, I=3.125e-7 m⁴ vs. analytical 2.22222222 mm"
          badge="VERIFIED BENCHMARK"
        >
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={[
                  { elements: 2, fem_mm: 2.22222222, analytical_mm: 2.22222222, rel_err: '3.997e-14%' },
                  { elements: 4, fem_mm: 2.22222222, analytical_mm: 2.22222222, rel_err: '1.958e-12%' },
                  { elements: 8, fem_mm: 2.22222222, analytical_mm: 2.22222222, rel_err: '3.603e-11%' },
                  { elements: 10, fem_mm: 2.22222222, analytical_mm: 2.22222222, rel_err: '3.361e-11%' },
                  { elements: 20, fem_mm: 2.22222222, analytical_mm: 2.22222222, rel_err: '1.034e-09%' },
                ]}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="elements" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} domain={[2.22, 2.225]} unit=" mm" />
                <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="fem_mm" name="FEM Tip (mm)" stroke="#22d3ee" strokeWidth={2.5} />
                <Line
                  type="monotone"
                  dataKey="analytical_mm"
                  name="Analytical (mm)"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  strokeDasharray="5 5"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="bg-[#060d1a] text-slate-400">
                <tr>
                  <th className="px-2.5 py-1.5">Elements</th>
                  <th className="px-2.5 py-1.5">Free DOFs</th>
                  <th className="px-2.5 py-1.5">FEM (mm)</th>
                  <th className="px-2.5 py-1.5">Rel Error %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-200">
                {[
                  [2, 4, '2.22222222', '3.997e-14%'],
                  [4, 8, '2.22222222', '1.958e-12%'],
                  [8, 16, '2.22222222', '3.603e-11%'],
                  [10, 20, '2.22222222', '3.361e-11%'],
                  [20, 40, '2.22222222', '1.034e-09%'],
                ].map(([el, dof, femVal, err]) => (
                  <tr key={String(el)}>
                    <td className="px-2.5 py-1">{el}</td>
                    <td className="px-2.5 py-1">{dof}</td>
                    <td className="px-2.5 py-1 text-cyan-300">{femVal}</td>
                    <td className="px-2.5 py-1 text-emerald-300">{err}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>

        <SectionCard
          title="4C. Stiffness Degradation Experiment (100% → 60% EI)"
          subtitle="Verified 10-element cantilever deflection vs. closed-form δ₀ / α"
          badge="SYNTHETIC BENCHMARK"
        >
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={[
                  { stiffness: '100%', theoretical_mm: 2.222222, fem_mm: 2.222222 },
                  { stiffness: '90%', theoretical_mm: 2.469136, fem_mm: 2.469136 },
                  { stiffness: '80%', theoretical_mm: 2.777778, fem_mm: 2.777778 },
                  { stiffness: '70%', theoretical_mm: 3.174603, fem_mm: 3.174603 },
                  { stiffness: '60%', theoretical_mm: 3.703704, fem_mm: 3.703704 },
                ]}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="stiffness" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} unit=" mm" domain={[2.0, 4.0]} />
                <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="fem_mm" name="FEM Deflection (mm)" stroke="#10b981" strokeWidth={2.5} />
                <Line
                  type="monotone"
                  dataKey="theoretical_mm"
                  name="Theoretical δ₀/α (mm)"
                  stroke="#a78bfa"
                  strokeWidth={2}
                  strokeDasharray="5 5"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="bg-[#060d1a] text-slate-400">
                <tr>
                  <th className="px-2.5 py-1.5">Stiffness</th>
                  <th className="px-2.5 py-1.5">E_eff (GPa)</th>
                  <th className="px-2.5 py-1.5">FEM (mm)</th>
                  <th className="px-2.5 py-1.5">Increase %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-200">
                {[
                  ['100%', '30.0', '2.222222', '0.00%'],
                  ['90%', '27.0', '2.469136', '+11.11%'],
                  ['80%', '24.0', '2.777778', '+25.00%'],
                  ['70%', '21.0', '3.174603', '+42.86%'],
                  ['60%', '18.0', '3.703704', '+66.67%'],
                ].map(([st, e, d, inc]) => (
                  <tr key={st}>
                    <td className="px-2.5 py-1">{st}</td>
                    <td className="px-2.5 py-1">{e}</td>
                    <td className="px-2.5 py-1 text-emerald-300">{d}</td>
                    <td className="px-2.5 py-1 text-amber-300">{inc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      </div>

      {/* 4D. 20-Seed / 180-Trial Sensor Diagnostics Audit + Reproducibility */}
      <SectionCard
        title="4D. 20-Seed / 180-Trial Sensor Fault Separation Audit"
        subtitle="Verified synthetic benchmark across 10 channels (D-L1..3, D-R1..3, SG-L/R, I-L/R) — seeds 1..20"
        badge="SIMULATED • 180/180"
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="grid grid-cols-3 gap-2 font-mono text-xs lg:col-span-1">
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-3 text-center">
              <div className="text-[10px] text-slate-400">Accuracy</div>
              <div className="mt-1 text-lg font-bold text-emerald-300">180/180</div>
              <div className="text-[10px] text-emerald-400">100.00%</div>
            </div>
            <div className="rounded-lg border border-cyan-500/30 bg-cyan-950/20 p-3 text-center">
              <div className="text-[10px] text-slate-400">3D Twin FP</div>
              <div className="mt-1 text-lg font-bold text-cyan-300">0</div>
              <div className="text-[10px] text-slate-400">Faults blocked</div>
            </div>
            <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 text-center">
              <div className="text-[10px] text-slate-400">3D Twin FN</div>
              <div className="mt-1 text-lg font-bold text-amber-300">0</div>
              <div className="text-[10px] text-slate-400">Defects caught</div>
            </div>
            <div className="col-span-3 rounded-lg border border-slate-800 bg-[#060d1a] p-3 font-sans text-[11px] leading-relaxed text-slate-300">
              <strong className="text-cyan-300">Reproducibility:</strong> Generated via{' '}
              <code className="font-mono text-slate-100">backend/scripts/run_validation.py</code> and verified by{' '}
              <code className="font-mono text-slate-100">backend/tests/test_fem_validation.py</code> &amp;{' '}
              <code className="font-mono text-slate-100">test_sensor_diagnostics.py</code> (30/30 pytest passed).
              Artifacts stored in <code className="font-mono text-slate-100">results/validation/</code> and{' '}
              <code className="font-mono text-slate-100">docs/VALIDATION_RESULTS.md</code>.
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-800 lg:col-span-2">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="bg-[#060d1a] text-slate-400">
                <tr>
                  <th className="px-2.5 py-1.5">Scenario</th>
                  <th className="px-2.5 py-1.5">Expected Classification</th>
                  <th className="px-2.5 py-1.5">Correct</th>
                  <th className="px-2.5 py-1.5">3D Twin Deform</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-200">
                {[
                  ['normal', 'normal', '20 / 20', 'Suppressed'],
                  ['missing_readings', 'suspected_sensor_fault', '20 / 20', 'Suppressed'],
                  ['sudden_spike', 'suspected_sensor_fault', '20 / 20', 'Suppressed'],
                  ['gradual_drift', 'suspected_sensor_fault', '20 / 20', 'Suppressed'],
                  ['stuck_at_zero', 'suspected_sensor_fault', '20 / 20', 'Suppressed'],
                  ['out_of_range', 'suspected_sensor_fault', '20 / 20', 'Suppressed'],
                  ['left_localized_defect', 'possible_structural_anomaly', '20 / 20', 'Enabled (Left)'],
                  ['right_localized_defect', 'possible_structural_anomaly', '20 / 20', 'Enabled (Right)'],
                  ['insufficient_data', 'insufficient_data', '20 / 20', 'Suppressed'],
                ].map(([sc, exp, ok, twin]) => (
                  <tr key={sc}>
                    <td className="px-2.5 py-1 text-cyan-300">{sc}</td>
                    <td className="px-2.5 py-1">{exp}</td>
                    <td className="px-2.5 py-1 text-emerald-300">{ok}</td>
                    <td className="px-2.5 py-1">{twin}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </SectionCard>

      {/* 5. Limitations & Conclusions */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <SectionCard
          title="5. Known Limitations & Threats to Validity"
          subtitle="Transparent engineering boundaries of the current prototype"
        >
          <ul className="space-y-2 text-xs text-slate-300">
            <li className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>
                <strong>Simulated Telemetry Only:</strong> Current sensor streams, construction stages, and FEM nodal
                responses are synthetically generated. Real-world environmental noise, creep, and shrinkage are not yet
                empirically captured.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>
                <strong>Linear Thermal Compensation:</strong> Assumes constant thermal sensitivity coefficients (β_δ,
                β_ε) within [5°C, 45°C]; nonlinear diurnal thermal gradients are out of scope.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>
                <strong>Decoupled FEA Solver:</strong> Uses an elastic frame approximation and 2-DOF verification
                proxy rather than live ANSYS / ABAQUS / OpenSees coupling.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>
                <strong>Small Operational Window:</strong> Browser-side BPTT trains on compact sequences for instant
                interactivity; production forecasting requires long-term multi-season datasets.
              </span>
            </li>
          </ul>
        </SectionCard>

        <SectionCard
          title="6. Conclusions & Next Validation Steps"
          subtitle="Summary of demonstrated capabilities and roadmap to physical proof-of-concept"
        >
          <div className="space-y-2.5 text-xs text-slate-300">
            <p>
              This prototype demonstrates the complete mathematical and software workflow for{' '}
              <strong className="text-cyan-300">Stage-to-Service Baseline Transfer (SSBT)</strong>: thermally
              normalized construction priors, maturity- and FEM-consistency weighting, numerical ablation against
              OMA-only and nominal FEM baselines, MAC-calibrated stiffness degradation tracking, real BPTT-trained
              LSTM/GRU evaluation, and a strict human-gated self-learning buffer.
            </p>
            <div className="rounded-lg border border-slate-800 bg-[#060d1a] p-3">
              <div className="mb-1.5 font-semibold text-emerald-300">Recommended Physical Validation Roadmap</div>
              <ol className="list-decimal space-y-1 pl-4 text-slate-400">
                <li>Instrument a lab-scale RC beam/frame with ESP32 + LVDT/HX711/MPU6050/DS18B20 nodes.</li>
                <li>Collect staged loading records and verify thermal normalization against unloaded control cycles.</li>
                <li>Couple calibrated OpenSees/ANSYS mode shapes with the MAC updating pipeline.</li>
                <li>Re-evaluate LSTM/GRU holdout R², MAE, and RMSE on multi-week physical time series.</li>
              </ol>
            </div>
          </div>
        </SectionCard>
      </div>
    </div>
  );
};
