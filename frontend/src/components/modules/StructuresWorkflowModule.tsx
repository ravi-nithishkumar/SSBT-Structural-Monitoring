import React, { useState } from 'react';
import { Building2, Construction, Plus, RefreshCw } from 'lucide-react';
import { shmApi } from '../../services/apiClient';
import type { Structure, StructureDashboard } from '../../types/shm';
import { SectionCard } from '../ui';

export const StructuresWorkflowModule: React.FC<{
  structures: Structure[];
  dashboard: StructureDashboard;
  onSelectStructure: (id: string) => void;
  onRefresh: () => Promise<void>;
}> = ({ structures, dashboard, onSelectStructure, onRefresh }) => {
  const [workflowType, setWorkflowType] = useState<'new' | 'existing'>('new');
  const [newId, setNewId] = useState('STR-NEW-003');
  const [newName, setNewName] = useState('Research Building C');
  const [typology, setTypology] = useState('Reinforced Concrete Frame');
  const [location, setLocation] = useState('Simulated Testbed Zone C');

  // Existing Structure initialization fields
  const [psi, setPsi] = useState(0.88);
  const [femDisp, setFemDisp] = useState(6.5);
  const [femStrain, setFemStrain] = useState(280);
  const [femFreq, setFemFreq] = useState(4.8);
  const [opDisp, setOpDisp] = useState(6.9);
  const [opStrain, setOpStrain] = useState(298);
  const [opFreq, setOpFreq] = useState(4.62);
  const [creating, setCreating] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setMsg(null);
    try {
      const created = await shmApi.createStructure({
        id: newId,
        name: newName,
        structure_type: workflowType,
        typology,
        location,
        inspection_condition_factor: psi,
        fem_reference_displacement_mm: femDisp,
        fem_reference_strain_ue: femStrain,
        fem_reference_frequency_hz: femFreq,
        initial_op_disp_mm: opDisp,
        initial_op_strain_ue: opStrain,
        initial_op_freq_hz: opFreq,
      });
      await onRefresh();
      onSelectStructure(created.id);
      setMsg(`Created ${created.name} (${created.structure_type === 'new' ? 'Workflow A' : 'Workflow B'}).`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed to create structure');
    } finally {
      setCreating(false);
    }
  };

  const handleReinitExisting = async () => {
    await shmApi.initializeExistingBaseline(dashboard.structure.id, {
      inspection_condition_factor: psi,
      fem_reference_displacement_mm: femDisp,
      fem_reference_strain_ue: femStrain,
      fem_reference_frequency_hz: femFreq,
      initial_op_window_disp_mm: opDisp,
      initial_op_window_strain_ue: opStrain,
      initial_op_window_freq_hz: opFreq,
    });
    await onRefresh();
    setMsg('Re-initialized Existing Structure baseline using Inspection + FEM + Operational window.');
  };

  return (
    <div className="space-y-5">
      {/* Dual Workflow Architecture Cards */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <SectionCard
          title="Workflow A: New Structures"
          subtitle="Initialize baseline from construction-stage telemetry via SSBT"
          badge="Construction-to-Service"
        >
          <ol className="space-y-2 text-xs text-slate-300">
            <li className="rounded bg-[#060d1a] p-2.5">
              <span className="font-mono text-cyan-400">1.</span> Record Foundation, Column/Beam, Slab &amp; Completion
              stages.
            </li>
            <li className="rounded bg-[#060d1a] p-2.5">
              <span className="font-mono text-cyan-400">2.</span> Apply thermal normalization &amp; aggregate cumulative
              construction baseline B_const.
            </li>
            <li className="rounded bg-[#060d1a] p-2.5">
              <span className="font-mono text-cyan-400">3.</span> Execute proposed SSBT Transfer T(B_const) →
              Operational Baseline B_service,0.
            </li>
          </ol>
        </SectionCard>

        <SectionCard
          title="Workflow B: Existing Structures"
          subtitle="Initialize baseline without construction history using Inspection, FEM & Operational window"
          badge="Inspection + FEM"
        >
          <ol className="space-y-2 text-xs text-slate-300">
            <li className="rounded bg-[#060d1a] p-2.5">
              <span className="font-mono text-emerald-400">1.</span> Assign NDT/visual inspection condition factor ψ_insp
              ∈ (0, 1].
            </li>
            <li className="rounded bg-[#060d1a] p-2.5">
              <span className="font-mono text-emerald-400">2.</span> Input reference FEM displacement, strain, and
              fundamental frequency.
            </li>
            <li className="rounded bg-[#060d1a] p-2.5">
              <span className="font-mono text-emerald-400">3.</span> Blend FEM reference with initial operational window
              to initialize B_service,0.
            </li>
          </ol>
        </SectionCard>
      </div>

      {/* Registered Structures Switcher */}
      <SectionCard title="Structure Registry" subtitle="Select an active structure or create a new simulated testbed">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {structures.map((s) => (
            <button
              key={s.id}
              onClick={() => onSelectStructure(s.id)}
              className={`rounded-xl border p-4 text-left transition ${
                s.id === dashboard.structure.id
                  ? 'border-cyan-400 bg-cyan-500/10'
                  : 'border-slate-800 bg-[#060d1a] hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-cyan-400">{s.id}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    s.structure_type === 'new'
                      ? 'bg-cyan-500/15 text-cyan-300'
                      : 'bg-emerald-500/15 text-emerald-300'
                  }`}
                >
                  {s.structure_type === 'new' ? 'Workflow A: New' : 'Workflow B: Existing'}
                </span>
              </div>
              <div className="mt-1.5 text-sm font-semibold text-white">{s.name}</div>
              <div className="mt-1 text-xs text-slate-400">{s.typology}</div>
            </button>
          ))}
        </div>
      </SectionCard>

      {/* Register Structure Form */}
      <SectionCard
        title="Register New or Existing Structure (Simulated)"
        subtitle="Provision a new structure under Workflow A or Workflow B"
      >
        <form onSubmit={handleCreate} className="space-y-4 text-xs">
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => {
                setWorkflowType('new');
                setNewId(`STR-NEW-00${structures.length + 1}`);
              }}
              className={`flex items-center gap-2 rounded-lg border px-4 py-2 font-semibold ${
                workflowType === 'new'
                  ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300'
                  : 'border-slate-700 bg-[#060d1a] text-slate-400'
              }`}
            >
              <Construction className="h-4 w-4" /> Workflow A: New Structure
            </button>
            <button
              type="button"
              onClick={() => {
                setWorkflowType('existing');
                setNewId(`STR-EXT-00${structures.length + 1}`);
              }}
              className={`flex items-center gap-2 rounded-lg border px-4 py-2 font-semibold ${
                workflowType === 'existing'
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                  : 'border-slate-700 bg-[#060d1a] text-slate-400'
              }`}
            >
              <Building2 className="h-4 w-4" /> Workflow B: Existing Structure
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <div>
              <label className="mb-1 block text-slate-400">Structure ID</label>
              <input
                required
                value={newId}
                onChange={(e) => setNewId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-400">Structure Name</label>
              <input
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-400">Structural Typology</label>
              <input
                required
                value={typology}
                onChange={(e) => setTypology(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-400">Location / Zone</label>
              <input
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-3 py-2 text-white"
              />
            </div>
          </div>

          {workflowType === 'existing' && (
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-[#060d1a] p-4 md:grid-cols-4">
              <div>
                <label className="mb-1 block text-slate-400">Inspection Factor ψ</label>
                <input
                  type="number"
                  step="0.01"
                  min={0.3}
                  max={1}
                  value={psi}
                  onChange={(e) => setPsi(Number(e.target.value))}
                  className="w-full rounded border border-slate-700 bg-[#0a1628] px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">FEM Disp (mm)</label>
                <input
                  type="number"
                  step="0.1"
                  value={femDisp}
                  onChange={(e) => setFemDisp(Number(e.target.value))}
                  className="w-full rounded border border-slate-700 bg-[#0a1628] px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">FEM Strain (με)</label>
                <input
                  type="number"
                  step="1"
                  value={femStrain}
                  onChange={(e) => setFemStrain(Number(e.target.value))}
                  className="w-full rounded border border-slate-700 bg-[#0a1628] px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">FEM Freq (Hz)</label>
                <input
                  type="number"
                  step="0.05"
                  value={femFreq}
                  onChange={(e) => setFemFreq(Number(e.target.value))}
                  className="w-full rounded border border-slate-700 bg-[#0a1628] px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">Initial Op Disp (mm)</label>
                <input
                  type="number"
                  step="0.1"
                  value={opDisp}
                  onChange={(e) => setOpDisp(Number(e.target.value))}
                  className="w-full rounded border border-slate-700 bg-[#0a1628] px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">Initial Op Strain (με)</label>
                <input
                  type="number"
                  step="1"
                  value={opStrain}
                  onChange={(e) => setOpStrain(Number(e.target.value))}
                  className="w-full rounded border border-slate-700 bg-[#0a1628] px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">Initial Op Freq (Hz)</label>
                <input
                  type="number"
                  step="0.05"
                  value={opFreq}
                  onChange={(e) => setOpFreq(Number(e.target.value))}
                  className="w-full rounded border border-slate-700 bg-[#0a1628] px-2.5 py-1.5 font-mono text-white"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={creating}
              className="flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {creating ? 'Creating...' : 'Create Structure'}
            </button>
            {dashboard.structure.structure_type === 'existing' && (
              <button
                type="button"
                onClick={handleReinitExisting}
                className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 font-semibold text-emerald-300 hover:bg-emerald-500/20"
              >
                <RefreshCw className="h-4 w-4" />
                Re-initialize Active Existing Structure Baseline
              </button>
            )}
          </div>
          {msg && <p className="text-xs text-cyan-300">{msg}</p>}
        </form>
      </SectionCard>
    </div>
  );
};
