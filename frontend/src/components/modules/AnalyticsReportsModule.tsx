import React, { useState } from 'react';
import { FileDown } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { BackendMode } from '../../services/apiClient';
import { exportDashboardPdf } from '../../services/pdfExport';
import type { StructureDashboard } from '../../types/shm';
import { SectionCard, SimulatedBanner } from '../ui';

export const AnalyticsReportsModule: React.FC<{
  dashboard: StructureDashboard;
  backendMode: BackendMode;
}> = ({ dashboard, backendMode }) => {
  const { construction_stages, baseline, deviations, ai_runs } = dashboard;
  const [exporting, setExporting] = useState(false);

  const handleDownloadPdf = async () => {
    setExporting(true);
    try {
      await exportDashboardPdf(dashboard, backendMode);
    } finally {
      setExporting(false);
    }
  };

  const aiComparison = ai_runs.map((r, i) => ({
    label: `${r.model_type} #${i + 1}`,
    MAE: r.mae,
    RMSE: r.rmse,
  }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SimulatedBanner />
        <button
          onClick={handleDownloadPdf}
          disabled={exporting}
          className="flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2.5 text-xs font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 hover:bg-cyan-400 disabled:opacity-50"
        >
          <FileDown className="h-4 w-4" />
          {exporting ? 'Generating PDF...' : 'Download Engineering PDF Report'}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <SectionCard
          title="Stage-Wise & Baseline Transfer Comparison"
          subtitle="Construction stage displacements vs. initialized operational baseline"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={[
                  ...construction_stages.map((s) => ({
                    phase: s.stage_name.replace(' Construction', '').replace(' Stage', ''),
                    disp: s.displacement_mm,
                    strainScaled: Number((s.strain_ue / 50).toFixed(2)),
                  })),
                  ...(baseline
                    ? [
                        {
                          phase: 'Op. Baseline',
                          disp: baseline.op_disp_mm,
                          strainScaled: Number((baseline.op_strain_ue / 50).toFixed(2)),
                        },
                      ]
                    : []),
                ]}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="phase" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="disp" name="Displacement (mm)" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                <Bar dataKey="strainScaled" name="Strain / 50 (με)" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard
          title="AI Prediction Performance (LSTM vs. GRU)"
          subtitle="Computed MAE, RMSE & R² across recorded model runs"
        >
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={aiComparison}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="label" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} unit=" mm" />
                <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="MAE" name="MAE (mm)" fill="#22d3ee" radius={[4, 4, 0, 0]} />
                <Bar dataKey="RMSE" name="RMSE (mm)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {ai_runs.length > 0 && (
            <div className="mt-3 overflow-x-auto rounded border border-slate-800">
              <table className="w-full text-left font-mono text-[11px]">
                <thead className="bg-[#060d1a] text-slate-400">
                  <tr>
                    <th className="px-2.5 py-1.5">Model</th>
                    <th className="px-2.5 py-1.5">MAE</th>
                    <th className="px-2.5 py-1.5">RMSE</th>
                    <th className="px-2.5 py-1.5">R²</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-slate-200">
                  {ai_runs.slice(0, 4).map((r, i) => (
                    <tr key={`${r.model_type}-${i}`}>
                      <td className="px-2.5 py-1.5 text-cyan-300">{r.model_type}</td>
                      <td className="px-2.5 py-1.5">{r.mae.toFixed(4)}</td>
                      <td className="px-2.5 py-1.5">{r.rmse.toFixed(4)}</td>
                      <td className="px-2.5 py-1.5">{r.r2_score !== undefined ? r.r2_score.toFixed(4) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      </div>

      <SectionCard
        title="Longitudinal Structural Deformation Trend"
        subtitle="Operational displacement vs. thermal & stiffness progression"
      >
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={deviations.map((d) => ({
                date: d.timestamp_utc.slice(0, 10),
                disp: d.displacement_mm,
                baseline: d.baseline_disp_mm,
              }))}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} />
              <YAxis stroke="#94a3b8" fontSize={11} unit=" mm" domain={['auto', 'auto']} />
              <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Area type="monotone" dataKey="disp" name="Measured Disp (mm)" stroke="#06b6d4" fill="#06b6d4" fillOpacity={0.2} />
              <Area type="monotone" dataKey="baseline" name="Baseline (mm)" stroke="#94a3b8" fill="none" strokeDasharray="4 4" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </SectionCard>
    </div>
  );
};
