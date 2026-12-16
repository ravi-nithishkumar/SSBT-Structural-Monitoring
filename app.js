(function () {
  const SAFE_LIMIT_MM = 12.0;
  const CRIT_LIMIT_MM = 18.0;
  const WARN_VIB = 4.5;
  const CRIT_VIB = 7.0;
  const FEATURES = ['load_kn', 'stiffness_ratio', 'microstrain', 'vibration_mms', 'crack_severity', 'prev_displacement_mm'];

  function computePhysicsReading(step, sc, prevDisp = 3.6) {
    const timeDecay = Math.max(0.35, 1.0 - sc.degradationRate * Math.max(0, step - 40) * 0.25);
    const stiffnessRatio = Math.max(0.25, (sc.stiffnessPct / 100) * timeDecay);
    const crackSeverity = Math.min(1.0, Math.max(0, sc.crackPct / 100));
    const effStiff = Math.max(0.18, stiffnessRatio * (1.0 - 0.42 * crackSeverity));

    const jitter = ((Math.sin(step * 12.9898) * 43758.5453) % 1) - 0.5;
    const cyclicLoad = Math.max(40, sc.loadKn * (1 + 0.06 * Math.sin(step * 0.35)) + jitter * 14);
    const elasticDeflection = (cyclicLoad / 110.0) / effStiff;
    const crackAmp = 1.0 + 1.45 * Math.pow(crackSeverity, 1.35);
    const displacement = Math.max(0.4, elasticDeflection * crackAmp + 0.14 * prevDisp + jitter * 0.22);

    const microstrain = displacement * 34.5 + cyclicLoad * 0.28 + crackSeverity * 115 + jitter * 8;
    const baseVib = 1.15 + (cyclicLoad / 520) * 1.1 + (1 - effStiff) * 4.2 + crackSeverity * 3.4;
    const vibration = Math.max(0.2, baseVib * sc.vibrationBoost + jitter * 0.3);

    const dispPen = Math.min(48, (displacement / CRIT_LIMIT_MM) * 44);
    const vibPen = Math.min(28, (vibration / CRIT_VIB) * 24);
    const crackPen = crackSeverity * 24;
    const health = Math.max(5, Math.min(100, 100 - dispPen - vibPen - crackPen));

    return {
      step,
      load_kn: Number(cyclicLoad.toFixed(2)),
      stiffness_ratio: Number(effStiff.toFixed(4)),
      crack_severity: Number(crackSeverity.toFixed(4)),
      microstrain: Number(microstrain.toFixed(2)),
      vibration_mms: Number(vibration.toFixed(3)),
      prev_displacement_mm: Number(prevDisp.toFixed(3)),
      displacement_mm: Number(displacement.toFixed(3)),
      health_index: Number(health.toFixed(1)),
    };
  }

  function generateBaseline(n = 80) {
    const rows = [];
    let prev = 3.6;
    for (let step = 1; step <= n; step++) {
      const load = 280 + 210 * (0.5 + 0.5 * Math.sin(step * 0.22));
      const stiff = 96 - Math.min(32, step * 0.28);
      const crack = Math.min(38, Math.max(2, (step - 15) * 0.42));
      const vibBoost = step < 48 ? 1.0 : 1.25;
      const r = computePhysicsReading(step, { loadKn: load, stiffnessPct: stiff, crackPct: crack, vibrationBoost: vibBoost, degradationRate: 0.003 }, prev);
      prev = r.displacement_mm;
      rows.push(r);
    }
    return rows;
  }

  // Lightweight CART Decision Tree + Bagged Random Forest / Boosted Regressor in JS
  function buildTree(rows, targets, depth = 0, maxDepth = 5, featureSubset = FEATURES) {
    const n = rows.length;
    const mean = targets.reduce((a, b) => a + b, 0) / Math.max(1, n);
    if (depth >= maxDepth || n < 6) {
      return { leaf: true, value: mean };
    }

    let bestErr = Infinity;
    let bestSplit = null;

    for (const f of featureSubset) {
      const vals = [...new Set(rows.map((r) => r[f]))].sort((a, b) => a - b);
      if (vals.length < 2) continue;
      const stepIdx = Math.max(1, Math.floor(vals.length / 8));
      for (let i = stepIdx; i < vals.length; i += stepIdx) {
        const thresh = (vals[i - 1] + vals[i]) * 0.5;
        let lSum = 0, lCnt = 0, rSum = 0, rCnt = 0;
        for (let j = 0; j < n; j++) {
          if (rows[j][f] <= thresh) { lSum += targets[j]; lCnt++; }
          else { rSum += targets[j]; rCnt++; }
        }
        if (lCnt < 2 || rCnt < 2) continue;
        const lMean = lSum / lCnt;
        const rMean = rSum / rCnt;
        let err = 0;
        for (let j = 0; j < n; j++) {
          const d = targets[j] - (rows[j][f] <= thresh ? lMean : rMean);
          err += d * d;
        }
        if (err < bestErr) {
          bestErr = err;
          bestSplit = { feature: f, thresh };
        }
      }
    }

    if (!bestSplit) return { leaf: true, value: mean };

    const leftRows = [], leftTargets = [], rightRows = [], rightTargets = [];
    for (let j = 0; j < n; j++) {
      if (rows[j][bestSplit.feature] <= bestSplit.thresh) {
        leftRows.push(rows[j]); leftTargets.push(targets[j]);
      } else {
        rightRows.push(rows[j]); rightTargets.push(targets[j]);
      }
    }
    return {
      leaf: false,
      feature: bestSplit.feature,
      thresh: bestSplit.thresh,
      left: buildTree(leftRows, leftTargets, depth + 1, maxDepth, featureSubset),
      right: buildTree(rightRows, rightTargets, depth + 1, maxDepth, featureSubset),
    };
  }

  function predictTree(node, row) {
    let cur = node;
    while (!cur.leaf) {
      cur = row[cur.feature] <= cur.thresh ? cur.left : cur.right;
    }
    return cur.value;
  }

  function trainEnsemble(history, modelMode) {
    const t0 = performance.now();
    const targets = history.map((r) => r.displacement_mm);
    const n = history.length;
    const trees = [];

    if (modelMode === 'Gradient Boosted Trees') {
      const baseMean = targets.reduce((a, b) => a + b, 0) / n;
      let residuals = targets.map((t) => t - baseMean);
      const lr = 0.25;
      for (let m = 0; m < 12; m++) {
        const tree = buildTree(history, residuals, 0, 3, FEATURES);
        trees.push(tree);
        residuals = residuals.map((res, idx) => res - lr * predictTree(tree, history[idx]));
      }
      const predict = (row) => baseMean + trees.reduce((s, tr) => s + lr * predictTree(tr, row), 0);
      return evaluateTrained(history, predict, 'Gradient Boosted Trees', performance.now() - t0);
    }

    const nTrees = 14;
    for (let t = 0; t < nTrees; t++) {
      const bagRows = [], bagTargets = [];
      for (let i = 0; i < n; i++) {
        const idx = (i * 7 + t * 13) % n;
        bagRows.push(history[idx]);
        bagTargets.push(targets[idx]);
      }
      trees.push(buildTree(bagRows, bagTargets, 0, 5, FEATURES));
    }
    const predict = (row) => trees.reduce((s, tr) => s + predictTree(tr, row), 0) / trees.length;
    return evaluateTrained(history, predict, 'Random Forest Ensemble', performance.now() - t0);
  }

  function evaluateTrained(history, predict, label, elapsedMs) {
    const preds = history.map((r) => Number(predict(r).toFixed(3)));
    const actuals = history.map((r) => r.displacement_mm);
    const n = actuals.length;
    const meanAct = actuals.reduce((a, b) => a + b, 0) / n;
    let absSum = 0, sqSum = 0, totSum = 0;
    for (let i = 0; i < n; i++) {
      const err = actuals[i] - preds[i];
      absSum += Math.abs(err);
      sqSum += err * err;
      const diff = actuals[i] - meanAct;
      totSum += diff * diff;
    }
    const mae = absSum / n;
    const rmse = Math.sqrt(sqSum / n);
    const r2 = totSum > 0 ? Math.max(0, 1 - sqSum / totSum) : 1;

    // Permutation importance proxy across features
    const importances = {};
    let impTotal = 0;
    for (const f of FEATURES) {
      let sqPerm = 0;
      for (let i = 0; i < n; i++) {
        const shifted = { ...history[i], [f]: history[(i + Math.floor(n / 2)) % n][f] };
        const pErr = actuals[i] - predict(shifted);
        sqPerm += pErr * pErr;
      }
      const gain = Math.max(0.01, sqPerm - sqSum);
      importances[f] = gain;
      impTotal += gain;
    }
    for (const f of FEATURES) {
      importances[f] = Number((importances[f] / impTotal).toFixed(3));
    }

    return { label, predict, preds, mae, rmse, r2, trainMs: elapsedMs, importances };
  }

  function forecastHorizon(modelResult, history, sc, horizon = 15) {
    const latest = history[history.length - 1];
    let prev = latest.displacement_mm;
    const out = [];
    for (let k = 1; k <= horizon; k++) {
      const step = latest.step + k;
      const decay = Math.max(0.32, 1 - sc.degradationRate * (k * 1.4));
      const effStiff = Math.max(0.18, (sc.stiffnessPct / 100) * decay * (1 - 0.42 * (sc.crackPct / 100)));
      const load = sc.loadKn * (1 + 0.05 * Math.sin(step * 0.35));
      const strain = prev * 34.5 + load * 0.28 + (sc.crackPct / 100) * 115;
      const vib = (1.15 + (load / 520) * 1.1 + (1 - effStiff) * 4.2) * sc.vibrationBoost;

      const row = {
        load_kn: load,
        stiffness_ratio: effStiff,
        microstrain: strain,
        vibration_mms: vib,
        crack_severity: sc.crackPct / 100,
        prev_displacement_mm: prev,
      };
      const pred = Math.max(0.3, modelResult.predict(row) * (1 + sc.degradationRate * k * 0.65));
      const band = 0.25 + 0.055 * k;
      out.push({
        step,
        offset: k,
        predicted_mm: Number(pred.toFixed(3)),
        upper: Number((pred + band).toFixed(3)),
        lower: Number(Math.max(0.2, pred - band).toFixed(3)),
      });
      prev = pred;
    }
    return out;
  }

  function initApp() {
    const state = {
      history: generateBaseline(80),
      modelMode: 'Random Forest',
      scenario: { crackPct: 10, stiffnessPct: 90, loadKn: 430, vibrationBoost: 1.0, degradationRate: 0.004 },
      streamTimer: null,
    };

    const el = (id) => document.getElementById(id);

    function syncControlsToDom() {
      el('ctrl-crack').value = state.scenario.crackPct;
      el('val-crack').textContent = `${state.scenario.crackPct}%`;
      el('ctrl-stiffness').value = state.scenario.stiffnessPct;
      el('val-stiffness').textContent = `${state.scenario.stiffnessPct}%`;
      el('ctrl-load').value = state.scenario.loadKn;
      el('val-load').textContent = `${state.scenario.loadKn} kN`;
      el('ctrl-vib').value = state.scenario.vibrationBoost;
      el('val-vib').textContent = `${state.scenario.vibrationBoost.toFixed(2)}x`;
      el('ctrl-deg').value = state.scenario.degradationRate;
      el('val-deg').textContent = state.scenario.degradationRate.toFixed(3);
    }

    function ingestBatch(count) {
      let prev = state.history[state.history.length - 1].displacement_mm;
      const baseStep = state.history[state.history.length - 1].step;
      for (let i = 1; i <= count; i++) {
        const nextRow = computePhysicsReading(baseStep + i, state.scenario, prev);
        prev = nextRow.displacement_mm;
        state.history.push(nextRow);
      }
      renderAll();
    }

    function renderAll() {
      const latest = state.history[state.history.length - 1];
      const modelRes = trainEnsemble(state.history, state.modelMode);
      const forecast = forecastHorizon(modelRes, state.history, state.scenario, 15);
      const peakPred = Math.max(...forecast.map((f) => f.predicted_mm));

      // Warnings
      const alerts = [];
      let sev = 'nominal';
      if (latest.displacement_mm >= CRIT_LIMIT_MM || peakPred >= CRIT_LIMIT_MM) {
        sev = 'critical';
        alerts.push(`[CRITICAL] Peak predicted deflection (${peakPred.toFixed(2)} mm) exceeds ${CRIT_LIMIT_MM} mm limit.`);
      } else if (latest.displacement_mm >= SAFE_LIMIT_MM || peakPred >= SAFE_LIMIT_MM) {
        sev = 'warning';
        alerts.push(`[WARNING] Predicted deflection (${peakPred.toFixed(2)} mm) approaching safe limit (${SAFE_LIMIT_MM} mm).`);
      }
      if (latest.vibration_mms >= CRIT_VIB) {
        sev = 'critical';
        alerts.push(`[CRITICAL] Vibration anomaly (${latest.vibration_mms.toFixed(2)} mm/s >= ${CRIT_VIB} mm/s).`);
      } else if (latest.vibration_mms >= WARN_VIB) {
        if (sev === 'nominal') sev = 'warning';
        alerts.push(`[WARNING] Elevated harmonic vibration (${latest.vibration_mms.toFixed(2)} mm/s).`);
      }
      if (state.scenario.crackPct >= 25) {
        if (sev === 'nominal') sev = 'warning';
        alerts.push(`[WARNING] Crack development at ${state.scenario.crackPct}% reducing flexural rigidity.`);
      }
      if (alerts.length === 0) {
        alerts.push('[OK] All structural sensors and predicted deformations remain within elastic limits.');
      }

      const margin = Math.max(0, CRIT_LIMIT_MM - Math.max(latest.displacement_mm, peakPred * 0.92));
      const driftRate = Math.max(0.04, state.scenario.degradationRate * 12 + state.scenario.crackPct / 400);
      const rul = sev === 'critical' ? 4 : Math.min(500, Math.floor(margin / driftRate));

      // Update KPIs & badges
      const pill = el('global-status-badge');
      pill.className = `status-pill ${sev}`;
      pill.textContent = `SYSTEM STATUS: ${sev.toUpperCase()}`;

      el('kpi-health').textContent = `${latest.health_index.toFixed(1)} / 100`;
      el('kpi-disp').textContent = `${latest.displacement_mm.toFixed(2)} mm`;
      el('kpi-r2').textContent = modelRes.r2.toFixed(4);
      el('kpi-samples').textContent = String(state.history.length);
      el('kpi-rul').textContent = `${rul} steps`;

      el('twin-meta-caption').textContent = `Stiffness: ${(latest.stiffness_ratio * 100).toFixed(1)}% | Crack: ${state.scenario.crackPct}% | Load: ${latest.load_kn.toFixed(0)} kN`;

      // Section 3 sensor cards
      const sStatus = (v, w, c) => (v >= c ? 'CRITICAL' : v >= w ? 'WARNING' : 'ONLINE');
      const sensors = [
        { name: 'FBG Strain Gauge', val: `${latest.microstrain.toFixed(1)} µε`, meta: `SG-01 • ${sStatus(latest.microstrain, 520, 740)}` },
        { name: 'Laser LVDT Sensor', val: `${latest.displacement_mm.toFixed(2)} mm`, meta: `LVDT-02 • ${sStatus(latest.displacement_mm, SAFE_LIMIT_MM, CRIT_LIMIT_MM)}` },
        { name: 'Tri-Axial Vibration', val: `${latest.vibration_mms.toFixed(2)} mm/s`, meta: `ACC-03 • ${sStatus(latest.vibration_mms, WARN_VIB, CRIT_VIB)}` },
        { name: 'Bridge Load Cell', val: `${latest.load_kn.toFixed(1)} kN`, meta: `LC-04 • ${sStatus(latest.load_kn, 560, 720)}` },
      ];
      el('sensor-cards-grid').innerHTML = sensors.map((s) => `<div class="kpi-card"><span>${s.name}</span><strong>${s.val}</strong><small>${s.meta}</small></div>`).join('');

      // Section 4 & 5 KPIs
      el('ai-model-label').textContent = modelRes.label;
      el('pred-5').textContent = `${forecast[4].predicted_mm.toFixed(2)} mm`;
      el('pred-10').textContent = `${forecast[9].predicted_mm.toFixed(2)} mm`;
      el('pred-15').textContent = `${forecast[14].predicted_mm.toFixed(2)} mm`;
      el('retrain-meta').textContent = `Trained on ${state.history.length} samples in ${modelRes.trainMs.toFixed(1)} ms`;

      // Section 6 summary
      el('sum-crack').textContent = `${state.scenario.crackPct}%`;
      el('sum-stiff').textContent = `${state.scenario.stiffnessPct}%`;
      el('sum-load').textContent = `${state.scenario.loadKn} kN`;
      el('sum-vib').textContent = `${state.scenario.vibrationBoost.toFixed(2)}x`;
      el('sum-deg').textContent = `${state.scenario.degradationRate.toFixed(3)}/step`;

      // Section 8 & 9
      const warnBox = el('warning-box');
      warnBox.className = `warning-box ${sev}`;
      el('warning-title').textContent = `Predictive Maintenance Status: ${sev.toUpperCase()} | Peak Forecast: ${peakPred.toFixed(2)} mm | RUL: ${rul} steps`;
      el('warning-list').innerHTML = alerts.map((a) => `<li>${a}</li>`).join('');

      el('perf-mae').textContent = `${modelRes.mae.toFixed(4)} mm`;
      el('perf-rmse').textContent = `${modelRes.rmse.toFixed(4)} mm`;
      el('perf-r2').textContent = modelRes.r2.toFixed(4);
      el('perf-ms').textContent = `${modelRes.trainMs.toFixed(1)} ms`;

      // Section 10 table
      el('history-tbody').innerHTML = state.history.slice(-20).reverse().map((r, i) => {
        const predIdx = state.history.length - 1 - i;
        return `<tr>
          <td>${r.step}</td><td>${r.load_kn}</td><td>${(r.stiffness_ratio * 100).toFixed(1)}%</td>
          <td>${(r.crack_severity * 100).toFixed(0)}%</td><td>${r.microstrain}</td><td>${r.vibration_mms}</td>
          <td>${r.displacement_mm}</td><td>${modelRes.preds[predIdx]}</td><td>${r.health_index}</td>
        </tr>`;
      }).join('');

      if (typeof Plotly === 'undefined') return;
      renderCharts(latest, modelRes, forecast);
    }

    function renderCharts(latest, modelRes, forecast) {
      const darkLayout = {
        paper_bgcolor: 'rgba(0,0,0,0)',
        plot_bgcolor: 'rgba(7,11,20,0.45)',
        font: { color: '#e2e8f0', size: 11 },
        margin: { l: 42, r: 16, t: 32, b: 36 },
      };

      // 3D Structure
      const xs = Array.from({ length: 13 }, (_, i) => (i * 100) / 12);
      const sag = Math.min(4.2, latest.displacement_mm * 0.22);
      const zDeck = xs.map((x) => -sag * Math.sin((Math.PI * x) / 100));
      const zTop = zDeck.map((z) => 8 + z * 0.85);
      const stress = xs.map((x) => Math.sin((Math.PI * x) / 100) * (latest.displacement_mm / CRIT_LIMIT_MM + state.scenario.crackPct / 120));

      Plotly.react('plot-3d', [
        { x: xs, y: xs.map(() => 0), z: zDeck, type: 'scatter3d', mode: 'lines+markers', name: 'Front Girder', line: { width: 7, color: stress, colorscale: 'Turbo', cmin: 0, cmax: 1.2 }, marker: { size: 4, color: stress, colorscale: 'Turbo' } },
        { x: xs, y: xs.map(() => 12), z: zDeck, type: 'scatter3d', mode: 'lines+markers', name: 'Rear Girder', line: { width: 7, color: stress, colorscale: 'Turbo', cmin: 0, cmax: 1.2 }, marker: { size: 4, color: stress, colorscale: 'Turbo' } },
        { x: xs.slice(1, -1), y: xs.slice(1, -1).map(() => 0), z: zTop.slice(1, -1), type: 'scatter3d', mode: 'lines', showlegend: false, line: { width: 4, color: '#38bdf8' } },
        { x: xs.slice(1, -1), y: xs.slice(1, -1).map(() => 12), z: zTop.slice(1, -1), type: 'scatter3d', mode: 'lines', showlegend: false, line: { width: 4, color: '#38bdf8' } },
        { x: [50, 50], y: [6, 6], z: [zDeck[6] + 4.5, zDeck[6] + 0.4], type: 'scatter3d', mode: 'lines+markers+text', text: [`Load ${latest.load_kn.toFixed(0)} kN`, ''], name: 'Applied Load', line: { width: 6, color: '#f43f5e' }, marker: { size: 5, color: '#f43f5e' } },
      ], {
        ...darkLayout,
        margin: { l: 0, r: 0, t: 24, b: 0 },
        scene: {
          xaxis: { title: 'Span (m)', gridcolor: '#1e293b' },
          yaxis: { title: 'Width (m)', gridcolor: '#1e293b' },
          zaxis: { title: 'Deflection', range: [-8, 10], gridcolor: '#1e293b' },
          aspectmode: 'manual',
          aspectratio: { x: 2.2, y: 0.7, z: 0.8 },
        },
      });

      // Deflection Gauge
      Plotly.react('plot-gauge', [{
        type: 'indicator',
        mode: 'gauge+number+delta',
        value: latest.displacement_mm,
        delta: { reference: SAFE_LIMIT_MM },
        title: { text: 'Midspan Deflection (mm)' },
        gauge: {
          axis: { range: [0, 24] },
          bar: { color: '#06b6d4' },
          steps: [
            { range: [0, SAFE_LIMIT_MM], color: 'rgba(16,185,129,0.22)' },
            { range: [SAFE_LIMIT_MM, CRIT_LIMIT_MM], color: 'rgba(245,158,11,0.25)' },
            { range: [CRIT_LIMIT_MM, 24], color: 'rgba(239,68,68,0.28)' },
          ],
          threshold: { line: { color: '#ef4444', width: 3 }, value: CRIT_LIMIT_MM },
        },
      }], darkLayout);

      // Waveforms + FFT
      const recent = state.history.slice(-45);
      Plotly.react('plot-waveform', [
        { x: recent.map((r) => r.step), y: recent.map((r) => r.microstrain), name: 'Strain (µε)', line: { color: '#10b981', width: 2 } },
        { x: recent.map((r) => r.step), y: recent.map((r) => r.vibration_mms * 45), name: 'Vibration ×45', line: { color: '#38bdf8', width: 2 } },
      ], { ...darkLayout, title: 'Live Sensor Channels' });

      const f0 = Math.max(4.2, 11.5 - state.scenario.crackPct * 0.07);
      const freqs = Array.from({ length: 50 }, (_, i) => i + 1);
      const amps = freqs.map((f) => Number((latest.vibration_mms * (Math.exp(-Math.pow(f - f0, 2) / 3) + 0.45 * Math.exp(-Math.pow(f - f0 * 2.1, 2) / 4))).toFixed(3)));
      Plotly.react('plot-fft', [{ x: freqs, y: amps, fill: 'tozeroy', line: { color: '#22d3ee', width: 2 }, name: 'PSD' }], { ...darkLayout, title: 'Vibration FFT Spectrum (Hz)' });

      // Forecast Graph (+5, +10, +15)
      const histTail = state.history.slice(-28);
      Plotly.react('plot-forecast', [
        { x: histTail.map((r) => r.step), y: histTail.map((r) => r.displacement_mm), name: 'Actual Deformation', line: { color: '#38bdf8', width: 2.5 } },
        { x: forecast.map((f) => f.step), y: forecast.map((f) => f.predicted_mm), name: 'Predicted (+15 Steps)', line: { color: '#f59e0b', width: 3, dash: 'dash' } },
        { x: [...forecast.map((f) => f.step), ...forecast.slice().reverse().map((f) => f.step)], y: [...forecast.map((f) => f.upper), ...forecast.slice().reverse().map((f) => f.lower)], fill: 'toself', fillcolor: 'rgba(245,158,11,0.16)', line: { color: 'transparent' }, name: 'Uncertainty Band' },
      ], {
        ...darkLayout,
        title: 'Multi-Step Deformation Prediction (+5, +10, +15 Steps)',
        shapes: [
          { type: 'line', xref: 'paper', x0: 0, x1: 1, y0: SAFE_LIMIT_MM, y1: SAFE_LIMIT_MM, line: { color: '#fbbf24', dash: 'dot' } },
          { type: 'line', xref: 'paper', x0: 0, x1: 1, y0: CRIT_LIMIT_MM, y1: CRIT_LIMIT_MM, line: { color: '#ef4444', dash: 'dash' } },
        ],
      });

      // Actual vs Predicted
      Plotly.react('plot-avp', [
        { x: state.history.map((r) => r.step), y: state.history.map((r) => r.displacement_mm), name: 'Actual (mm)', line: { color: '#60a5fa', width: 2 } },
        { x: state.history.map((r) => r.step), y: modelRes.preds, name: 'Predicted (mm)', line: { color: '#f43f5e', width: 2, dash: 'dot' } },
      ], { ...darkLayout, title: 'Actual vs. Predicted Deformation' });

      // Structural Heatmap
      const win = state.history.slice(-20);
      const nodes = Array.from({ length: 10 }, (_, idx) => `N${idx} (${Math.round((idx / 9) * 100)}%)`);
      const zMatrix = nodes.map((_, idx) => win.map((r) => Number((Math.sin((Math.PI * idx) / 9) * r.displacement_mm).toFixed(2))));
      Plotly.react('plot-heatmap', [{ z: zMatrix, x: win.map((r) => String(r.step)), y: nodes, type: 'heatmap', colorscale: 'Turbo' }], { ...darkLayout, title: 'Spatial-Temporal Deformation Heatmap (mm)' });

      // Warning vibration timeline
      const vibTail = state.history.slice(-35);
      Plotly.react('plot-warning-vib', [{ x: vibTail.map((r) => r.step), y: vibTail.map((r) => r.vibration_mms), line: { color: '#34d399', width: 2.5 }, name: 'Vibration' }], {
        ...darkLayout,
        title: 'Vibration Anomaly Monitor (mm/s)',
        shapes: [
          { type: 'line', xref: 'paper', x0: 0, x1: 1, y0: WARN_VIB, y1: WARN_VIB, line: { color: '#fbbf24', dash: 'dot' } },
          { type: 'line', xref: 'paper', x0: 0, x1: 1, y0: CRIT_VIB, y1: CRIT_VIB, line: { color: '#ef4444', dash: 'dash' } },
        ],
      });

      // Feature Importance
      const keys = Object.keys(modelRes.importances);
      Plotly.react('plot-importance', [{ x: keys.map((k) => modelRes.importances[k]), y: keys, type: 'bar', orientation: 'h', marker: { color: '#06b6d4' } }], { ...darkLayout, margin: { l: 130, r: 20, t: 32, b: 36 }, title: 'Self-Learning Feature Importance' });
    }

    // Bind interactive controls
    el('model-select').addEventListener('change', (e) => { state.modelMode = e.target.value; renderAll(); });
    ['crack', 'stiffness', 'load', 'vib', 'deg'].forEach((key) => {
      const mapField = { crack: 'crackPct', stiffness: 'stiffnessPct', load: 'loadKn', vib: 'vibrationBoost', deg: 'degradationRate' }[key];
      el(`ctrl-${key}`).addEventListener('input', (e) => {
        state.scenario[mapField] = Number(e.target.value);
        syncControlsToDom();
        renderAll();
      });
    });

    el('preset-nominal').addEventListener('click', () => {
      state.scenario = { crackPct: 5, stiffnessPct: 95, loadKn: 360, vibrationBoost: 1.0, degradationRate: 0.002 };
      syncControlsToDom();
      renderAll();
    });
    el('preset-damage').addEventListener('click', () => {
      state.scenario = { crackPct: 42, stiffnessPct: 58, loadKn: 640, vibrationBoost: 1.65, degradationRate: 0.015 };
      syncControlsToDom();
      renderAll();
    });
    el('ingest-10-btn').addEventListener('click', () => ingestBatch(10));
    el('ingest-25-btn').addEventListener('click', () => ingestBatch(25));
    el('reset-btn').addEventListener('click', () => { state.history = generateBaseline(80); renderAll(); });

    el('auto-stream-btn').addEventListener('click', () => {
      const btn = el('auto-stream-btn');
      if (state.streamTimer) {
        clearInterval(state.streamTimer);
        state.streamTimer = null;
        btn.textContent = 'Start Live Telemetry Stream';
      } else {
        btn.textContent = 'Pause Live Telemetry Stream';
        state.streamTimer = setInterval(() => ingestBatch(1), 1500);
      }
    });

    el('download-csv-btn').addEventListener('click', () => {
      const hdr = 'step,load_kn,stiffness_ratio,crack_severity,microstrain,vibration_mms,displacement_mm,health_index\n';
      const body = state.history.map((r) => `${r.step},${r.load_kn},${r.stiffness_ratio},${r.crack_severity},${r.microstrain},${r.vibration_mms},${r.displacement_mm},${r.health_index}`).join('\n');
      const blob = new Blob([hdr + body], { type: 'text/csv' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'ssbt_structural_monitoring_history.csv';
      a.click();
    });

    el('download-md-btn').addEventListener('click', () => {
      const latest = state.history[state.history.length - 1];
      const text = `# SSBT Structural Inspection Report\n- Samples: ${state.history.length}\n- Deflection: ${latest.displacement_mm} mm\n- Health Index: ${latest.health_index}/100\n`;
      const blob = new Blob([text], { type: 'text/markdown' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'ssbt_inspection_report.md';
      a.click();
    });

    syncControlsToDom();
    window.addEventListener('load', renderAll);
    renderAll();
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', initApp);
  }
})();
