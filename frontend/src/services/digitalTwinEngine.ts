export type TwinScenario =
  | 'normal'
  | 'load_variation'
  | 'stiffness_reduction'
  | 'sudden_spike'
  | 'gradual_drift'
  | 'stuck_at_zero'
  | 'missing_readings'
  | 'out_of_range'
  | 'left_localized_defect'
  | 'right_localized_defect';

export interface TwinChannelReading {
  channel_id: string;
  family: 'displacement' | 'strain' | 'inclination';
  side: 'left' | 'right';
  unit: string;
  baseline: number;
  value: number | null;
  deviation_pct: number | null;
  status: 'normal' | 'sudden_spike' | 'gradual_drift' | 'stuck_at_zero' | 'missing_readings' | 'out_of_range' | 'sustained_shift';
  is_sensor_fault: boolean;
  explanation: string;
}

export interface TwinSimulationResult {
  scenario: TwinScenario;
  load_n: number;
  stiffness_pct: number;
  fem_deflection_mm: number;
  construction_baseline_mm: number;
  commissioning_baseline_mm: number;
  calibration_factor: number;
  transferred_baseline_mm: number;
  current_response_mm: number;
  diagnosis: 'normal' | 'suspected_sensor_fault' | 'possible_structural_anomaly' | 'insufficient_data';
  affected_side: 'left' | 'right' | null;
  apply_to_3d_twin: boolean;
  explanation: string;
  channels: TwinChannelReading[];
  ablation: {
    without_transfer: { baseline_mm: number; healthy_dev_pct: number; false_alarm_pct: number; accuracy_pct: number };
    with_transfer: { baseline_mm: number; healthy_dev_pct: number; false_alarm_pct: number; accuracy_pct: number };
  };
}

const CHANNEL_SPECS: Array<{
  id: string;
  family: 'displacement' | 'strain' | 'inclination';
  side: 'left' | 'right';
  unit: string;
  base: number;
  minValid: number;
  maxValid: number;
}> = [
  { id: 'D-L1', family: 'displacement', side: 'left', unit: 'mm', base: 1.2, minValid: 0, maxValid: 25 },
  { id: 'D-L2', family: 'displacement', side: 'left', unit: 'mm', base: 2.3287, minValid: 0, maxValid: 25 },
  { id: 'D-L3', family: 'displacement', side: 'left', unit: 'mm', base: 1.8, minValid: 0, maxValid: 25 },
  { id: 'D-R1', family: 'displacement', side: 'right', unit: 'mm', base: 1.2, minValid: 0, maxValid: 25 },
  { id: 'D-R2', family: 'displacement', side: 'right', unit: 'mm', base: 2.3287, minValid: 0, maxValid: 25 },
  { id: 'D-R3', family: 'displacement', side: 'right', unit: 'mm', base: 1.8, minValid: 0, maxValid: 25 },
  { id: 'SG-L', family: 'strain', side: 'left', unit: 'ue', base: 185.0, minValid: 0, maxValid: 1200 },
  { id: 'SG-R', family: 'strain', side: 'right', unit: 'ue', base: 185.0, minValid: 0, maxValid: 1200 },
  { id: 'I-L', family: 'inclination', side: 'left', unit: 'deg', base: 0.08, minValid: -5, maxValid: 5 },
  { id: 'I-R', family: 'inclination', side: 'right', unit: 'deg', base: 0.08, minValid: -5, maxValid: 5 },
];

/** Exact Euler-Bernoulli cantilever tip deflection in mm: P*L^3 / (3*E*I) * 1000 */
export function computeCantileverDeflectionMm(
  loadN: number,
  stiffnessPct: number,
  lengthM = 0.5,
  youngsModulusPa = 30e9,
  inertiaM4 = 3.125e-7
): number {
  const stiffFactor = Math.max(0.3, stiffnessPct / 100);
  const deltaM = (Math.max(0, loadN) * lengthM ** 3) / (3 * youngsModulusPa * stiffFactor * inertiaM4);
  return Number((deltaM * 1000).toFixed(6));
}

export function simulateDigitalTwinScenario(
  scenario: TwinScenario,
  loadN = 500,
  stiffnessPct = 100,
  faultChannel = 'D-L2'
): TwinSimulationResult {
  const constructionBaselineMm = 2.222222;
  const commissioningBaselineMm = 2.3287;
  const calibrationFactor = commissioningBaselineMm / constructionBaselineMm;
  const transferredBaselineMm = Number((constructionBaselineMm * calibrationFactor).toFixed(6));

  const effectiveLoad = scenario === 'load_variation' ? loadN * 1.25 : loadN;
  const effectiveStiff = scenario === 'stiffness_reduction' ? Math.min(stiffnessPct, 75) : stiffnessPct;

  const nominalDefl = computeCantileverDeflectionMm(500, 100);
  const femDeflectionMm = computeCantileverDeflectionMm(effectiveLoad, effectiveStiff);
  const responseRatio = femDeflectionMm / Math.max(nominalDefl, 1e-9);
  const currentResponseMm = Number((transferredBaselineMm * responseRatio).toFixed(4));

  const channels: TwinChannelReading[] = CHANNEL_SPECS.map((sp) => {
    let val: number | null = Number((sp.base * responseRatio).toFixed(4));
    let status: TwinChannelReading['status'] = 'normal';
    let isSensorFault = false;
    let explanation = `${sp.id} within nominal operating envelope.`;

    const isFaultTarget = sp.id === faultChannel;
    if (scenario === 'sudden_spike' && isFaultTarget) {
      val = Number((sp.base * 2.2).toFixed(4));
      status = 'sudden_spike';
      isSensorFault = true;
      explanation = `${sp.id} isolated spike — nearby channels remain normal.`;
    } else if (scenario === 'gradual_drift' && isFaultTarget) {
      val = Number((sp.base * 1.28).toFixed(4));
      status = 'gradual_drift';
      isSensorFault = true;
      explanation = `${sp.id} gradual drift detected on single channel.`;
    } else if (scenario === 'stuck_at_zero' && isFaultTarget) {
      val = 0;
      status = 'stuck_at_zero';
      isSensorFault = true;
      explanation = `${sp.id} stuck at 0 ${sp.unit} (suspected wiring/sensor fault).`;
    } else if (scenario === 'missing_readings' && isFaultTarget) {
      val = null;
      status = 'missing_readings';
      isSensorFault = true;
      explanation = `${sp.id} reading missing (NaN dropout).`;
    } else if (scenario === 'out_of_range' && isFaultTarget) {
      val = Number((sp.maxValid * 1.35).toFixed(4));
      status = 'out_of_range';
      isSensorFault = true;
      explanation = `${sp.id} exceeds physical range [${sp.minValid}, ${sp.maxValid}] ${sp.unit}.`;
    } else if (scenario === 'left_localized_defect' && sp.side === 'left') {
      val = Number((sp.base * responseRatio * 1.18).toFixed(4));
      status = 'sustained_shift';
      explanation = `${sp.id} correlated left-side elevation (+18% simulated defect).`;
    } else if (scenario === 'right_localized_defect' && sp.side === 'right') {
      val = Number((sp.base * responseRatio * 1.18).toFixed(4));
      status = 'sustained_shift';
      explanation = `${sp.id} correlated right-side elevation (+18% simulated defect).`;
    } else if (scenario === 'stiffness_reduction' && responseRatio > 1.08) {
      status = 'sustained_shift';
      explanation = `${sp.id} increased due to global stiffness reduction (${effectiveStiff}% EI).`;
    } else if (scenario === 'load_variation' && responseRatio > 1.08) {
      status = 'sustained_shift';
      explanation = `${sp.id} increased proportionally to applied load (${effectiveLoad} N).`;
    }

    const devPct = val === null ? null : Number((((val - sp.base) / sp.base) * 100).toFixed(2));
    return {
      channel_id: sp.id,
      family: sp.family,
      side: sp.side,
      unit: sp.unit,
      baseline: sp.base,
      value: val,
      deviation_pct: devPct,
      status,
      is_sensor_fault: isSensorFault,
      explanation,
    };
  });

  let diagnosis: TwinSimulationResult['diagnosis'] = 'normal';
  let affectedSide: 'left' | 'right' | null = null;
  let applyTo3dTwin = false;
  let explanation = 'All 10 channels normal; 3D digital twin reflects current FEM load/stiffness state only.';

  if (
    scenario === 'sudden_spike' ||
    scenario === 'gradual_drift' ||
    scenario === 'stuck_at_zero' ||
    scenario === 'missing_readings' ||
    scenario === 'out_of_range'
  ) {
    diagnosis = 'suspected_sensor_fault';
    applyTo3dTwin = false;
    explanation = `Isolated sensor fault on ${faultChannel} (${scenario.replace('_', ' ')}). Nearby channels normal — 3D twin deformation SUPPRESSED.`;
  } else if (scenario === 'left_localized_defect') {
    diagnosis = 'possible_structural_anomaly';
    affectedSide = 'left';
    applyTo3dTwin = true;
    explanation = 'Correlated abnormal displacement (D-L1..3), strain (SG-L), and inclination (I-L) on LEFT side. Possible localized structural anomaly.';
  } else if (scenario === 'right_localized_defect') {
    diagnosis = 'possible_structural_anomaly';
    affectedSide = 'right';
    applyTo3dTwin = true;
    explanation = 'Correlated abnormal displacement (D-R1..3), strain (SG-R), and inclination (I-R) on RIGHT side. Possible localized structural anomaly.';
  } else if (scenario === 'stiffness_reduction' && effectiveStiff < 92) {
    diagnosis = 'possible_structural_anomaly';
    affectedSide = null;
    applyTo3dTwin = true;
    explanation = `Global stiffness reduced to ${effectiveStiff}% EI. Uniform FEM deflection increase applied to 3D twin.`;
  } else if (scenario === 'load_variation') {
    diagnosis = 'normal';
    applyTo3dTwin = false;
    explanation = `Load variation (${effectiveLoad} N) increases elastic response proportionally — no structural fault inferred.`;
  }

  // Exact reproduced baseline ablation summary (from backend seed=42 validation benchmark)
  return {
    scenario,
    load_n: effectiveLoad,
    stiffness_pct: effectiveStiff,
    fem_deflection_mm: femDeflectionMm,
    construction_baseline_mm: constructionBaselineMm,
    commissioning_baseline_mm: commissioningBaselineMm,
    calibration_factor: Number(calibrationFactor.toFixed(6)),
    transferred_baseline_mm: transferredBaselineMm,
    current_response_mm: currentResponseMm,
    diagnosis,
    affected_side: affectedSide,
    apply_to_3d_twin: applyTo3dTwin,
    explanation,
    channels,
    ablation: {
      without_transfer: {
        baseline_mm: 2.222222,
        healthy_dev_pct: 4.817,
        false_alarm_pct: 16.88,
        accuracy_pct: 88.75,
      },
      with_transfer: {
        baseline_mm: 2.3287,
        healthy_dev_pct: 0.0243,
        false_alarm_pct: 0.0,
        accuracy_pct: 100.0,
      },
    },
  };
}
