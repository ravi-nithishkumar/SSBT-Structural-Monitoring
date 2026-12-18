import React, { useMemo, useState } from 'react';
import { Box, Sliders } from 'lucide-react';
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
          subtitle="Orbit, zoom, animate Mode 1 vibration, and inspect sensor nodes & member stiffness"
          badge="3D Twin"
        >
          <DigitalTwin3D
            structure={dashboard.structure}
            members={fem?.members ?? members}
            latestReading={latestReading}
          />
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
