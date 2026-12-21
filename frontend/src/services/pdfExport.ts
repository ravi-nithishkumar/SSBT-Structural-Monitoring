import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { StructureDashboard } from '../types/shm';
import type { BackendMode } from './apiClient';
import { computeSSBTTransferLocal } from './ssbtMath';

export async function exportDashboardPdf(
  dashboard: StructureDashboard,
  backendMode: BackendMode
): Promise<void> {
  const { structure, baseline, construction_stages, health_summary, ai_runs, fem_model, sensor_readings } = dashboard;

  if (backendMode === 'fastapi_sqlite') {
    try {
      const apiBase = ((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE_URL || '').replace(/\/$/, '');
      const res = await fetch(`${apiBase}/api/structures/${structure.id}/reports/pdf`);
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

  const doc = new jsPDF();
  const lastY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  // Header Banner
  doc.setFillColor(10, 22, 40);
  doc.rect(0, 0, 210, 24, 'F');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text('SSBT SMART STRUCTURAL HEALTH MONITORING REPORT', 14, 11);
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Structure: ${structure.name} (${structure.id})  |  Generated: ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC`,
    14,
    18
  );

  // Disclaimer Box
  doc.setFillColor(254, 242, 242);
  doc.setDrawColor(239, 68, 68);
  doc.rect(14, 29, 182, 12, 'FD');
  doc.setFontSize(7.5);
  doc.setTextColor(153, 27, 27);
  doc.text(
    'SIMULATED PROTOTYPE DISCLAIMER: All datasets, FEM proxies, baseline transfers, and BPTT model evaluations in this static prototype are simulated. This report does NOT claim field validation or diagnose real-world structural safety.',
    16,
    34,
    { maxWidth: 178 }
  );

  // 1. Profile & Health Summary
  autoTable(doc, {
    startY: 46,
    head: [['1. Structure Profile & Health Indicator', 'Value']],
    body: [
      ['Structure ID / Name', `${structure.id} — ${structure.name}`],
      ['Workflow Type', structure.structure_type === 'new' ? 'Workflow A: New Structure (SSBT)' : 'Workflow B: Existing Structure'],
      ['Typology & Location', `${structure.typology} (${structure.location})`],
      ['Data Provenance', structure.is_simulated ? 'SIMULATED Dataset' : 'Field Sensor Stream'],
      ['Operational Sensor Readings', `${sensor_readings.length} total (${sensor_readings.filter((r) => Boolean(r.validated)).length} validated)`],
      ['Simulated Condition Indicator', health_summary.condition],
      ['Latest Displacement Deviation', `${health_summary.latest_disp_deviation_pct}%`],
      ['Latest Stiffness Proxy Change', `${health_summary.latest_stiffness_change_pct}%`],
    ],
    headStyles: { fillColor: [10, 22, 40], fontSize: 8.5 },
    bodyStyles: { fontSize: 8 },
  });

  // 2. Baseline Transfer Comparison
  if (baseline) {
    const bodyRows: string[][] = [
      ['Workflow Mode', baseline.workflow_mode],
      ['Construction-Derived Disp (mm)', baseline.const_disp_mm !== null ? `${baseline.const_disp_mm}` : 'N/A (Existing)'],
      ['Operational Initial Disp (mm)', `${baseline.op_disp_mm}`],
      ['Operational Initial Strain (ue)', `${baseline.op_strain_ue}`],
      ['Operational Initial Freq (Hz)', `${baseline.op_freq_hz}`],
      ['Transfer Confidence C_SSBT', `${(baseline.transfer_confidence * 100).toFixed(1)}%`],
    ];

    if (structure.structure_type === 'new' && construction_stages.length > 0) {
      const evalRes = computeSSBTTransferLocal(
        construction_stages,
        structure.thermal_ref_c,
        structure.thermal_beta_disp,
        structure.thermal_beta_strain,
        {
          gamma_disp: baseline.params?.gamma_disp ?? 1.05,
          gamma_strain: baseline.params?.gamma_strain ?? 1.04,
          delta_disp_commissioning_mm: baseline.params?.delta_disp_commissioning_mm ?? 0.35,
          delta_strain_commissioning_ue: baseline.params?.delta_strain_commissioning_ue ?? 18,
          eta_boundary: baseline.params?.eta_boundary ?? 0.98,
          fem_penalty_alpha: baseline.params?.fem_penalty_alpha ?? 1.5,
        },
        sensor_readings
      );
      const b = evalRes.validation_benchmark;
      if (b) {
        bodyRows.push(
          ['Commissioning Window Mean (mm)', `${b.commissioning_window_mean_mm}`],
          ['SSBT Init Error', `${b.ssbt_init_error_mm} mm (${b.ssbt_init_error_pct}%)`],
          ['OMA-Only Init Error (1st Sample)', `${b.oma_init_error_mm} mm (${b.oma_init_error_pct}%)`],
          ['Nominal FEM Only Init Error', `${b.fem_init_error_mm} mm (${b.fem_init_error_pct}%)`],
          ['Thermal Residual Reduction', `${b.thermal_variance_reduction_pct}%`]
        );
      }
    }

    autoTable(doc, {
      startY: lastY() + 6,
      head: [['2. Baseline Transfer & Ablation Benchmark', 'Value']],
      body: bodyRows,
      headStyles: { fillColor: [14, 116, 144], fontSize: 8.5 },
      bodyStyles: { fontSize: 8 },
    });
  }

  // 3. Construction Stages Table
  if (construction_stages.length > 0) {
    autoTable(doc, {
      startY: lastY() + 6,
      head: [['Order', 'Stage', 'Disp (mm)', 'FEM Disp', 'Maturity %', 'Strain (ue)', 'Freq (Hz)', 'Temp (C)']],
      body: construction_stages.map((s) => [
        String(s.stage_order),
        s.stage_name,
        s.displacement_mm.toFixed(2),
        s.fem_displacement_mm.toFixed(2),
        `${s.concrete_maturity_pct ?? 100}%`,
        s.strain_ue.toFixed(1),
        s.vibration_hz.toFixed(2),
        s.temperature_c.toFixed(1),
      ]),
      headStyles: { fillColor: [10, 22, 40], fontSize: 8 },
      bodyStyles: { fontSize: 7.5 },
    });
  }

  // 4. FEM Calibration & Stiffness Degradation
  if (fem_model) {
    autoTable(doc, {
      startY: lastY() + 6,
      head: [['4. FEM Calibration Member', 'Cal. EI/EI0', 'Stiffness dK (%)', 'Cal. FEM (mm)', 'Measured (mm)', 'Error (%)']],
      body: fem_model.members.map((m) => [
        `${m.id} (${m.label})`,
        m.calibrated_ei.toFixed(2),
        m.stiffness_degradation_pct !== undefined ? `${m.stiffness_degradation_pct}%` : '—',
        m.calibrated_fem_disp_mm !== undefined ? m.calibrated_fem_disp_mm.toFixed(3) : '—',
        m.measured_disp_mm.toFixed(3),
        m.displacement_error_pct !== undefined ? `${m.displacement_error_pct}%` : '—',
      ]),
      headStyles: { fillColor: [15, 118, 110], fontSize: 8 },
      bodyStyles: { fontSize: 7.5 },
    });
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `FEM Summary: E_eff=${fem_model.effective_modulus_gpa} GPa (alpha=${fem_model.calibrated_e_factor}), Mode 1 Err=${fem_model.modal_frequency_error_pct}%, Mean Disp Err=${fem_model.mean_disp_error_pct}%, MAC=${fem_model.mac_score ?? 'N/A'}`,
      14,
      lastY() + 4.5
    );
  }

  // 5. AI Model Evaluation Table
  if (ai_runs.length > 0) {
    autoTable(doc, {
      startY: lastY() + 8,
      head: [['5. Model', 'Engine', 'Seq/H/Ep', 'Train MAE', 'Test MAE', 'MAE (mm)', 'RMSE (mm)', 'R2']],
      body: ai_runs.slice(0, 6).map((r) => [
        r.model_type,
        r.engine_mode,
        `${r.seq_length}/${r.hidden_units}/${r.epochs}`,
        r.train_mae !== undefined ? r.train_mae.toFixed(4) : '—',
        r.test_mae !== undefined ? r.test_mae.toFixed(4) : '—',
        r.mae.toFixed(4),
        r.rmse.toFixed(4),
        r.r2_score !== undefined ? r.r2_score.toFixed(4) : '—',
      ]),
      headStyles: { fillColor: [14, 116, 144], fontSize: 8 },
      bodyStyles: { fontSize: 7.5 },
    });
  }

  // 6. Research Limitations & Conclusions
  autoTable(doc, {
    startY: lastY() + 6,
    head: [['6. Research Validation Limitations & Conclusions']],
    body: [
      ['Limitations: Simulated telemetry only; linear thermal model within [5 C, 45 C]; decoupled elastic frame FEM proxy; compact chronological sequence windows for interactive BPTT evaluation.'],
      ['Conclusions: Prototype demonstrates SSBT thermal-normalized baseline transfer, maturity & FEM-consistency weighting, numerical ablation vs. OMA-only & nominal FEM, MAC-calibrated stiffness tracking, real BPTT LSTM/GRU evaluation, and strict human-gated self-learning.'],
    ],
    headStyles: { fillColor: [51, 65, 85], fontSize: 8.5 },
    bodyStyles: { fontSize: 7.5 },
  });

  // Page numbers footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `SSBT Smart SHM Research Prototype  |  Simulated Data  |  Page ${p} of ${totalPages}`,
      14,
      290
    );
  }

  doc.save(`SSBT_SHM_Report_${structure.id}.pdf`);
}
