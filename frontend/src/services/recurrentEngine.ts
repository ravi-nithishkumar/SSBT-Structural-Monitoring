import type { AIPredictionPoint, AIRunResult, ModelType, SensorReading } from '../types/shm';

function sigmoid(x: number): number {
  if (x > 20) return 1;
  if (x < -20) return 0;
  return 1 / (1 + Math.exp(-x));
}

function tanhAct(x: number): number {
  if (x > 15) return 1;
  if (x < -15) return -1;
  return Math.tanh(x);
}

function clip(v: number, lim = 1.5): number {
  return Math.max(-lim, Math.min(lim, v));
}

// Deterministic Mulberry32 PRNG for reproducible weight initialization
function makeRng(seed = 42): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randMatrix(rows: number, cols: number, scale: number, rng: () => number): number[][] {
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => (rng() * 2 - 1) * scale)
  );
}

function zeros(len: number): number[] {
  return new Array<number>(len).fill(0);
}

function matVecAdd(W: number[][], x: number[], U: number[][], h: number[], b: number[]): number[] {
  const out = new Array<number>(W.length);
  for (let i = 0; i < W.length; i++) {
    let sum = b[i];
    const wi = W[i];
    for (let j = 0; j < x.length; j++) sum += wi[j] * x[j];
    const ui = U[i];
    for (let j = 0; j < h.length; j++) sum += ui[j] * h[j];
    out[i] = sum;
  }
  return out;
}

export function computeRegressionMetrics(actual: number[], predicted: number[]) {
  const n = actual.length;
  if (n === 0 || n !== predicted.length) {
    return { mae: 0, rmse: 0, mape_pct: 0, r2_score: 0 };
  }
  let sumAbs = 0;
  let sumSq = 0;
  let sumPct = 0;
  const meanAct = actual.reduce((a, b) => a + b, 0) / n;
  let ssTot = 0;

  for (let i = 0; i < n; i++) {
    const err = actual[i] - predicted[i];
    sumAbs += Math.abs(err);
    sumSq += err * err;
    sumPct += Math.abs(err) / Math.max(Math.abs(actual[i]), 1e-6);
    ssTot += (actual[i] - meanAct) ** 2;
  }

  const r2 = ssTot > 1e-10 ? 1 - sumSq / ssTot : 0;
  return {
    mae: Number((sumAbs / n).toFixed(4)),
    rmse: Number(Math.sqrt(sumSq / n).toFixed(4)),
    mape_pct: Number(((sumPct / n) * 100).toFixed(2)),
    r2_score: Number(Math.max(-5, Math.min(1, r2)).toFixed(4)),
  };
}

interface RecurrentLayerWeights {
  // For LSTM: 4 gates [i, f, g, o]; for GRU: 3 gates [z, r, n]
  gates: number;
  W: number[][][]; // [gate][H][1]
  U: number[][][]; // [gate][H][H]
  b: number[][];   // [gate][H]
  Wy: number[];    // [H]
  by: number;
}

function initWeights(modelType: ModelType, H: number): RecurrentLayerWeights {
  const rng = makeRng(modelType === 'LSTM' ? 2026 : 4096);
  const gates = modelType === 'LSTM' ? 4 : 3;
  const scale = Math.sqrt(2 / (H + 1));
  return {
    gates,
    W: Array.from({ length: gates }, () => randMatrix(H, 1, scale, rng)),
    U: Array.from({ length: gates }, () => randMatrix(H, H, scale * 0.7, rng)),
    b: Array.from({ length: gates }, () => zeros(H)),
    Wy: Array.from({ length: H }, () => (rng() * 2 - 1) * scale),
    by: 0,
  };
}

function forwardSequence(
  seq: number[],
  w: RecurrentLayerWeights,
  modelType: ModelType,
  H: number
) {
  let h = zeros(H);
  let c = zeros(H);
  const cache: Array<{
    x: number;
    hPrev: number[];
    cPrev: number[];
    gatesAct: number[][];
    cCurr: number[];
    hCurr: number[];
  }> = [];

  for (let t = 0; t < seq.length; t++) {
    const x = seq[t];
    const hPrev = h;
    const cPrev = c;

    if (modelType === 'LSTM') {
      const iPre = matVecAdd(w.W[0], [x], w.U[0], hPrev, w.b[0]);
      const fPre = matVecAdd(w.W[1], [x], w.U[1], hPrev, w.b[1]);
      const gPre = matVecAdd(w.W[2], [x], w.U[2], hPrev, w.b[2]);
      const oPre = matVecAdd(w.W[3], [x], w.U[3], hPrev, w.b[3]);

      const iG = iPre.map(sigmoid);
      const fG = fPre.map((v) => sigmoid(v + 0.5)); // forget bias +0.5
      const gG = gPre.map(tanhAct);
      const oG = oPre.map(sigmoid);

      const cCurr = new Array<number>(H);
      const hCurr = new Array<number>(H);
      for (let k = 0; k < H; k++) {
        cCurr[k] = fG[k] * cPrev[k] + iG[k] * gG[k];
        hCurr[k] = oG[k] * tanhAct(cCurr[k]);
      }
      c = cCurr;
      h = hCurr;
      cache.push({ x, hPrev, cPrev, gatesAct: [iG, fG, gG, oG], cCurr, hCurr });
    } else {
      // GRU
      const zPre = matVecAdd(w.W[0], [x], w.U[0], hPrev, w.b[0]);
      const rPre = matVecAdd(w.W[1], [x], w.U[1], hPrev, w.b[1]);
      const zG = zPre.map(sigmoid);
      const rG = rPre.map(sigmoid);

      const rh = hPrev.map((hv, k) => hv * rG[k]);
      const nPre = matVecAdd(w.W[2], [x], w.U[2], rh, w.b[2]);
      const nG = nPre.map(tanhAct);

      const hCurr = new Array<number>(H);
      for (let k = 0; k < H; k++) {
        hCurr[k] = (1 - zG[k]) * nG[k] + zG[k] * hPrev[k];
      }
      h = hCurr;
      cache.push({ x, hPrev, cPrev, gatesAct: [zG, rG, nG], cCurr: cPrev, hCurr });
    }
  }

  let yHat = w.by;
  for (let k = 0; k < H; k++) yHat += w.Wy[k] * h[k];
  return { yHat, hLast: h, cache };
}

/**
 * Train an actual LSTM or GRU network using Backpropagation Through Time (BPTT) + SGD/Momentum
 * in pure TypeScript on a chronological train/test split.
 */
export function trainRecurrentBPTT(
  structureId: string,
  readings: SensorReading[],
  modelType: ModelType,
  seqLength: number,
  hiddenUnits: number,
  epochs: number
): AIRunResult {
  const validated = readings.filter((r) => Boolean(r.validated));
  if (validated.length < seqLength + 3) {
    throw new Error(
      `At least ${seqLength + 3} validated readings are required for train/test evaluation (found ${validated.length}).`
    );
  }

  const disps = validated.map((r) => r.displacement_mm);
  const dMin = Math.min(...disps);
  const dMax = Math.max(...disps);
  const span = Math.max(dMax - dMin, 1e-4);
  const scaled = disps.map((d) => (d - dMin) / span);

  const sequences: number[][] = [];
  const targets: number[] = [];
  const timestamps: string[] = [];
  for (let i = 0; i < scaled.length - seqLength; i++) {
    sequences.push(scaled.slice(i, i + seqLength));
    targets.push(scaled[i + seqLength]);
    timestamps.push(validated[i + seqLength].timestamp_utc);
  }

  const totalSeq = sequences.length;
  const splitIdx = Math.max(2, Math.min(totalSeq - 1, Math.floor(totalSeq * 0.7)));

  const H = Math.max(4, Math.min(32, hiddenUnits));
  const w = initWeights(modelType, H);
  const lr = 0.035;
  const lossHistory: Array<{ epoch: number; loss: number }> = [];

  for (let ep = 1; ep <= epochs; ep++) {
    let epLoss = 0;
    for (let s = 0; s < splitIdx; s++) {
      const seq = sequences[s];
      const yTrue = targets[s];
      const { yHat, hLast, cache } = forwardSequence(seq, w, modelType, H);
      const dLoss = clip(yHat - yTrue, 1.0);
      epLoss += 0.5 * (yHat - yTrue) ** 2;

      // Output layer gradient
      let dhNext = new Array<number>(H);
      for (let k = 0; k < H; k++) {
        dhNext[k] = clip(dLoss * w.Wy[k]);
        w.Wy[k] -= lr * clip(dLoss * hLast[k]);
      }
      w.by -= lr * dLoss;

      // BPTT through sequence steps
      let dcNext = zeros(H);
      for (let t = seq.length - 1; t >= 0; t--) {
        const st = cache[t];
        const dh = dhNext;
        const dhPrev = zeros(H);

        if (modelType === 'LSTM') {
          const [iG, fG, gG, oG] = st.gatesAct;
          const dc = zeros(H);
          const dPre = [zeros(H), zeros(H), zeros(H), zeros(H)];
          for (let k = 0; k < H; k++) {
            const tanhC = tanhAct(st.cCurr[k]);
            const doG = dh[k] * tanhC;
            dc[k] = dh[k] * oG[k] * (1 - tanhC * tanhC) + dcNext[k];
            dPre[3][k] = clip(doG * oG[k] * (1 - oG[k]));
            dPre[2][k] = clip(dc[k] * iG[k] * (1 - gG[k] * gG[k]));
            dPre[0][k] = clip(dc[k] * gG[k] * iG[k] * (1 - iG[k]));
            dPre[1][k] = clip(dc[k] * st.cPrev[k] * fG[k] * (1 - fG[k]));
            dcNext[k] = clip(dc[k] * fG[k]);
          }
          for (let gate = 0; gate < 4; gate++) {
            for (let k = 0; k < H; k++) {
              const gVal = dPre[gate][k];
              w.b[gate][k] -= lr * gVal;
              w.W[gate][k][0] -= lr * clip(gVal * st.x);
              for (let j = 0; j < H; j++) {
                dhPrev[j] += gVal * w.U[gate][k][j];
                w.U[gate][k][j] -= lr * clip(gVal * st.hPrev[j]);
              }
            }
          }
        } else {
          // GRU BPTT
          const [zG, rG, nG] = st.gatesAct;
          const dzPre = zeros(H);
          const dnPre = zeros(H);
          const drh = zeros(H);

          for (let k = 0; k < H; k++) {
            dzPre[k] = clip(dh[k] * (st.hPrev[k] - nG[k]) * zG[k] * (1 - zG[k]));
            dnPre[k] = clip(dh[k] * (1 - zG[k]) * (1 - nG[k] * nG[k]));
            dhPrev[k] += dh[k] * zG[k];
          }
          for (let k = 0; k < H; k++) {
            w.b[0][k] -= lr * dzPre[k];
            w.W[0][k][0] -= lr * clip(dzPre[k] * st.x);
            w.b[2][k] -= lr * dnPre[k];
            w.W[2][k][0] -= lr * clip(dnPre[k] * st.x);
            for (let j = 0; j < H; j++) {
              dhPrev[j] += dzPre[k] * w.U[0][k][j];
              w.U[0][k][j] -= lr * clip(dzPre[k] * st.hPrev[j]);
              drh[j] += dnPre[k] * w.U[2][k][j];
              w.U[2][k][j] -= lr * clip(dnPre[k] * (rG[j] * st.hPrev[j]));
            }
          }
          for (let k = 0; k < H; k++) {
            const drPre = clip(drh[k] * st.hPrev[k] * rG[k] * (1 - rG[k]));
            dhPrev[k] += drh[k] * rG[k];
            w.b[1][k] -= lr * drPre;
            w.W[1][k][0] -= lr * clip(drPre * st.x);
            for (let j = 0; j < H; j++) {
              dhPrev[j] += drPre * w.U[1][k][j];
              w.U[1][k][j] -= lr * clip(drPre * st.hPrev[j]);
            }
          }
        }
        dhNext = dhPrev.map((v) => clip(v));
      }
    }
    lossHistory.push({ epoch: ep, loss: Number((epLoss / splitIdx).toFixed(6)) });
  }

  // Evaluate predictions across full chronological set (tracking Train vs Holdout Test separately)
  const allActual: number[] = [];
  const allPred: number[] = [];
  const trainAct: number[] = [];
  const trainPred: number[] = [];
  const testAct: number[] = [];
  const testPred: number[] = [];
  const points: AIPredictionPoint[] = [];

  for (let i = 0; i < totalSeq; i++) {
    const { yHat } = forwardSequence(sequences[i], w, modelType, H);
    const actMm = Number((targets[i] * span + dMin).toFixed(4));
    const predMm = Number((yHat * span + dMin).toFixed(4));
    const err = Number((actMm - predMm).toFixed(4));
    const split: 'train' | 'test' = i < splitIdx ? 'train' : 'test';

    allActual.push(actMm);
    allPred.push(predMm);
    if (split === 'train') {
      trainAct.push(actMm);
      trainPred.push(predMm);
    } else {
      testAct.push(actMm);
      testPred.push(predMm);
    }

    points.push({
      step: i + 1,
      timestamp_utc: timestamps[i],
      split,
      actual_mm: actMm,
      predicted_mm: predMm,
      error_mm: err,
      abs_error_mm: Number(Math.abs(err).toFixed(4)),
    });
  }

  const overallMetrics = computeRegressionMetrics(allActual, allPred);
  const trainMetrics = computeRegressionMetrics(trainAct, trainPred);
  const testMetrics = computeRegressionMetrics(testAct, testPred);

  // One-step-ahead forecast from latest validated window
  const latestWindow = scaled.slice(scaled.length - seqLength);
  const { yHat: nextScaled } = forwardSequence(latestWindow, w, modelType, H);
  const nextStepMm = Number((nextScaled * span + dMin).toFixed(4));

  return {
    structure_id: structureId,
    model_type: modelType,
    engine_mode: modelType === 'LSTM' ? 'browser_bptt_lstm' : 'browser_bptt_gru',
    seq_length: seqLength,
    hidden_units: H,
    epochs,
    mae: overallMetrics.mae,
    rmse: overallMetrics.rmse,
    mape_pct: overallMetrics.mape_pct,
    r2_score: overallMetrics.r2_score,
    train_mae: trainMetrics.mae,
    test_mae: testMetrics.mae,
    test_rmse: testMetrics.rmse,
    loss_history: lossHistory,
    sample_count: points.length,
    next_step_forecast_mm: nextStepMm,
    predictions: points,
    created_at: new Date().toISOString(),
  };
}
