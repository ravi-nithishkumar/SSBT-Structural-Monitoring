import React, { useState } from 'react';
import { FileDown, Table } from 'lucide-react';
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

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | boolean>>) {
  const escape = (v: string | number | boolean) => `"${String(v).replace(/"/g, '""')}"`;
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const AnalyticsReportsModule: React.FC<{
  dashboard: StructureDashboard;
  backendMode: BackendMode;
}> = ({ dashboard, backendMode }) => {
  const { structure, construction_stages, baseline, deviations, sensor_readings, ai_runs } = dashboard;
  const [exporting, setExporting] = useState(false);

  const handleDownloadPdf = async () => {
    setExporting(true);
    try {
      await exportDashboardPdf(dashboard, backendMode);
    } finally {
      setExporting(false);
    }
  };

  const handleExportTelemetryCsv = () => {
    downloadCsv(
      `SSBT_Telemetry_${structure.id}.csv`,
      [
        'Timestamp UTC',
        'Device ID',
        'Displacement (mm)',
        'Strain (ue)',
        'Vibration (Hz)',
        'Temperature (C)',
        'Disp Deviation (%)',
        'Stiffness Change (%)',
        'Quarantine Status',
      ],
      sensor_readings.map((r, i) => {
        const dev = deviations[i];
        return [
          r.timestamp_utc,
          r.device_id,
          r.displacement_mm,
          r.strain_ue,
          r.vibration_hz,
          r.temperature_c,
          dev?.disp_deviation_pct ?? 0,
          dev?.stiffness_change_pct ?? 0,
          r.quarantine_status,
        ];
      })
    );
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
        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleExportTelemetryCsv}
            className="flex items-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-4 py-2.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20"
          >
            <Table className="h-4 w-4" />
            Export Telemetry CSV
          </button>
          <button
            onClick={handleDownloadPdf}
            disabled={exporting}
            className="flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2.5 text-xs font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 hover:bg-cyan-400 disabled:opacity-50"
          >
            <FileDown className="h-4 w-4" />
            {exporting ? 'Generating PDF...' : 'Download Engineering PDF Report'}
          </button>
        </div>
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
        subtitle="Operational displacement vs. initialized baseline"
      >
        <div className="h-60 w-full">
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

      {/* Historical Monitoring Data Table */}
      <SectionCard
        title="Historical Monitoring Telemetry Log"
        subtitle="Full chronological dataset exported by CSV / PDF"
      >
        <div className="max-h-72 overflow-auto rounded-lg border border-slate-800">
          <table className="w-full text-left font-mono text-xs">
            <thead className="sticky top-0 bg-[#060d1a] text-slate-400">
              <tr>
                <th className="px-3 py-2">Timestamp</th>
                <th className="px-3 py-2">Device</th>
                <th className="px-3 py-2">Disp (mm)</th>
                <th className="px-3 py-2">Strain (με)</th>
                <th className="px-3 py-2">Freq (Hz)</th>
                <th className="px-3 py-2">Temp (°C)</th>
                <th className="px-3 py-2">Disp Dev %</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-slate-200">
              {sensor_readings.map((r, i) => (
                <tr key={r.id}>
                  <td className="px-3 py-2">{r.timestamp_utc.slice(0, 16).replace('T', ' ')}</td>
                  <td className="px-3 py-2">{r.device_id}</td>
                  <td className="px-3 py-2 text-cyan-300">{r.displacement_mm.toFixed(2)}</td>
                  <td className="px-3 py-2">{r.strain_ue.toFixed(1)}</td>
                  <td className="px-3 py-2">{r.vibration_hz.toFixed(2)}</td>
                  <td className="px-3 py-2">{r.temperature_c.toFixed(1)}</td>
                  <td className="px-3 py-2">{deviations[i]?.disp_deviation_pct ?? 0}%</td>
                  <td className="px-3 py-2">{r.quarantine_status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
};
