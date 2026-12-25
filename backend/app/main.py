"""FastAPI application for the SSBT Smart Structural Health Monitoring System."""

from __future__ import annotations

import json
import os
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any, Dict, List

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

from .auth import require_authenticated_user, require_user_or_esp32_key
from .database import db_session, init_db
from .schemas import (
    AITrainRequest,
    ConstructionStageCreate,
    ESP32TelemetryPacket,
    ExistingBaselineRequest,
    FEMUpdateRequest,
    QuarantineDecision,
    SSBTTransferRequest,
    StructureCreate,
)
from .services.ai_models import HAS_TF, train_and_predict_deformation
from .services.fem import evaluate_fem_model
from .services.fem_validation import (
    DEFAULT_INERTIA_M4,
    DEFAULT_LENGTH_M,
    DEFAULT_TIP_LOAD_N,
    DEFAULT_YOUNGS_MODULUS_PA,
    compute_commissioning_transfer,
    run_transfer_ablation_experiment,
    solve_cantilever_fem,
)
from .services.health import classify_health_status, summarize_health
from .services.pdf_report import generate_shm_pdf_report
from .services.self_learning import evaluate_quarantine_readings
from .services.sensor_diagnostics import (
    diagnose_10ch_health,
    generate_10ch_dataset,
)
from .services.ssbt import compute_existing_baseline, compute_response_deviation, compute_ssbt_transfer


def _utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="SSBT Smart Structural Health Monitoring API",
    version="0.9.0-research-proto",
    description="Research-grade backend for Construction-to-Operation Smart SHM using proposed SSBT.",
    lifespan=lifespan,
)

_allowed_origins = [
    o.strip()
    for o in os.getenv(
        "ALLOWED_ORIGINS",
        "http://localhost:5173,https://ravi-nithishkumar.github.io",
    ).split(",")
    if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _get_structure_or_404(conn, structure_id: str) -> Dict[str, Any]:
    row = conn.execute("SELECT * FROM structures WHERE id = ?", (structure_id,)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail=f"Structure '{structure_id}' not found.")
    return dict(row)


def _get_latest_baseline(conn, structure_id: str) -> Dict[str, Any] | None:
    row = conn.execute(
        "SELECT * FROM baselines WHERE structure_id = ? ORDER BY id DESC LIMIT 1",
        (structure_id,),
    ).fetchone()
    if not row:
        return None
    d = dict(row)
    d["params"] = json.loads(d.pop("params_json"))
    return d


@app.get("/api/health")
def health_check() -> Dict[str, Any]:
    return {
        "status": "ok",
        "backend": "fastapi_sqlite",
        "tensorflow_available": HAS_TF,
        "simulation_disclaimer": "All included datasets are simulated research prototypes.",
    }


@app.get("/api/structures")
def list_structures(_user: Dict[str, Any] = Depends(require_authenticated_user)) -> List[Dict[str, Any]]:
    with db_session() as conn:
        rows = conn.execute("SELECT * FROM structures ORDER BY created_at ASC").fetchall()
        return [dict(r) for r in rows]


@app.post("/api/structures", status_code=201)
def create_structure(
    payload: StructureCreate,
    _user: Dict[str, Any] = Depends(require_authenticated_user),
) -> Dict[str, Any]:
    with db_session() as conn:
        existing = conn.execute("SELECT id FROM structures WHERE id = ?", (payload.id,)).fetchone()
        if existing:
            raise HTTPException(status_code=409, detail=f"Structure '{payload.id}' already exists.")

        now = _utc_now()
        baseline_status = "initialized_existing" if payload.structure_type == "existing" else "construction_pending"
        conn.execute(
            """
            INSERT INTO structures
            (id, name, structure_type, typology, location, thermal_ref_c, thermal_beta_disp, thermal_beta_strain, baseline_status, is_simulated, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
            """,
            (
                payload.id,
                payload.name,
                payload.structure_type,
                payload.typology,
                payload.location,
                payload.thermal_ref_c,
                payload.thermal_beta_disp,
                payload.thermal_beta_strain,
                baseline_status,
                now,
            ),
        )

        if payload.structure_type == "existing":
            params = {
                "inspection_condition_factor": payload.inspection_condition_factor or 0.9,
                "fem_reference_displacement_mm": payload.fem_reference_displacement_mm or 6.5,
                "fem_reference_strain_ue": payload.fem_reference_strain_ue or 280.0,
                "fem_reference_frequency_hz": payload.fem_reference_frequency_hz or 4.8,
                "initial_op_window_disp_mm": payload.initial_op_disp_mm or 6.8,
                "initial_op_window_strain_ue": payload.initial_op_strain_ue or 295.0,
                "initial_op_window_freq_hz": payload.initial_op_freq_hz or 4.65,
            }
            res = compute_existing_baseline(params)
            conn.execute(
                """
                INSERT INTO baselines
                (structure_id, workflow_mode, const_disp_mm, const_strain_ue, const_stiffness_proxy, op_disp_mm, op_strain_ue, op_freq_hz, op_stiffness_proxy, transfer_confidence, params_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    payload.id,
                    res["workflow_mode"],
                    res["const_disp_mm"],
                    res["const_strain_ue"],
                    res["const_stiffness_proxy"],
                    res["op_disp_mm"],
                    res["op_strain_ue"],
                    res["op_freq_hz"],
                    res["op_stiffness_proxy"],
                    res["transfer_confidence"],
                    json.dumps(params),
                    now,
                ),
            )
            conn.execute(
                """
                INSERT INTO sensor_readings
                (structure_id, device_id, source_type, timestamp_utc, displacement_mm, strain_ue, vibration_hz, vibration_rms_g, temperature_c, validated, quarantine_status, validation_notes)
                VALUES (?, 'ESP32-INIT-01', 'simulated', ?, ?, ?, ?, 0.015, 20.5, 1, 'validated', 'Initial operational baseline window sample')
                """,
                (payload.id, now, res["op_disp_mm"], res["op_strain_ue"], res["op_freq_hz"]),
            )

        return _get_structure_or_404(conn, payload.id)


@app.get("/api/structures/{structure_id}/dashboard")
def get_structure_dashboard(
    structure_id: str,
    _user: Dict[str, Any] = Depends(require_authenticated_user),
) -> Dict[str, Any]:
    with db_session() as conn:
        structure = _get_structure_or_404(conn, structure_id)
        stages = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM construction_stages WHERE structure_id = ? ORDER BY stage_order ASC",
                (structure_id,),
            ).fetchall()
        ]
        baseline = _get_latest_baseline(conn, structure_id)
        readings = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM sensor_readings WHERE structure_id = ? ORDER BY timestamp_utc ASC, id ASC",
                (structure_id,),
            ).fetchall()
        ]
        fem_row = conn.execute(
            "SELECT * FROM fem_models WHERE structure_id = ? ORDER BY id DESC LIMIT 1",
            (structure_id,),
        ).fetchone()
        fem_data = None
        if fem_row:
            f = dict(fem_row)
            members = json.loads(f.pop("members_json"))
            fem_data = {
                **f,
                **evaluate_fem_model(
                    f["youngs_modulus_gpa"],
                    f["calibrated_e_factor"],
                    f["mode1_fem_hz"],
                    f["mode1_measured_hz"],
                    members,
                ),
            }

        ai_rows = [
            {**dict(r), "predictions": json.loads(r["predictions_json"])}
            for r in conn.execute(
                "SELECT * FROM ai_runs WHERE structure_id = ? ORDER BY id DESC LIMIT 10",
                (structure_id,),
            ).fetchall()
        ]
        for r in ai_rows:
            r.pop("predictions_json", None)

        alerts = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM health_alerts WHERE structure_id = ? ORDER BY id DESC",
                (structure_id,),
            ).fetchall()
        ]

        deviations = compute_response_deviation(baseline, readings) if baseline else []
        health_summary = summarize_health(deviations, alerts)

        quarantined = [r for r in readings if r["quarantine_status"] == "pending_review"]
        validated_hist = [r for r in readings if r["validated"] == 1]
        base_disp = baseline["op_disp_mm"] if baseline else (validated_hist[0]["displacement_mm"] if validated_hist else 5.0)
        quarantine_analyzed = evaluate_quarantine_readings(quarantined, validated_hist, base_disp)

        return {
            "structure": structure,
            "construction_stages": stages,
            "baseline": baseline,
            "sensor_readings": readings,
            "deviations": deviations,
            "fem_model": fem_data,
            "ai_runs": ai_rows,
            "alerts": alerts,
            "health_summary": health_summary,
            "self_learning_queue": quarantine_analyzed,
        }


@app.post("/api/structures/{structure_id}/construction-stages")
def upsert_construction_stage(
    structure_id: str,
    payload: ConstructionStageCreate,
    _user: Dict[str, Any] = Depends(require_authenticated_user),
) -> Dict[str, Any]:
    with db_session() as conn:
        _get_structure_or_404(conn, structure_id)
        existing = conn.execute(
            "SELECT id FROM construction_stages WHERE structure_id = ? AND stage_order = ?",
            (structure_id, payload.stage_order),
        ).fetchone()
        if existing:
            conn.execute(
                """
                UPDATE construction_stages
                SET stage_key=?, stage_name=?, recorded_date=?, displacement_mm=?, strain_ue=?,
                    vibration_hz=?, temperature_c=?, fem_displacement_mm=?, fem_frequency_hz=?,
                    concrete_maturity_pct=?, confidence_weight=?, notes=?
                WHERE id=?
                """,
                (
                    payload.stage_key,
                    payload.stage_name,
                    payload.recorded_date,
                    payload.displacement_mm,
                    payload.strain_ue,
                    payload.vibration_hz,
                    payload.temperature_c,
                    payload.fem_displacement_mm,
                    payload.fem_frequency_hz,
                    payload.concrete_maturity_pct,
                    payload.confidence_weight,
                    payload.notes,
                    existing["id"],
                ),
            )
        else:
            conn.execute(
                """
                INSERT INTO construction_stages
                (structure_id, stage_order, stage_key, stage_name, recorded_date, displacement_mm, strain_ue, vibration_hz, temperature_c, fem_displacement_mm, fem_frequency_hz, concrete_maturity_pct, confidence_weight, notes, is_simulated)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
                """,
                (
                    structure_id,
                    payload.stage_order,
                    payload.stage_key,
                    payload.stage_name,
                    payload.recorded_date,
                    payload.displacement_mm,
                    payload.strain_ue,
                    payload.vibration_hz,
                    payload.temperature_c,
                    payload.fem_displacement_mm,
                    payload.fem_frequency_hz,
                    payload.concrete_maturity_pct,
                    payload.confidence_weight,
                    payload.notes,
                ),
            )
        stages = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM construction_stages WHERE structure_id = ? ORDER BY stage_order ASC",
                (structure_id,),
            ).fetchall()
        ]
        return {"stages": stages}


@app.post("/api/structures/{structure_id}/ssbt/transfer")
def execute_ssbt_transfer(
    structure_id: str,
    payload: SSBTTransferRequest,
    _user: Dict[str, Any] = Depends(require_authenticated_user),
) -> Dict[str, Any]:
    with db_session() as conn:
        structure = _get_structure_or_404(conn, structure_id)
        if structure["structure_type"] != "new":
            raise HTTPException(
                status_code=400,
                detail="SSBT construction transfer applies to New Structures; use existing baseline initialization for Workflow B.",
            )
        stages = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM construction_stages WHERE structure_id = ? ORDER BY stage_order ASC",
                (structure_id,),
            ).fetchall()
        ]
        if not stages:
            raise HTTPException(status_code=400, detail="No construction stages recorded for SSBT transfer.")

        params = payload.model_dump()
        res = compute_ssbt_transfer(
            stages,
            structure["thermal_ref_c"],
            structure["thermal_beta_disp"],
            structure["thermal_beta_strain"],
            params,
        )
        now = _utc_now()
        conn.execute(
            """
            INSERT INTO baselines
            (structure_id, workflow_mode, const_disp_mm, const_strain_ue, const_stiffness_proxy, op_disp_mm, op_strain_ue, op_freq_hz, op_stiffness_proxy, transfer_confidence, params_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                structure_id,
                res["workflow_mode"],
                res["const_disp_mm"],
                res["const_strain_ue"],
                res["const_stiffness_proxy"],
                res["op_disp_mm"],
                res["op_strain_ue"],
                res["op_freq_hz"],
                res["op_stiffness_proxy"],
                res["transfer_confidence"],
                json.dumps(params),
                now,
            ),
        )
        conn.execute("UPDATE structures SET baseline_status = 'transferred' WHERE id = ?", (structure_id,))
        return res


@app.post("/api/structures/{structure_id}/existing-baseline")
def initialize_existing_baseline(
    structure_id: str,
    payload: ExistingBaselineRequest,
    _user: Dict[str, Any] = Depends(require_authenticated_user),
) -> Dict[str, Any]:
    with db_session() as conn:
        _get_structure_or_404(conn, structure_id)
        params = payload.model_dump()
        res = compute_existing_baseline(params)
        now = _utc_now()
        conn.execute(
            """
            INSERT INTO baselines
            (structure_id, workflow_mode, const_disp_mm, const_strain_ue, const_stiffness_proxy, op_disp_mm, op_strain_ue, op_freq_hz, op_stiffness_proxy, transfer_confidence, params_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                structure_id,
                res["workflow_mode"],
                None,
                None,
                None,
                res["op_disp_mm"],
                res["op_strain_ue"],
                res["op_freq_hz"],
                res["op_stiffness_proxy"],
                res["transfer_confidence"],
                json.dumps(params),
                now,
            ),
        )
        conn.execute("UPDATE structures SET baseline_status = 'initialized_existing' WHERE id = ?", (structure_id,))
        return res


@app.post("/api/sensors/esp32/ingest")
def ingest_esp32_telemetry(
    packet: ESP32TelemetryPacket,
    _caller: Dict[str, Any] = Depends(require_user_or_esp32_key),
) -> Dict[str, Any]:
    """
    ESP32 REST/MQTT-compatible telemetry ingestion endpoint.
    All incoming packets enter quarantine ('pending_review') so the Self-Learning Engine
    never retrains automatically on unverified data.
    """
    with db_session() as conn:
        _get_structure_or_404(conn, packet.structure_id)
        ts = packet.timestamp_utc or _utc_now()
        cur = conn.execute(
            """
            INSERT INTO sensor_readings
            (structure_id, device_id, source_type, timestamp_utc, displacement_mm, strain_ue, vibration_hz, vibration_rms_g, temperature_c, validated, quarantine_status, validation_notes)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'pending_review', 'Ingested via ESP32 schema; awaiting engineer verification')
            """,
            (
                packet.structure_id,
                packet.device_id,
                "simulated_esp32" if packet.is_simulated else "esp32_hardware",
                ts,
                packet.channels.displacement_mm,
                packet.channels.strain_ue,
                packet.channels.vibration_hz,
                packet.channels.vibration_rms_g,
                packet.channels.temperature_c,
            ),
        )

        # Evaluate threshold alert if baseline exists
        baseline = _get_latest_baseline(conn, packet.structure_id)
        if baseline:
            b_disp = max(float(baseline["op_disp_mm"]), 1e-6)
            b_freq = max(float(baseline["op_freq_hz"]), 1e-6)
            disp_dev = ((packet.channels.displacement_mm - b_disp) / b_disp) * 100.0
            stiff_chg = (((packet.channels.vibration_hz / b_freq) ** 2) - 1.0) * 100.0
            severity = classify_health_status(disp_dev, stiff_chg)
            if severity in ("Warning", "Critical"):
                conn.execute(
                    """
                    INSERT INTO health_alerts
                    (structure_id, severity, metric_name, deviation_pct, stiffness_change_pct, message, acknowledged, created_at)
                    VALUES (?, ?, 'Telemetry Threshold', ?, ?, ?, 0, ?)
                    """,
                    (
                        packet.structure_id,
                        severity,
                        round(disp_dev, 2),
                        round(stiff_chg, 2),
                        f"{severity} simulated telemetry threshold exceeded ({disp_dev:.1f}% disp dev).",
                        _utc_now(),
                    ),
                )

        return {
            "ingested_id": cur.lastrowid,
            "quarantine_status": "pending_review",
            "validated": False,
            "message": "Packet stored in quarantine buffer; excluded from AI retraining until validated.",
        }


@app.put("/api/structures/{structure_id}/fem")
def update_fem_model(
    structure_id: str,
    payload: FEMUpdateRequest,
    _user: Dict[str, Any] = Depends(require_authenticated_user),
) -> Dict[str, Any]:
    with db_session() as conn:
        _get_structure_or_404(conn, structure_id)
        members = [m.model_dump() for m in payload.members]
        now = _utc_now()
        conn.execute(
            """
            INSERT INTO fem_models
            (structure_id, solver_label, youngs_modulus_gpa, calibrated_e_factor, mode1_fem_hz, mode1_measured_hz, members_json, is_simulated, updated_at)
            VALUES (?, 'Simulated Elastic Frame Approximation', ?, ?, ?, ?, ?, 1, ?)
            """,
            (
                structure_id,
                payload.youngs_modulus_gpa,
                payload.calibrated_e_factor,
                payload.mode1_fem_hz,
                payload.mode1_measured_hz,
                json.dumps(members),
                now,
            ),
        )
        return evaluate_fem_model(
            payload.youngs_modulus_gpa,
            payload.calibrated_e_factor,
            payload.mode1_fem_hz,
            payload.mode1_measured_hz,
            members,
        )


@app.post("/api/structures/{structure_id}/ai/train")
def train_ai_model(
    structure_id: str,
    payload: AITrainRequest,
    _user: Dict[str, Any] = Depends(require_authenticated_user),
) -> Dict[str, Any]:
    with db_session() as conn:
        _get_structure_or_404(conn, structure_id)
        if payload.use_only_validated:
            rows = conn.execute(
                "SELECT * FROM sensor_readings WHERE structure_id = ? AND validated = 1 ORDER BY timestamp_utc ASC, id ASC",
                (structure_id,),
            ).fetchall()
        else:
            raise HTTPException(
                status_code=400,
                detail="Safety policy forbids training on unverified data. Validate quarantined samples first.",
            )

        readings = [dict(r) for r in rows]
        try:
            result = train_and_predict_deformation(
                readings,
                model_type=payload.model_type,
                seq_length=payload.seq_length,
                hidden_units=payload.hidden_units,
                epochs=payload.epochs,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        now = _utc_now()
        conn.execute(
            """
            INSERT INTO ai_runs
            (structure_id, model_type, engine_mode, seq_length, hidden_units, epochs, mae, rmse, sample_count, predictions_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                structure_id,
                result["model_type"],
                result["engine_mode"],
                result["seq_length"],
                result["hidden_units"],
                result["epochs"],
                result["mae"],
                result["rmse"],
                result["sample_count"],
                json.dumps(result["predictions"]),
                now,
            ),
        )
        return result


@app.post("/api/structures/{structure_id}/self-learning/review")
def review_quarantined_readings(
    structure_id: str,
    payload: QuarantineDecision,
    _user: Dict[str, Any] = Depends(require_authenticated_user),
) -> Dict[str, Any]:
    with db_session() as conn:
        _get_structure_or_404(conn, structure_id)
        if not payload.reading_ids:
            raise HTTPException(status_code=400, detail="No reading_ids supplied.")

        placeholders = ",".join("?" for _ in payload.reading_ids)
        if payload.decision == "approve":
            conn.execute(
                f"""
                UPDATE sensor_readings
                SET validated = 1, quarantine_status = 'validated', validation_notes = ?
                WHERE structure_id = ? AND id IN ({placeholders})
                """,
                [payload.notes or "Approved by engineer for self-learning update", structure_id, *payload.reading_ids],
            )
        else:
            conn.execute(
                f"""
                UPDATE sensor_readings
                SET validated = 0, quarantine_status = 'rejected', validation_notes = ?
                WHERE structure_id = ? AND id IN ({placeholders})
                """,
                [payload.notes or "Rejected from retraining buffer", structure_id, *payload.reading_ids],
            )

        return {"status": "updated", "decision": payload.decision, "count": len(payload.reading_ids)}


@app.post("/api/structures/{structure_id}/alerts/{alert_id}/ack")
def acknowledge_alert(
    structure_id: str,
    alert_id: int,
    _user: Dict[str, Any] = Depends(require_authenticated_user),
) -> Dict[str, Any]:
    with db_session() as conn:
        _get_structure_or_404(conn, structure_id)
        conn.execute(
            "UPDATE health_alerts SET acknowledged = 1 WHERE id = ? AND structure_id = ?",
            (alert_id, structure_id),
        )
        return {"status": "acknowledged", "alert_id": alert_id}


@app.get("/api/structures/{structure_id}/diagnostics/simulate")
def simulate_digital_twin_diagnostics(
    structure_id: str,
    scenario: str = "normal",
    load_n: float = DEFAULT_TIP_LOAD_N,
    stiffness_pct: float = 100.0,
    fault_channel: str = "D-L2",
    seed: int = 42,
    _user: Dict[str, Any] = Depends(require_authenticated_user),
) -> Dict[str, Any]:
    """Run integrated FEM + 10-channel diagnostics + SSBT transfer ablation (simulated)."""
    with db_session() as conn:
        _get_structure_or_404(conn, structure_id)

    stiff_factor = max(0.3, min(1.2, stiffness_pct / 100.0))
    fem_res = solve_cantilever_fem(
        length_m=DEFAULT_LENGTH_M,
        youngs_modulus_pa=DEFAULT_YOUNGS_MODULUS_PA * stiff_factor,
        tip_load_n=max(0.0, load_n),
        inertia_m4=DEFAULT_INERTIA_M4,
        n_elements=10,
    )
    dataset = generate_10ch_dataset(
        scenario=scenario,  # type: ignore[arg-type]
        seed=seed,
        fault_channel=fault_channel,
    )
    diag = diagnose_10ch_health(dataset)
    ablation = run_transfer_ablation_experiment(seed=seed)
    transfer = compute_commissioning_transfer(2.222222, 2.3287)

    # Latest numeric value per channel for 10-channel status table
    latest_channels: Dict[str, float | None] = {}
    for ch_id, arr in dataset.items():
        val = float(arr[-1])
        latest_channels[ch_id] = None if val != val else round(val, 4)

    return {
        "structure_id": structure_id,
        "scenario": scenario,
        "is_simulated": True,
        "fem_response": fem_res,
        "transfer_summary": transfer,
        "ablation": ablation,
        "diagnostics": diag,
        "latest_channel_values": latest_channels,
        "disclaimer": "SIMULATED DIGITAL TWIN DATA ONLY — Not connected to physical field sensors.",
    }


@app.get("/api/structures/{structure_id}/reports/pdf")
def download_pdf_report(
    structure_id: str,
    _user: Dict[str, Any] = Depends(require_authenticated_user),
):
    with db_session() as conn:
        dash = get_structure_dashboard(structure_id, _user)
        pdf_bytes = generate_shm_pdf_report(
            dash["structure"],
            dash["baseline"],
            dash["construction_stages"],
            dash["health_summary"],
            dash["ai_runs"],
        )
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="SSBT_SHM_Report_{structure_id}.pdf"'},
        )
