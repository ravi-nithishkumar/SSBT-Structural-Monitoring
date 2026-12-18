import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { shmApi } from '../services/apiClient.ts';
import { buildDashboardPdfDoc } from '../services/pdfExport.ts';

test('Construction-stage save updates SSBT baseline and validation benchmark', async () => {
  await shmApi.saveConstructionStage('STR-NEW-001', {
    stage_order: 2,
    stage_key: 'column_beam',
    stage_name: 'Column & Beam Construction',
    recorded_date: '2026-04-18',
    displacement_mm: 2.18,
    strain_ue: 113.5,
    vibration_hz: 9.75,
    temperature_c: 24.0,
    fem_displacement_mm: 2.05,
    fem_frequency_hz: 10.1,
    concrete_maturity_pct: 91,
    confidence_weight: 0.25,
    notes: 'Verified stage update',
  });
  const res = await shmApi.runSSBTTransfer('STR-NEW-001', {
    gamma_disp: 1.05,
    gamma_strain: 1.04,
    delta_disp_commissioning_mm: 0.35,
    delta_strain_commissioning_ue: 18,
    eta_boundary: 0.98,
    fem_penalty_alpha: 1.5,
  });
  assert.ok(res.op_disp_mm > 4.0);
  assert.ok(res.validation_benchmark);
});

test('Self-learning reject path keeps rejected readings out of validated training pool', async () => {
  await shmApi.ingestESP32Packet({
    device_id: 'ESP32-SPIKE-TEST',
    structure_id: 'STR-NEW-001',
    protocol: 'REST',
    channels: {
      displacement_mm: 18.5,
      strain_ue: 750,
      vibration_hz: 2.9,
      vibration_rms_g: 0.09,
      temperature_c: 75,
    },
  });
  let { dashboard } = await shmApi.getDashboard('STR-NEW-001');
  const spike = dashboard.self_learning_queue.find((q) => q.device_id === 'ESP32-SPIKE-TEST');
  assert.ok(spike);
  assert.equal(spike.significant_deviation, true);
  assert.equal(spike.in_thermal_bounds, false);

  await shmApi.reviewQuarantine('STR-NEW-001', [spike.id], 'reject', 'Out-of-bounds thermal spike rejected');
  ({ dashboard } = await shmApi.getDashboard('STR-NEW-001'));
  const stored = dashboard.sensor_readings.find((r) => r.id === spike.id);
  assert.equal(stored?.quarantine_status, 'rejected');
  assert.equal(Boolean(stored?.validated), false);
});

test('PDF generator produces valid %PDF binary bytes from dashboard state', async () => {
  const { dashboard } = await shmApi.getDashboard('STR-NEW-001');
  const doc = buildDashboardPdfDoc(dashboard);
  const arrBuf = doc.output('arraybuffer');
  const header = Buffer.from(arrBuf).subarray(0, 5).toString('ascii');
  assert.equal(header, '%PDF-');
  assert.ok(arrBuf.byteLength > 2000);
});

test('All 10 navigation tabs match LandingPage module IDs and responsive CSS classes exist', () => {
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  const landingSrc = fs.readFileSync(path.resolve('src/components/LandingPage.tsx'), 'utf8');

  const expectedIds = [
    'overview',
    'construction',
    'ssbt',
    'sensors',
    'fem',
    'ai',
    'self_learning',
    'health',
    'structures',
    'reports',
  ];

  for (const id of expectedIds) {
    assert.ok(appSrc.includes(`id: '${id}'`), `App NAV_ITEMS missing ${id}`);
    assert.ok(landingSrc.includes(`id: '${id}'`), `LandingPage MODULE_CARDS missing ${id}`);
    assert.ok(appSrc.includes(`activeTab === '${id}'`), `App tab switch missing ${id}`);
  }
  assert.ok(appSrc.includes('lg:hidden'), 'Missing mobile responsive classes in App.tsx');
});
