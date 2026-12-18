"""Simulated FEM structural analysis & calibration helpers."""

from __future__ import annotations

from typing import Any, Dict, List


def evaluate_fem_model(
    youngs_modulus_gpa: float,
    calibrated_e_factor: float,
    mode1_fem_hz: float,
    mode1_measured_hz: float,
    members: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """
    Evaluate simulated FEM response comparison and stiffness degradation proxy.
    Note: Uses simulated elastic approximation, not an external FEA solver.
    """
    effective_e = round(youngs_modulus_gpa * calibrated_e_factor, 3)
    freq_error_pct = abs(mode1_fem_hz * (calibrated_e_factor ** 0.5) - mode1_measured_hz) / max(mode1_measured_hz, 1e-6) * 100.0

    evaluated_members = []
    degradations = []
    disp_errors = []

    for m in members:
        nom_ei = max(float(m.get("nominal_ei", 1.0)), 1e-6)
        cal_ei = float(m["calibrated_ei"])
        stiffness_deg_pct = ((cal_ei - nom_ei) / nom_ei) * 100.0
        fem_d = float(m["fem_disp_mm"]) / max(calibrated_e_factor, 0.2)
        meas_d = float(m["measured_disp_mm"])
        disp_err_pct = abs(fem_d - meas_d) / max(abs(meas_d), 1e-6) * 100.0

        degradations.append(stiffness_deg_pct)
        disp_errors.append(disp_err_pct)
        evaluated_members.append(
            {
                **m,
                "calibrated_fem_disp_mm": round(fem_d, 3),
                "stiffness_degradation_pct": round(stiffness_deg_pct, 2),
                "displacement_error_pct": round(disp_err_pct, 2),
            }
        )

    return {
        "is_simulated_fem": True,
        "effective_modulus_gpa": effective_e,
        "calibrated_mode1_hz": round(mode1_fem_hz * (calibrated_e_factor ** 0.5), 3),
        "modal_frequency_error_pct": round(freq_error_pct, 2),
        "mean_disp_error_pct": round(sum(disp_errors) / max(len(disp_errors), 1), 2),
        "worst_stiffness_degradation_pct": round(min(degradations) if degradations else 0.0, 2),
        "members": evaluated_members,
    }
