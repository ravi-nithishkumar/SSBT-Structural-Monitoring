"""Proposed Stage-to-Service Baseline Transfer (SSBT) Prototype Module."""

from __future__ import annotations

import math
from typing import Any, Dict, List


def normalize_thermal(
    displacement_mm: float,
    strain_ue: float,
    temperature_c: float,
    thermal_ref_c: float,
    beta_disp: float,
    beta_strain: float,
) -> Dict[str, float]:
    """Apply linear thermal compensation relative to reference temperature T_ref."""
    dt = temperature_c - thermal_ref_c
    return {
        "disp_norm_mm": round(displacement_mm - beta_disp * dt, 4),
        "strain_norm_ue": round(strain_ue - beta_strain * dt, 4),
    }


def compute_ssbt_transfer(
    stages: List[Dict[str, Any]],
    thermal_ref_c: float,
    beta_disp: float,
    beta_strain: float,
    params: Dict[str, float],
) -> Dict[str, Any]:
    """
    Proposed SSBT Transfer Operator T(B_const) -> B_service,0.
    Clearly documented as a research prototype; not an experimentally validated standard.
    """
    if not stages:
        raise ValueError("At least one construction stage record is required for SSBT transfer.")

    ordered = sorted(stages, key=lambda s: s["stage_order"])
    alpha_fem = float(params.get("fem_penalty_alpha", 1.5))
    final_fem_disp = max(float(ordered[-1]["fem_displacement_mm"]), 1e-6)

    pre = []
    for s in ordered:
        norm = normalize_thermal(
            float(s["displacement_mm"]),
            float(s["strain_ue"]),
            float(s["temperature_c"]),
            thermal_ref_c,
            beta_disp,
            beta_strain,
        )
        base_w = max(float(s.get("confidence_weight", 0.25)), 0.01)
        maturity = min(100.0, max(0.0, float(s.get("concrete_maturity_pct", 100.0))))
        maturity_factor = 0.65 + 0.35 * (maturity / 100.0)
        fem_d = max(float(s["fem_displacement_mm"]), 1e-6)
        rel_err = (norm["disp_norm_mm"] - fem_d) / fem_d
        eff_w = base_w * maturity_factor * math.exp(-alpha_fem * min(abs(rel_err), 1.0))
        proj_disp = norm["disp_norm_mm"] * (final_fem_disp / fem_d)
        pre.append((s, norm, maturity_factor, rel_err, eff_w, proj_disp))

    total_weight = sum(p[4] for p in pre) or float(len(ordered))

    weighted_disp = 0.0
    weighted_strain = 0.0
    sq_fem_errors: List[float] = []
    stage_breakdown: List[Dict[str, Any]] = []

    for s, norm, maturity_factor, rel_err, eff_w, proj_disp in pre:
        w = eff_w / total_weight
        weighted_disp += w * proj_disp
        weighted_strain += w * norm["strain_norm_ue"]
        sq_fem_errors.append(rel_err ** 2)
        stage_breakdown.append(
            {
                "stage_order": s["stage_order"],
                "stage_name": s["stage_name"],
                "raw_disp_mm": float(s["displacement_mm"]),
                "thermal_norm_disp_mm": norm["disp_norm_mm"],
                "raw_strain_ue": float(s["strain_ue"]),
                "thermal_norm_strain_ue": norm["strain_norm_ue"],
                "maturity_factor": round(maturity_factor, 3),
                "fem_disp_error_pct": round(abs(rel_err) * 100.0, 2),
                "weight_norm": round(w, 4),
                "stiffness_ratio": round((float(s["vibration_hz"]) / max(float(s["fem_frequency_hz"]), 1e-6)) ** 2, 4),
            }
        )

    final_norm_strain = pre[-1][1]["strain_norm_ue"]
    weighted_strain = 0.75 * final_norm_strain + 0.25 * weighted_strain

    final_stage = ordered[-1]
    k_comp = (float(final_stage["vibration_hz"]) / max(float(final_stage["fem_frequency_hz"]), 1e-6)) ** 2

    gamma_disp = float(params.get("gamma_disp", 1.05))
    gamma_strain = float(params.get("gamma_strain", 1.04))
    delta_disp = float(params.get("delta_disp_commissioning_mm", 0.35))
    delta_strain = float(params.get("delta_strain_commissioning_ue", 18.0))
    eta_bc = float(params.get("eta_boundary", 0.98))

    op_disp = gamma_disp * weighted_disp + delta_disp
    op_strain = gamma_strain * weighted_strain + delta_strain
    op_stiffness_proxy = eta_bc * k_comp
    op_freq_hz = float(final_stage["vibration_hz"]) * math.sqrt(max(eta_bc, 0.1))

    nrmse_fem = min(math.sqrt(sum(sq_fem_errors) / len(sq_fem_errors)), 0.8)
    transfer_confidence = max(0.0, min(1.0, math.exp(-0.5 * abs(1.0 - eta_bc)) * (1.0 - nrmse_fem)))

    return {
        "workflow_mode": "ssbt_new",
        "is_prototype_algorithm": True,
        "const_disp_mm": round(weighted_disp, 4),
        "const_strain_ue": round(weighted_strain, 4),
        "const_stiffness_proxy": round(k_comp, 4),
        "op_disp_mm": round(op_disp, 4),
        "op_strain_ue": round(op_strain, 4),
        "op_freq_hz": round(op_freq_hz, 4),
        "op_stiffness_proxy": round(op_stiffness_proxy, 4),
        "transfer_confidence": round(transfer_confidence, 4),
        "nrmse_fem": round(nrmse_fem, 4),
        "stage_breakdown": stage_breakdown,
    }


def compute_existing_baseline(params: Dict[str, float]) -> Dict[str, Any]:
    """
    Workflow B: Initialize baseline for existing structures without construction history
    using inspection condition factor, FEM reference, and initial operational monitoring window.
    """
    psi = float(params.get("inspection_condition_factor", 0.88))
    fem_d = float(params["fem_reference_displacement_mm"])
    fem_s = float(params["fem_reference_strain_ue"])
    fem_f = float(params["fem_reference_frequency_hz"])
    op_d = float(params["initial_op_window_disp_mm"])
    op_s = float(params["initial_op_window_strain_ue"])
    op_f = float(params["initial_op_window_freq_hz"])

    b_disp = psi * fem_d + (1.0 - psi) * op_d
    b_strain = psi * fem_s + (1.0 - psi) * op_s
    b_freq = psi * fem_f + (1.0 - psi) * op_f
    stiffness_proxy = (b_freq / max(fem_f, 1e-6)) ** 2 * psi
    confidence = max(0.0, min(1.0, 0.70 + 0.25 * psi - 0.5 * abs(op_d - fem_d) / max(fem_d, 1e-6)))

    return {
        "workflow_mode": "existing_inspection",
        "is_prototype_algorithm": False,
        "const_disp_mm": None,
        "const_strain_ue": None,
        "const_stiffness_proxy": None,
        "op_disp_mm": round(b_disp, 4),
        "op_strain_ue": round(b_strain, 4),
        "op_freq_hz": round(b_freq, 4),
        "op_stiffness_proxy": round(stiffness_proxy, 4),
        "transfer_confidence": round(confidence, 4),
    }


def compute_response_deviation(
    baseline: Dict[str, Any],
    readings: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """Compute per-timestamp deviation against the initialized operational baseline."""
    b_disp = max(float(baseline["op_disp_mm"]), 1e-6)
    b_strain = max(float(baseline["op_strain_ue"]), 1e-6)
    b_freq = max(float(baseline["op_freq_hz"]), 1e-6)

    results: List[Dict[str, Any]] = []
    for r in readings:
        disp_dev_pct = ((float(r["displacement_mm"]) - b_disp) / b_disp) * 100.0
        strain_dev_pct = ((float(r["strain_ue"]) - b_strain) / b_strain) * 100.0
        stiffness_change_pct = (((float(r["vibration_hz"]) / b_freq) ** 2) - 1.0) * 100.0
        results.append(
            {
                "id": r.get("id"),
                "timestamp_utc": r["timestamp_utc"],
                "displacement_mm": float(r["displacement_mm"]),
                "baseline_disp_mm": round(b_disp, 3),
                "disp_deviation_pct": round(disp_dev_pct, 2),
                "strain_deviation_pct": round(strain_dev_pct, 2),
                "stiffness_change_pct": round(stiffness_change_pct, 2),
                "vibration_hz": float(r["vibration_hz"]),
                "temperature_c": float(r["temperature_c"]),
                "validated": bool(r.get("validated", 0)),
            }
        )
    return results
