import React, { useState } from 'react';
import { CheckCircle2, HardHat, PlusCircle } from 'lucide-react';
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
import type { ConstructionStage, StructureDashboard } from '../../types/shm';
import { SectionCard, SimulatedBanner } from '../ui';

const STAGE_TEMPLATES: Array<{
  order: number;
  key: ConstructionStage['stage_key'];
  name: string;
}> = [
  { order: 1, key: 'foundation', name: 'Foundation Stage' },
  { order: 2, key: 'column_beam', name: 'Column & Beam Construction' },
  { order: 3, key: 'slab', name: 'Slab Construction' },
  { order: 4, key: 'completion', name: 'Structural Completion' },
];

export const ConstructionStageModule: React.FC<{
  dashboard: StructureDashboard;
  onRefresh: () => Promise<void>;
}> = ({ dashboard, onRefresh }) => {
  const { structure, construction_stages } = dashboard;
  const [stageOrder, setStageOrder] = useState<number>(1);
  const [disp, setDisp] = useState<number>(0.85);
  const [strain, setStrain] = useState<number>(38.4);
  const [freq, setFreq] = useState<number>(14.2);
  const [temp, setTemp] = useState<number>(21.5);
  const [femDisp, setFemDisp] = useState<number>(0.8);
  const [femFreq, setFemFreq] = useState<number>(14.5);
  const [maturity, setMaturity] = useState<number>(85);
  const [weight, setWeight] = useState<number>(0.25);
  const [notes, setNotes] = useState<string>('Simulated stage acquisition record');
  const [saving, setSaving] = useState(false);

  const handleTemplateSelect = (order: number) => {
    setStageOrder(order);
    const existing = construction_stages.find((s) => s.stage_order === order);
    if (existing) {
      setDisp(existing.displacement_mm);
      setStrain(existing.strain_ue);
      setFreq(existing.vibration_hz);
      setTemp(existing.temperature_c);
      setFemDisp(existing.fem_displacement_mm);
      setFemFreq(existing.fem_frequency_hz);
      setMaturity(existing.concrete_maturity_pct);
      setWeight(existing.confidence_weight);
      setNotes(existing.notes);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const tpl = STAGE_TEMPLATES.find((t) => t.order === stageOrder) || STAGE_TEMPLATES[0];
      await shmApi.saveConstructionStage(structure.id, {
        stage_order: tpl.order,
        stage_key: tpl.key,
        stage_name: tpl.name,
        recorded_date: new Date().toISOString().slice(0, 10),
        displacement_mm: disp,
        strain_ue: strain,
        vibration_hz: freq,
        temperature_c: temp,
        fem_displacement_mm: femDisp,
        fem_frequency_hz: femFreq,
        concrete_maturity_pct: maturity,
        confidence_weight: weight,
        notes,
      });
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  if (structure.structure_type === 'existing') {
    return (
      <SectionCard
        title="Construction Stage Monitoring"
        subtitle="Construction-stage data acquisition applies to Newly Constructed Structures (Workflow A)"
        badge="Workflow B Active"
      >
        <div className="rounded-lg border border-slate-800 bg-[#060d1a] p-6 text-sm text-slate-300">
          The active structure <strong className="text-cyan-300">{structure.name}</strong> is configured as an{' '}
          <strong>Existing Structure (Workflow B)</strong>. Construction-stage history is unavailable; baseline
          initialization uses historical inspection, FEM reference, and operational monitoring data in Module 3 and
          Module 9.
        </div>
      </SectionCard>
    );
  }

  return (
    <div className="space-y-5">
      <SimulatedBanner />

      {/* 4 Stage Stepper Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {STAGE_TEMPLATES.map((tpl) => {
          const rec = construction_stages.find((s) => s.stage_order === tpl.order);
          return (
            <button
              key={tpl.order}
              onClick={() => handleTemplateSelect(tpl.order)}
              className={`rounded-xl border p-4 text-left transition ${
                stageOrder === tpl.order
                  ? 'border-cyan-500 bg-cyan-500/10'
                  : 'border-slate-800 bg-[#0a1628] hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-cyan-400">STAGE 0{tpl.order}</span>
                {rec ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <HardHat className="h-4 w-4 text-slate-500" />
                )}
              </div>
              <div className="mt-1.5 text-sm font-semibold text-white">{tpl.name}</div>
              {rec ? (
                <div className="mt-2 font-mono text-[11px] text-slate-400">
                  δ={rec.displacement_mm}mm | ε={rec.strain_ue}με | f₁={rec.vibration_hz}Hz
                </div>
              ) : (
                <div className="mt-2 text-[11px] text-slate-500">No data recorded yet</div>
              )}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Charts */}
        <div className="space-y-5 lg:col-span-2">
          <SectionCard
            title="Stage-Wise Displacement & Strain Evolution"
            subtitle="Measured construction response vs. simulated FEM expectation"
            badge="Simulated"
          >
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={construction_stages}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="stage_name" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="displacement_mm" name="Measured Disp (mm)" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="fem_displacement_mm" name="FEM Target Disp (mm)" fill="#334155" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>

          <SectionCard
            title="Natural Frequency Shift & Concrete Maturity"
            subtitle="Decrease in fundamental frequency as floor mass accumulates across stages"
          >
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={construction_stages}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="stage_name" stroke="#94a3b8" fontSize={11} />
                  <YAxis yAxisId="left" stroke="#22d3ee" fontSize={11} unit=" Hz" />
                  <YAxis yAxisId="right" orientation="right" stroke="#10b981" fontSize={11} unit="%" />
                  <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line yAxisId="left" type="monotone" dataKey="vibration_hz" name="Measured f₁ (Hz)" stroke="#22d3ee" strokeWidth={2} />
                  <Line yAxisId="left" type="monotone" dataKey="fem_frequency_hz" name="FEM f₁ (Hz)" stroke="#94a3b8" strokeDasharray="4 4" />
                  <Line yAxisId="right" type="monotone" dataKey="concrete_maturity_pct" name="Maturity (%)" stroke="#10b981" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </SectionCard>
        </div>

        {/* Data Collection Form */}
        <SectionCard title="Stage Data Input / Update" subtitle="Record or edit construction-stage telemetry">
          <form onSubmit={handleSubmit} className="space-y-3 text-xs">
            <div>
              <label className="mb-1 block text-slate-400">Construction Stage</label>
              <select
                value={stageOrder}
                onChange={(e) => handleTemplateSelect(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-3 py-2 text-white focus:border-cyan-500 focus:outline-none"
              >
                {STAGE_TEMPLATES.map((t) => (
                  <option key={t.order} value={t.order}>
                    Stage {t.order}: {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-slate-400">Disp. (mm)</label>
                <input
                  type="number"
                  step="0.01"
                  value={disp}
                  onChange={(e) => setDisp(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">Strain (με)</label>
                <input
                  type="number"
                  step="0.1"
                  value={strain}
                  onChange={(e) => setStrain(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">Vib Freq f₁ (Hz)</label>
                <input
                  type="number"
                  step="0.01"
                  value={freq}
                  onChange={(e) => setFreq(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">Temp (°C)</label>
                <input
                  type="number"
                  step="0.1"
                  value={temp}
                  onChange={(e) => setTemp(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">FEM Disp (mm)</label>
                <input
                  type="number"
                  step="0.01"
                  value={femDisp}
                  onChange={(e) => setFemDisp(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">FEM Freq (Hz)</label>
                <input
                  type="number"
                  step="0.01"
                  value={femFreq}
                  onChange={(e) => setFemFreq(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">Maturity (%)</label>
                <input
                  type="number"
                  step="1"
                  value={maturity}
                  onChange={(e) => setMaturity(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">Stage Weight w_s</label>
                <input
                  type="number"
                  step="0.05"
                  value={weight}
                  onChange={(e) => setWeight(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-1.5 font-mono text-white"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-slate-400">Engineering Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-1.5 text-white"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2.5 font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
            >
              <PlusCircle className="h-4 w-4" />
              {saving ? 'Saving Stage...' : 'Save Construction Stage Data'}
            </button>
          </form>
        </SectionCard>
      </div>
    </div>
  );
};
