import React, { useState } from 'react';
import { BrainCircuit, Play } from 'lucide-react';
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
import type { ModelType, StructureDashboard } from '../../types/shm';
import { MetricTile, SectionCard, SimulatedBanner } from '../ui';

export const AIPredictionModule: React.FC<{
  dashboard: StructureDashboard;
  onRefresh: () => Promise<void>;
}> = ({ dashboard, onRefresh }) => {
  const [modelType, setModelType] = useState<ModelType>('LSTM');
  const [seqLength, setSeqLength] = useState<number>(4);
  const [hiddenUnits, setHiddenUnits] = useState<number>(16);
  const [epochs, setEpochs] = useState<number>(25);
  const [training, setTraining] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeRun =
    dashboard.ai_runs.find((r) => r.model_type === modelType) || dashboard.ai_runs[0] || null;
  const lstmRun = dashboard.ai_runs.find((r) => r.model_type === 'LSTM');
  const gruRun = dashboard.ai_runs.find((r) => r.model_type === 'GRU');

  const handleTrain = async () => {
    setTraining(true);
    setErrorMsg(null);
    try {
      await shmApi.trainAIModel(dashboard.structure.id, {
        model_type: modelType,
        seq_length: seqLength,
        hidden_units: hiddenUnits,
        epochs,
      });
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to run AI model');
    } finally {
      setTraining(false);
    }
  };

  return (
    <div className="space-y-5">
      <SimulatedBanner text="AI models train exclusively on validated simulated readings. MAE and RMSE are computed directly from sequence predictions (never fabricated)." />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricTile
          label="Active Model"
          value={activeRun ? activeRun.model_type : modelType}
          subtext={activeRun ? `Engine: ${activeRun.engine_mode}` : 'Ready to train'}
          accent="cyan"
          icon={<BrainCircuit className="h-4 w-4" />}
        />
        <MetricTile
          label="Mean Absolute Error (MAE)"
          value={activeRun ? activeRun.mae.toFixed(4) : '—'}
          unit="mm"
          subtext="Computed on validated sequence"
          accent="emerald"
        />
        <MetricTile
          label="Root Mean Sq Error (RMSE)"
          value={activeRun ? activeRun.rmse.toFixed(4) : '—'}
          unit="mm"
          subtext="Penalizes peak residual deviations"
          accent="amber"
        />
        <MetricTile
          label="Next-Step Forecast"
          value={activeRun?.next_step_forecast_mm !== undefined ? activeRun.next_step_forecast_mm.toFixed(3) : '—'}
          unit="mm"
          subtext={`Window L=${seqLength} | Samples=${activeRun?.sample_count ?? 0}`}
          accent="slate"
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Controls */}
        <SectionCard
          title="LSTM / GRU Model Configuration"
          subtitle="TensorFlow/Keras sequence interface (with transparent fallback when offline)"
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
                  {m} Network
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
              <label className="mb-1 block text-slate-400">Recurrent Hidden Units</label>
              <input
                type="number"
                min={4}
                max={64}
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
            <button
              onClick={handleTrain}
              disabled={training}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2.5 font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              {training ? `Training ${modelType}...` : `Train & Evaluate ${modelType}`}
            </button>
            {errorMsg && <p className="rounded bg-rose-950/50 p-2 text-rose-300">{errorMsg}</p>}
          </div>

          {/* LSTM vs GRU comparison mini-table */}
          <div className="mt-4 rounded-lg border border-slate-800 bg-[#060d1a] p-3 text-xs">
            <div className="mb-2 font-semibold text-slate-300">LSTM vs. GRU Benchmark (Latest Runs)</div>
            <div className="grid grid-cols-3 gap-2 font-mono text-[11px] text-slate-400">
              <span>Model</span>
              <span>MAE (mm)</span>
              <span>RMSE (mm)</span>
              <span className="text-cyan-300">LSTM</span>
              <span>{lstmRun ? lstmRun.mae.toFixed(4) : '—'}</span>
              <span>{lstmRun ? lstmRun.rmse.toFixed(4) : '—'}</span>
              <span className="text-emerald-300">GRU</span>
              <span>{gruRun ? gruRun.mae.toFixed(4) : '—'}</span>
              <span>{gruRun ? gruRun.rmse.toFixed(4) : '—'}</span>
            </div>
          </div>
        </SectionCard>

        {/* Actual vs Predicted Graph */}
        <SectionCard
          title="Actual vs. Predicted Structural Deformation"
          subtitle="Sliding-window deformation forecast compared with validated measurements"
          badge={activeRun?.model_type ?? modelType}
          className="lg:col-span-2"
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={activeRun?.predictions ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="step" stroke="#94a3b8" fontSize={11} label={{ value: 'Window Step', position: 'insideBottom', offset: -2, fill: '#94a3b8', fontSize: 10 }} />
                <YAxis stroke="#94a3b8" fontSize={11} unit=" mm" domain={['auto', 'auto']} />
                <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="actual_mm" name="Actual Disp (mm)" stroke="#22d3ee" strokeWidth={2.5} />
                <Line type="monotone" dataKey="predicted_mm" name="Predicted Disp (mm)" stroke="#f59e0b" strokeWidth={2} strokeDasharray="5 5" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>
      </div>

      {/* Prediction Error Chart */}
      <SectionCard
        title="Prediction Error & Historical Trend Analysis"
        subtitle="Pointwise residual e_t = y_t - ŷ_t across the evaluation window"
      >
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={activeRun?.predictions ?? []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="step" stroke="#94a3b8" fontSize={11} />
              <YAxis stroke="#94a3b8" fontSize={11} unit=" mm" />
              <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="error_mm" name="Residual Error (mm)" fill="#06b6d4" radius={[4, 4, 0, 0]} />
              <Bar dataKey="abs_error_mm" name="Absolute Error |e_t| (mm)" fill="#f43f5e" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </SectionCard>
    </div>
  );
};
