import type {
  AIRunResult,
  ConstructionStage,
  FEMMember,
  ModelType,
  SSBTTransferParams,
  SSBTTransferResult,
  Structure,
  StructureDashboard,
} from '../types/shm';
import {
  classifyHealthStatusLocal,
  computeDeviationsLocal,
  computeExistingBaselineLocal,
  computeSSBTTransferLocal,
  evaluateFEMLocal,
  evaluateQuarantineLocal,
  runLocalSequencePredictor,
  summarizeHealthLocal,
} from './ssbtMath.ts';

export type BackendMode = 'fastapi_sqlite' | 'local_simulation_fallback';

let authTokenProvider: (() => Promise<string | null>) | null = null;

export function setAuthTokenProvider(provider: (() => Promise<string | null>) | null): void {
  authTokenProvider = provider;
}

export async function getAuthHeaders(): Promise<Record<string, string>> {
  if (!authTokenProvider) return {};
  const token = await authTokenProvider();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

const API_BASE = (
  typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_API_BASE_URL ?? '' : ''
).replace(/\/$/, '');
const apiUrl = (path: string) => `${API_BASE}${path}`;

// Initial seeded simulated state matching sample_datasets/ for standalone browser use
function createInitialLocalState(): Record<string, StructureDashboard> {
  const s1: Structure = {
    id: 'STR-NEW-001',
    name: '4-Story RC Moment Frame (Prototype A)',
    structure_type: 'new',
    typology: '4-Story Reinforced Concrete Moment Frame',
    location: 'Simulated Testbed Zone A',
    thermal_ref_c: 20,
    thermal_beta_disp: 0.045,
    thermal_beta_strain: 4.2,
    baseline_status: 'transferred',
    is_simulated: true,
    created_at: '2026-02-01T08:00:00Z',
  };

  const stages1: ConstructionStage[] = [
    {
      id: 1,
      structure_id: 'STR-NEW-001',
      stage_order: 1,
      stage_key: 'foundation',
      stage_name: 'Foundation Stage',
      recorded_date: '2026-02-10',
      displacement_mm: 0.85,
      strain_ue: 38.4,
      vibration_hz: 14.2,
      temperature_c: 21.5,
      fem_displacement_mm: 0.8,
      fem_frequency_hz: 14.5,
      concrete_maturity_pct: 82,
      confidence_weight: 0.15,
      notes: 'Mat foundation curing complete; minimal dead load.',
    },
    {
      id: 2,
      structure_id: 'STR-NEW-001',
      stage_order: 2,
      stage_key: 'column_beam',
      stage_name: 'Column & Beam Construction',
      recorded_date: '2026-04-18',
      displacement_mm: 2.15,
      strain_ue: 112.0,
      vibration_hz: 9.8,
      temperature_c: 24.0,
      fem_displacement_mm: 2.05,
      fem_frequency_hz: 10.1,
      concrete_maturity_pct: 91,
      confidence_weight: 0.25,
      notes: 'Primary vertical and lateral frame erected up to Level 4.',
    },
    {
      id: 3,
      structure_id: 'STR-NEW-001',
      stage_order: 3,
      stage_key: 'slab',
      stage_name: 'Slab Construction',
      recorded_date: '2026-06-22',
      displacement_mm: 3.92,
      strain_ue: 196.5,
      vibration_hz: 6.9,
      temperature_c: 27.8,
      fem_displacement_mm: 3.78,
      fem_frequency_hz: 7.1,
      concrete_maturity_pct: 96,
      confidence_weight: 0.3,
      notes: 'All composite floor slabs poured and post-tensioned.',
    },
    {
      id: 4,
      structure_id: 'STR-NEW-001',
      stage_order: 4,
      stage_key: 'completion',
      stage_name: 'Structural Completion',
      recorded_date: '2026-08-30',
      displacement_mm: 4.68,
      strain_ue: 242.0,
      vibration_hz: 5.85,
      temperature_c: 25.2,
      fem_displacement_mm: 4.55,
      fem_frequency_hz: 5.95,
      concrete_maturity_pct: 100,
      confidence_weight: 0.3,
      notes: 'Facade cladding and MEP superimposed dead load applied.',
    },
  ];

  const readings1 = [
    { ts: '2026-09-05T08:00:00Z', d: 4.92, s: 256.2, f: 5.79, t: 22.1, v: true },
    { ts: '2026-09-12T08:00:00Z', d: 4.98, s: 259.1, f: 5.78, t: 23.0, v: true },
    { ts: '2026-09-19T08:00:00Z', d: 5.04, s: 261.4, f: 5.76, t: 23.8, v: true },
    { ts: '2026-09-26T08:00:00Z', d: 5.01, s: 260.0, f: 5.77, t: 22.5, v: true },
    { ts: '2026-10-03T08:00:00Z', d: 5.09, s: 264.5, f: 5.75, t: 21.8, v: true },
    { ts: '2026-10-10T08:00:00Z', d: 5.14, s: 266.8, f: 5.73, t: 21.0, v: true },
    { ts: '2026-10-17T08:00:00Z', d: 5.18, s: 268.1, f: 5.72, t: 20.4, v: true },
    { ts: '2026-10-24T08:00:00Z', d: 5.26, s: 272.9, f: 5.68, t: 19.6, v: true },
    { ts: '2026-10-31T08:00:00Z', d: 5.34, s: 276.4, f: 5.65, t: 19.2, v: true },
    { ts: '2026-11-07T08:00:00Z', d: 5.42, s: 280.1, f: 5.61, t: 18.8, v: true },
    { ts: '2026-11-14T08:00:00Z', d: 5.56, s: 286.0, f: 5.55, t: 18.5, v: true },
    { ts: '2026-11-21T08:00:00Z', d: 5.71, s: 292.4, f: 5.48, t: 18.0, v: false },
  ].map((r, idx) => ({
    id: idx + 1,
    structure_id: 'STR-NEW-001',
    device_id: 'ESP32-SIM-01',
    source_type: 'simulated',
    timestamp_utc: r.ts,
    displacement_mm: r.d,
    strain_ue: r.s,
    vibration_hz: r.f,
    vibration_rms_g: 0.013,
    temperature_c: r.t,
    validated: r.v,
    quarantine_status: (r.v ? 'validated' : 'pending_review') as 'validated' | 'pending_review',
    validation_notes: r.v ? 'Pre-validated simulated baseline sample' : 'Awaiting engineer verification before retraining',
  }));

  const ssbt1 = computeSSBTTransferLocal(
    stages1,
    20,
    0.045,
    4.2,
    {
      gamma_disp: 1.05,
      gamma_strain: 1.04,
      delta_disp_commissioning_mm: 0.35,
      delta_strain_commissioning_ue: 18.0,
      eta_boundary: 0.98,
    },
    readings1
  );

  const baseline1 = {
    id: 1,
    structure_id: 'STR-NEW-001',
    workflow_mode: 'ssbt_new' as const,
    const_disp_mm: ssbt1.const_disp_mm,
    const_strain_ue: ssbt1.const_strain_ue,
    const_stiffness_proxy: ssbt1.const_stiffness_proxy,
    op_disp_mm: ssbt1.op_disp_mm,
    op_strain_ue: ssbt1.op_strain_ue,
    op_freq_hz: ssbt1.op_freq_hz,
    op_stiffness_proxy: ssbt1.op_stiffness_proxy,
    transfer_confidence: ssbt1.transfer_confidence,
    params: {
      gamma_disp: 1.05,
      gamma_strain: 1.04,
      delta_disp_commissioning_mm: 0.35,
      delta_strain_commissioning_ue: 18.0,
      eta_boundary: 0.98,
    },
    created_at: '2026-09-01T09:00:00Z',
  };

  const fem1 = evaluateFEMLocal('STR-NEW-001', 32.0, 0.96, 5.95, 5.79, [
    { id: 'C1-L1', type: 'Column', label: 'Corner Column L1-A', nominal_ei: 1.0, calibrated_ei: 0.97, fem_disp_mm: 1.12, measured_disp_mm: 1.15 },
    { id: 'C2-L1', type: 'Column', label: 'Interior Column L1-B', nominal_ei: 1.0, calibrated_ei: 0.96, fem_disp_mm: 1.05, measured_disp_mm: 1.09 },
    { id: 'B1-L2', type: 'Beam', label: 'Primary Girder L2', nominal_ei: 1.0, calibrated_ei: 0.95, fem_disp_mm: 2.48, measured_disp_mm: 2.61 },
    { id: 'B2-L3', type: 'Beam', label: 'Primary Girder L3', nominal_ei: 1.0, calibrated_ei: 0.93, fem_disp_mm: 3.74, measured_disp_mm: 3.98 },
    { id: 'S1-L4', type: 'Slab', label: 'Roof Slab Midspan L4', nominal_ei: 1.0, calibrated_ei: 0.91, fem_disp_mm: 4.55, measured_disp_mm: 4.92 },
  ]);

  const devs1 = computeDeviationsLocal(baseline1, readings1);
  const alerts1 = [
    {
      id: 1,
      structure_id: 'STR-NEW-001',
      severity: 'Normal' as const,
      metric_name: 'Baseline Deviation',
      deviation_pct: 3.4,
      stiffness_change_pct: -2.1,
      message: 'Operational response within nominal SSBT envelope (simulated).',
      acknowledged: true,
      created_at: '2026-10-10T08:05:00Z',
    },
    {
      id: 2,
      structure_id: 'STR-NEW-001',
      severity: 'Warning' as const,
      metric_name: 'Displacement Drift',
      deviation_pct: 11.8,
      stiffness_change_pct: -6.4,
      message: 'Simulated late-autumn displacement drift exceeded 10% warning threshold.',
      acknowledged: false,
      created_at: '2026-11-14T08:05:00Z',
    },
  ];

  // Structure 2: Existing Structure
  const s2: Structure = {
    id: 'STR-EXT-002',
    name: 'Legacy Composite Viaduct Span (Prototype B)',
    structure_type: 'existing',
    typology: '15-Year-Old Steel-Concrete Composite Girder Span',
    location: 'Simulated Testbed Zone B',
    thermal_ref_c: 20,
    thermal_beta_disp: 0.062,
    thermal_beta_strain: 5.1,
    baseline_status: 'initialized_existing',
    is_simulated: true,
    created_at: '2026-08-15T08:00:00Z',
  };

  const extInit = computeExistingBaselineLocal({
    inspection_condition_factor: 0.88,
    fem_reference_displacement_mm: 8.4,
    fem_reference_strain_ue: 345.0,
    fem_reference_frequency_hz: 4.25,
    initial_op_window_disp_mm: 8.95,
    initial_op_window_strain_ue: 368.0,
    initial_op_window_freq_hz: 4.08,
  });

  const baseline2 = {
    id: 2,
    structure_id: 'STR-EXT-002',
    ...extInit,
    params: {
      inspection_condition_factor: 0.88,
      fem_reference_displacement_mm: 8.4,
      fem_reference_strain_ue: 345.0,
      fem_reference_frequency_hz: 4.25,
      initial_op_window_disp_mm: 8.95,
      initial_op_window_strain_ue: 368.0,
      initial_op_window_freq_hz: 4.08,
    },
    created_at: '2026-08-16T09:00:00Z',
  };

  const readings2 = [
    { ts: '2026-09-05T08:00:00Z', d: 8.92, s: 366.5, f: 4.09, t: 21.0, v: true },
    { ts: '2026-09-12T08:00:00Z', d: 9.01, s: 370.2, f: 4.07, t: 22.3, v: true },
    { ts: '2026-09-19T08:00:00Z', d: 9.1, s: 374.0, f: 4.05, t: 23.1, v: true },
    { ts: '2026-09-26T08:00:00Z', d: 9.18, s: 378.4, f: 4.02, t: 21.5, v: true },
    { ts: '2026-10-03T08:00:00Z', d: 9.35, s: 384.2, f: 3.98, t: 20.8, v: true },
    { ts: '2026-10-10T08:00:00Z', d: 9.58, s: 392.0, f: 3.92, t: 19.9, v: true },
    { ts: '2026-10-17T08:00:00Z', d: 9.89, s: 405.1, f: 3.85, t: 19.4, v: true },
    { ts: '2026-10-24T08:00:00Z', d: 10.22, s: 418.7, f: 3.79, t: 19.0, v: false },
  ].map((r, idx) => ({
    id: 101 + idx,
    structure_id: 'STR-EXT-002',
    device_id: 'ESP32-SIM-02',
    source_type: 'simulated',
    timestamp_utc: r.ts,
    displacement_mm: r.d,
    strain_ue: r.s,
    vibration_hz: r.f,
    vibration_rms_g: 0.021,
    temperature_c: r.t,
    validated: r.v,
    quarantine_status: (r.v ? 'validated' : 'pending_review') as 'validated' | 'pending_review',
    validation_notes: r.v ? 'Pre-validated simulated sample' : 'Pending engineer inspection verification',
  }));

  const fem2 = evaluateFEMLocal('STR-EXT-002', 200.0, 0.88, 4.25, 4.08, [
    { id: 'ABT-W', type: 'Column', label: 'West Abutment Pier', nominal_ei: 1.0, calibrated_ei: 0.92, fem_disp_mm: 2.1, measured_disp_mm: 2.28 },
    { id: 'GIR-M1', type: 'Beam', label: 'Main Steel Girder Midspan', nominal_ei: 1.0, calibrated_ei: 0.84, fem_disp_mm: 8.4, measured_disp_mm: 9.35 },
    { id: 'DEC-S1', type: 'Slab', label: 'Composite Deck Slab', nominal_ei: 1.0, calibrated_ei: 0.87, fem_disp_mm: 7.9, measured_disp_mm: 8.65 },
  ]);

  const devs2 = computeDeviationsLocal(baseline2, readings2);
  const alerts2 = [
    {
      id: 101,
      structure_id: 'STR-EXT-002',
      severity: 'Warning' as const,
      metric_name: 'Stiffness Proxy Shift',
      deviation_pct: 13.5,
      stiffness_change_pct: -13.1,
      message: 'Simulated stiffness reduction > 10% detected relative to inspection baseline.',
      acknowledged: false,
      created_at: '2026-10-17T08:05:00Z',
    },
    {
      id: 102,
      structure_id: 'STR-EXT-002',
      severity: 'Critical' as const,
      metric_name: 'Midspan Deformation Deviation',
      deviation_pct: 20.6,
      stiffness_change_pct: -19.7,
      message: 'Simulated critical threshold (>20% deviation) triggered for research alert demonstration.',
      acknowledged: false,
      created_at: '2026-10-24T08:05:00Z',
    },
  ];

  // Seed initial LSTM & GRU comparison runs dynamically (computed, never fabricated)
  const lstm1 = runLocalSequencePredictor('STR-NEW-001', readings1, 'LSTM', 4, 16, 25);
  const gru1 = runLocalSequencePredictor('STR-NEW-001', readings1, 'GRU', 4, 16, 25);
  const lstm2 = runLocalSequencePredictor('STR-EXT-002', readings2, 'LSTM', 3, 16, 25);

  return {
    'STR-NEW-001': {
      structure: s1,
      construction_stages: stages1,
      baseline: baseline1,
      sensor_readings: readings1,
      deviations: devs1,
      fem_model: fem1,
      ai_runs: [lstm1, gru1],
      alerts: alerts1,
      health_summary: summarizeHealthLocal(devs1, alerts1),
      self_learning_queue: evaluateQuarantineLocal(readings1, baseline1.op_disp_mm),
    },
    'STR-EXT-002': {
      structure: s2,
      construction_stages: [],
      baseline: baseline2,
      sensor_readings: readings2,
      deviations: devs2,
      fem_model: fem2,
      ai_runs: [lstm2],
      alerts: alerts2,
      health_summary: summarizeHealthLocal(devs2, alerts2),
      self_learning_queue: evaluateQuarantineLocal(readings2, baseline2.op_disp_mm),
    },
  };
}

let localStore = createInitialLocalState();
let nextReadingId = 500;
let nextAlertId = 500;

async function tryFetch<T>(url: string, options?: RequestInit): Promise<{ ok: true; data: T } | { ok: false }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const headers = new Headers(options?.headers);
    if (authTokenProvider) {
      const token = await authTokenProvider();
      if (token) headers.set('Authorization', `Bearer ${token}`);
    }
    const res = await fetch(apiUrl(url), { ...options, headers, signal: controller.signal });
    clearTimeout(timer);
    // Never silently fall back to local data when the backend explicitly rejects auth
    if (res.status === 401 || res.status === 403) {
      throw new Error(`HTTP ${res.status}: Unauthorized — please sign in again.`);
    }
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(errText || `HTTP ${res.status}`);
    }
    const data = (await res.json()) as T;
    return { ok: true, data };
  } catch (err) {
    if (err instanceof Error && (err.message.includes('HTTP 401') || err.message.includes('HTTP 403'))) {
      throw err;
    }
    return { ok: false };
  }
}

export const shmApi = {
  async checkHealth(): Promise<{ mode: BackendMode; tensorflowAvailable: boolean }> {
    const res = await tryFetch<{ status: string; tensorflow_available: boolean }>('/api/health');
    if (res.ok) {
      return { mode: 'fastapi_sqlite', tensorflowAvailable: res.data.tensorflow_available };
    }
    return { mode: 'local_simulation_fallback', tensorflowAvailable: false };
  },

  async listStructures(): Promise<{ structures: Structure[]; mode: BackendMode }> {
    const res = await tryFetch<Structure[]>('/api/structures');
    if (res.ok) {
      return { structures: res.data, mode: 'fastapi_sqlite' };
    }
    return {
      structures: Object.values(localStore).map((d) => d.structure),
      mode: 'local_simulation_fallback',
    };
  },

  async getDashboard(structureId: string): Promise<{ dashboard: StructureDashboard; mode: BackendMode }> {
    const res = await tryFetch<StructureDashboard>(`/api/structures/${structureId}/dashboard`);
    if (res.ok) {
      return { dashboard: res.data, mode: 'fastapi_sqlite' };
    }
    const local = localStore[structureId];
    if (!local) throw new Error(`Structure ${structureId} not found`);
    return { dashboard: structuredClone(local), mode: 'local_simulation_fallback' };
  },

  async createStructure(payload: {
    id: string;
    name: string;
    structure_type: 'new' | 'existing';
    typology: string;
    location: string;
    inspection_condition_factor?: number;
    fem_reference_displacement_mm?: number;
    fem_reference_strain_ue?: number;
    fem_reference_frequency_hz?: number;
    initial_op_disp_mm?: number;
    initial_op_strain_ue?: number;
    initial_op_freq_hz?: number;
  }): Promise<Structure> {
    const res = await tryFetch<Structure>('/api/structures', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) return res.data;

    if (localStore[payload.id]) {
      throw new Error(`Structure ${payload.id} already exists.`);
    }
    const now = new Date().toISOString();
    const struct: Structure = {
      id: payload.id,
      name: payload.name,
      structure_type: payload.structure_type,
      typology: payload.typology,
      location: payload.location,
      thermal_ref_c: 20,
      thermal_beta_disp: 0.045,
      thermal_beta_strain: 4.2,
      baseline_status: payload.structure_type === 'existing' ? 'initialized_existing' : 'construction_pending',
      is_simulated: true,
      created_at: now,
    };

    let baseline = null;
    let readings: StructureDashboard['sensor_readings'] = [];
    if (payload.structure_type === 'existing') {
      const params = {
        inspection_condition_factor: payload.inspection_condition_factor ?? 0.9,
        fem_reference_displacement_mm: payload.fem_reference_displacement_mm ?? 6.5,
        fem_reference_strain_ue: payload.fem_reference_strain_ue ?? 280.0,
        fem_reference_frequency_hz: payload.fem_reference_frequency_hz ?? 4.8,
        initial_op_window_disp_mm: payload.initial_op_disp_mm ?? 6.8,
        initial_op_window_strain_ue: payload.initial_op_strain_ue ?? 295.0,
        initial_op_window_freq_hz: payload.initial_op_freq_hz ?? 4.65,
      };
      const initRes = computeExistingBaselineLocal(params);
      baseline = { id: Date.now(), structure_id: payload.id, ...initRes, params, created_at: now };
      readings = [
        {
          id: ++nextReadingId,
          structure_id: payload.id,
          device_id: 'ESP32-INIT-01',
          source_type: 'simulated',
          timestamp_utc: now,
          displacement_mm: initRes.op_disp_mm,
          strain_ue: initRes.op_strain_ue,
          vibration_hz: initRes.op_freq_hz,
          vibration_rms_g: 0.015,
          temperature_c: 20.5,
          validated: true,
          quarantine_status: 'validated',
          validation_notes: 'Initial operational baseline window sample',
        },
      ];
    }

    const devs = computeDeviationsLocal(baseline, readings);
    localStore[payload.id] = {
      structure: struct,
      construction_stages: [],
      baseline,
      sensor_readings: readings,
      deviations: devs,
      fem_model: evaluateFEMLocal(payload.id, 32.0, 0.95, 5.5, 5.3, [
        { id: 'COL-1', type: 'Column', label: 'Primary Column', nominal_ei: 1.0, calibrated_ei: 0.96, fem_disp_mm: 2.1, measured_disp_mm: 2.2 },
        { id: 'BM-1', type: 'Beam', label: 'Primary Girder', nominal_ei: 1.0, calibrated_ei: 0.94, fem_disp_mm: 5.4, measured_disp_mm: 5.7 },
      ]),
      ai_runs: [],
      alerts: [],
      health_summary: summarizeHealthLocal(devs, []),
      self_learning_queue: [],
    };
    return struct;
  },

  async saveConstructionStage(structureId: string, stage: Omit<ConstructionStage, 'id' | 'structure_id'>): Promise<void> {
    const res = await tryFetch(`/api/structures/${structureId}/construction-stages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(stage),
    });
    if (res.ok) return;

    const dash = localStore[structureId];
    if (!dash) return;
    const idx = dash.construction_stages.findIndex((s) => s.stage_order === stage.stage_order);
    const fullStage: ConstructionStage = { ...stage, structure_id: structureId };
    if (idx >= 0) dash.construction_stages[idx] = fullStage;
    else dash.construction_stages.push(fullStage);
    dash.construction_stages.sort((a, b) => a.stage_order - b.stage_order);
  },

  async runSSBTTransfer(structureId: string, params: SSBTTransferParams): Promise<SSBTTransferResult> {
    const res = await tryFetch<SSBTTransferResult>(`/api/structures/${structureId}/ssbt/transfer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (res.ok) return res.data;

    const dash = localStore[structureId];
    if (!dash) throw new Error('Structure not found');
    const result = computeSSBTTransferLocal(
      dash.construction_stages,
      dash.structure.thermal_ref_c,
      dash.structure.thermal_beta_disp,
      dash.structure.thermal_beta_strain,
      params,
      dash.sensor_readings
    );
    dash.baseline = {
      id: Date.now(),
      structure_id: structureId,
      workflow_mode: 'ssbt_new',
      const_disp_mm: result.const_disp_mm,
      const_strain_ue: result.const_strain_ue,
      const_stiffness_proxy: result.const_stiffness_proxy,
      op_disp_mm: result.op_disp_mm,
      op_strain_ue: result.op_strain_ue,
      op_freq_hz: result.op_freq_hz,
      op_stiffness_proxy: result.op_stiffness_proxy,
      transfer_confidence: result.transfer_confidence,
      params: { ...params },
      created_at: new Date().toISOString(),
    };
    dash.structure.baseline_status = 'transferred';
    dash.deviations = computeDeviationsLocal(dash.baseline, dash.sensor_readings);
    dash.health_summary = summarizeHealthLocal(dash.deviations, dash.alerts);
    return result;
  },

  async initializeExistingBaseline(
    structureId: string,
    params: {
      inspection_condition_factor: number;
      fem_reference_displacement_mm: number;
      fem_reference_strain_ue: number;
      fem_reference_frequency_hz: number;
      initial_op_window_disp_mm: number;
      initial_op_window_strain_ue: number;
      initial_op_window_freq_hz: number;
    }
  ): Promise<void> {
    const res = await tryFetch(`/api/structures/${structureId}/existing-baseline`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (res.ok) return;

    const dash = localStore[structureId];
    if (!dash) return;
    const init = computeExistingBaselineLocal(params);
    dash.baseline = {
      id: Date.now(),
      structure_id: structureId,
      ...init,
      params,
      created_at: new Date().toISOString(),
    };
    dash.structure.baseline_status = 'initialized_existing';
    dash.deviations = computeDeviationsLocal(dash.baseline, dash.sensor_readings);
    dash.health_summary = summarizeHealthLocal(dash.deviations, dash.alerts);
  },

  async ingestESP32Packet(packet: {
    device_id: string;
    structure_id: string;
    protocol: 'REST' | 'MQTT' | 'SIMULATED';
    channels: {
      displacement_mm: number;
      strain_ue: number;
      vibration_hz: number;
      vibration_rms_g: number;
      temperature_c: number;
    };
  }): Promise<void> {
    const res = await tryFetch('/api/sensors/esp32/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...packet, is_simulated: true }),
    });
    if (res.ok) return;

    const dash = localStore[packet.structure_id];
    if (!dash) return;
    const now = new Date().toISOString();
    dash.sensor_readings.push({
      id: ++nextReadingId,
      structure_id: packet.structure_id,
      device_id: packet.device_id,
      source_type: 'simulated_esp32',
      timestamp_utc: now,
      displacement_mm: packet.channels.displacement_mm,
      strain_ue: packet.channels.strain_ue,
      vibration_hz: packet.channels.vibration_hz,
      vibration_rms_g: packet.channels.vibration_rms_g,
      temperature_c: packet.channels.temperature_c,
      validated: false,
      quarantine_status: 'pending_review',
      validation_notes: 'Ingested via ESP32 schema; awaiting engineer verification',
    });

    if (dash.baseline) {
      const dispDev =
        ((packet.channels.displacement_mm - dash.baseline.op_disp_mm) / Math.max(dash.baseline.op_disp_mm, 1e-6)) * 100;
      const stiffChg = (((packet.channels.vibration_hz / Math.max(dash.baseline.op_freq_hz, 1e-6)) ** 2) - 1) * 100;
      const sev = classifyHealthStatusLocal(dispDev, stiffChg);
      if (sev === 'Warning' || sev === 'Critical') {
        dash.alerts.unshift({
          id: ++nextAlertId,
          structure_id: packet.structure_id,
          severity: sev,
          metric_name: 'Telemetry Threshold',
          deviation_pct: Number(dispDev.toFixed(2)),
          stiffness_change_pct: Number(stiffChg.toFixed(2)),
          message: `${sev} simulated telemetry threshold exceeded (${dispDev.toFixed(1)}% disp dev).`,
          acknowledged: false,
          created_at: now,
        });
      }
    }
    dash.deviations = computeDeviationsLocal(dash.baseline, dash.sensor_readings);
    dash.health_summary = summarizeHealthLocal(dash.deviations, dash.alerts);
    dash.self_learning_queue = evaluateQuarantineLocal(
      dash.sensor_readings,
      dash.baseline?.op_disp_mm ?? 5.0
    );
  },

  async updateFEM(
    structureId: string,
    payload: {
      youngs_modulus_gpa: number;
      calibrated_e_factor: number;
      mode1_fem_hz: number;
      mode1_measured_hz: number;
      members: FEMMember[];
    }
  ): Promise<void> {
    const res = await tryFetch(`/api/structures/${structureId}/fem`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) return;

    const dash = localStore[structureId];
    if (!dash) return;
    dash.fem_model = evaluateFEMLocal(
      structureId,
      payload.youngs_modulus_gpa,
      payload.calibrated_e_factor,
      payload.mode1_fem_hz,
      payload.mode1_measured_hz,
      payload.members
    );
  },

  async trainAIModel(
    structureId: string,
    payload: { model_type: ModelType; seq_length: number; hidden_units: number; epochs: number }
  ): Promise<AIRunResult> {
    const res = await tryFetch<AIRunResult>(`/api/structures/${structureId}/ai/train`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, use_only_validated: true }),
    });
    if (res.ok) return res.data;

    const dash = localStore[structureId];
    if (!dash) throw new Error('Structure not found');
    const result = runLocalSequencePredictor(
      structureId,
      dash.sensor_readings,
      payload.model_type,
      payload.seq_length,
      payload.hidden_units,
      payload.epochs
    );
    dash.ai_runs.unshift(result);
    return result;
  },

  async reviewQuarantine(
    structureId: string,
    readingIds: number[],
    decision: 'approve' | 'reject',
    notes: string
  ): Promise<void> {
    const res = await tryFetch(`/api/structures/${structureId}/self-learning/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reading_ids: readingIds, decision, notes }),
    });
    if (res.ok) return;

    const dash = localStore[structureId];
    if (!dash) return;
    for (const r of dash.sensor_readings) {
      if (readingIds.includes(r.id)) {
        r.validated = decision === 'approve';
        r.quarantine_status = decision === 'approve' ? 'validated' : 'rejected';
        r.validation_notes = notes || (decision === 'approve' ? 'Engineer verified' : 'Rejected');
      }
    }
    dash.deviations = computeDeviationsLocal(dash.baseline, dash.sensor_readings);
    dash.self_learning_queue = evaluateQuarantineLocal(
      dash.sensor_readings,
      dash.baseline?.op_disp_mm ?? 5.0
    );
  },

  async acknowledgeAlert(structureId: string, alertId: number): Promise<void> {
    const res = await tryFetch(`/api/structures/${structureId}/alerts/${alertId}/ack`, {
      method: 'POST',
    });
    if (res.ok) return;

    const dash = localStore[structureId];
    if (!dash) return;
    const target = dash.alerts.find((a) => a.id === alertId);
    if (target) target.acknowledged = true;
    dash.health_summary = summarizeHealthLocal(dash.deviations, dash.alerts);
  },
};
