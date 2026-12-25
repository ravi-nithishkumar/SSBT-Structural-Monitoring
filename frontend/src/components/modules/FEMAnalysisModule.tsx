import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Box, CheckCircle2, ShieldAlert, Sliders } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { shmApi } from '../../services/apiClient';
import { type TwinScenario, simulateDigitalTwinScenario } from '../../services/digitalTwinEngine';
import { runFEMConvergenceSweep, solve2DofFrameStiffness } from '../../services/ssbtMath';
import type { FEMMember, StructureDashboard } from '../../types/shm';
import { DigitalTwin3D } from '../DigitalTwin3D';
import { MetricTile, SectionCard, SimulatedBanner } from '../ui';

export const FEMAnalysisModule: React.FC<{
  dashboard: StructureDashboard;
  onRefresh: () => Promise<void>;
}> = ({ dashboard, onRefresh }) => {
  const fem = dashboard.fem_model;
  const latestReading = dashboard.sensor_readings[dashboard.sensor_readings.length - 1];
  const [eGpa, setEGpa] = useState<number>(fem?.youngs_modulus_gpa ?? 32.0);
  const [eFactor, setEFactor] = useState<number>(fem?.calibrated_e_factor ?? 0.96);
  const [mode1Fem, setMode1Fem] = useState<number>(fem?.mode1_fem_hz ?? 5.95);
  const [mode1Meas, setMode1Meas] = useState<number>(fem?.mode1_measured_hz ?? 5.79);
  const [members, setMembers] = useState<FEMMember[]>(fem?.members ?? []);
  const [saving, setSaving] = useState(false);

  // Integrated 3D Digital Twin + 10-Channel Diagnostics Controls
  const [scenario, setScenario] = useState<TwinScenario>('normal');
  const [loadN, setLoadN] = useState<number>(500);
  const [stiffnessPct, setStiffnessPct] = useState<number>(100);
  const [faultChannel, setFaultChannel] = useState<string>('D-L2');

  const twinSim = useMemo(
    () => simulateDigitalTwinScenario(scenario, loadN, stiffnessPct, faultChannel),
    [scenario, loadN, stiffnessPct, faultChannel]
  );

  // Live diagnostic history tracking each tested scenario in this session
  const [diagHistory, setDiagHistory] = useState<
    Array<{
      time: string;
      scenario: string;
      currentMm: number;
      devMm: number;
      devPct: number;
      anomalyScore: number;
      faultScore: number;
      diagnosis: string;
      deform3d: boolean;
    }>
  >([]);

  useEffect(() => {
    setDiagHistory((prev) => [
      {
        time: new Date().toLocaleTimeString(),
        scenario: twinSim.scenario,
        currentMm: twinSim.current_response_mm,
        devMm: twinSim.deviation_mm,
        devPct: twinSim.deviation_pct,
        anomalyScore: twinSim.anomaly_score,
        faultScore: twinSim.sensor_fault_score,
        diagnosis: twinSim.diagnosis,
        deform3d: twinSim.apply_to_3d_twin,
      },
      ...prev.slice(0, 7),
    ]);
  }, [
    twinSim.scenario,
    twinSim.current_response_mm,
    twinSim.deviation_mm,
    twinSim.deviation_pct,
    twinSim.anomaly_score,
    twinSim.sensor_fault_score,
    twinSim.diagnosis,
    twinSim.apply_to_3d_twin,
  ]);

  // Educational 2-DOF lateral stiffness solver K*u = F
  const k1 = 18 * eFactor;
  const k2 = 14 * eFactor;
  const dofSol = solve2DofFrameStiffness(k1, k2, 42, 55);

  const convergenceData = useMemo(
    () => runFEMConvergenceSweep(eGpa, mode1Fem, mode1Meas, members),
    [eGpa, mode1Fem, mode1Meas, members]
  );

  const handleMemberEiChange = (idx: number, val: number) => {
    setMembers((prev) => prev.map((m, i) => (i === idx ? { ...m, calibrated_ei: val } : m)));
  };

  const handleCalibrate = async () => {
    setSaving(true);
    try {
      await shmApi.updateFEM(dashboard.structure.id, {
        youngs_modulus_gpa: eGpa,
        calibrated_e_factor: eFactor,
        mode1_fem_hz: mode1Fem,
        mode1_measured_hz: mode1Meas,
        members,
      });
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <SimulatedBanner text="Interactive 3D Digital Twin + Simulated FEM Calibration (MAC & 2-DOF K·u=F Solver) — No external ANSYS/ABAQUS solver is linked." />

      {fem && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricTile
            label="Effective Modulus E_eff"
            value={fem.effective_modulus_gpa.toFixed(1)}
            unit="GPa"
            subtext={`Nominal: ${fem.youngs_modulus_gpa} GPa (α=${fem.calibrated_e_factor})`}
            accent="cyan"
            icon={<Box className="h-4 w-4" />}
          />
          <MetricTile
            label="Calibrated Mode 1 Freq"
            value={fem.calibrated_mode1_hz.toFixed(2)}
            unit="Hz"
            subtext={`Measured: ${fem.mode1_measured_hz.toFixed(2)} Hz (${fem.modal_frequency_error_pct}% err)`}
            accent="emerald"
          />
          <MetricTile
            label="Modal Assurance (MAC)"
            value={fem.mac_score !== undefined ? fem.mac_score.toFixed(4) : '—'}
            subtext={`Mean Nodal Disp Error: ${fem.mean_disp_error_pct.toFixed(2)}%`}
            accent="cyan"
          />
          <MetricTile
            label="Max Stiffness Degradation"
            value={fem.worst_stiffness_degradation_pct.toFixed(1)}
            unit="% ΔEI"
            subtext={`2-DOF K·u=F Roof u₂=${dofSol.u2} mm`}
            accent={fem.worst_stiffness_degradation_pct <= -12 ? 'rose' : 'amber'}
          />
        </div>
      )}

      {/* 3D Interactive Digital Twin + Response Charts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <SectionCard
          title="Interactive 3D Structural Digital Twin"
          subtitle="Orbit, zoom, animate Mode 1 vibration — isolated sensor faults NEVER deform the 3D twin"
          badge="SIMULATED 3D"
        >
          <DigitalTwin3D
            structure={dashboard.structure}
            members={fem?.members ?? members}
            latestReading={latestReading}
            overrideDispMm={twinSim.current_response_mm}
            applyAnomalyDeformation={twinSim.apply_to_3d_twin}
            affectedSide={twinSim.affected_side}
            channels10={twinSim.channels}
          />
          <div className="mt-3 space-y-2.5 rounded-lg border border-slate-800 bg-[#060d1a] p-3 text-xs">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['normal', 'Normal'],
                  ['load_variation', 'Load +25%'],
                  ['stiffness_reduction', 'Stiffness Loss'],
                  ['sudden_spike', 'Spike Fault'],
                  ['gradual_drift', 'Drift Fault'],
                  ['stuck_at_zero', 'Stuck-at-0'],
                  ['missing_readings', 'Missing Data'],
                  ['out_of_range', 'Out-of-Range'],
                  ['left_localized_defect', 'Left Defect'],
                  ['right_localized_defect', 'Right Defect'],
                ] as Array<[TwinScenario, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setScenario(key)}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                    scenario === key
                      ? key.includes('defect')
                        ? 'border-rose-500/60 bg-rose-500/20 text-rose-200'
                        : key === 'normal'
                        ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                        : 'border-amber-500/60 bg-amber-500/20 text-amber-200'
                      : 'border-slate-700 bg-[#0a1628] text-slate-300 hover:border-cyan-500/50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="text-[11px] text-slate-400">
                Load P: <span className="font-mono text-white">{twinSim.load_n.toFixed(0)} N</span>
                <input
                  type="range"
                  min={200}
                  max={1000}
                  step={25}
                  value={loadN}
                  onChange={(e) => setLoadN(Number(e.target.value))}
                  className="mt-1 w-full accent-cyan-400"
                />
              </label>
              <label className="text-[11px] text-slate-400">
                Stiffness EI: <span className="font-mono text-white">{twinSim.stiffness_pct.toFixed(0)}%</span>
                <input
                  type="range"
                  min={60}
                  max={100}
                  step={5}
                  value={stiffnessPct}
                  onChange={(e) => setStiffnessPct(Number(e.target.value))}
                  className="mt-1 w-full accent-cyan-400"
                />
              </label>
              <label className="text-[11px] text-slate-400">
                Fault Channel:
                <select
                  value={faultChannel}
                  onChange={(e) => setFaultChannel(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-700 bg-[#0a1628] px-2 py-1 font-mono text-xs text-white"
                >
                  {twinSim.channels.map((ch) => (
                    <option key={ch.channel_id} value={ch.channel_id}>
                      {ch.channel_id} ({ch.unit})
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        </SectionCard>

        <div className="space-y-5">
          <SectionCard
            title="FEM vs. Measured Structural Response"
            subtitle="Calibrated FEM nodal displacements against measured sensor values"
          >
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={fem?.members ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="id" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} unit=" mm" />
                  <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="calibrated_fem_disp_mm" name="Calibrated FEM (mm)" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="measured_disp_mm" name="Sensor Measured (mm)" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>

          <SectionCard
            title="FEM Calibration Convergence Curve (α Sweep)"
            subtitle="Frequency & displacement residual minimization across modulus factor α ∈ [0.76, 1.08]"
          >
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={convergenceData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="alpha" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} unit="%" />
                  <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line type="monotone" dataKey="freqErrorPct" name="Modal Freq Err (%)" stroke="#f59e0b" strokeWidth={2} />
                  <Line type="monotone" dataKey="combinedResidual" name="Combined Residual (%)" stroke="#22d3ee" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>
        </div>
      </div>

      {/* Diagnostic Status Banner + 10-Channel Sensor Table + Baseline Transfer Comparison */}
      <div
        className={`flex items-start gap-3 rounded-xl border p-4 text-xs ${
          twinSim.diagnosis === 'possible_structural_anomaly'
            ? 'border-rose-500/40 bg-rose-950/25 text-rose-100'
            : twinSim.diagnosis === 'suspected_sensor_fault'
            ? 'border-amber-500/40 bg-amber-950/25 text-amber-100'
            : 'border-emerald-500/35 bg-emerald-950/20 text-emerald-100'
        }`}
      >
        {twinSim.diagnosis === 'possible_structural_anomaly' ? (
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
        ) : twinSim.diagnosis === 'suspected_sensor_fault' ? (
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        ) : (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
        )}
        <div>
          <strong className="uppercase tracking-wide">
            {twinSim.diagnosis.replace(/_/g, ' ')}
          </strong>{' '}
          <span className="ml-2 rounded bg-slate-900/70 px-1.5 py-0.5 font-mono text-[10px]">
            3D Twin Deformation: {twinSim.apply_to_3d_twin ? 'ENABLED (Correlated Anomaly)' : 'SUPPRESSED'}
          </span>
          <div className="mt-1 text-[11px] opacity-90">{twinSim.explanation}</div>
        </div>
      </div>

      {/* Phase 4: Transparent Anomaly Score (0-100), Sensor Fault Score, Legend & Decision Trace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <SectionCard
          title="Anomaly & Sensor Fault Scores (0–100)"
          subtitle="Thresholds: 0–39 Normal | 40–79 Warning | 80–100 Critical (Isolated faults excluded)"
          badge={twinSim.anomaly_level}
        >
          <div className="space-y-3 text-xs">
            <div className="rounded-lg border border-slate-800 bg-[#060d1a] p-3">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Structural Anomaly Score</span>
                <span className="font-mono text-lg font-bold text-white">{twinSim.anomaly_score} / 100</span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full transition-all ${
                    twinSim.anomaly_score >= 80
                      ? 'bg-rose-500'
                      : twinSim.anomaly_score >= 40
                      ? 'bg-amber-400'
                      : 'bg-emerald-400'
                  }`}
                  style={{ width: `${twinSim.anomaly_score}%` }}
                />
              </div>
              <div className="mt-2 font-mono text-[10px] text-slate-400">
                Δ vs Transferred Baseline: {twinSim.deviation_mm >= 0 ? '+' : ''}
                {twinSim.deviation_mm.toFixed(4)} mm ({twinSim.deviation_pct >= 0 ? '+' : ''}
                {twinSim.deviation_pct}%)
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#060d1a] p-3">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Isolated Sensor Fault Score</span>
                <span className="font-mono text-lg font-bold text-amber-300">{twinSim.sensor_fault_score} / 100</span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-amber-400 transition-all"
                  style={{ width: `${twinSim.sensor_fault_score}%` }}
                />
              </div>
              <div className="mt-2 text-[10px] text-slate-400">
                Quarantined Channels:{' '}
                <span className="font-mono text-amber-200">
                  {twinSim.quarantined_channels.length > 0 ? twinSim.quarantined_channels.join(', ') : 'None'}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#060d1a] p-3">
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                3D Twin Color Legend
              </div>
              <div className="flex flex-wrap gap-3 text-[11px]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" /> Normal
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Sensor Fault (No 3D Deform)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> Structural Anomaly
                </span>
              </div>
            </div>
          </div>
        </SectionCard>

        <SectionCard
          title="Step-by-Step Diagnostic Decision Trace"
          subtitle="Transparent pipeline showing why a reading is classified as fault vs. anomaly"
          className="lg:col-span-2"
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {twinSim.decision_steps.map((st) => (
              <div key={st.step} className="rounded-lg border border-slate-800 bg-[#060d1a] p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-bold text-cyan-400">STEP 0{st.step}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${
                      st.status === 'fail'
                        ? 'bg-rose-500/20 text-rose-300'
                        : st.status === 'warn'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    {st.status}
                  </span>
                </div>
                <div className="mt-1 font-semibold text-white">{st.label}</div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">{st.detail}</p>
              </div>
            ))}
          </div>

          {twinSim.contributing_channels.length > 0 && (
            <div className="mt-3 rounded-lg border border-slate-800 bg-[#060d1a] p-3 text-[11px]">
              <div className="mb-1.5 font-semibold text-slate-300">
                Top Contributing Non-Fault Channels (Normalized Share)
              </div>
              <div className="flex flex-wrap gap-2 font-mono">
                {twinSim.contributing_channels.map((cc) => (
                  <span key={cc.channel_id} className="rounded border border-cyan-500/30 bg-cyan-950/20 px-2 py-0.5 text-cyan-200">
                    {cc.channel_id}: {cc.deviation_pct >= 0 ? '+' : ''}{cc.deviation_pct}% ({cc.contribution_pct}%)
                  </span>
                ))}
              </div>
            </div>
          )}
        </SectionCard>
      </div>

      {/* Diagnostic Session History Table */}
      <SectionCard
        title="Diagnostic History (Current Session)"
        subtitle="Audit log of tested scenarios, deviations, anomaly vs. fault scores, and 3D twin gate decisions"
        badge="SIMULATED"
      >
        <div className="overflow-x-auto rounded-lg border border-slate-800">
          <table className="w-full text-left font-mono text-[11px]">
            <thead className="bg-[#060d1a] text-slate-400">
              <tr>
                <th className="px-2.5 py-2">Time</th>
                <th className="px-2.5 py-2">Scenario</th>
                <th className="px-2.5 py-2">Current (mm)</th>
                <th className="px-2.5 py-2">Δ (mm / %)</th>
                <th className="px-2.5 py-2">Anomaly</th>
                <th className="px-2.5 py-2">Fault</th>
                <th className="px-2.5 py-2">Diagnosis</th>
                <th className="px-2.5 py-2">3D Gate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-slate-200">
              {diagHistory.map((h, i) => (
                <tr key={`${h.time}-${i}`}>
                  <td className="px-2.5 py-1.5 text-slate-400">{h.time}</td>
                  <td className="px-2.5 py-1.5 text-cyan-300">{h.scenario}</td>
                  <td className="px-2.5 py-1.5">{h.currentMm.toFixed(4)}</td>
                  <td className="px-2.5 py-1.5">
                    {h.devMm >= 0 ? '+' : ''}{h.devMm.toFixed(3)} ({h.devPct >= 0 ? '+' : ''}{h.devPct}%)
                  </td>
                  <td className="px-2.5 py-1.5">{h.anomalyScore}/100</td>
                  <td className="px-2.5 py-1.5 text-amber-300">{h.faultScore}/100</td>
                  <td className="px-2.5 py-1.5">{h.diagnosis}</td>
                  <td className="px-2.5 py-1.5">{h.deform3d ? 'ENABLED' : 'SUPPRESSED'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <SectionCard
          title="10-Channel Synthetic Sensor Health"
          subtitle="Simulated D-L1..3, D-R1..3, SG-L/R, I-L/R readings & fault vs. anomaly classification"
          badge="SIMULATED"
          className="lg:col-span-2"
        >
          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="bg-[#060d1a] text-slate-400">
                <tr>
                  <th className="px-2.5 py-2">Channel</th>
                  <th className="px-2.5 py-2">Side</th>
                  <th className="px-2.5 py-2">Value</th>
                  <th className="px-2.5 py-2">Baseline</th>
                  <th className="px-2.5 py-2">Dev %</th>
                  <th className="px-2.5 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-200">
                {twinSim.channels.map((c) => (
                  <tr key={c.channel_id}>
                    <td className="px-2.5 py-1.5 font-semibold text-cyan-300">{c.channel_id}</td>
                    <td className="px-2.5 py-1.5 uppercase text-slate-400">{c.side}</td>
                    <td className="px-2.5 py-1.5">{c.value === null ? 'MISSING' : `${c.value} ${c.unit}`}</td>
                    <td className="px-2.5 py-1.5 text-slate-400">{c.baseline} {c.unit}</td>
                    <td className="px-2.5 py-1.5">{c.deviation_pct === null ? '—' : `${c.deviation_pct}%`}</td>
                    <td className="px-2.5 py-1.5">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          c.status === 'normal'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : c.is_sensor_fault
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {c.is_sensor_fault ? `FAULT: ${c.status}` : c.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>

        <SectionCard
          title="Baseline Transfer Comparison"
          subtitle="Construction → Commissioning → Transferred → Current + Ablation (seed=42)"
        >
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
              <div className="rounded border border-slate-800 bg-[#060d1a] p-2.5">
                <div className="text-slate-400">Construction</div>
                <div className="mt-0.5 text-sm font-bold text-slate-200">{twinSim.construction_baseline_mm.toFixed(4)} mm</div>
              </div>
              <div className="rounded border border-slate-800 bg-[#060d1a] p-2.5">
                <div className="text-slate-400">Commissioning</div>
                <div className="mt-0.5 text-sm font-bold text-cyan-300">{twinSim.commissioning_baseline_mm.toFixed(4)} mm</div>
              </div>
              <div className="rounded border border-cyan-500/30 bg-cyan-950/20 p-2.5">
                <div className="text-cyan-300">Transferred</div>
                <div className="mt-0.5 text-sm font-bold text-white">{twinSim.transferred_baseline_mm.toFixed(4)} mm</div>
                <div className="text-[10px] text-cyan-400">γ = {twinSim.calibration_factor}</div>
              </div>
              <div className="rounded border border-emerald-500/30 bg-emerald-950/20 p-2.5">
                <div className="text-emerald-300">Current FEM</div>
                <div className="mt-0.5 text-sm font-bold text-white">{twinSim.current_response_mm.toFixed(4)} mm</div>
                <div className="text-[10px] text-emerald-400">δ={twinSim.fem_deflection_mm.toFixed(3)} mm</div>
              </div>
            </div>

            <div className="overflow-x-auto rounded border border-slate-800">
              <table className="w-full text-left font-mono text-[11px]">
                <thead className="bg-[#060d1a] text-slate-400">
                  <tr>
                    <th className="px-2 py-1.5">Mode</th>
                    <th className="px-2 py-1.5">FAR %</th>
                    <th className="px-2 py-1.5">Acc %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-slate-200">
                  <tr>
                    <td className="px-2 py-1.5 text-amber-300">Without Transfer</td>
                    <td className="px-2 py-1.5">{twinSim.ablation.without_transfer.false_alarm_pct.toFixed(2)}%</td>
                    <td className="px-2 py-1.5">{twinSim.ablation.without_transfer.accuracy_pct.toFixed(2)}%</td>
                  </tr>
                  <tr className="bg-cyan-950/20">
                    <td className="px-2 py-1.5 font-semibold text-cyan-300">With SSBT Transfer</td>
                    <td className="px-2 py-1.5 text-emerald-300">{twinSim.ablation.with_transfer.false_alarm_pct.toFixed(2)}%</td>
                    <td className="px-2 py-1.5 text-emerald-300">{twinSim.ablation.with_transfer.accuracy_pct.toFixed(2)}%</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-[10px] text-slate-500">
              Display-only deformation exaggeration is labeled on the 3D viewport. Simulated prototype — no physical field validation claimed.
            </p>
          </div>
        </SectionCard>
      </div>

      {/* Model Calibration Workflow */}
      <SectionCard
        title="FEM Calibration & Stiffness Degradation Workflow"
        subtitle="Adjust Young's modulus scaling α and member EI ratios to minimize MAC & modal residuals"
      >
        <div className="grid grid-cols-1 gap-4 text-xs md:grid-cols-4">
          <div>
            <label className="mb-1 block text-slate-400">Nominal Modulus E₀ (GPa)</label>
            <input
              type="number"
              step="0.5"
              value={eGpa}
              onChange={(e) => setEGpa(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-3 py-2 font-mono text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-slate-400">Calibrated E Factor α ({eFactor.toFixed(2)})</label>
            <input
              type="range"
              min={0.6}
              max={1.15}
              step={0.01}
              value={eFactor}
              onChange={(e) => setEFactor(Number(e.target.value))}
              className="mt-2 w-full accent-cyan-400"
            />
          </div>
          <div>
            <label className="mb-1 block text-slate-400">FEM Mode 1 Freq (Hz)</label>
            <input
              type="number"
              step="0.01"
              value={mode1Fem}
              onChange={(e) => setMode1Fem(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-3 py-2 font-mono text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-slate-400">Measured Mode 1 Freq (Hz)</label>
            <input
              type="number"
              step="0.01"
              value={mode1Meas}
              onChange={(e) => setMode1Meas(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-3 py-2 font-mono text-white"
            />
          </div>
        </div>

        <div className="mt-4 overflow-x-auto rounded-lg border border-slate-800">
          <table className="w-full text-left font-mono text-xs">
            <thead className="bg-[#060d1a] text-slate-400">
              <tr>
                <th className="px-3 py-2">Member</th>
                <th className="px-3 py-2">Label</th>
                <th className="px-3 py-2">Calibrated EI/EI₀</th>
                <th className="px-3 py-2">ΔK Stiffness (%)</th>
                <th className="px-3 py-2">Disp Error (%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-slate-200">
              {members.map((m, idx) => {
                const evalM = fem?.members[idx];
                return (
                  <tr key={m.id}>
                    <td className="px-3 py-2 text-cyan-300">{m.id}</td>
                    <td className="px-3 py-2 font-sans">{m.label}</td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min={0.3}
                        max={1.2}
                        step={0.01}
                        value={m.calibrated_ei}
                        onChange={(e) => handleMemberEiChange(idx, Number(e.target.value))}
                        className="w-20 rounded border border-slate-700 bg-[#060d1a] px-2 py-1 text-white"
                      />
                    </td>
                    <td className="px-3 py-2">
                      {evalM?.stiffness_degradation_pct !== undefined ? `${evalM.stiffness_degradation_pct}%` : '—'}
                    </td>
                    <td className="px-3 py-2">
                      {evalM?.displacement_error_pct !== undefined ? `${evalM.displacement_error_pct}%` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            onClick={handleCalibrate}
            disabled={saving}
            className="flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            <Sliders className="h-4 w-4" />
            {saving ? 'Calibrating FEM...' : 'Apply FEM Calibration & Update 3D Twin'}
          </button>
        </div>
      </SectionCard>
    </div>
  );
};
