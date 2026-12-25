"""Automated unit tests for 10-channel sensor faults vs. structural anomaly diagnostics."""

from __future__ import annotations

import pytest

from app.services.sensor_diagnostics import (
    SENSOR_CHANNELS,
    DiagnosticThresholds,
    diagnose_10ch_health,
    generate_10ch_dataset,
    run_diagnostic_benchmark,
)


def test_ten_required_sensor_channels_exist():
    ids = [c.channel_id for c in SENSOR_CHANNELS]
    assert ids == [
        "D-L1", "D-L2", "D-L3",
        "D-R1", "D-R2", "D-R3",
        "SG-L", "SG-R",
        "I-L", "I-R",
    ]


@pytest.mark.parametrize(
    ("scenario", "channel", "expected_diag", "expected_deform_3d", "expected_side"),
    [
        ("normal", "D-L2", "normal", False, None),
        ("missing_readings", "D-L2", "suspected_sensor_fault", False, None),
        ("sudden_spike", "D-L2", "suspected_sensor_fault", False, None),
        ("gradual_drift", "D-R2", "suspected_sensor_fault", False, None),
        ("stuck_at_zero", "SG-L", "suspected_sensor_fault", False, None),
        ("out_of_range", "I-R", "suspected_sensor_fault", False, None),
        ("left_localized_defect", "D-L2", "possible_structural_anomaly", True, "left"),
        ("right_localized_defect", "D-R2", "possible_structural_anomaly", True, "right"),
        ("insufficient_data", "D-L1", "insufficient_data", False, None),
    ],
)
def test_all_fault_and_defect_scenarios(
    scenario: str,
    channel: str,
    expected_diag: str,
    expected_deform_3d: bool,
    expected_side: str | None,
):
    ds = generate_10ch_dataset(scenario=scenario, seed=42, fault_channel=channel)  # type: ignore[arg-type]
    res = diagnose_10ch_health(ds)
    assert res["diagnosis"] == expected_diag
    assert res["apply_to_3d_twin"] is expected_deform_3d
    assert res["affected_side"] == expected_side
    assert len(res["channel_reports"]) == 10
    assert isinstance(res["explanation"], str) and len(res["explanation"]) > 10


def test_editable_thresholds_change_classification_behavior():
    # Small 12% defect is flagged with default thresholds, but normal when thresholds are relaxed
    ds = generate_10ch_dataset(scenario="left_localized_defect", seed=42, defect_magnitude_pct=12.0)
    res_strict = diagnose_10ch_health(ds, DiagnosticThresholds(deviation_pct_threshold=8.0))
    res_loose = diagnose_10ch_health(
        ds,
        DiagnosticThresholds(deviation_pct_threshold=25.0, spike_z_threshold=5.0),
    )
    assert res_strict["diagnosis"] == "possible_structural_anomaly"
    assert res_loose["diagnosis"] == "normal"


def test_benchmark_matrix_all_scenarios_pass():
    rows = run_diagnostic_benchmark(seed=42)
    assert len(rows) == 9
    assert all(r["passed"] for r in rows)
