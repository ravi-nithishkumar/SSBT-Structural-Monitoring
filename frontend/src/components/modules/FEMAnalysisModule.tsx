import React, { useMemo, useState } from 'react';
import { Sliders, Box } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { shmApi } from '../../services/apiClient';
import { runFEMConvergenceSweep, solve2DofFrameStiffness } from '../../services/ssbtMath';
import type { FEMMember, StructureDashboard } from '../../types/shm';
import { MetricTile, SectionCard, SimulatedBanner } from '../ui';

export const FEMAnalysisModule: React.FC<{
  dashboard: StructureDashboard;
  onRefresh: () => Promise<void>;
}> = ({ dashboard, onRefresh }) => {
  const fem = dashboard.fem_model;
  const [eGpa, setEGpa] = useState<number>(fem?.youngs_modulus_gpa ?? 32.0);
  const [eFactor, setEFactor] = useState<number>(fem?.calibrated_e_factor ?? 0.96);
  const [mode1Fem, setMode1Fem] = useState<number>(fem?.mode1_fem_hz ?? 5.95);
  const [mode1Meas, setMode1Meas] = useState<number>(fem?.mode1_measured_hz ?? 5.79);
  const [members, setMembers] = useState<FEMMember[]>(fem?.members ?? []);
  const [saving, setSaving] = useState(false);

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

  const colorForDeg = (degPct: number = 0) => {
    if (degPct <= -12) return '#f43f5e';
    if (degPct <= -6) return '#f59e0b';
    return '#06b6d4';
  };

  const sweepData = useMemo(
    () => runFEMConvergenceSweep(eGpa, mode1Fem, mode1Meas, members),
    [eGpa, mode1Fem, mode1Meas, members]
  );

  const twoDof = useMemo(() => {
    const k1 = 120 * Math.max(eFactor, 0.2);
    const k2 = 95 * Math.max(eFactor, 0.2);
    return solve2DofFrameStiffness(k1, k2, 18, 24);
  }, [eFactor]);

  return (
    <div className="space-y-5">
      <SimulatedBanner text="Simulated FEM Data — No external ANSYS, ABAQUS, or OpenSees solver is linked; elastic frame responses are simulated approximations." />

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
            label="Mean Nodal Disp Error"
            value={fem.mean_disp_error_pct.toFixed(2)}
            unit="%"
            subtext={`MAC Score: ${fem.mac_score !== undefined ? fem.mac_score.toFixed(4) : '—'} | 2-DOF u₂=${twoDof.u2}`}
            accent="slate"
          />
          <MetricTile
            label="Max Stiffness Degradation"
            value={fem.worst_stiffness_degradation_pct.toFixed(1)}
            unit="% ΔEI"
            subtext="Simulated Member Proxy"
            accent={fem.worst_stiffness_degradation_pct <= -12 ? 'rose' : 'amber'}
          />
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Interactive Structural Model Visualization */}
        <SectionCard
          title="Structural FEM Wireframe & Stiffness Map"
          subtitle="Color-coded member stiffness proxy (Cyan: Nominal | Amber: -6% to -12% | Rose: < -12%)"
          badge="Simulated Model"
        >
          <div className="flex flex-col items-center rounded-lg border border-slate-800 bg-[#060d1a] p-4">
            <svg viewBox="0 0 320 240" className="h-60 w-full max-w-xs">
              {/* Grid */}
              <line x1="20" y1="215" x2="300" y2="215" stroke="#334155" strokeWidth="3" />
              {/* Left & Right Columns */}
              <line
                x1="70"
                y1="215"
                x2="70"
                y2="45"
                stroke={colorForDeg(fem?.members[0]?.stiffness_degradation_pct)}
                strokeWidth="6"
                strokeLinecap="round"
              />
              <line
                x1="250"
                y1="215"
                x2="250"
                y2="45"
                stroke={colorForDeg(fem?.members[1]?.stiffness_degradation_pct)}
                strokeWidth="6"
                strokeLinecap="round"
              />
              {/* Floor Beams & Roof Slab */}
              <line
                x1="70"
                y1="155"
                x2="250"
                y2="155"
                stroke={colorForDeg(fem?.members[2]?.stiffness_degradation_pct)}
                strokeWidth="5"
              />
              <line
                x1="70"
                y1="100"
                x2="250"
                y2="100"
                stroke={colorForDeg(fem?.members[3]?.stiffness_degradation_pct)}
                strokeWidth="5"
              />
              {/* Deflected Roof Curve (exaggerated) */}
              <path
                d="M 70 45 Q 160 62 250 45"
                fill="none"
                stroke={colorForDeg(fem?.members[fem.members.length - 1]?.stiffness_degradation_pct)}
                strokeWidth="5"
              />
              <path d="M 70 45 L 250 45" stroke="#475569" strokeDasharray="4 4" strokeWidth="1.5" />
              {/* Sensor Nodes */}
              {[
                [70, 215],
                [250, 215],
                [70, 155],
                [250, 155],
                [160, 53],
              ].map(([cx, cy], i) => (
                <circle key={i} cx={cx} cy={cy} r="5" fill="#22d3ee" stroke="#060d1a" strokeWidth="2" />
              ))}
              <text x="160" y="34" textAnchor="middle" fill="#22d3ee" fontSize="10" fontFamily="monospace">
                Sensor Node (δ_max)
              </text>
              <text x="160" y="232" textAnchor="middle" fill="#94a3b8" fontSize="10" fontFamily="monospace">
                Fixed Foundation Support
              </text>
            </svg>
          </div>
        </SectionCard>

        {/* Response Comparison Chart */}
        <SectionCard
          title="FEM vs. Measured Structural Response"
          subtitle="Calibrated FEM nodal displacements against measured sensor values"
          className="lg:col-span-2"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={fem?.members ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="id" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} unit=" mm" />
                <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="calibrated_fem_disp_mm" name="Calibrated FEM Disp (mm)" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                <Bar dataKey="measured_disp_mm" name="Sensor Measured Disp (mm)" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </div>

      {/* Model Calibration Workflow */}
      <SectionCard
        title="FEM Calibration & Stiffness Degradation Workflow"
        subtitle="Adjust Young's modulus scaling α and member EI ratios to align FEM predictions with measured telemetry"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4 text-xs">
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
            {saving ? 'Calibrating FEM...' : 'Apply FEM Calibration & Assess Stiffness'}
          </button>
        </div>
      </SectionCard>

      {/* Convergence Sweep Chart */}
      <SectionCard
        title="FEM Calibration Convergence Sweep (α ∈ [0.76, 1.08])"
        subtitle="Modal frequency error, displacement error, and combined residual across Young's modulus scaling factor α"
        badge="Numerical Check"
      >
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={sweepData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="alpha" stroke="#94a3b8" fontSize={11} />
              <YAxis stroke="#94a3b8" fontSize={11} unit="%" />
              <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line type="monotone" dataKey="freqErrorPct" name="Mode 1 Freq Error (%)" stroke="#22d3ee" strokeWidth={2} />
              <Line type="monotone" dataKey="dispErrorPct" name="Mean Disp Error (%)" stroke="#10b981" strokeWidth={2} />
              <Line type="monotone" dataKey="combinedResidual" name="Combined Residual (%)" stroke="#f59e0b" strokeWidth={2} strokeDasharray="4 4" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </SectionCard>
    </div>
  );
};
