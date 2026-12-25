"""Automated unit tests for Euler-Bernoulli FEM validation and SSBT baseline transfer."""

from __future__ import annotations

import pytest

from app.services.fem_validation import (
    DEFAULT_INERTIA_M4,
    DEFAULT_LENGTH_M,
    DEFAULT_TIP_LOAD_N,
    DEFAULT_YOUNGS_MODULUS_PA,
    analytical_cantilever_deflection_mm,
    compute_commissioning_transfer,
    run_mesh_convergence,
    run_noise_missing_data_experiment,
    run_stiffness_degradation_experiment,
    run_transfer_ablation_experiment,
    solve_cantilever_fem,
)


def test_analytical_cantilever_deflection_matches_reference():
    delta_mm = analytical_cantilever_deflection_mm(
        length_m=DEFAULT_LENGTH_M,
        youngs_modulus_pa=DEFAULT_YOUNGS_MODULUS_PA,
        tip_load_n=DEFAULT_TIP_LOAD_N,
        inertia_m4=DEFAULT_INERTIA_M4,
    )
    assert delta_mm == pytest.approx(2.2222222222, rel=1e-6)


@pytest.mark.parametrize("n_elements", [2, 4, 8, 10, 20])
def test_euler_bernoulli_fem_matches_analytical_for_all_meshes(n_elements: int):
    res = solve_cantilever_fem(n_elements=n_elements)
    assert res["n_elements"] == n_elements
    assert res["fem_tip_mm"] == pytest.approx(res["analytical_tip_mm"], rel=1e-6)
    assert res["rel_error_pct"] < 1e-6


def test_mesh_convergence_returns_all_five_levels():
    rows = run_mesh_convergence()
    assert [r["n_elements"] for r in rows] == [2, 4, 8, 10, 20]
    assert all(r["rel_error_pct"] < 1e-6 for r in rows)


def test_commissioning_calibration_and_baseline_transfer():
    res = compute_commissioning_transfer(
        construction_baseline_mm=2.222222,
        commissioning_mean_mm=2.3287,
    )
    expected_factor = 2.3287 / 2.222222
    assert res["calibration_factor"] == pytest.approx(expected_factor, rel=1e-9)
    assert res["transferred_operational_baseline_mm"] == pytest.approx(2.3287, rel=1e-6)
    assert res["transfer_shift_mm"] > 0


def test_stiffness_degradation_100_to_60_percent():
    rows = run_stiffness_degradation_experiment()
    assert [r["stiffness_pct"] for r in rows] == [100.0, 90.0, 80.0, 70.0, 60.0]
    # Deflection must strictly increase as stiffness decreases
    defs = [r["fem_tip_mm"] for r in rows]
    assert defs == sorted(defs)
    for r in rows:
        assert r["fem_tip_mm"] == pytest.approx(r["theoretical_tip_mm"], rel=1e-5)
        assert r["rel_error_pct"] < 1e-3


def test_with_transfer_vs_without_transfer_reproducible_and_reduces_false_alarms():
    run1 = run_transfer_ablation_experiment(seed=42)
    run2 = run_transfer_ablation_experiment(seed=42)
    assert run1 == run2

    wt = run1["with_transfer"]
    wo = run1["without_transfer"]
    assert wt["false_alarm_rate_pct"] < wo["false_alarm_rate_pct"]
    assert wt["detection_accuracy_pct"] > wo["detection_accuracy_pct"]
    assert abs(wt["mean_healthy_deviation_pct"]) < abs(wo["mean_healthy_deviation_pct"])


def test_noise_and_missing_data_experiment_0_to_50_percent():
    rows = run_noise_missing_data_experiment(seed=42)
    assert [r["missing_rate_pct"] for r in rows] == [0.0, 10.0, 20.0, 30.0, 40.0, 50.0]
    for r in rows:
        assert r["mae_mm"] >= 0.0
        assert r["rmse_mm"] >= r["mae_mm"]
        assert r["max_error_mm"] >= r["rmse_mm"]
