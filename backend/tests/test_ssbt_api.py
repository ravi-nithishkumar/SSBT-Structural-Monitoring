"""Automated tests for the SSBT Smart Structural Health Monitoring backend."""

from __future__ import annotations

import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client(tmp_path: Path):
    db_file = tmp_path / "test_ssbt.db"
    os.environ["SSBT_DB_PATH"] = str(db_file)
    from app import database

    database.DB_PATH = db_file
    database.init_db()

    from app.main import app

    with TestClient(app) as tc:
        yield tc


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
