const test = require('node:test');
const assert = require('node:assert/strict');

const {
  computePhysicsReading,
  generateBaseline,
  generateIndependentDataset,
  injectFaults,
  detectAndImputeFaults,
  createOnlineSgdState,
  partialFitOnlineSgd,
  fitBatchPredictor,
  calcMetrics,
  calibrateCommissioningBaseline,
  compareTransferVsNoTransfer,
  computeLoadNormalizedDeviation,
  computeThermalOffset,
  diagnoseFaultVsDefect,
  runFemMeshConvergence,
  runTimeSeriesCv,
  evaluateHorizonBacktest,
  forecastFuture,
} = require('../app.js');

test('1. True incremental online SGD learning updates weights across incoming sensor batches', () => {
  const history = generateBaseline(90);
  const sgd = createOnlineSgdState();
  partialFitOnlineSgd(sgd, history.slice(0, 70), 10, 0.05);
  assert.equal(sgd.updates, 1);

  const predFn = partialFitOnlineSgd(sgd, history.slice(70), 10, 0.05);
  assert.equal(sgd.updates, 2);
  assert.equal(sgd.count, 70);

  const metrics = calcMetrics(history.slice(70), predFn);
  assert.ok(metrics.r2 > 0.65, `Expected Online SGD R2 > 0.65, got ${metrics.r2}`);
});

test('2. Chronological TimeSeriesSplit CV and Batch Random Forest evaluate without leakage', () => {
  const history = generateBaseline(90);
  const cv = runTimeSeriesCv(history, 'Random Forest', 5);
  assert.equal(cv.folds.length, 5);
  assert.ok(cv.meanR2 > 0.6, `Expected CV Mean R2 > 0.6, got ${cv.meanR2}`);
});

test('3. Sensor fault and Z-score anomaly detection + interpolation restores clean series', () => {
  const history = generateBaseline(60);
  const faulted = injectFaults(history);
  const { cleaned, audit } = detectAndImputeFaults(faulted);

  assert.ok(audit.totalFaults > 0);
  assert.ok(audit.nanCount > 0);
  assert.ok(audit.spikeHits > 0);
  assert.ok(cleaned.every((r) => !Number.isNaN(r.microstrain) && !Number.isNaN(r.displacement_mm)));
});

test('4. Zero-shot validation on independent unseen structural dataset succeeds', () => {
  const trainHistory = generateBaseline(90);
  const predFn = fitBatchPredictor(trainHistory, 'Random Forest');
  const independentSet = generateIndependentDataset(50);

  const indMetrics = calcMetrics(independentSet, predFn);
  assert.ok(indMetrics.r2 > 0.75, `Expected independent R2 > 0.75, got ${indMetrics.r2}`);
  assert.ok(indMetrics.mae < 2.0, `Expected independent MAE < 2.0 mm, got ${indMetrics.mae}`);
});

test('5. Live end-to-end simulation flow: damage preset + 5/10/15-step forecast + horizon backtest', () => {
  const nominal = computePhysicsReading(10, { crackPct: 5, stiffnessPct: 95, loadKn: 360, vibrationBoost: 1.0, degradationRate: 0.002 });
  const damaged = computePhysicsReading(10, { crackPct: 38, stiffnessPct: 56, loadKn: 660, vibrationBoost: 1.6, degradationRate: 0.012 });
  assert.ok(damaged.displacement_mm > nominal.displacement_mm);
  assert.ok(damaged.health_index < nominal.health_index);

  const history = generateBaseline(90);
  const predFn = fitBatchPredictor(history, 'Random Forest');
  const horizons = evaluateHorizonBacktest(history, predFn);
  assert.deepEqual(horizons.map((h) => h.horizon), [5, 10, 15]);

  const forecast = forecastFuture(predFn, history, { crackPct: 38, stiffnessPct: 56, loadKn: 660, vibrationBoost: 1.6, degradationRate: 0.012 }, 15);
  assert.equal(forecast.length, 15);
});

test('6. Commissioning calibration, load-normalized deviation, thermal offset, and fault vs defect diagnosis', () => {
  const baseline = calibrateCommissioningBaseline('Bridge', 350, 25);
  assert.ok(baseline.baselineComplianceMmPer100kN > 0);

  const thermalHot = computeThermalOffset(45, 'Bridge', 25);
  assert.ok(thermalHot.thermalDispMm > 0);

  const cleanAudit = { totalFaults: 0, nanCount: 0, flatlineHits: 0, spikeHits: 0 };
  const faultAudit = { totalFaults: 3, nanCount: 2, flatlineHits: 0, spikeHits: 1 };
  const nominalRow = { load_kn: 350, displacement_mm: 3.3, vibration_mms: 1.8 };
  const damagedRow = { load_kn: 350, displacement_mm: 9.8, vibration_mms: 5.5 };

  const faultOnlyDiag = diagnoseFaultVsDefect(nominalRow, faultAudit, baseline, { crackPct: 4, stiffnessPct: 94 });
  assert.equal(faultOnlyDiag.diagnosis, 'SENSOR FAULT ISOLATED');

  const defectDiag = diagnoseFaultVsDefect(damagedRow, cleanAudit, baseline, { crackPct: 36, stiffnessPct: 55 });
  assert.equal(defectDiag.diagnosis, 'STRUCTURAL DEFECT CONFIRMED');

  const norm = computeLoadNormalizedDeviation(damagedRow, baseline);
  assert.ok(norm.loadNormalizedDeviationPct > 100);
});

test('7. Transfer vs No-Transfer learning & FEM Euler-Bernoulli mesh convergence validation', () => {
  const source = generateBaseline(90);
  const target = generateIndependentDataset(50);
  const cmp = compareTransferVsNoTransfer(source, target, 6);
  assert.ok(cmp.transfer.mae < cmp.cold.mae, `Expected Transfer MAE (${cmp.transfer.mae}) < Cold MAE (${cmp.cold.mae})`);
  assert.ok(cmp.transfer.r2 > 0.80, `Expected Transfer R2 > 0.80, got ${cmp.transfer.r2}`);

  const femBridge = runFemMeshConvergence(420, 92, 'Bridge');
  assert.equal(femBridge.length, 5);
  assert.ok(femBridge[4].errPct < femBridge[0].errPct, 'FEM error must strictly converge as mesh refines from 4 to 64 elements');
  assert.ok(femBridge[4].errPct < 0.05, `Expected 64-element FEM error < 0.05%, got ${femBridge[4].errPct}%`);
});
