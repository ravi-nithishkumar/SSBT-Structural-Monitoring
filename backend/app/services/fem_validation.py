"""Euler-Bernoulli cantilever beam FEM solver and SSBT validation experiments."""

from __future__ import annotations

import math
from typing import Any, Dict, List, Sequence

import numpy as np

# Reference cantilever beam benchmark parameters
DEFAULT_LENGTH_M = 0.5
DEFAULT_YOUNGS_MODULUS_PA = 30.0e9  # 30 GPa
DEFAULT_TIP_LOAD_N = 500.0
DEFAULT_INERTIA_M4 = 3.125e-7
DEFAULT_MESH_COUNTS = (2, 4, 8, 10, 20)
DEFAULT_STIFFNESS_LEVELS = (1.0, 0.9, 0.8, 0.7, 0.6)
DEFAULT_MISSING_RATES = (0.0, 0.1, 0.2, 0.3, 0.4, 0.5)


def analytical_cantilever_deflection_mm(
    length_m: float = DEFAULT_LENGTH_M,
    youngs_modulus_pa: float = DEFAULT_YOUNGS_MODULUS_PA,
    tip_load_n: float = DEFAULT_TIP_LOAD_N,
    inertia_m4: float = DEFAULT_INERTIA_M4,
) -> float:
    """Exact Euler-Bernoulli tip deflection: delta = P * L^3 / (3 * E * I) in mm."""
    if length_m <= 0 or youngs_modulus_pa <= 0 or inertia_m4 <= 0:
        raise ValueError("Beam geometry and material properties must be strictly positive.")
    delta_m = (tip_load_n * (length_m ** 3)) / (3.0 * youngs_modulus_pa * inertia_m4)
    return float(delta_m * 1000.0)


def _euler_bernoulli_element_stiffness(ei: float, le: float) -> np.ndarray:
    """4x4 local stiffness matrix for a 1D Euler-Bernoulli beam element [v1, th1, v2, th2]."""
    coeff = ei / (le ** 3)
    return coeff * np.array(
        [
            [12.0, 6.0 * le, -12.0, 6.0 * le],
            [6.0 * le, 4.0 * le * le, -6.0 * le, 2.0 * le * le],
            [-12.0, -6.0 * le, 12.0, -6.0 * le],
            [6.0 * le, 2.0 * le * le, -6.0 * le, 4.0 * le * le],
        ],
        dtype=np.float64,
    )


def solve_cantilever_fem(
    length_m: float = DEFAULT_LENGTH_M,
    youngs_modulus_pa: float = DEFAULT_YOUNGS_MODULUS_PA,
    tip_load_n: float = DEFAULT_TIP_LOAD_N,
    inertia_m4: float = DEFAULT_INERTIA_M4,
    n_elements: int = 10,
) -> Dict[str, Any]:
    """Assemble and solve a 1D Euler-Bernoulli cantilever beam fixed at x=0 with tip load at x=L."""
    if n_elements < 1:
        raise ValueError("n_elements must be >= 1.")

    n_nodes = n_elements + 1
    n_dof = 2 * n_nodes
    le = length_m / n_elements
    ei = youngs_modulus_pa * inertia_m4
    ke = _euler_bernoulli_element_stiffness(ei, le)

    K = np.zeros((n_dof, n_dof), dtype=np.float64)
    F = np.zeros(n_dof, dtype=np.float64)

    for e in range(n_elements):
        idx = [2 * e, 2 * e + 1, 2 * e + 2, 2 * e + 3]
        K[np.ix_(idx, idx)] += ke

    # Downward/positive tip force at last node translational DOF
    F[2 * (n_nodes - 1)] = tip_load_n

    # Fixed support at node 0: v0 = 0, theta0 = 0 -> solve free DOFs [2:]
    u = np.zeros(n_dof, dtype=np.float64)
    u[2:] = np.linalg.solve(K[2:, 2:], F[2:])

    tip_deflection_mm = float(u[2 * (n_nodes - 1)] * 1000.0)
    tip_slope_rad = float(u[2 * (n_nodes - 1) + 1])
    analytical_mm = analytical_cantilever_deflection_mm(length_m, youngs_modulus_pa, tip_load_n, inertia_m4)
    abs_err_mm = abs(tip_deflection_mm - analytical_mm)
    rel_err_pct = (abs_err_mm / max(abs(analytical_mm), 1e-12)) * 100.0

    return {
        "n_elements": n_elements,
        "n_nodes": n_nodes,
        "n_dof": n_dof,
        "free_dof": n_dof - 2,
        "analytical_tip_mm": round(analytical_mm, 8),
        "fem_tip_mm": round(tip_deflection_mm, 8),
        "tip_slope_rad": tip_slope_rad,
        "abs_error_mm": abs_err_mm,
        "rel_error_pct": rel_err_pct,
        "nodal_positions_m": [round(i * le, 6) for i in range(n_nodes)],
        "nodal_deflections_mm": [round(float(u[2 * i] * 1000.0), 8) for i in range(n_nodes)],
    }


def run_mesh_convergence(
    length_m: float = DEFAULT_LENGTH_M,
    youngs_modulus_pa: float = DEFAULT_YOUNGS_MODULUS_PA,
    tip_load_n: float = DEFAULT_TIP_LOAD_N,
    inertia_m4: float = DEFAULT_INERTIA_M4,
    element_counts: Sequence[int] = DEFAULT_MESH_COUNTS,
) -> List[Dict[str, Any]]:
    """Run FEM mesh convergence across the requested element counts."""
    results = []
    for n_el in element_counts:
        res = solve_cantilever_fem(length_m, youngs_modulus_pa, tip_load_n, inertia_m4, n_el)
        results.append(
            {
                "n_elements": res["n_elements"],
                "n_nodes": res["n_nodes"],
                "free_dof": res["free_dof"],
                "analytical_tip_mm": res["analytical_tip_mm"],
                "fem_tip_mm": res["fem_tip_mm"],
                "abs_error_mm": res["abs_error_mm"],
                "rel_error_pct": res["rel_error_pct"],
            }
        )
    return results


def compute_commissioning_transfer(
    construction_baseline_mm: float,
    commissioning_mean_mm: float,
) -> Dict[str, float]:
    """
    Compute commissioning calibration factor and transferred operational baseline
    directly from input values (never hardcoded).
    """
    if construction_baseline_mm <= 0:
        raise ValueError("construction_baseline_mm must be strictly positive.")
    calibration_factor = commissioning_mean_mm / construction_baseline_mm
    transferred_baseline_mm = construction_baseline_mm * calibration_factor
    transfer_shift_mm = transferred_baseline_mm - construction_baseline_mm
    transfer_shift_pct = (transfer_shift_mm / construction_baseline_mm) * 100.0
    return {
        "construction_baseline_mm": round(construction_baseline_mm, 6),
        "commissioning_mean_mm": round(commissioning_mean_mm, 6),
        "calibration_factor": calibration_factor,
        "transferred_operational_baseline_mm": round(transferred_baseline_mm, 6),
        "transfer_shift_mm": round(transfer_shift_mm, 6),
        "transfer_shift_pct": round(transfer_shift_pct, 4),
    }


def run_stiffness_degradation_experiment(
    length_m: float = DEFAULT_LENGTH_M,
    youngs_modulus_pa: float = DEFAULT_YOUNGS_MODULUS_PA,
    tip_load_n: float = DEFAULT_TIP_LOAD_N,
    inertia_m4: float = DEFAULT_INERTIA_M4,
    n_elements: int = 10,
    stiffness_levels: Sequence[float] = DEFAULT_STIFFNESS_LEVELS,
) -> List[Dict[str, Any]]:
    """Evaluate beam tip deflection under stiffness retention levels (100% -> 60%)."""
    nominal_analytical_mm = analytical_cantilever_deflection_mm(
        length_m, youngs_modulus_pa, tip_load_n, inertia_m4
    )
    rows: List[Dict[str, Any]] = []
    for factor in stiffness_levels:
        effective_e = youngs_modulus_pa * factor
        fem_res = solve_cantilever_fem(length_m, effective_e, tip_load_n, inertia_m4, n_elements)
        theoretical_mm = nominal_analytical_mm / factor
        abs_err_mm = abs(fem_res["fem_tip_mm"] - theoretical_mm)
        rel_err_pct = (abs_err_mm / max(theoretical_mm, 1e-12)) * 100.0
        rows.append(
            {
                "stiffness_pct": round(factor * 100.0, 1),
                "effective_e_gpa": round(effective_e / 1e9, 3),
                "theoretical_tip_mm": round(theoretical_mm, 6),
                "fem_tip_mm": round(fem_res["fem_tip_mm"], 6),
                "abs_error_mm": abs_err_mm,
                "rel_error_pct": rel_err_pct,
                "increase_vs_nominal_pct": round(((fem_res["fem_tip_mm"] / nominal_analytical_mm) - 1.0) * 100.0, 4),
            }
        )
    return rows


def run_transfer_ablation_experiment(
    construction_baseline_mm: float = 2.222222,
    commissioning_mean_mm: float = 2.3287,
    n_samples: int = 240,
    fault_start_index: int = 160,
    fault_stiffness_factor: float = 0.85,
    noise_std_mm: float = 0.03,
    alarm_threshold_pct: float = 6.5,
    seed: int = 42,
) -> Dict[str, Any]:
    """
    Reproducible side-by-side comparison of WITH-TRANSFER vs WITHOUT-TRANSFER
    on the exact same synthetic operational stream, load condition, Gaussian noise,
    and stiffness fault window.
    """
    rng = np.random.default_rng(seed)
    transfer = compute_commissioning_transfer(construction_baseline_mm, commissioning_mean_mm)
    b_with = transfer["transferred_operational_baseline_mm"]
    b_without = construction_baseline_mm

    # True structural response: healthy operational baseline + mild load cycle,
    # followed by a 15% stiffness loss fault from fault_start_index onward.
    t = np.arange(n_samples)
    load_mod = 1.0 + 0.015 * np.sin(2.0 * math.pi * t / 48.0)
    true_resp = b_with * load_mod
    is_fault = t >= fault_start_index
    true_resp[is_fault] = true_resp[is_fault] / fault_stiffness_factor

    noise = rng.normal(0.0, noise_std_mm, size=n_samples)
    measured = true_resp + noise

    def _evaluate(baseline_mm: float, label: str) -> Dict[str, Any]:
        dev_pct = ((measured - baseline_mm) / baseline_mm) * 100.0
        predicted_fault = np.abs(dev_pct) >= alarm_threshold_pct

        healthy_mask = ~is_fault
        tp = int(np.sum(predicted_fault & is_fault))
        fn = int(np.sum((~predicted_fault) & is_fault))
        fp = int(np.sum(predicted_fault & healthy_mask))
        tn = int(np.sum((~predicted_fault) & healthy_mask))

        far_pct = (fp / max(fp + tn, 1)) * 100.0
        mdr_pct = (fn / max(fn + tp, 1)) * 100.0
        acc_pct = ((tp + tn) / max(n_samples, 1)) * 100.0

        # Healthy-window baseline deviation and response estimation error
        healthy_dev_mm = measured[healthy_mask] - baseline_mm
        healthy_bias_mm = float(np.mean(healthy_dev_mm))
        healthy_bias_pct = (healthy_bias_mm / baseline_mm) * 100.0
        est_err_healthy = true_resp[healthy_mask] - (baseline_mm * load_mod[healthy_mask])
        mae_mm = float(np.mean(np.abs(est_err_healthy)))
        rmse_mm = float(np.sqrt(np.mean(est_err_healthy ** 2)))

        return {
            "mode": label,
            "baseline_mm": round(baseline_mm, 6),
            "mean_healthy_deviation_mm": round(healthy_bias_mm, 6),
            "mean_healthy_deviation_pct": round(healthy_bias_pct, 4),
            "false_alarm_rate_pct": round(far_pct, 2),
            "missed_detection_rate_pct": round(mdr_pct, 2),
            "detection_accuracy_pct": round(acc_pct, 2),
            "healthy_mae_mm": round(mae_mm, 6),
            "healthy_rmse_mm": round(rmse_mm, 6),
            "tp": tp,
            "fp": fp,
            "tn": tn,
            "fn": fn,
        }

    return {
        "seed": seed,
        "n_samples": n_samples,
        "fault_start_index": fault_start_index,
        "fault_stiffness_pct": round(fault_stiffness_factor * 100.0, 1),
        "noise_std_mm": noise_std_mm,
        "alarm_threshold_pct": alarm_threshold_pct,
        "transfer_summary": transfer,
        "without_transfer": _evaluate(b_without, "without_transfer"),
        "with_transfer": _evaluate(b_with, "with_transfer"),
    }


def _linear_interpolate_missing(values: np.ndarray) -> np.ndarray:
    """Reconstruct NaN entries via linear interpolation across observed neighbors."""
    idx = np.arange(len(values))
    valid = ~np.isnan(values)
    if not np.any(valid):
        raise ValueError("Cannot interpolate signal with zero observed samples.")
    return np.interp(idx, idx[valid], values[valid])


def run_noise_missing_data_experiment(
    baseline_mm: float = 2.3287,
    n_samples: int = 200,
    noise_std_mm: float = 0.03,
    missing_rates: Sequence[float] = DEFAULT_MISSING_RATES,
    seed: int = 42,
) -> List[Dict[str, Any]]:
    """
    Evaluate Gaussian sensor noise + missing data rates from 0% to 50% using linear
    reconstruction, reporting actual reproduced MAE, RMSE, and Max Error against the
    clean underlying structural response.
    """
    rng = np.random.default_rng(seed)
    t = np.arange(n_samples)
    clean_signal = baseline_mm * (1.0 + 0.03 * np.sin(2.0 * math.pi * t / 40.0) + 0.0005 * t)
    noisy_signal = clean_signal + rng.normal(0.0, noise_std_mm, size=n_samples)

    rows: List[Dict[str, Any]] = []
    for rate in missing_rates:
        observed = noisy_signal.copy()
        n_missing = int(round(rate * n_samples))
        if n_missing > 0:
            miss_idx = rng.choice(n_samples, size=n_missing, replace=False)
            observed[miss_idx] = np.nan
        reconstructed = _linear_interpolate_missing(observed)

        err = reconstructed - clean_signal
        mae = float(np.mean(np.abs(err)))
        rmse = float(np.sqrt(np.mean(err ** 2)))
        max_err = float(np.max(np.abs(err)))
        rel_mae_pct = (mae / max(float(np.mean(clean_signal)), 1e-12)) * 100.0

        rows.append(
            {
                "missing_rate_pct": round(rate * 100.0, 1),
                "missing_count": n_missing,
                "observed_count": n_samples - n_missing,
                "noise_std_mm": noise_std_mm,
                "mae_mm": round(mae, 6),
                "rmse_mm": round(rmse, 6),
                "max_error_mm": round(max_err, 6),
                "rel_mae_pct": round(rel_mae_pct, 4),
            }
        )
    return rows
