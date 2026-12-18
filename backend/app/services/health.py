"""Structural Health Assessment indicator computation (Simulated Research Prototype)."""

from __future__ import annotations

from typing import Any, Dict, List


DISCLAIMER = (
    "SIMULATED PROTOTYPE INDICATOR ONLY: Condition labels reflect mathematical deviation thresholds "
    "on simulated datasets and must NOT be interpreted as a real-world structural safety diagnosis."
)


def classify_health_status(
    disp_deviation_pct: float,
    stiffness_change_pct: float,
    warning_disp_pct: float = 10.0,
    critical_disp_pct: float = 20.0,
    warning_stiff_pct: float = -10.0,
    critical_stiff_pct: float = -18.0,
) -> str:
    """Classify simulated response into Normal, Warning, or Critical."""
    abs_disp = abs(disp_deviation_pct)
    if abs_disp >= critical_disp_pct or stiffness_change_pct <= critical_stiff_pct:
        return "Critical"
    if abs_disp >= warning_disp_pct or stiffness_change_pct <= warning_stiff_pct:
        return "Warning"
    return "Normal"


def summarize_health(deviations: List[Dict[str, Any]], alerts: List[Dict[str, Any]]) -> Dict[str, Any]:
    if not deviations:
        return {
            "condition": "Normal",
            "latest_disp_deviation_pct": 0.0,
            "latest_strain_deviation_pct": 0.0,
            "latest_stiffness_change_pct": 0.0,
            "active_alerts_count": len([a for a in alerts if not a.get("acknowledged")]),
            "disclaimer": DISCLAIMER,
        }

    latest = deviations[-1]
    cond = classify_health_status(latest["disp_deviation_pct"], latest["stiffness_change_pct"])
    return {
        "condition": cond,
        "latest_disp_deviation_pct": latest["disp_deviation_pct"],
        "latest_strain_deviation_pct": latest["strain_deviation_pct"],
        "latest_stiffness_change_pct": latest["stiffness_change_pct"],
        "active_alerts_count": len([a for a in alerts if not a.get("acknowledged")]),
        "disclaimer": DISCLAIMER,
    }
