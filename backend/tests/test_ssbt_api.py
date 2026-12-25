"""Automated tests for the SSBT Smart Structural Health Monitoring backend."""

from __future__ import annotations

import os
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path

import jwt
import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client(tmp_path: Path):
    db_file = tmp_path / "test_ssbt.db"
    test_secret = secrets.token_urlsafe(32)
    os.environ["SSBT_DB_PATH"] = str(db_file)
    os.environ["SUPABASE_JWT_SECRET"] = test_secret

    from app import auth, database

    database.DB_PATH = db_file
    database.init_db()
    auth.SUPABASE_JWT_SECRET = test_secret

    from app.main import app

    token = jwt.encode(
        {
            "sub": "pytest-user-001",
            "aud": "authenticated",
            "email": "tester@ssbt.local",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=15),
        },
        test_secret,
        algorithm="HS256",
    )

    with TestClient(app) as tc:
        tc.headers.update({"Authorization": f"Bearer {token}"})
        yield tc


def test_unauthenticated_requests_are_rejected(client: TestClient):
    res_health = client.get("/api/health", headers={"Authorization": ""})
    assert res_health.status_code == 200

    res_structs = client.get("/api/structures", headers={"Authorization": ""})
    assert res_structs.status_code == 401

    res_dash = client.get("/api/structures/STR-NEW-001/dashboard", headers={"Authorization": ""})
    assert res_dash.status_code == 401


def test_health_and_seeded_structures(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"

    structs = client.get("/api/structures").json()
    ids = {s["id"] for s in structs}
    assert "STR-NEW-001" in ids
    assert "STR-EXT-002" in ids


def test_ssbt_transfer_computation(client: TestClient):
    res = client.post(
        "/api/structures/STR-NEW-001/ssbt/transfer",
        json={
            "gamma_disp": 1.05,
            "gamma_strain": 1.04,
            "delta_disp_commissioning_mm": 0.35,
            "delta_strain_commissioning_ue": 18.0,
            "eta_boundary": 0.98,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["is_prototype_algorithm"] is True
    assert body["op_disp_mm"] > body["const_disp_mm"]
    assert 0.0 <= body["transfer_confidence"] <= 1.0
    assert len(body["stage_breakdown"]) == 4


def test_esp32_quarantine_and_self_learning_gate(client: TestClient):
    # Policy must reject unvalidated training
    bad_train = client.post(
        "/api/structures/STR-NEW-001/ai/train",
        json={"model_type": "LSTM", "seq_length": 4, "hidden_units": 8, "epochs": 10, "use_only_validated": False},
    )
    assert bad_train.status_code == 400

    # Ingest ESP32 packet -> enters quarantine
    ingest = client.post(
        "/api/sensors/esp32/ingest",
        json={
            "device_id": "ESP32-TEST-99",
            "structure_id": "STR-NEW-001",
            "is_simulated": True,
            "channels": {
                "displacement_mm": 5.38,
                "strain_ue": 278.0,
                "vibration_hz": 5.64,
                "vibration_rms_g": 0.014,
                "temperature_c": 21.0,
            },
        },
    )
    assert ingest.status_code == 200
    ingested_id = ingest.json()["ingested_id"]
    assert ingest.json()["validated"] is False

    # Approve packet via Self-Learning gate
    review = client.post(
        "/api/structures/STR-NEW-001/self-learning/review",
        json={"reading_ids": [ingested_id], "decision": "approve", "notes": "Verified in test"},
    )
    assert review.status_code == 200

    # Train LSTM and GRU on validated data
    for mtype in ("LSTM", "GRU"):
        ai_res = client.post(
            "/api/structures/STR-NEW-001/ai/train",
            json={"model_type": mtype, "seq_length": 4, "hidden_units": 8, "epochs": 10, "use_only_validated": True},
        )
        assert ai_res.status_code == 200
        data = ai_res.json()
        assert data["model_type"] == mtype
        assert data["mae"] >= 0.0
        assert data["rmse"] >= data["mae"]


def test_create_existing_structure_workflow_b(client: TestClient):
    res = client.post(
        "/api/structures",
        json={
            "id": "STR-EXT-900",
            "name": "Existing Truss Bridge",
            "structure_type": "existing",
            "typology": "Steel Truss",
            "location": "Zone C",
            "inspection_condition_factor": 0.85,
            "fem_reference_displacement_mm": 7.2,
            "fem_reference_strain_ue": 310.0,
            "fem_reference_frequency_hz": 4.4,
            "initial_op_disp_mm": 7.8,
            "initial_op_strain_ue": 332.0,
            "initial_op_freq_hz": 4.2,
        },
    )
    assert res.status_code == 201
    dash = client.get("/api/structures/STR-EXT-900/dashboard").json()
    assert dash["baseline"]["workflow_mode"] == "existing_inspection"
    assert dash["baseline"]["const_disp_mm"] is None


def test_pdf_report_generation(client: TestClient):
    res = client.get("/api/structures/STR-NEW-001/reports/pdf")
    assert res.status_code == 200
    assert res.headers["content-type"] == "application/pdf"
    assert res.content[:4] == b"%PDF"


def test_digital_twin_diagnostics_endpoint(client: TestClient):
    unauth = client.get(
        "/api/structures/STR-NEW-001/diagnostics/simulate",
        headers={"Authorization": ""},
    )
    assert unauth.status_code == 401

    spike = client.get(
        "/api/structures/STR-NEW-001/diagnostics/simulate?scenario=sudden_spike&fault_channel=D-L2"
    )
    assert spike.status_code == 200
    body_spike = spike.json()
    assert body_spike["is_simulated"] is True
    assert len(body_spike["latest_channel_values"]) == 10
    assert body_spike["diagnostics"]["diagnosis"] == "suspected_sensor_fault"
    assert body_spike["diagnostics"]["apply_to_3d_twin"] is False

    left = client.get(
        "/api/structures/STR-NEW-001/diagnostics/simulate?scenario=left_localized_defect&stiffness_pct=80"
    )
    assert left.status_code == 200
    body_left = left.json()
    assert body_left["diagnostics"]["diagnosis"] == "possible_structural_anomaly"
    assert body_left["diagnostics"]["apply_to_3d_twin"] is True
    assert body_left["diagnostics"]["affected_side"] == "left"
    assert body_left["fem_response"]["fem_tip_mm"] == pytest.approx(2.777778, rel=1e-4)
