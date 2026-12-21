import type {
  AIRunResult,
  BaselineRecord,
  ConstructionStage,
  DeviationPoint,
  FEMMember,
  FEMModelData,
  HealthAlert,
  HealthCondition,
  HealthSummary,
  HealthThresholds,
  ModelType,
  QuarantineReading,
  SSBTScenarioValidation,
  SSBTStageBreakdown,
  SSBTTransferParams,
  SSBTTransferResult,
  SSBTValidationBenchmark,
  SensorReading,
} from '../types/shm';
import { computeRegressionMetrics, trainRecurrentBPTT } from './recurrentEngine.ts';

export const HEALTH_DISCLAIMER =
  'SIMULATED PROTOTYPE INDICATOR ONLY: Condition labels reflect mathematical deviation thresholds on simulated datasets and must NOT be interpreted as a real-world structural safety diagnosis.';

export const DEFAULT_HEALTH_THRESHOLDS: HealthThresholds = {
  warning_disp_pct: 10.0,
  critical_disp_pct: 20.0,
  warning_stiff_pct: -10.0,
  critical_stiff_pct: -18.0,
};

export function normalizeThermal(
  displacementMm: number,
  strainUe: number,
  temperatureC: number,
  thermalRefC: number,
  betaDisp: number,
  betaStrain: number
): { dispNormMm: number; strainNormUe: number } {
  const dt = temperatureC - thermalRefC;
  return {
    dispNormMm: Number((displacementMm - betaDisp * dt).toFixed(4)),
    strainNormUe: Number((strainUe - betaStrain * dt).toFixed(4)),
  };
}

export function runSSBTNumericalValidation(
  stages: ConstructionStage[],
  thermalRefC: number,
  betaDisp: number,
  betaStrain: number,
  params: SSBTTransferParams,
  referenceTargetMm: number
): SSBTScenarioValidation[] {
  const ordered = [...stages].sort((a, b) => a.stage_order - b.stage_order);
  const finalStage = ordered[ordered.length - 1];
  const femNominalDisp = finalStage ? finalStage.fem_displacement_mm : referenceTargetMm;

  const evalScenario = (
    scenario_id: string,
    scenario_name: string,
    description: string,
    modStages: ConstructionStage[],
    omaSampleDispMm: number,
    targetDispMm: number
  ): SSBTScenarioValidation => {
    const ssbtOut = computeSSBTTransferCore(modStages, thermalRefC, betaDisp, betaStrain, params);
    const ssbtErr = Math.abs(ssbtOut.op_disp_mm - targetDispMm);
    const omaErr = Math.abs(omaSampleDispMm - targetDispMm);
    const femErr = Math.abs(femNominalDisp - targetDispMm);
    const denom = Math.max(targetDispMm, 1e-6);
    const ssbtPct = (ssbtErr / denom) * 100;
    const omaPct = (omaErr / denom) * 100;
    const femPct = (femErr / denom) * 100;

    return {
      scenario_id,
      scenario_name,
      description,
      ssbt_error_mm: Number(ssbtErr.toFixed(4)),
      oma_error_mm: Number(omaErr.toFixed(4)),
      fem_error_mm: Number(femErr.toFixed(4)),
      ssbt_error_pct: Number(ssbtPct.toFixed(2)),
      oma_error_pct: Number(omaPct.toFixed(2)),
      fem_error_pct: Number(femPct.toFixed(2)),
      ssbt_advantage_vs_oma_pct: Number((omaPct - ssbtPct).toFixed(2)),
    };
  };

  // Scenario 1: Nominal Commissioning (+0.08 mm noise, +3 C)
  const s1Stages = ordered.map((s) => ({
    ...s,
    displacement_mm: Number((s.displacement_mm + 0.04).toFixed(3)),
    temperature_c: s.temperature_c + 3,
  }));
  const scn1 = evalScenario(
    'SCN-01',
    'Nominal Commissioning',
    'Simulated mild +3°C thermal drift & ±0.04 mm sensor noise',
    s1Stages,
    referenceTargetMm - 0.14,
    referenceTargetMm
  );

  // Scenario 2: High Thermal Gradient (+15 C seasonal bias during first operational reading)
  const s2Stages = ordered.map((s) => ({
    ...s,
    displacement_mm: Number((s.displacement_mm + betaDisp * 15).toFixed(3)),
    temperature_c: s.temperature_c + 15,
  }));
  const scn2 = evalScenario(
    'SCN-02',
    'High Thermal Gradient (+15°C)',
    'Tests linear thermal compensation vs. uncompensated OMA-only snapshot',
    s2Stages,
    referenceTargetMm + betaDisp * 15,
    referenceTargetMm
  );

  // Scenario 3: Stage-2 Sensor Spike (+25% outlier on Stage 2)
  const s3Stages = ordered.map((s, idx) =>
    idx === Math.min(1, ordered.length - 1)
      ? { ...s, displacement_mm: Number((s.displacement_mm * 1.25).toFixed(3)) }
      : s
  );
  const scn3 = evalScenario(
    'SCN-03',
    'Stage-2 Outlier (+25% Spike)',
    'Tests exp(-α·|e_FEM|) consistency weighting against noisy stage sample',
    s3Stages,
    referenceTargetMm + 0.25,
    referenceTargetMm
  );

  // Scenario 4: Early-Age Creep Shift (+6% service load redistribution)
  const s4Target = Number((referenceTargetMm * 1.06).toFixed(3));
  const scn4 = evalScenario(
    'SCN-04',
    'Early-Age Creep Shift (+6%)',
    'Evaluates SSBT dead-load redistribution against post-commissioning drift',
    ordered,
    referenceTargetMm - 0.08,
    s4Target
  );

  return [scn1, scn2, scn3, scn4];
}

export function computeSSBTValidationBenchmark(
  stages: ConstructionStage[],
  readings: SensorReading[],
  ssbtCore: SSBTTransferResult,
  thermalRefC: number,
  betaDisp: number,
  betaStrain: number,
  params: SSBTTransferParams
): SSBTValidationBenchmark {
  const ssbtOpDispMm = ssbtCore.op_disp_mm;
  const ordered = [...stages].sort((a, b) => a.stage_order - b.stage_order);
  const finalStage = ordered[ordered.length - 1];
  const femNominalDisp = finalStage ? finalStage.fem_displacement_mm : ssbtOpDispMm;

  // Healthy commissioning window (first up to 4 validated operational samples)
  const validOps = readings.filter((r) => Boolean(r.validated));
  const commWindow = (validOps.length >= 3 ? validOps : readings).slice(0, 4);
  const commMean =
    commWindow.length > 0
      ? commWindow.reduce((acc, r) => acc + r.displacement_mm, 0) / commWindow.length
      : ssbtOpDispMm;
  const commMeanStrain =
    commWindow.length > 0
      ? commWindow.reduce((acc, r) => acc + r.strain_ue, 0) / commWindow.length
      : ssbtCore.op_strain_ue;
  const commMeanFreq =
    commWindow.length > 0
      ? commWindow.reduce((acc, r) => acc + r.vibration_hz, 0) / commWindow.length
      : ssbtCore.op_freq_hz;

  // Conventional OMA-Only Baseline uses only the very first operational reading (no construction prior, no thermal norm)
  const omaDisp = readings.length > 0 ? readings[0].displacement_mm : ssbtOpDispMm;

  const ssbtErr = Math.abs(ssbtOpDispMm - commMean);
  const omaErr = Math.abs(omaDisp - commMean);
  const femErr = Math.abs(femNominalDisp - commMean);
  const strainErrPct =
    (Math.abs(ssbtCore.op_strain_ue - commMeanStrain) / Math.max(commMeanStrain, 1e-6)) * 100;
  const freqErrPct =
    (Math.abs(ssbtCore.op_freq_hz - commMeanFreq) / Math.max(commMeanFreq, 1e-6)) * 100;

  // 95% confidence interval derived from stage FEM NRMSE uncertainty
  const sigmaTransfer = Math.max(0.08, ssbtOpDispMm * ssbtCore.nrmse_fem * 0.5);
  const ciLow = Number((ssbtOpDispMm - 1.96 * sigmaTransfer).toFixed(3));
  const ciHigh = Number((ssbtOpDispMm + 1.96 * sigmaTransfer).toFixed(3));

  // Thermal variance reduction across stages (raw vs thermally normalized relative to FEM trend)
  const rawRes = ordered.map((s) => Math.abs(s.displacement_mm - s.fem_displacement_mm));
  const normRes = ordered.map((s) => {
    const n = normalizeThermal(s.displacement_mm, s.strain_ue, s.temperature_c, thermalRefC, betaDisp, betaStrain);
    return Math.abs(n.dispNormMm - s.fem_displacement_mm);
  });
  const meanRawRes = rawRes.reduce((a, b) => a + b, 0) / Math.max(rawRes.length, 1);
  const meanNormRes = normRes.reduce((a, b) => a + b, 0) / Math.max(normRes.length, 1);
  const thermalReduction =
    meanRawRes > 1e-6 ? Math.max(-25, Math.min(100, ((meanRawRes - meanNormRes) / meanRawRes) * 100)) : 0;

  // Sensitivity sweep over eta_boundary in [0.88, 1.08]
  const sweepEtas = [0.88, 0.92, 0.95, 0.98, 1.0, 1.04, 1.08];
  const sensitivity_sweep = sweepEtas.map((eta) => {
    const res = computeSSBTTransferCore(stages, thermalRefC, betaDisp, betaStrain, {
      ...params,
      eta_boundary: eta,
    });
    return {
      eta_boundary: eta,
      op_disp_mm: res.op_disp_mm,
      transfer_confidence: res.transfer_confidence,
    };
  });

  const numerical_scenarios = runSSBTNumericalValidation(
    stages,
    thermalRefC,
    betaDisp,
    betaStrain,
    params,
    commMean
  );

  return {
    ssbt_baseline_disp_mm: Number(ssbtOpDispMm.toFixed(4)),
    oma_only_baseline_disp_mm: Number(omaDisp.toFixed(4)),
    fem_nominal_baseline_disp_mm: Number(femNominalDisp.toFixed(4)),
    commissioning_window_mean_mm: Number(commMean.toFixed(4)),
    ssbt_init_error_mm: Number(ssbtErr.toFixed(4)),
    oma_init_error_mm: Number(omaErr.toFixed(4)),
    fem_init_error_mm: Number(femErr.toFixed(4)),
    ssbt_init_error_pct: Number(((ssbtErr / Math.max(commMean, 1e-6)) * 100).toFixed(2)),
    oma_init_error_pct: Number(((omaErr / Math.max(commMean, 1e-6)) * 100).toFixed(2)),
    fem_init_error_pct: Number(((femErr / Math.max(commMean, 1e-6)) * 100).toFixed(2)),
    ssbt_strain_error_pct: Number(strainErrPct.toFixed(2)),
    ssbt_freq_error_pct: Number(freqErrPct.toFixed(2)),
    confidence_interval_95_mm: [ciLow, ciHigh],
    thermal_variance_reduction_pct: Number(thermalReduction.toFixed(2)),
    numerical_scenarios,
    sensitivity_sweep,
  };
}

function computeSSBTTransferCore(
  stages: ConstructionStage[],
  thermalRefC: number,
  betaDisp: number,
  betaStrain: number,
  params: SSBTTransferParams
): SSBTTransferResult {
  if (stages.length === 0) {
    throw new Error('At least one construction stage record is required for SSBT transfer.');
  }
  const ordered = [...stages].sort((a, b) => a.stage_order - b.stage_order);
  const alphaFem = params.fem_penalty_alpha ?? 1.5;
  const finalFemDisp = Math.max(ordered[ordered.length - 1].fem_displacement_mm, 1e-6);

  // Pre-normalize thermally, then compute maturity- and FEM-consistency-weighted prior coefficients
  const stagePre = ordered.map((s) => {
    const norm = normalizeThermal(
      s.displacement_mm,
      s.strain_ue,
      s.temperature_c,
      thermalRefC,
      betaDisp,
      betaStrain
    );
    const baseW = Math.max(Number(s.confidence_weight || 0.25), 0.01);
    const maturityFactor = 0.65 + 0.35 * (Math.min(100, Math.max(0, s.concrete_maturity_pct ?? 100)) / 100);
    const femD = Math.max(s.fem_displacement_mm, 1e-6);
    const relErr = Math.abs(norm.dispNormMm - femD) / femD;
    const effW = baseW * maturityFactor * Math.exp(-alphaFem * Math.min(relErr, 1.0));
    const projRatio = finalFemDisp / femD;
    return {
      s,
      norm,
      maturityFactor,
      femD,
      relErr: (norm.dispNormMm - femD) / femD,
      effW,
      projectedDisp: norm.dispNormMm * projRatio,
      projectedStrain: norm.strainNormUe * Math.sqrt(projRatio),
    };
  });

  const totalWeight = stagePre.reduce((a, p) => a + p.effW, 0) || ordered.length;

  let weightedDisp = 0;
  let weightedStrain = 0;
  const sqFemErrors: number[] = [];

  const stage_breakdown: SSBTStageBreakdown[] = stagePre.map((p) => {
    const w = p.effW / totalWeight;
    weightedDisp += w * p.projectedDisp;
    weightedStrain += w * p.norm.strainNormUe;
    sqFemErrors.push(p.relErr ** 2);

    return {
      stage_order: p.s.stage_order,
      stage_name: p.s.stage_name,
      raw_disp_mm: p.s.displacement_mm,
      thermal_norm_disp_mm: p.norm.dispNormMm,
      raw_strain_ue: p.s.strain_ue,
      thermal_norm_strain_ue: p.norm.strainNormUe,
      maturity_factor: Number(p.maturityFactor.toFixed(3)),
      fem_disp_error_pct: Number((Math.abs(p.relErr) * 100).toFixed(2)),
      weight_norm: Number(w.toFixed(4)),
      stiffness_ratio: Number(((p.s.vibration_hz / Math.max(p.s.fem_frequency_hz, 1e-6)) ** 2).toFixed(4)),
    };
  });

  // Preserve completion-stage strain magnitude scaled by prior consistency
  const finalNormStrain = stagePre[stagePre.length - 1].norm.strainNormUe;
  weightedStrain = 0.75 * finalNormStrain + 0.25 * weightedStrain;

  const finalStage = ordered[ordered.length - 1];
  const kComp = (finalStage.vibration_hz / Math.max(finalStage.fem_frequency_hz, 1e-6)) ** 2;
  const opDisp = params.gamma_disp * weightedDisp + params.delta_disp_commissioning_mm;
  const opStrain = params.gamma_strain * weightedStrain + params.delta_strain_commissioning_ue;
  const opStiffnessProxy = params.eta_boundary * kComp;
  const opFreqHz = finalStage.vibration_hz * Math.sqrt(Math.max(params.eta_boundary, 0.1));

  const nrmseFem = Math.min(Math.sqrt(sqFemErrors.reduce((a, b) => a + b, 0) / sqFemErrors.length), 0.8);
  const transferConfidence = Math.max(
    0,
    Math.min(1, Math.exp(-0.5 * Math.abs(1 - params.eta_boundary)) * (1 - nrmseFem))
  );

  return {
    workflow_mode: 'ssbt_new',
    is_prototype_algorithm: true,
    const_disp_mm: Number(weightedDisp.toFixed(4)),
    const_strain_ue: Number(weightedStrain.toFixed(4)),
    const_stiffness_proxy: Number(kComp.toFixed(4)),
    op_disp_mm: Number(opDisp.toFixed(4)),
    op_strain_ue: Number(opStrain.toFixed(4)),
    op_freq_hz: Number(opFreqHz.toFixed(4)),
    op_stiffness_proxy: Number(opStiffnessProxy.toFixed(4)),
    transfer_confidence: Number(transferConfidence.toFixed(4)),
    nrmse_fem: Number(nrmseFem.toFixed(4)),
    stage_breakdown,
  };
}

export function computeSSBTTransferLocal(
  stages: ConstructionStage[],
  thermalRefC: number,
  betaDisp: number,
  betaStrain: number,
  params: SSBTTransferParams,
  readings: SensorReading[] = []
): SSBTTransferResult {
  const core = computeSSBTTransferCore(stages, thermalRefC, betaDisp, betaStrain, params);
  const validation_benchmark = computeSSBTValidationBenchmark(
    stages,
    readings,
    core,
    thermalRefC,
    betaDisp,
    betaStrain,
    params
  );
  return {
    ...core,
    validation_benchmark,
  };
}

export function computeExistingBaselineLocal(params: {
  inspection_condition_factor: number;
  fem_reference_displacement_mm: number;
  fem_reference_strain_ue: number;
  fem_reference_frequency_hz: number;
  initial_op_window_disp_mm: number;
  initial_op_window_strain_ue: number;
  initial_op_window_freq_hz: number;
}) {
  const psi = params.inspection_condition_factor;
  const bDisp = psi * params.fem_reference_displacement_mm + (1 - psi) * params.initial_op_window_disp_mm;
  const bStrain = psi * params.fem_reference_strain_ue + (1 - psi) * params.initial_op_window_strain_ue;
  const bFreq = psi * params.fem_reference_frequency_hz + (1 - psi) * params.initial_op_window_freq_hz;
  const stiffnessProxy = (bFreq / Math.max(params.fem_reference_frequency_hz, 1e-6)) ** 2 * psi;
  const conf = Math.max(
    0,
    Math.min(
      1,
      0.7 +
        0.25 * psi -
        0.5 * Math.abs(params.initial_op_window_disp_mm - params.fem_reference_displacement_mm) /
          Math.max(params.fem_reference_displacement_mm, 1e-6)
    )
  );
  return {
    workflow_mode: 'existing_inspection' as const,
    const_disp_mm: null,
    const_strain_ue: null,
    const_stiffness_proxy: null,
    op_disp_mm: Number(bDisp.toFixed(4)),
    op_strain_ue: Number(bStrain.toFixed(4)),
    op_freq_hz: Number(bFreq.toFixed(4)),
    op_stiffness_proxy: Number(stiffnessProxy.toFixed(4)),
    transfer_confidence: Number(conf.toFixed(4)),
  };
}

export function computeDeviationsLocal(
  baseline: BaselineRecord | null,
  readings: SensorReading[]
): DeviationPoint[] {
  if (!baseline) return [];
  const bDisp = Math.max(baseline.op_disp_mm, 1e-6);
  const bStrain = Math.max(baseline.op_strain_ue, 1e-6);
  const bFreq = Math.max(baseline.op_freq_hz, 1e-6);

  return readings.map((r) => ({
    id: r.id,
    timestamp_utc: r.timestamp_utc,
    displacement_mm: r.displacement_mm,
    baseline_disp_mm: Number(bDisp.toFixed(3)),
    disp_deviation_pct: Number((((r.displacement_mm - bDisp) / bDisp) * 100).toFixed(2)),
    strain_deviation_pct: Number((((r.strain_ue - bStrain) / bStrain) * 100).toFixed(2)),
    stiffness_change_pct: Number(((((r.vibration_hz / bFreq) ** 2) - 1) * 100).toFixed(2)),
    vibration_hz: r.vibration_hz,
    temperature_c: r.temperature_c,
    validated: Boolean(r.validated),
  }));
}

export function classifyHealthStatusLocal(
  dispDeviationPct: number,
  stiffnessChangePct: number,
  thresholds: HealthThresholds = DEFAULT_HEALTH_THRESHOLDS
): HealthCondition {
  const absDisp = Math.abs(dispDeviationPct);
  if (absDisp >= thresholds.critical_disp_pct || stiffnessChangePct <= thresholds.critical_stiff_pct) {
    return 'Critical';
  }
  if (absDisp >= thresholds.warning_disp_pct || stiffnessChangePct <= thresholds.warning_stiff_pct) {
    return 'Warning';
  }
  return 'Normal';
}

export function summarizeHealthLocal(
  deviations: DeviationPoint[],
  alerts: HealthAlert[],
  thresholds: HealthThresholds = DEFAULT_HEALTH_THRESHOLDS
): HealthSummary {
  const activeAlertsCount = alerts.filter((a) => !a.acknowledged).length;
  if (deviations.length === 0) {
    return {
      condition: 'Normal',
      latest_disp_deviation_pct: 0,
      latest_strain_deviation_pct: 0,
      latest_stiffness_change_pct: 0,
      active_alerts_count: activeAlertsCount,
      disclaimer: HEALTH_DISCLAIMER,
    };
  }
  const latest = deviations[deviations.length - 1];
  return {
    condition: classifyHealthStatusLocal(latest.disp_deviation_pct, latest.stiffness_change_pct, thresholds),
    latest_disp_deviation_pct: latest.disp_deviation_pct,
    latest_strain_deviation_pct: latest.strain_deviation_pct,
    latest_stiffness_change_pct: latest.stiffness_change_pct,
    active_alerts_count: activeAlertsCount,
    disclaimer: HEALTH_DISCLAIMER,
  };
}

/** Compute Modal Assurance Criterion (MAC) in [0, 1] between two response vectors */
export function computeMACScore(vecA: number[], vecB: number[]): number {
  if (vecA.length === 0 || vecA.length !== vecB.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  const denom = normA * normB;
  if (denom <= 1e-12) return 0;
  return Number(Math.max(0, Math.min(1, (dot * dot) / denom)).toFixed(4));
}

/** Solve 2-DOF lateral frame stiffness K * u = F for FEM educational verification */
export function solve2DofFrameStiffness(k1: number, k2: number, f1: number, f2: number): { u1: number; u2: number } {
  const k11 = k1 + k2;
  const k12 = -k2;
  const k22 = k2;
  const det = k11 * k22 - k12 * k12;
  if (Math.abs(det) < 1e-9) return { u1: 0, u2: 0 };
  const u1 = (k22 * f1 - k12 * f2) / det;
  const u2 = (-k12 * f1 + k11 * f2) / det;
  return { u1: Number(u1.toFixed(4)), u2: Number(u2.toFixed(4)) };
}

export function evaluateFEMLocal(
  structureId: string,
  youngsModulusGpa: number,
  calibratedEFactor: number,
  mode1FemHz: number,
  mode1MeasuredHz: number,
  members: FEMMember[]
): FEMModelData {
  const calMode1 = mode1FemHz * Math.sqrt(Math.max(calibratedEFactor, 0.2));
  const freqErr = (Math.abs(calMode1 - mode1MeasuredHz) / Math.max(mode1MeasuredHz, 1e-6)) * 100;

  const evalMembers = members.map((m) => {
    const nom = Math.max(m.nominal_ei || 1, 1e-6);
    const stiffDeg = ((m.calibrated_ei - nom) / nom) * 100;
    const calFemDisp = m.fem_disp_mm / Math.max(calibratedEFactor, 0.2);
    const dispErr = (Math.abs(calFemDisp - m.measured_disp_mm) / Math.max(Math.abs(m.measured_disp_mm), 1e-6)) * 100;
    return {
      ...m,
      calibrated_fem_disp_mm: Number(calFemDisp.toFixed(3)),
      stiffness_degradation_pct: Number(stiffDeg.toFixed(2)),
      displacement_error_pct: Number(dispErr.toFixed(2)),
    };
  });

  const meanDispErr =
    evalMembers.reduce((acc, m) => acc + (m.displacement_error_pct || 0), 0) / Math.max(evalMembers.length, 1);
  const worstDeg = evalMembers.reduce((minVal, m) => Math.min(minVal, m.stiffness_degradation_pct || 0), 0);

  const femVec = evalMembers.map((m) => m.calibrated_fem_disp_mm || 0);
  const measVec = evalMembers.map((m) => m.measured_disp_mm || 0);
  const macScore = computeMACScore(femVec, measVec);

  return {
    structure_id: structureId,
    solver_label: 'Simulated Elastic Frame + MAC Calibration',
    youngs_modulus_gpa: youngsModulusGpa,
    effective_modulus_gpa: Number((youngsModulusGpa * calibratedEFactor).toFixed(3)),
    calibrated_e_factor: calibratedEFactor,
    mode1_fem_hz: mode1FemHz,
    mode1_measured_hz: mode1MeasuredHz,
    calibrated_mode1_hz: Number(calMode1.toFixed(3)),
    modal_frequency_error_pct: Number(freqErr.toFixed(2)),
    mean_disp_error_pct: Number(meanDispErr.toFixed(2)),
    worst_stiffness_degradation_pct: Number(worstDeg.toFixed(2)),
    mac_score: macScore,
    members: evalMembers,
    is_simulated_fem: true,
    updated_at: new Date().toISOString(),
  };
}

export function runFEMConvergenceSweep(
  youngsModulusGpa: number,
  mode1FemHz: number,
  mode1MeasuredHz: number,
  members: FEMMember[]
) {
  const factors = [0.76, 0.80, 0.84, 0.88, 0.92, 0.96, 1.0, 1.04, 1.08];
  return factors.map((alpha) => {
    const res = evaluateFEMLocal('sweep', youngsModulusGpa, alpha, mode1FemHz, mode1MeasuredHz, members);
    return {
      alpha,
      freqErrorPct: res.modal_frequency_error_pct,
      dispErrorPct: res.mean_disp_error_pct,
      combinedResidual: Number(((res.modal_frequency_error_pct + res.mean_disp_error_pct) / 2).toFixed(2)),
    };
  });
}

export function computeMaeRmse(actual: number[], predicted: number[]): { mae: number; rmse: number } {
  const m = computeRegressionMetrics(actual, predicted);
  return { mae: m.mae, rmse: m.rmse };
}

export function runLocalSequencePredictor(
  structureId: string,
  readings: SensorReading[],
  modelType: ModelType,
  seqLength: number,
  hiddenUnits: number,
  epochs: number
): AIRunResult {
  return trainRecurrentBPTT(structureId, readings, modelType, seqLength, hiddenUnits, epochs);
}

export function evaluateQuarantineLocal(
  readings: SensorReading[],
  baselineDispMm: number
): QuarantineReading[] {
  const validated = readings.filter((r) => Boolean(r.validated));
  const pending = readings.filter((r) => r.quarantine_status === 'pending_review');

  let mean = baselineDispMm;
  let std = Math.max(0.05 * baselineDispMm, 0.1);
  if (validated.length >= 3) {
    mean = validated.reduce((a, r) => a + r.displacement_mm, 0) / validated.length;
    const variance = validated.reduce((a, r) => a + (r.displacement_mm - mean) ** 2, 0) / validated.length;
    std = Math.max(Math.sqrt(variance), 0.05);
  }

  return pending.map((r) => {
    const zScore = Math.abs(r.displacement_mm - mean) / std;
    const inThermal = r.temperature_c >= -10 && r.temperature_c <= 60;
    const sigDev = zScore >= 2.5 || !inThermal;
    return {
      ...r,
      predicted_expected_mm: Number(mean.toFixed(3)),
      prediction_error_mm: Number((r.displacement_mm - mean).toFixed(3)),
      z_score: Number(zScore.toFixed(2)),
      in_thermal_bounds: inThermal,
      significant_deviation: sigDev,
      recommendation: sigDev
        ? 'Flagged: significant deviation or thermal bound violation — verify sensor before retraining'
        : 'Within expected statistical envelope — eligible for engineer approval',
    };
  });
}
