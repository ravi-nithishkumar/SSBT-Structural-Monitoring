import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyHealthStatusLocal,
  computeExistingBaselineLocal,
  computeMACScore,
  computeMaeRmse,
  computeSSBTTransferLocal,
  evaluateQuarantineLocal,
  normalizeThermal,
  runFEMConvergenceSweep,
  runLocalSequencePredictor,
  solve2DofFrameStiffness,
} from '../services/ssbtMath.ts';
import { computeRegressionMetrics } from '../services/recurrentEngine.ts';
import type { ConstructionStage, SensorReading } from '../types/shm.ts';

test('normalizeThermal compensates linear temperature delta', () => {
  const res = normalizeThermal(4.0, 200, 25, 20, 0.05, 4.0);
  assert.equal(res.dispNormMm, 3.75);
  assert.equal(res.strainNormUe, 180);
});

test('computeSSBTTransferLocal produces maturity-weighted baseline and OMA validation benchmark', () => {
  const stages: ConstructionStage[] = [
    {
      structure_id: 'S1',
      stage_order: 1,
      stage_key: 'foundation',
      stage_name: 'Foundation Stage',
      recorded_date: '2026-02-01',
      displacement_mm: 0.9,
      strain_ue: 40,
      vibration_hz: 14.0,
      temperature_c: 20,
      fem_displacement_mm: 0.85,
      fem_frequency_hz: 14.2,
      concrete_maturity_pct: 85,
      confidence_weight: 0.25,
      notes: '',
    },
    {
      structure_id: 'S1',
      stage_order: 4,
      stage_key: 'completion',
      stage_name: 'Structural Completion',
      recorded_date: '2026-06-01',
      displacement_mm: 4.5,
      strain_ue: 230,
      vibration_hz: 5.8,
      temperature_c: 20,
      fem_displacement_mm: 4.4,
      fem_frequency_hz: 5.9,
      concrete_maturity_pct: 100,
      confidence_weight: 0.75,
      notes: '',
    },
  ];
  const ops: SensorReading[] = Array.from({ length: 4 }, (_, i) => ({
    id: i + 1,
    structure_id: 'S1',
    device_id: 'D1',
    source_type: 'simulated',
    timestamp_utc: `2026-09-0${i + 1}T08:00:00Z`,
    displacement_mm: 4.9 + i * 0.03,
    strain_ue: 250 + i * 2,
    vibration_hz: 5.75,
    vibration_rms_g: 0.012,
    temperature_c: 21,
    validated: true,
    quarantine_status: 'validated',
    validation_notes: '',
  }));

  const res = computeSSBTTransferLocal(
    stages,
    20,
    0.045,
    4.2,
    {
      gamma_disp: 1.05,
      gamma_strain: 1.04,
      delta_disp_commissioning_mm: 0.35,
      delta_strain_commissioning_ue: 18,
      eta_boundary: 0.98,
    },
    ops
  );

  assert.equal(res.is_prototype_algorithm, true);
  assert.ok(res.op_disp_mm > res.const_disp_mm);
  assert.ok(res.transfer_confidence > 0 && res.transfer_confidence <= 1);
  assert.equal(res.stage_breakdown.length, 2);
  assert.ok(res.validation_benchmark);
  assert.equal(res.validation_benchmark.sensitivity_sweep.length, 7);
});

test('computeExistingBaselineLocal blends FEM and initial operational window', () => {
  const res = computeExistingBaselineLocal({
    inspection_condition_factor: 0.8,
    fem_reference_displacement_mm: 8.0,
    fem_reference_strain_ue: 300,
    fem_reference_frequency_hz: 4.5,
    initial_op_window_disp_mm: 9.0,
    initial_op_window_strain_ue: 350,
    initial_op_window_freq_hz: 4.0,
  });
  assert.equal(res.workflow_mode, 'existing_inspection');
  assert.equal(res.const_disp_mm, null);
  assert.equal(res.op_disp_mm, 8.2);
});

test('classifyHealthStatusLocal enforces default and custom thresholds', () => {
  assert.equal(classifyHealthStatusLocal(3.2, -2.0), 'Normal');
  assert.equal(classifyHealthStatusLocal(11.0, -4.0), 'Warning');
  assert.equal(classifyHealthStatusLocal(22.0, -5.0), 'Critical');
  assert.equal(
    classifyHealthStatusLocal(12.0, -4.0, {
      warning_disp_pct: 15,
      critical_disp_pct: 25,
      warning_stiff_pct: -12,
      critical_stiff_pct: -20,
    }),
    'Normal'
  );
});

test('computeMACScore and solve2DofFrameStiffness satisfy analytical mechanics', () => {
  assert.equal(computeMACScore([1, 2, 3], [2, 4, 6]), 1);
  assert.equal(computeMACScore([1, 0], [0, 1]), 0);
  const u = solve2DofFrameStiffness(10, 10, 10, 10);
  // k1=10, k2=10, f1=10, f2=10 -> u1 = (10+10)/10 = 2.0, u2 = 2.0 + 10/10 = 3.0
  assert.equal(u.u1, 2);
  assert.equal(u.u2, 3);
});

test('BPTT LSTM and GRU compute real loss convergence and holdout metrics', () => {
  const m = computeMaeRmse([5.0, 6.0], [4.5, 6.5]);
  assert.equal(m.mae, 0.5);
  assert.equal(m.rmse, 0.5);

  const readings: SensorReading[] = Array.from({ length: 12 }, (_, i) => ({
    id: i + 1,
    structure_id: 'S1',
    device_id: 'D1',
    source_type: 'simulated',
    timestamp_utc: `2026-10-${String(i + 1).padStart(2, '0')}T08:00:00Z`,
    displacement_mm: 5.0 + i * 0.08,
    strain_ue: 250 + i * 2,
    vibration_hz: 5.7 - i * 0.02,
    vibration_rms_g: 0.012,
    temperature_c: 21,
    validated: true,
    quarantine_status: 'validated',
    validation_notes: '',
  }));

  const lstm = runLocalSequencePredictor('S1', readings, 'LSTM', 3, 8, 25);
  const gru = runLocalSequencePredictor('S1', readings, 'GRU', 3, 8, 25);

  assert.equal(lstm.engine_mode, 'browser_bptt_lstm');
  assert.equal(gru.engine_mode, 'browser_bptt_gru');
  assert.equal(lstm.sample_count, 9);
  assert.ok(lstm.mae >= 0 && lstm.rmse >= lstm.mae);
  assert.ok(gru.mae >= 0 && gru.rmse >= gru.mae);
  assert.ok((lstm.loss_history?.length ?? 0) === 25);
  assert.ok(lstm.loss_history![24].loss <= lstm.loss_history![0].loss + 0.05);
});

test('evaluateQuarantineLocal blocks unverified spikes as significant deviations', () => {
  const readings: SensorReading[] = [
    ...Array.from({ length: 4 }, (_, i) => ({
      id: i + 1,
      structure_id: 'S1',
      device_id: 'D1',
      source_type: 'simulated',
      timestamp_utc: `2026-10-0${i + 1}T08:00:00Z`,
      displacement_mm: 5.0,
      strain_ue: 250,
      vibration_hz: 5.7,
      vibration_rms_g: 0.012,
      temperature_c: 21,
      validated: true,
      quarantine_status: 'validated' as const,
      validation_notes: '',
    })),
    {
      id: 99,
      structure_id: 'S1',
      device_id: 'ESP32',
      source_type: 'simulated_esp32',
      timestamp_utc: '2026-10-10T08:00:00Z',
      displacement_mm: 9.8,
      strain_ue: 450,
      vibration_hz: 4.1,
      vibration_rms_g: 0.04,
      temperature_c: 22,
      validated: false,
      quarantine_status: 'pending_review',
      validation_notes: '',
    },
  ];
  const q = evaluateQuarantineLocal(readings, 5.0);
  assert.equal(q.length, 1);
  assert.equal(q[0].significant_deviation, true);
});

test('computeRegressionMetrics calculates exact MAE, RMSE, MAPE, and R2', () => {
  const perfect = computeRegressionMetrics([2, 4, 6, 8], [2, 4, 6, 8]);
  assert.equal(perfect.mae, 0);
  assert.equal(perfect.rmse, 0);
  assert.equal(perfect.r2_score, 1);

  const partial = computeRegressionMetrics([2, 4, 6, 8], [2.5, 3.5, 6.5, 7.5]);
  assert.equal(partial.mae, 0.5);
  assert.equal(partial.rmse, 0.5);
  assert.ok(partial.r2_score > 0.9 && partial.r2_score < 1);
});

test('computeMACScore, solve2DofFrameStiffness, and runFEMConvergenceSweep behave accurately', () => {
  assert.equal(computeMACScore([1, 2, 3], [2, 4, 6]), 1);
  assert.equal(computeMACScore([1, 0], [0, 1]), 0);

  const dof = solve2DofFrameStiffness(100, 100, 10, 10);
  assert.equal(dof.u1, 0.2);
  assert.equal(dof.u2, 0.3);

  const sweep = runFEMConvergenceSweep(32, 5.95, 5.79, [
    {
      id: 'C1',
      type: 'Column',
      label: 'Col 1',
      nominal_ei: 1,
      calibrated_ei: 0.95,
      fem_disp_mm: 4.5,
      measured_disp_mm: 4.7,
    },
  ]);
  assert.equal(sweep.length, 9);
  assert.ok(sweep.every((s) => s.combinedResidual >= 0));
});
