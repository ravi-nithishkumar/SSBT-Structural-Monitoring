import test from 'node:test';
import assert from 'node:assert/strict';
import { shmApi } from '../services/apiClient.ts';
import { runSSBTNumericalValidation } from '../services/ssbtMath.ts';

test('SSBT 4-scenario numerical validation outperforms uncompensated OMA under thermal bias & stage outliers', async () => {
  const { dashboard } = await shmApi.getDashboard('STR-NEW-001');
  const scenarios = runSSBTNumericalValidation(
    dashboard.construction_stages,
    dashboard.structure.thermal_ref_c,
    dashboard.structure.thermal_beta_disp,
    dashboard.structure.thermal_beta_strain,
    {
      gamma_disp: 1.05,
      gamma_strain: 1.04,
      delta_disp_commissioning_mm: 0.35,
      delta_strain_commissioning_ue: 18,
      eta_boundary: 0.98,
      fem_penalty_alpha: 2.0,
    },
    4.99
  );

  assert.equal(scenarios.length, 4);
  const scnThermal = scenarios.find((s) => s.scenario_id === 'SCN-02')!;
  const scnOutlier = scenarios.find((s) => s.scenario_id === 'SCN-03')!;
  assert.ok(scnThermal.ssbt_error_pct < scnThermal.oma_error_pct);
  assert.ok(scnOutlier.ssbt_error_pct < scnOutlier.oma_error_pct);
});

test('End-to-end SHM workflows: structures, SSBT, ESP32 quarantine gate, LSTM/GRU, FEM MAC, and alerts', async () => {
  const { structures } = await shmApi.listStructures();
  assert.ok(structures.some((s) => s.id === 'STR-NEW-001'));
  assert.ok(structures.some((s) => s.id === 'STR-EXT-002'));

  // 1. Run SSBT transfer
  const ssbtRes = await shmApi.runSSBTTransfer('STR-NEW-001', {
    gamma_disp: 1.05,
    gamma_strain: 1.04,
    delta_disp_commissioning_mm: 0.35,
    delta_strain_commissioning_ue: 18,
    eta_boundary: 0.98,
    fem_penalty_alpha: 1.5,
  });
  assert.ok(ssbtRes.validation_benchmark);
  assert.equal(ssbtRes.validation_benchmark.numerical_scenarios.length, 4);
  assert.equal(ssbtRes.validation_benchmark.confidence_interval_95_mm.length, 2);

  // 2. Ingest ESP32 packet -> enters quarantine
  await shmApi.ingestESP32Packet({
    device_id: 'ESP32-E2E-01',
    structure_id: 'STR-NEW-001',
    protocol: 'REST',
    channels: {
      displacement_mm: 5.45,
      strain_ue: 281.0,
      vibration_hz: 5.60,
      vibration_rms_g: 0.014,
      temperature_c: 20.8,
    },
  });

  let { dashboard } = await shmApi.getDashboard('STR-NEW-001');
  const injected = dashboard.self_learning_queue.find((q) => q.device_id === 'ESP32-E2E-01');
  assert.ok(injected, 'ESP32 packet must enter quarantine buffer before training');
  assert.equal(Boolean(injected.validated), false);

  // 3. Approve via Self-Learning Gate
  await shmApi.reviewQuarantine('STR-NEW-001', [injected.id], 'approve', 'E2E verified');
  ({ dashboard } = await shmApi.getDashboard('STR-NEW-001'));
  assert.equal(
    dashboard.self_learning_queue.some((q) => q.id === injected.id),
    false
  );

  // 4. Train both LSTM and GRU
  const lstm = await shmApi.trainAIModel('STR-NEW-001', {
    model_type: 'LSTM',
    seq_length: 4,
    hidden_units: 10,
    epochs: 20,
  });
  const gru = await shmApi.trainAIModel('STR-NEW-001', {
    model_type: 'GRU',
    seq_length: 4,
    hidden_units: 10,
    epochs: 20,
  });
  assert.ok(lstm.mae >= 0 && gru.mae >= 0);
  assert.ok(lstm.r2_score !== undefined && gru.r2_score !== undefined);

  // 5. Update FEM calibration & MAC
  await shmApi.updateFEM('STR-NEW-001', {
    youngs_modulus_gpa: 32,
    calibrated_e_factor: 0.95,
    mode1_fem_hz: 5.95,
    mode1_measured_hz: 5.79,
    members: dashboard.fem_model!.members,
  });
  ({ dashboard } = await shmApi.getDashboard('STR-NEW-001'));
  assert.ok((dashboard.fem_model?.mac_score ?? 0) > 0.95);

  // 6. Acknowledge an active alert
  const unack = dashboard.alerts.find((a) => !a.acknowledged);
  if (unack) {
    const beforeCount = dashboard.health_summary.active_alerts_count;
    await shmApi.acknowledgeAlert('STR-NEW-001', unack.id);
    ({ dashboard } = await shmApi.getDashboard('STR-NEW-001'));
    assert.equal(dashboard.health_summary.active_alerts_count, beforeCount - 1);
  }

  // 7. Create Existing Structure (Workflow B)
  const created = await shmApi.createStructure({
    id: 'STR-EXT-TEST',
    name: 'Workflow B Verification Span',
    structure_type: 'existing',
    typology: 'Steel Truss',
    location: 'Zone T',
    inspection_condition_factor: 0.86,
  });
  assert.equal(created.structure_type, 'existing');
});
