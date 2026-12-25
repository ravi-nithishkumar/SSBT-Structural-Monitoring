import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCantileverDeflectionMm,
  simulateDigitalTwinScenario,
} from '../services/digitalTwinEngine.ts';

test('FEM cantilever deflection scales proportionally with load and inversely with stiffness', () => {
  const nominal = computeCantileverDeflectionMm(500, 100);
  const doubleLoad = computeCantileverDeflectionMm(1000, 100);
  const halfStiff = computeCantileverDeflectionMm(500, 50);

  assert.ok(Math.abs(nominal - 2.222222) < 1e-5);
  assert.ok(Math.abs(doubleLoad - nominal * 2) < 1e-4);
  assert.ok(Math.abs(halfStiff - nominal * 2) < 1e-4);
});

test('All 10 sensor channels exist and isolated sensor faults suppress 3D twin deformation', () => {
  const faults = ['sudden_spike', 'gradual_drift', 'stuck_at_zero', 'missing_readings', 'out_of_range'] as const;
  for (const sc of faults) {
    const res = simulateDigitalTwinScenario(sc, 500, 100, 'D-L2');
    assert.equal(res.channels.length, 10);
    assert.equal(res.diagnosis, 'suspected_sensor_fault');
    assert.equal(res.apply_to_3d_twin, false);
    assert.equal(res.affected_side, null);
  }
});

test('Left and right localized defects trigger correlated structural anomaly and asymmetric 3D deformation', () => {
  const left = simulateDigitalTwinScenario('left_localized_defect', 500, 100);
  assert.equal(left.diagnosis, 'possible_structural_anomaly');
  assert.equal(left.apply_to_3d_twin, true);
  assert.equal(left.affected_side, 'left');

  const right = simulateDigitalTwinScenario('right_localized_defect', 500, 100);
  assert.equal(right.diagnosis, 'possible_structural_anomaly');
  assert.equal(right.apply_to_3d_twin, true);
  assert.equal(right.affected_side, 'right');
});

test('Baseline transfer comparison matches commissioning calibration and reduces false alarms', () => {
  const res = simulateDigitalTwinScenario('normal', 500, 100);
  assert.ok(Math.abs(res.calibration_factor - 1.047915) < 1e-4);
  assert.ok(Math.abs(res.transferred_baseline_mm - 2.3287) < 1e-4);
  assert.ok(res.ablation.with_transfer.false_alarm_pct < res.ablation.without_transfer.false_alarm_pct);
  assert.ok(res.ablation.with_transfer.accuracy_pct > res.ablation.without_transfer.accuracy_pct);
});

test('Anomaly score stays bounded 0-100 and isolated sensor faults never inflate structural score', () => {
  const normal = simulateDigitalTwinScenario('normal', 500, 100);
  const spike = simulateDigitalTwinScenario('sudden_spike', 500, 100, 'D-L2');
  const leftDefect = simulateDigitalTwinScenario('left_localized_defect', 500, 100);

  assert.equal(normal.anomaly_score, 0);
  assert.equal(normal.sensor_fault_score, 0);
  assert.equal(normal.anomaly_level, 'Normal');
  assert.equal(normal.decision_steps.length, 4);

  // Isolated spike increases sensor_fault_score & quarantines D-L2, while keeping structural anomaly_score = 0
  assert.equal(spike.anomaly_score, 0);
  assert.ok(spike.sensor_fault_score > 0);
  assert.deepEqual(spike.quarantined_channels, ['D-L2']);
  assert.equal(spike.apply_to_3d_twin, false);

  // Correlated left defect raises structural anomaly_score & enables 3D twin deformation
  assert.ok(leftDefect.anomaly_score > spike.anomaly_score);
  assert.equal(leftDefect.sensor_fault_score, 0);
  assert.equal(leftDefect.apply_to_3d_twin, true);
});
