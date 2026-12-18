import type {
  AIPredictionPoint,
  AIRunResult,
  BaselineRecord,
  ConstructionStage,
  DeviationPoint,
  FEMMember,
  FEMModelData,
  HealthAlert,
  HealthCondition,
  HealthSummary,
  ModelType,
  QuarantineReading,
  SSBTTransferParams,
  SSBTTransferResult,
  SensorReading,
} from '../types/shm';

export const HEALTH_DISCLAIMER =
  'SIMULATED PROTOTYPE INDICATOR ONLY: Condition labels reflect mathematical deviation thresholds on simulated datasets and must NOT be interpreted as a real-world structural safety diagnosis.';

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

export function computeSSBTTransferLocal(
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
  const rawTotal = ordered.reduce((acc, s) => acc + Number(s.confidence_weight || 0.25), 0);
  const totalWeight = rawTotal > 0 ? rawTotal : ordered.length;

  let weightedDisp = 0;
  let weightedStrain = 0;
  const sqFemErrors: number[] = [];

  const stage_breakdown = ordered.map((s) => {
    const w = Number(s.confidence_weight || 0.25) / totalWeight;
    const norm = normalizeThermal(
      s.displacement_mm,
      s.strain_ue,
      s.temperature_c,
      thermalRefC,
      betaDisp,
      betaStrain
    );
    weightedDisp += w * norm.dispNormMm;
    weightedStrain += w * norm.strainNormUe;
    const femD = Math.max(s.fem_displacement_mm, 1e-6);
    sqFemErrors.push(((s.displacement_mm - femD) / femD) ** 2);

    return {
      stage_order: s.stage_order,
      stage_name: s.stage_name,
      raw_disp_mm: s.displacement_mm,
      thermal_norm_disp_mm: norm.dispNormMm,
      raw_strain_ue: s.strain_ue,
      thermal_norm_strain_ue: norm.strainNormUe,
      weight_norm: Number(w.toFixed(4)),
      stiffness_ratio: Number(((s.vibration_hz / Math.max(s.fem_frequency_hz, 1e-6)) ** 2).toFixed(4)),
    };
  });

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
  stiffnessChangePct: number
): HealthCondition {
  const absDisp = Math.abs(dispDeviationPct);
  if (absDisp >= 20 || stiffnessChangePct <= -18) return 'Critical';
  if (absDisp >= 10 || stiffnessChangePct <= -10) return 'Warning';
  return 'Normal';
}

export function summarizeHealthLocal(
  deviations: DeviationPoint[],
  alerts: HealthAlert[]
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
    condition: classifyHealthStatusLocal(latest.disp_deviation_pct, latest.stiffness_change_pct),
    latest_disp_deviation_pct: latest.disp_deviation_pct,
    latest_strain_deviation_pct: latest.strain_deviation_pct,
    latest_stiffness_change_pct: latest.stiffness_change_pct,
    active_alerts_count: activeAlertsCount,
    disclaimer: HEALTH_DISCLAIMER,
  };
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
  const worstDeg = evalMembers.reduce(
    (minVal, m) => Math.min(minVal, m.stiffness_degradation_pct || 0),
    0
  );

  return {
    structure_id: structureId,
    solver_label: 'Simulated Elastic Frame Approximation',
    youngs_modulus_gpa: youngsModulusGpa,
    effective_modulus_gpa: Number((youngsModulusGpa * calibratedEFactor).toFixed(3)),
    calibrated_e_factor: calibratedEFactor,
    mode1_fem_hz: mode1FemHz,
    mode1_measured_hz: mode1MeasuredHz,
    calibrated_mode1_hz: Number(calMode1.toFixed(3)),
    modal_frequency_error_pct: Number(freqErr.toFixed(2)),
    mean_disp_error_pct: Number(meanDispErr.toFixed(2)),
    worst_stiffness_degradation_pct: Number(worstDeg.toFixed(2)),
    members: evalMembers,
    is_simulated_fem: true,
    updated_at: new Date().toISOString(),
  };
}

export function computeMaeRmse(actual: number[], predicted: number[]): { mae: number; rmse: number } {
  if (actual.length === 0 || actual.length !== predicted.length) {
    return { mae: 0, rmse: 0 };
  }
  let sumAbs = 0;
  let sumSq = 0;
  for (let i = 0; i < actual.length; i++) {
    const err = actual[i] - predicted[i];
    sumAbs += Math.abs(err);
    sumSq += err * err;
  }
  return {
    mae: Number((sumAbs / actual.length).toFixed(4)),
    rmse: Number(Math.sqrt(sumSq / actual.length).toFixed(4)),
  };
}

/**
 * Browser-side sequence predictor (used ONLY when FastAPI TensorFlow backend is offline).
 * Explicitly labeled `browser_autoregressive_sandbox` so it never pretends to be TensorFlow.
 */
export function runLocalSequencePredictor(
  structureId: string,
  readings: SensorReading[],
  modelType: ModelType,
  seqLength: number,
  hiddenUnits: number,
  epochs: number
): AIRunResult {
  const validated = readings.filter((r) => Boolean(r.validated));
  if (validated.length < seqLength + 2) {
    throw new Error(`At least ${seqLength + 2} validated readings are required (found ${validated.length}).`);
  }

  const decay = modelType === 'LSTM' ? 0.72 : 0.64;
  const weights: number[] = [];
  let wSum = 0;
  for (let i = 0; i < seqLength; i++) {
    const w = decay ** (seqLength - 1 - i);
    weights.push(w);
    wSum += w;
  }
  const normWeights = weights.map((w) => w / wSum);

  const actuals: number[] = [];
  const preds: number[] = [];
  const points: AIPredictionPoint[] = [];

  for (let i = seqLength; i < validated.length; i++) {
    let basePred = 0;
    let drift = 0;
    for (let j = 0; j < seqLength; j++) {
      basePred += normWeights[j] * validated[i - seqLength + j].displacement_mm;
    }
    if (seqLength >= 2) {
      const recentDiff = validated[i - 1].displacement_mm - validated[i - 2].displacement_mm;
      drift = (modelType === 'LSTM' ? 0.55 : 0.48) * recentDiff;
    }
    const predVal = Number((basePred + drift).toFixed(4));
    const actVal = Number(validated[i].displacement_mm.toFixed(4));
    const err = Number((actVal - predVal).toFixed(4));

    actuals.push(actVal);
    preds.push(predVal);
    points.push({
      step: i - seqLength + 1,
      timestamp_utc: validated[i].timestamp_utc,
      actual_mm: actVal,
      predicted_mm: predVal,
      error_mm: err,
      abs_error_mm: Number(Math.abs(err).toFixed(4)),
    });
  }

  const { mae, rmse } = computeMaeRmse(actuals, preds);
  let nextForecast = 0;
  for (let j = 0; j < seqLength; j++) {
    nextForecast += normWeights[j] * validated[validated.length - seqLength + j].displacement_mm;
  }
  const lastDiff =
    validated[validated.length - 1].displacement_mm - validated[validated.length - 2].displacement_mm;
  nextForecast += (modelType === 'LSTM' ? 0.55 : 0.48) * lastDiff;

  return {
    structure_id: structureId,
    model_type: modelType,
    engine_mode: 'browser_autoregressive_sandbox',
    seq_length: seqLength,
    hidden_units: hiddenUnits,
    epochs,
    mae,
    rmse,
    sample_count: points.length,
    next_step_forecast_mm: Number(nextForecast.toFixed(4)),
    predictions: points,
    created_at: new Date().toISOString(),
  };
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
    const variance =
      validated.reduce((a, r) => a + (r.displacement_mm - mean) ** 2, 0) / validated.length;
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
