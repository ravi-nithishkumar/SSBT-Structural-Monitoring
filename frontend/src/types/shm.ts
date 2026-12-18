export type StructureType = 'new' | 'existing';
export type HealthCondition = 'Normal' | 'Warning' | 'Critical';
export type ModelType = 'LSTM' | 'GRU';

export interface Structure {
  id: string;
  name: string;
  structure_type: StructureType;
  typology: string;
  location: string;
  thermal_ref_c: number;
  thermal_beta_disp: number;
  thermal_beta_strain: number;
  baseline_status: string;
  is_simulated: number | boolean;
  created_at: string;
}

export interface ConstructionStage {
  id?: number;
  structure_id: string;
  stage_order: number;
  stage_key: 'foundation' | 'column_beam' | 'slab' | 'completion';
  stage_name: string;
  recorded_date: string;
  displacement_mm: number;
  strain_ue: number;
  vibration_hz: number;
  temperature_c: number;
  fem_displacement_mm: number;
  fem_frequency_hz: number;
  concrete_maturity_pct: number;
  confidence_weight: number;
  notes: string;
}

export interface BaselineRecord {
  id?: number;
  structure_id: string;
  workflow_mode: 'ssbt_new' | 'existing_inspection';
  const_disp_mm: number | null;
  const_strain_ue: number | null;
  const_stiffness_proxy: number | null;
  op_disp_mm: number;
  op_strain_ue: number;
  op_freq_hz: number;
  op_stiffness_proxy: number;
  transfer_confidence: number;
  params: Record<string, number>;
  created_at: string;
}

export interface SensorReading {
  id: number;
  structure_id: string;
  device_id: string;
  source_type: string;
  timestamp_utc: string;
  displacement_mm: number;
  strain_ue: number;
  vibration_hz: number;
  vibration_rms_g: number;
  temperature_c: number;
  validated: number | boolean;
  quarantine_status: 'validated' | 'pending_review' | 'rejected';
  validation_notes: string;
}

export interface DeviationPoint {
  id?: number;
  timestamp_utc: string;
  displacement_mm: number;
  baseline_disp_mm: number;
  disp_deviation_pct: number;
  strain_deviation_pct: number;
  stiffness_change_pct: number;
  vibration_hz: number;
  temperature_c: number;
  validated: boolean;
}

export interface FEMMember {
  id: string;
  type: 'Column' | 'Beam' | 'Slab';
  label: string;
  nominal_ei: number;
  calibrated_ei: number;
  fem_disp_mm: number;
  measured_disp_mm: number;
  calibrated_fem_disp_mm?: number;
  stiffness_degradation_pct?: number;
  displacement_error_pct?: number;
}

export interface FEMModelData {
  structure_id: string;
  solver_label: string;
  youngs_modulus_gpa: number;
  effective_modulus_gpa: number;
  calibrated_e_factor: number;
  mode1_fem_hz: number;
  mode1_measured_hz: number;
  calibrated_mode1_hz: number;
  modal_frequency_error_pct: number;
  mean_disp_error_pct: number;
  worst_stiffness_degradation_pct: number;
  mac_score?: number;
  members: FEMMember[];
  is_simulated_fem: boolean;
  updated_at: string;
}

export interface AIPredictionPoint {
  step: number;
  timestamp_utc: string;
  split?: 'train' | 'test';
  actual_mm: number;
  predicted_mm: number;
  error_mm: number;
  abs_error_mm: number;
}

export interface AIRunResult {
  id?: number;
  structure_id: string;
  model_type: ModelType;
  engine_mode: string;
  seq_length: number;
  hidden_units: number;
  epochs: number;
  mae: number;
  rmse: number;
  mape_pct?: number;
  r2_score?: number;
  train_mae?: number;
  test_mae?: number;
  test_rmse?: number;
  loss_history?: Array<{ epoch: number; loss: number }>;
  sample_count: number;
  next_step_forecast_mm?: number;
  predictions: AIPredictionPoint[];
  created_at: string;
}

export interface HealthAlert {
  id: number;
  structure_id: string;
  severity: HealthCondition;
  metric_name: string;
  deviation_pct: number;
  stiffness_change_pct: number;
  message: string;
  acknowledged: number | boolean;
  created_at: string;
}

export interface HealthThresholds {
  warning_disp_pct: number;
  critical_disp_pct: number;
  warning_stiff_pct: number;
  critical_stiff_pct: number;
}

export interface HealthSummary {
  condition: HealthCondition;
  latest_disp_deviation_pct: number;
  latest_strain_deviation_pct: number;
  latest_stiffness_change_pct: number;
  active_alerts_count: number;
  disclaimer: string;
}

export interface QuarantineReading extends SensorReading {
  predicted_expected_mm: number;
  prediction_error_mm: number;
  z_score: number;
  in_thermal_bounds: boolean;
  significant_deviation: boolean;
  recommendation: string;
}

export interface StructureDashboard {
  structure: Structure;
  construction_stages: ConstructionStage[];
  baseline: BaselineRecord | null;
  sensor_readings: SensorReading[];
  deviations: DeviationPoint[];
  fem_model: FEMModelData | null;
  ai_runs: AIRunResult[];
  alerts: HealthAlert[];
  health_summary: HealthSummary;
  self_learning_queue: QuarantineReading[];
}

export interface SSBTTransferParams {
  gamma_disp: number;
  gamma_strain: number;
  delta_disp_commissioning_mm: number;
  delta_strain_commissioning_ue: number;
  eta_boundary: number;
  fem_penalty_alpha?: number;
}

export interface SSBTStageBreakdown {
  stage_order: number;
  stage_name: string;
  raw_disp_mm: number;
  thermal_norm_disp_mm: number;
  raw_strain_ue: number;
  thermal_norm_strain_ue: number;
  maturity_factor: number;
  fem_disp_error_pct: number;
  weight_norm: number;
  stiffness_ratio: number;
}

export interface SSBTScenarioValidation {
  scenario_id: string;
  scenario_name: string;
  description: string;
  ssbt_error_mm: number;
  oma_error_mm: number;
  fem_error_mm: number;
  ssbt_error_pct: number;
  oma_error_pct: number;
  fem_error_pct: number;
  ssbt_advantage_vs_oma_pct: number;
}

export interface SSBTValidationBenchmark {
  ssbt_baseline_disp_mm: number;
  oma_only_baseline_disp_mm: number;
  fem_nominal_baseline_disp_mm: number;
  commissioning_window_mean_mm: number;
  ssbt_init_error_mm: number;
  oma_init_error_mm: number;
  fem_init_error_mm: number;
  ssbt_init_error_pct: number;
  oma_init_error_pct: number;
  fem_init_error_pct: number;
  ssbt_strain_error_pct: number;
  ssbt_freq_error_pct: number;
  confidence_interval_95_mm: [number, number];
  thermal_variance_reduction_pct: number;
  numerical_scenarios: SSBTScenarioValidation[];
  sensitivity_sweep: Array<{
    eta_boundary: number;
    op_disp_mm: number;
    transfer_confidence: number;
  }>;
}

export interface SSBTTransferResult {
  workflow_mode: 'ssbt_new';
  is_prototype_algorithm: boolean;
  const_disp_mm: number;
  const_strain_ue: number;
  const_stiffness_proxy: number;
  op_disp_mm: number;
  op_strain_ue: number;
  op_freq_hz: number;
  op_stiffness_proxy: number;
  transfer_confidence: number;
  nrmse_fem: number;
  stage_breakdown: SSBTStageBreakdown[];
  validation_benchmark?: SSBTValidationBenchmark;
}
