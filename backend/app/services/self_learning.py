"""Self-Learning Engine with strict Validation Gate (never retrains on unverified data)."""

from __future__ import annotations

from typing import Any, Dict, List

import numpy as np


def evaluate_quarantine_readings(
    quarantined: List[Dict[str, Any]],
    validated_history: List[Dict[str, Any]],
    baseline_disp_mm: float,
    z_threshold: float = 2.5,
) -> List[Dict[str, Any]]:
    """
    Compare unverified sensor packets against historical validated distribution
    and flag significant deviations before human approval.
    """
    if len(validated_history) >= 3:
        hist_vals = np.asarray([float(r["displacement_mm"]) for r in validated_history], dtype=np.float64)
        mean_val = float(np.mean(hist_vals))
        std_val = max(float(np.std(hist_vals)), 0.05)
    else:
        mean_val = baseline_disp_mm
        std_val = max(0.05 * baseline_disp_mm, 0.1)

    analyzed: List[Dict[str, Any]] = []
    for r in quarantined:
        d = float(r["displacement_mm"])
        temp = float(r["temperature_c"])
        z_score = abs(d - mean_val) / std_val
        in_thermal_bounds = -10.0 <= temp <= 60.0
        deviation_detected = z_score >= z_threshold or not in_thermal_bounds

        recommendation = (
            "Flagged: significant deviation or out-of-bounds temperature — inspect sensor before approval"
            if deviation_detected
            else "Within expected statistical envelope — eligible for engineer approval"
        )
        analyzed.append(
            {
                **r,
                "predicted_expected_mm": round(mean_val, 3),
                "prediction_error_mm": round(d - mean_val, 3),
                "z_score": round(z_score, 2),
                "in_thermal_bounds": in_thermal_bounds,
                "significant_deviation": deviation_detected,
                "recommendation": recommendation,
            }
        )
    return analyzed
