import React, { useState } from 'react';
import { Check, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { shmApi } from '../../services/apiClient';
import type { StructureDashboard } from '../../types/shm';
import { MetricTile, SectionCard } from '../ui';

export const SelfLearningModule: React.FC<{
  dashboard: StructureDashboard;
  onRefresh: () => Promise<void>;
}> = ({ dashboard, onRefresh }) => {
  const { self_learning_queue, sensor_readings, ai_runs } = dashboard;
  const [notes, setNotes] = useState('Verified sensor continuity & thermal bounds');
  const [busy, setBusy] = useState(false);
  const [retrainSummary, setRetrainSummary] = useState<string | null>(null);

  const validatedCount = sensor_readings.filter((r) => Boolean(r.validated)).length;
  const rejectedCount = sensor_readings.filter((r) => r.quarantine_status === 'rejected').length;

  const handleDecision = async (id: number, decision: 'approve' | 'reject') => {
    setBusy(true);
    try {
      await shmApi.reviewQuarantine(dashboard.structure.id, [id], decision, notes);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleControlledRetrain = async () => {
    setBusy(true);
    setRetrainSummary(null);
    try {
      const beforeMae = ai_runs[0]?.mae;
      const updated = await shmApi.trainAIModel(dashboard.structure.id, {
        model_type: ai_runs[0]?.model_type ?? 'LSTM',
        seq_length: 4,
        hidden_units: 16,
        epochs: 25,
      });
      await onRefresh();
      setRetrainSummary(
        beforeMae !== undefined
          ? `Model updated on ${validatedCount} validated readings. MAE before: ${beforeMae.toFixed(
              4
            )} mm → after: ${updated.mae.toFixed(4)} mm.`
          : `Model trained on ${validatedCount} validated readings. MAE: ${updated.mae.toFixed(4)} mm.`
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4 text-xs text-emerald-100">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
        <div>
          <strong className="text-emerald-300">Strict Non-Automatic Retraining Safeguard:</strong> Incoming sensor
          packets are never fed directly into model training. Every packet passes through error calculation,
          statistical deviation detection (z-score &amp; thermal bounds), and{' '}
          <strong>explicit engineer verification</strong> before updating the LSTM/GRU weights.
        </div>
      </div>

      {/* 6-Stage Proposed Self-Learning Pipeline */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        {[
          '1. Acquire Sensor Data',
          '2. Compare Pred vs Actual',
          '3. Calculate Error',
          '4. Detect Deviations',
          '5. Validation Gate',
          '6. Update & Evaluate',
        ].map((stage, i) => (
          <div
            key={stage}
            className={`rounded-xl border p-3 text-xs ${
              i === 4
                ? 'border-amber-500/40 bg-amber-950/20 text-amber-200'
                : 'border-slate-800 bg-[#0a1628] text-slate-200'
            }`}
          >
            <div className="font-mono text-[10px] text-cyan-400">STAGE 0{i + 1}</div>
            <div className="mt-1 font-semibold">{stage.replace(/^\d+\.\s/, '')}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <MetricTile label="Validated Training Pool" value={validatedCount} subtext="Approved for retraining" accent="emerald" />
        <MetricTile
          label="Quarantined (Unverified)"
          value={self_learning_queue.length}
          subtext="Blocked from AI training"
          accent={self_learning_queue.length > 0 ? 'amber' : 'slate'}
        />
        <MetricTile label="Rejected Packets" value={rejectedCount} subtext="Excluded anomalies/faults" accent="rose" />
      </div>

      <SectionCard
        title="Quarantine Validation Gate (Unverified Sensor Buffer)"
        subtitle="Inspect predicted vs. actual deviations before approving packets for model update"
        rightSlot={
          <button
            onClick={handleControlledRetrain}
            disabled={busy || validatedCount < 6}
            className="flex items-center gap-2 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Update Model on Validated Data
          </button>
        }
      >
        {retrainSummary && (
          <div className="mb-4 rounded-lg border border-cyan-500/30 bg-cyan-950/30 p-3 text-xs text-cyan-200">
            {retrainSummary}
          </div>
        )}

        <div className="mb-3">
          <label className="mb-1 block text-xs text-slate-400">Verification Audit Note</label>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full max-w-md rounded-lg border border-slate-700 bg-[#060d1a] px-3 py-1.5 text-xs text-white"
          />
        </div>

        {self_learning_queue.length === 0 ? (
          <div className="rounded-lg border border-slate-800 bg-[#060d1a] p-6 text-center text-xs text-slate-400">
            No unverified packets in quarantine. Inject a simulated ESP32 packet in Module 4 to test the validation gate.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left font-mono text-xs">
              <thead className="bg-[#060d1a] text-slate-400">
                <tr>
                  <th className="px-3 py-2">Timestamp</th>
                  <th className="px-3 py-2">Actual (mm)</th>
                  <th className="px-3 py-2">Expected (mm)</th>
                  <th className="px-3 py-2">Error (mm)</th>
                  <th className="px-3 py-2">Z-Score</th>
                  <th className="px-3 py-2">Assessment</th>
                  <th className="px-3 py-2 text-right">Gate Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-200">
                {self_learning_queue.map((q) => (
                  <tr key={q.id}>
                    <td className="px-3 py-2">{q.timestamp_utc.slice(0, 16).replace('T', ' ')}</td>
                    <td className="px-3 py-2 text-cyan-300">{q.displacement_mm.toFixed(2)}</td>
                    <td className="px-3 py-2">{q.predicted_expected_mm.toFixed(2)}</td>
                    <td className="px-3 py-2">{q.prediction_error_mm.toFixed(3)}</td>
                    <td className="px-3 py-2">{q.z_score}</td>
                    <td className="px-3 py-2 font-sans text-[11px]">
                      <span className={q.significant_deviation ? 'text-amber-300' : 'text-emerald-300'}>
                        {q.recommendation}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          onClick={() => handleDecision(q.id, 'approve')}
                          disabled={busy}
                          className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/30"
                        >
                          <Check className="h-3 w-3" /> Approve
                        </button>
                        <button
                          onClick={() => handleDecision(q.id, 'reject')}
                          disabled={busy}
                          className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/30"
                        >
                          <X className="h-3 w-3" /> Reject
                        </button>
                      </div>
                    </td>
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
