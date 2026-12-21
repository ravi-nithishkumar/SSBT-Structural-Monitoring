import jsPDFModule from 'jspdf';
import autoTableModule from 'jspdf-autotable';
import type { StructureDashboard } from '../types/shm';
import { type BackendMode, getAuthHeaders } from './apiClient.ts';
import { computeSSBTTransferLocal } from './ssbtMath.ts';

type JsPDFType = jsPDFModule;
const JsPDFCtor: typeof jsPDFModule =
  (jsPDFModule as unknown as { jsPDF?: typeof jsPDFModule; default?: typeof jsPDFModule }).jsPDF ??
  (jsPDFModule as unknown as { default?: typeof jsPDFModule }).default ??
  jsPDFModule;

type AutoTableFn = (doc: JsPDFType, options: Record<string, unknown>) => void;
const autoTable: AutoTableFn =
  (autoTableModule as unknown as { default?: AutoTableFn }).default ?? (autoTableModule as unknown as AutoTableFn);

export function buildDashboardPdfDoc(dashboard: StructureDashboard): JsPDFType {
  const { structure, baseline, construction_stages, health_summary, ai_runs } = dashboard;
  const doc = new JsPDFCtor();
  doc.setFontSize(14);
  doc.setTextColor(10, 22, 40);
  doc.text('SMART STRUCTURE – SELF-LEARNING DEFORMATION PREDICTION (SSBT)', 14, 18);

  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Structure: ${structure.name} (${structure.id}) | Generated: ${new Date().toISOString()}`,
    14,
    25
  );

  doc.setFillColor(254, 242, 242);
  doc.rect(14, 29, 182, 12, 'F');
  doc.setFontSize(8);
  doc.setTextColor(153, 27, 27);
  doc.text(
    'PROTOTYPE DISCLAIMER: All datasets, FEM proxies, and baseline transfers are simulated. This report does NOT diagnose real-world safety.',
    16,
    36,
    { maxWidth: 178 }
  );

  autoTable(doc, {
    startY: 46,
    head: [['Profile / Health Metric', 'Value']],
    body: [
      ['Structure ID / Name', `${structure.id} — ${structure.name}`],
      ['Workflow Type', structure.structure_type === 'new' ? 'Workflow A: New Structure' : 'Workflow B: Existing Structure'],
      ['Typology & Location', `${structure.typology} (${structure.location})`],
      ['Simulated Condition', health_summary.condition],
      ['Latest Displacement Deviation', `${health_summary.latest_disp_deviation_pct}%`],
      ['Latest Stiffness Proxy Change', `${health_summary.latest_stiffness_change_pct}%`],
    ],
    headStyles: { fillColor: [10, 22, 40] },
  });

  if (baseline) {
    autoTable(doc, {
      startY: (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8,
      head: [['Baseline Parameter', 'Value']],
      body: [
        ['Workflow Mode', baseline.workflow_mode],
        ['Construction-Derived Disp (mm)', baseline.const_disp_mm !== null ? `${baseline.const_disp_mm}` : 'N/A (Existing)'],
        ['Operational Initial Disp (mm)', `${baseline.op_disp_mm}`],
        ['Operational Initial Strain (ue)', `${baseline.op_strain_ue}`],
        ['Operational Initial Freq (Hz)', `${baseline.op_freq_hz}`],
        ['Transfer Confidence Index', `${baseline.transfer_confidence}`],
      ],
      headStyles: { fillColor: [14, 116, 144] },
    });
  }

  if (structure.structure_type === 'new' && construction_stages.length > 0 && baseline) {
    const ssbtEval = computeSSBTTransferLocal(
      construction_stages,
      structure.thermal_ref_c,
      structure.thermal_beta_disp,
      structure.thermal_beta_strain,
      {
        gamma_disp: baseline.params?.gamma_disp ?? 1.05,
        gamma_strain: baseline.params?.gamma_strain ?? 1.04,
        delta_disp_commissioning_mm: baseline.params?.delta_disp_commissioning_mm ?? 0.35,
        delta_strain_commissioning_ue: baseline.params?.delta_strain_commissioning_ue ?? 18.0,
        eta_boundary: baseline.params?.eta_boundary ?? 0.98,
        fem_penalty_alpha: baseline.params?.fem_penalty_alpha ?? 1.5,
      },
      dashboard.sensor_readings
    );
    const bm = ssbtEval.validation_benchmark;
    if (bm) {
      autoTable(doc, {
        startY: (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8,
        head: [['SSBT Numerical Validation (Simulated Only)', 'SSBT Err %', 'OMA-Only Err %', 'Nominal FEM Err %']],
        body: [
          [
            `Commissioning Window (CI95: [${bm.confidence_interval_95_mm[0]}, ${bm.confidence_interval_95_mm[1]}] mm)`,
            `${bm.ssbt_init_error_pct}%`,
            `${bm.oma_init_error_pct}%`,
            `${bm.fem_init_error_pct}%`,
          ],
          ...bm.numerical_scenarios.map((s) => [
            `${s.scenario_id}: ${s.scenario_name}`,
            `${s.ssbt_error_pct}%`,
            `${s.oma_error_pct}%`,
            `${s.fem_error_pct}%`,
          ]),
        ],
        headStyles: { fillColor: [10, 22, 40] },
      });
    }
  }

  if (construction_stages.length > 0) {
    autoTable(doc, {
      startY: (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8,
      head: [['Order', 'Stage', 'Disp (mm)', 'Strain (ue)', 'Freq (Hz)', 'Temp (C)']],
      body: construction_stages.map((s) => [
        String(s.stage_order),
        s.stage_name,
        s.displacement_mm.toFixed(2),
        s.strain_ue.toFixed(1),
        s.vibration_hz.toFixed(2),
        s.temperature_c.toFixed(1),
      ]),
      headStyles: { fillColor: [10, 22, 40] },
    });
  }

  if (ai_runs.length > 0) {
    autoTable(doc, {
      startY: (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8,
      head: [['Model', 'Engine', 'Seq Len', 'Epochs', 'MAE (mm)', 'RMSE (mm)', 'R2']],
      body: ai_runs.slice(0, 6).map((r) => [
        r.model_type,
        r.engine_mode,
        String(r.seq_length),
        String(r.epochs),
        r.mae.toFixed(4),
        r.rmse.toFixed(4),
        r.r2_score !== undefined ? r.r2_score.toFixed(3) : 'N/A',
      ]),
      headStyles: { fillColor: [14, 116, 144] },
    });
  }

  if (dashboard.fem_model) {
    const f = dashboard.fem_model;
    autoTable(doc, {
      startY: (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8,
      head: [['FEM Calibration Summary', 'Value']],
      body: [
        ['Effective Modulus E_eff', `${f.effective_modulus_gpa} GPa (alpha=${f.calibrated_e_factor})`],
        ['Calibrated Mode 1 vs Measured', `${f.calibrated_mode1_hz} Hz vs ${f.mode1_measured_hz} Hz`],
        ['Modal Assurance Criterion (MAC)', f.mac_score !== undefined ? `${f.mac_score}` : 'N/A'],
        ['Mean Nodal Displacement Error', `${f.mean_disp_error_pct}%`],
      ],
      headStyles: { fillColor: [10, 22, 40] },
    });
  }

  return doc;
}

export async function exportDashboardPdf(
  dashboard: StructureDashboard,
  backendMode: BackendMode
): Promise<void> {
  const { structure } = dashboard;

  if (backendMode === 'fastapi_sqlite') {
    try {
      const apiBase = (
        typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_API_BASE_URL ?? '' : ''
      ).replace(/\/$/, '');
      const authHeaders = await getAuthHeaders();
      const res = await fetch(`${apiBase}/api/structures/${structure.id}/reports/pdf`, {
        headers: authHeaders,
      });
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `SSBT_SHM_Report_${structure.id}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
        return;
      }
    } catch {
      // Fallback to client-side jsPDF
    }
  }

  const doc = buildDashboardPdfDoc(dashboard);
  doc.save(`SSBT_SHM_Report_${structure.id}.pdf`);
}
