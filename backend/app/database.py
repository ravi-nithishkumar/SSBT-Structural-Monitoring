"""SQLite persistence and simulated dataset seeding for the SSBT SHM platform."""

from __future__ import annotations

import json
import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

DB_PATH = Path(os.environ.get("SSBT_DB_PATH", Path(__file__).resolve().parent.parent / "ssbt_shm.db"))


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


@contextmanager
def db_session() -> Iterator[sqlite3.Connection]:
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db() -> None:
    """Create SQLite tables and seed simulated research datasets if empty."""
    with db_session() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS structures (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                structure_type TEXT NOT NULL CHECK(structure_type IN ('new', 'existing')),
                typology TEXT NOT NULL,
                location TEXT NOT NULL,
                thermal_ref_c REAL NOT NULL DEFAULT 20.0,
                thermal_beta_disp REAL NOT NULL DEFAULT 0.045,
                thermal_beta_strain REAL NOT NULL DEFAULT 4.2,
                baseline_status TEXT NOT NULL DEFAULT 'pending',
                is_simulated INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS construction_stages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                structure_id TEXT NOT NULL REFERENCES structures(id) ON DELETE CASCADE,
                stage_order INTEGER NOT NULL,
                stage_key TEXT NOT NULL,
                stage_name TEXT NOT NULL,
                recorded_date TEXT NOT NULL,
                displacement_mm REAL NOT NULL,
                strain_ue REAL NOT NULL,
                vibration_hz REAL NOT NULL,
                temperature_c REAL NOT NULL,
                fem_displacement_mm REAL NOT NULL,
                fem_frequency_hz REAL NOT NULL,
                concrete_maturity_pct REAL NOT NULL DEFAULT 100.0,
                confidence_weight REAL NOT NULL DEFAULT 0.25,
                notes TEXT DEFAULT '',
                is_simulated INTEGER NOT NULL DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS baselines (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                structure_id TEXT NOT NULL REFERENCES structures(id) ON DELETE CASCADE,
                workflow_mode TEXT NOT NULL CHECK(workflow_mode IN ('ssbt_new', 'existing_inspection')),
                const_disp_mm REAL,
                const_strain_ue REAL,
                const_stiffness_proxy REAL,
                op_disp_mm REAL NOT NULL,
                op_strain_ue REAL NOT NULL,
                op_freq_hz REAL NOT NULL,
                op_stiffness_proxy REAL NOT NULL,
                transfer_confidence REAL NOT NULL,
                params_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sensor_readings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                structure_id TEXT NOT NULL REFERENCES structures(id) ON DELETE CASCADE,
                device_id TEXT NOT NULL DEFAULT 'SIM-NODE-01',
                source_type TEXT NOT NULL DEFAULT 'simulated',
                timestamp_utc TEXT NOT NULL,
                displacement_mm REAL NOT NULL,
                strain_ue REAL NOT NULL,
                vibration_hz REAL NOT NULL,
                vibration_rms_g REAL NOT NULL DEFAULT 0.012,
                temperature_c REAL NOT NULL,
                validated INTEGER NOT NULL DEFAULT 0,
                quarantine_status TEXT NOT NULL DEFAULT 'pending_review',
                validation_notes TEXT DEFAULT ''
            );

            CREATE TABLE IF NOT EXISTS fem_models (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                structure_id TEXT NOT NULL REFERENCES structures(id) ON DELETE CASCADE,
                solver_label TEXT NOT NULL,
                youngs_modulus_gpa REAL NOT NULL,
                calibrated_e_factor REAL NOT NULL DEFAULT 1.0,
                mode1_fem_hz REAL NOT NULL,
                mode1_measured_hz REAL NOT NULL,
                members_json TEXT NOT NULL,
                is_simulated INTEGER NOT NULL DEFAULT 1,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS ai_runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                structure_id TEXT NOT NULL REFERENCES structures(id) ON DELETE CASCADE,
                model_type TEXT NOT NULL CHECK(model_type IN ('LSTM', 'GRU')),
                engine_mode TEXT NOT NULL,
                seq_length INTEGER NOT NULL,
                hidden_units INTEGER NOT NULL,
                epochs INTEGER NOT NULL,
                mae REAL NOT NULL,
                rmse REAL NOT NULL,
                sample_count INTEGER NOT NULL,
                predictions_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS health_alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                structure_id TEXT NOT NULL REFERENCES structures(id) ON DELETE CASCADE,
                severity TEXT NOT NULL CHECK(severity IN ('Normal', 'Warning', 'Critical')),
                metric_name TEXT NOT NULL,
                deviation_pct REAL NOT NULL,
                stiffness_change_pct REAL NOT NULL,
                message TEXT NOT NULL,
                acknowledged INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );
            """
        )

        existing = conn.execute("SELECT COUNT(*) FROM structures").fetchone()[0]
        if existing == 0:
            _seed_initial_data(conn)


def _seed_initial_data(conn: sqlite3.Connection) -> None:
    """Seed one simulated New Structure (Workflow A) and one Existing Structure (Workflow B)."""
    app_seed_dir = Path(__file__).resolve().parent / "seed_data"
    root_seed_dir = Path(__file__).resolve().parent.parent.parent / "sample_datasets"
    sample_dir = app_seed_dir if app_seed_dir.exists() else root_seed_dir
    new_ds = json.loads((sample_dir / "new_structure_rc_frame.json").read_text(encoding="utf-8"))
    ext_ds = json.loads((sample_dir / "existing_structure_bridge.json").read_text(encoding="utf-8"))
    fem_ds = json.loads((sample_dir / "fem_model_sample.json").read_text(encoding="utf-8"))

    # Seed Structure 1: New 4-Story RC Frame
    m1 = new_ds["metadata"]
    conn.execute(
        """
        INSERT INTO structures (id, name, structure_type, typology, location, thermal_ref_c, thermal_beta_disp, thermal_beta_strain, baseline_status, is_simulated, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
        """,
        (
            m1["structure_id"],
            "4-Story RC Moment Frame (Prototype A)",
            "new",
            m1["typology"],
            m1["location"],
            m1["thermal_reference_c"],
            m1["thermal_beta_disp"],
            m1["thermal_beta_strain"],
            "transferred",
            "2026-02-01T08:00:00Z",
        ),
    )

    for st in new_ds["construction_stages"]:
        conn.execute(
            """
            INSERT INTO construction_stages
            (structure_id, stage_order, stage_key, stage_name, recorded_date, displacement_mm, strain_ue, vibration_hz, temperature_c, fem_displacement_mm, fem_frequency_hz, concrete_maturity_pct, confidence_weight, notes, is_simulated)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
            """,
            (
                m1["structure_id"],
                st["stage_order"],
                st["stage_key"],
                st["stage_name"],
                st["date"],
                st["displacement_mm"],
                st["strain_ue"],
                st["vibration_hz"],
                st["temperature_c"],
                st["fem_displacement_mm"],
                st["fem_frequency_hz"],
                st["concrete_maturity_pct"],
                st["confidence_weight"],
                st["notes"],
            ),
        )

    for row in new_ds["operational_series"]:
        q_status = "validated" if row["validated"] else "pending_review"
        conn.execute(
            """
            INSERT INTO sensor_readings
            (structure_id, device_id, source_type, timestamp_utc, displacement_mm, strain_ue, vibration_hz, vibration_rms_g, temperature_c, validated, quarantine_status, validation_notes)
            VALUES (?, 'ESP32-SIM-01', 'simulated', ?, ?, ?, ?, 0.013, ?, ?, ?, ?)
            """,
            (
                m1["structure_id"],
                row["timestamp"],
                row["displacement_mm"],
                row["strain_ue"],
                row["vibration_hz"],
                row["temperature_c"],
                1 if row["validated"] else 0,
                q_status,
                "Pre-validated simulated baseline sample" if row["validated"] else "Awaiting engineer verification before retraining",
            ),
        )

    conn.execute(
        """
        INSERT INTO baselines
        (structure_id, workflow_mode, const_disp_mm, const_strain_ue, const_stiffness_proxy, op_disp_mm, op_strain_ue, op_freq_hz, op_stiffness_proxy, transfer_confidence, params_json, created_at)
        VALUES (?, 'ssbt_new', 4.44, 224.8, 0.967, 5.01, 251.8, 5.79, 0.948, 0.92, ?, '2026-09-01T09:00:00Z')
        """,
        (m1["structure_id"], json.dumps(new_ds["ssbt_parameters"])),
    )

    conn.execute(
        """
        INSERT INTO fem_models
        (structure_id, solver_label, youngs_modulus_gpa, calibrated_e_factor, mode1_fem_hz, mode1_measured_hz, members_json, is_simulated, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1, '2026-09-02T10:00:00Z')
        """,
        (
            m1["structure_id"],
            fem_ds["solver_label"],
            fem_ds["youngs_modulus_gpa_nominal"],
            fem_ds["calibrated_e_factor"],
            fem_ds["modal_frequencies_hz"]["mode_1_fem"],
            fem_ds["modal_frequencies_hz"]["mode_1_measured"],
            json.dumps(fem_ds["members"]),
        ),
    )

    conn.execute(
        """
        INSERT INTO health_alerts (structure_id, severity, metric_name, deviation_pct, stiffness_change_pct, message, acknowledged, created_at)
        VALUES
        (?, 'Normal', 'Baseline Deviation', 3.4, -2.1, 'Operational response within nominal SSBT envelope (simulated).', 1, '2026-10-10T08:05:00Z'),
        (?, 'Warning', 'Displacement Drift', 11.8, -6.4, 'Simulated late-autumn displacement drift exceeded 10% warning threshold.', 0, '2026-11-14T08:05:00Z')
        """,
        (m1["structure_id"], m1["structure_id"]),
    )

    # Seed Structure 2: Existing Steel-Concrete Viaduct (Workflow B)
    m2 = ext_ds["metadata"]
    insp = ext_ds["inspection_and_fem_baseline"]
    conn.execute(
        """
        INSERT INTO structures (id, name, structure_type, typology, location, thermal_ref_c, thermal_beta_disp, thermal_beta_strain, baseline_status, is_simulated, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
        """,
        (
            m2["structure_id"],
            "Legacy Composite Viaduct Span (Prototype B)",
            "existing",
            m2["typology"],
            m2["location"],
            m2["thermal_reference_c"],
            m2["thermal_beta_disp"],
            m2["thermal_beta_strain"],
            "initialized_existing",
            "2026-08-15T08:00:00Z",
        ),
    )

    for row in ext_ds["operational_series"]:
        q_status = "validated" if row["validated"] else "pending_review"
        conn.execute(
            """
            INSERT INTO sensor_readings
            (structure_id, device_id, source_type, timestamp_utc, displacement_mm, strain_ue, vibration_hz, vibration_rms_g, temperature_c, validated, quarantine_status, validation_notes)
            VALUES (?, 'ESP32-SIM-02', 'simulated', ?, ?, ?, ?, 0.021, ?, ?, ?, ?)
            """,
            (
                m2["structure_id"],
                row["timestamp"],
                row["displacement_mm"],
                row["strain_ue"],
                row["vibration_hz"],
                row["temperature_c"],
                1 if row["validated"] else 0,
                q_status,
                "Pre-validated simulated sample" if row["validated"] else "Pending engineer inspection verification",
            ),
        )

    conn.execute(
        """
        INSERT INTO baselines
        (structure_id, workflow_mode, const_disp_mm, const_strain_ue, const_stiffness_proxy, op_disp_mm, op_strain_ue, op_freq_hz, op_stiffness_proxy, transfer_confidence, params_json, created_at)
        VALUES (?, 'existing_inspection', NULL, NULL, NULL, 8.47, 347.8, 4.23, 0.880, 0.84, ?, '2026-08-16T09:00:00Z')
        """,
        (m2["structure_id"], json.dumps(insp)),
    )

    ext_members = [
        {"id": "ABT-W", "type": "Column", "label": "West Abutment Pier", "nominal_ei": 1.0, "calibrated_ei": 0.92, "fem_disp_mm": 2.1, "measured_disp_mm": 2.28},
        {"id": "GIR-M1", "type": "Beam", "label": "Main Steel Girder Midspan", "nominal_ei": 1.0, "calibrated_ei": 0.84, "fem_disp_mm": 8.4, "measured_disp_mm": 9.35},
        {"id": "DEC-S1", "type": "Slab", "label": "Composite Deck Slab", "nominal_ei": 1.0, "calibrated_ei": 0.87, "fem_disp_mm": 7.9, "measured_disp_mm": 8.65},
    ]
    conn.execute(
        """
        INSERT INTO fem_models
        (structure_id, solver_label, youngs_modulus_gpa, calibrated_e_factor, mode1_fem_hz, mode1_measured_hz, members_json, is_simulated, updated_at)
        VALUES (?, 'Simulated Composite Girder FEM', 200.0, 0.88, 4.25, 4.08, ?, 1, '2026-08-16T10:00:00Z')
        """,
        (m2["structure_id"], json.dumps(ext_members)),
    )

    conn.execute(
        """
        INSERT INTO health_alerts (structure_id, severity, metric_name, deviation_pct, stiffness_change_pct, message, acknowledged, created_at)
        VALUES
        (?, 'Warning', 'Stiffness Proxy Shift', 13.5, -13.1, 'Simulated stiffness reduction > 10% detected relative to inspection baseline.', 0, '2026-10-17T08:05:00Z'),
        (?, 'Critical', 'Midspan Deformation Deviation', 20.6, -19.7, 'Simulated critical threshold (>20% deviation) triggered for research alert demonstration.', 0, '2026-10-24T08:05:00Z')
        """,
        (m2["structure_id"], m2["structure_id"]),
    )
