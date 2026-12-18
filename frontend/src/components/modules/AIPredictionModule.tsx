import React, { useState } from 'react';
import { BrainCircuit, GitCompare, Play } from 'lucide-react';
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
import type { ModelType, StructureDashboard } from '../../types/shm';
import { MetricTile, SectionCard, SimulatedBanner } from '../ui';

export const AIPredictionModule: React.FC<{
  dashboard: StructureDashboard;
  onRefresh: () => Promise<void>;
}> = ({ dashboard, onRefresh }) => {
  const [modelType, setModelType] = useState<ModelType>('LSTM');
  const [seqLength, setSeqLength] = useState<number>(4);
  const [hiddenUnits, setHiddenUnits] = useState<number>(12);
  const [epochs, setEpochs] = useState<number>(30);
  const [training, setTraining] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeRun =
    dashboard.ai_runs.find((r) => r.model_type === modelType) || dashboard.ai_runs[0] || null;
  const lstmRun = dashboard.ai_runs.find((r) => r.model_type === 'LSTM');
  const gruRun = dashboard.ai_runs.find((r) => r.model_type === 'GRU');

  const handleTrain = async (target: ModelType | 'BOTH') => {
    setTraining(true);
    setErrorMsg(null);
    try {
      if (target === 'BOTH') {
        await shmApi.trainAIModel(dashboard.structure.id, {
          model_type: 'LSTM',
          seq_length: seqLength,
          hidden_units: hiddenUnits,
          epochs,
        });
        await shmApi.trainAIModel(dashboard.structure.id, {
          model_type: 'GRU',
          seq_length: seqLength,
          hidden_units: hiddenUnits,
          epochs,
        });
      } else {
        await shmApi.trainAIModel(dashboard.structure.id, {
          model_type: target,
          seq_length: seqLength,
          hidden_units: hiddenUnits,
          epochs,
        });
      }
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to train recurrent model');
    } finally {
      setTraining(false);
    }
  };

  const splitStep = activeRun?.predictions.find((p) => p.split === 'test')?.step;

  // Merge LSTM and GRU predictions for simultaneous Actual vs. LSTM vs. GRU visualization
  const dualChartData = (activeRun?.predictions ?? []).map((pt, idx) => ({
    step: pt.step,
    actual_mm: pt.actual_mm,
    lstm_mm: lstmRun?.predictions[idx]?.predicted_mm,
    gru_mm: gruRun?.predictions[idx]?.predicted_mm,
    lstm_abs_err: lstmRun?.predictions[idx]?.abs_error_mm,
    gru_abs_err: gruRun?.predictions[idx]?.abs_error_mm,
  }));

  return (
    <div className="space-y-5">
      <SimulatedBanner text="Real BPTT-trained LSTM & GRU networks (or TensorFlow/Keras when FastAPI is attached) evaluated on a chronological 70% Train / 30% Holdout Test split. Metrics are computed directly from actual residuals — never fabricated." />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricTile
          label="Active Model & Engine"
          value={activeRun ? activeRun.model_type : modelType}
          subtext={activeRun ? `Engine: ${activeRun.engine_mode}` : 'Ready to train'}
          accent="cyan"
          icon={<BrainCircuit className="h-4 w-4" />}
        />
        <MetricTile
          label="Holdout Test MAE / RMSE"
          value={activeRun ? `${(activeRun.test_mae ?? activeRun.mae).toFixed(4)}` : '—'}
          unit="mm"
          subtext={`Test RMSE: ${(activeRun?.test_rmse ?? activeRun?.rmse ?? 0).toFixed(4)} mm | Overall MAE: ${
            activeRun?.mae.toFixed(4) ?? '—'
          }`}
          accent="emerald"
        />
        <MetricTile
          label="Goodness of Fit (R² / MAPE)"
          value={activeRun?.r2_score !== undefined ? activeRun.r2_score.toFixed(3) : '—'}
          subtext={`MAPE: ${activeRun?.mape_pct ?? '—'}% | Train MAE: ${activeRun?.train_mae?.toFixed(4) ?? '—'} mm`}
          accent="amber"
        />
        <MetricTile
          label="Next-Step Forecast"
          value={activeRun?.next_step_forecast_mm !== undefined ? activeRun.next_step_forecast_mm.toFixed(3) : '—'}
          unit="mm"
          subtext={`Window L=${seqLength} | H=${hiddenUnits} | Epochs=${epochs}`}
          accent="slate"
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Controls */}
        <SectionCard
          title="LSTM / GRU Training Controls"
          subtitle="Backpropagation Through Time (BPTT) & TensorFlow/Keras interface"
        >
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              {(['LSTM', 'GRU'] as ModelType[]).map((m) => (
                <button
                  key={m}
                  onClick={() => setModelType(m)}
                  className={`rounded-lg border py-2 font-mono font-semibold transition ${
                    modelType === m
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300'
                      : 'border-slate-700 bg-[#060d1a] text-slate-400 hover:text-white'
                  }`}
                >
                  {m} Cell
                </button>
              ))}
            </div>
            <div>
              <label className="mb-1 block text-slate-400">Sequence Window Length</label>
              <input
                type="number"
                min={2}
                max={8}
                value={seqLength}
                onChange={(e) => setSeqLength(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-3 py-1.5 font-mono text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-400">Hidden State Units (H)</label>
              <input
                type="number"
                min={4}
                max={32}
                value={hiddenUnits}
                onChange={(e) => setHiddenUnits(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-3 py-1.5 font-mono text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-400">Training Epochs</label>
              <input
                type="number"
                min={5}
                max={100}
                value={epochs}
                onChange={(e) => setEpochs(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-3 py-1.5 font-mono text-white"
              />
            </div>
            <div className="grid grid-cols-1 gap-2">
              <button
                onClick={() => handleTrain(modelType)}
                disabled={training}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                {training ? 'Training...' : `Train ${modelType}`}
              </button>
              <button
                onClick={() => handleTrain('BOTH')}
                disabled={training}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-4 py-2 font-semibold text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50"
              >
                <GitCompare className="h-4 w-4" />
                Train &amp; Compare LSTM vs. GRU
              </button>
            </div>
            {errorMsg && <p className="rounded bg-rose-950/50 p-2 text-rose-300">{errorMsg}</p>}
          </div>

          {/* LSTM vs GRU comparison table */}
          <div className="mt-4 overflow-x-auto rounded-lg border border-slate-800 bg-[#060d1a] p-3 text-xs">
            <div className="mb-2 font-semibold text-slate-300">LSTM vs. GRU Real Evaluation Comparison</div>
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="text-slate-400">
                <tr>
                  <th className="py-1">Model</th>
                  <th className="py-1">MAE</th>
                  <th className="py-1">RMSE</th>
                  <th className="py-1">R²</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-200">
                <tr>
                  <td className="py-1.5 text-cyan-300">LSTM</td>
                  <td>{lstmRun ? lstmRun.mae.toFixed(4) : '—'}</td>
                  <td>{lstmRun ? lstmRun.rmse.toFixed(4) : '—'}</td>
                  <td>{lstmRun?.r2_score !== undefined ? lstmRun.r2_score.toFixed(3) : '—'}</td>
                </tr>
                <tr>
                  <td className="py-1.5 text-emerald-300">GRU</td>
                  <td>{gruRun ? gruRun.mae.toFixed(4) : '—'}</td>
                  <td>{gruRun ? gruRun.rmse.toFixed(4) : '—'}</td>
                  <td>{gruRun?.r2_score !== undefined ? gruRun.r2_score.toFixed(3) : '—'}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </SectionCard>

        {/* Actual vs Predicted Graph (Dual LSTM & GRU Overlay) */}
        <SectionCard
          title="Actual vs. Predicted Deformation (LSTM vs. GRU)"
          subtitle="Chronological 70% Train / 30% Holdout Test overlay comparing LSTM and GRU trajectories"
          badge="Dual Overlay"
          className="lg:col-span-2"
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={dualChartData}>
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
                <Line type="monotone" dataKey="actual_mm" name="Actual Disp (mm)" stroke="#22d3ee" strokeWidth={2.5} />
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
                    stroke="#10b981"
                    strokeWidth={2}
                    strokeDasharray="3 3"
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Training Loss Convergence */}
        <SectionCard
          title="BPTT Training Loss Convergence"
          subtitle="Epoch-by-epoch MSE training loss reduction (proves active gradient optimization)"
        >
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={activeRun?.loss_history ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="epoch" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
                <Line type="monotone" dataKey="loss" name="MSE Loss" stroke="#10b981" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        {/* Prediction Error Chart */}
        <SectionCard
          title="LSTM vs. GRU Absolute Prediction Error"
          subtitle="Step-by-step |y_t - ŷ_t| comparison across train and holdout windows"
        >
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dualChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="step" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} unit=" mm" />
                <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {lstmRun && <Bar dataKey="lstm_abs_err" name="LSTM |Error| (mm)" fill="#f59e0b" radius={[4, 4, 0, 0]} />}
                {gruRun && <Bar dataKey="gru_abs_err" name="GRU |Error| (mm)" fill="#10b981" radius={[4, 4, 0, 0]} />}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </div>
    </div>
  );
};
