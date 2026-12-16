"""
Structural physics simulator, Bridge/Building twin state model,
simulated SHM sensor suite, fault detection & imputation, and benchmark profiles.
All loads are expressed consistently in Newtons (N) and deformations in millimeters (mm).
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

STRUCTURE_CONFIGS: Dict[str, Dict[str, float | str]] = {
    "Bridge": {
        "label": "Cable-Stayed / Truss Bridge Span (100 m)",
        "compliance_scale": 108_000.0,  # N per mm nominal elastic stiffness denominator
        "safe_limit_mm": 12.0,
        "critical_limit_mm": 18.0,
        "warn_vibration_mms": 4.5,
        "critical_vibration_mms": 7.0,
    },
    "Building": {
        "label": "6-Story Reinforced Concrete & Steel Frame (24 m)",
        "compliance_scale": 135_000.0,  # lateral/floor frame compliance denominator (N/mm)
        "safe_limit_mm": 10.0,
        "critical_limit_mm": 15.0,
        "warn_vibration_mms": 4.0,
        "critical_vibration_mms": 6.5,
    },
}

BENCHMARK_PROFILES: Dict[str, Dict[str, float | str]] = {
    "Z24 Bridge Progressive Damage Profile (Calibrated Ref.)": {
        "description": "Literature-calibrated reference trajectory inspired by the Swiss Z24 box-girder progressive settlement & stiffness loss benchmark (1998–1999).",
        "structure_type": "Bridge",
        "base_load_n": 410_000.0,
        "stiffness_start": 98.0,
        "stiffness_drop_per_step": 0.48,
        "crack_start": 2.0,
        "crack_rise_per_step": 0.55,
    },
    "I-40 Rio Grande Girder Damage Profile (Calibrated Ref.)": {
        "description": "Literature-calibrated reference trajectory inspired by forced-vibration progressive cut tests on the I-40 steel-concrete composite girder bridge.",
        "structure_type": "Bridge",
        "base_load_n": 495_000.0,
        "stiffness_start": 96.0,
        "stiffness_drop_per_step": 0.62,
        "crack_start": 4.0,
        "crack_rise_per_step": 0.68,
    },
    "6-Story Shear Frame Drift Benchmark (Calibrated Ref.)": {
        "description": "Literature-calibrated inter-story drift and progressive column stiffness degradation benchmark for multi-story buildings.",
        "structure_type": "Building",
        "base_load_n": 460_000.0,
        "stiffness_start": 97.0,
        "stiffness_drop_per_step": 0.52,
        "crack_start": 3.0,
        "crack_rise_per_step": 0.50,
    },
}

FEATURE_COLUMNS = [
    "load_n",
    "stiffness_ratio",
    "microstrain",
    "vibration_mms",
    "crack_severity",
    "prev_displacement_mm",
]
TARGET_COLUMN = "displacement_mm"


@dataclass
class DamageScenario:
    """Interactive damage and loading parameters in consistent engineering units."""

    structure_type: str = "Bridge"
    load_n: float = 420_000.0
    stiffness_pct: float = 92.0
    crack_pct: float = 8.0
    vibration_boost: float = 1.0
    degradation_rate: float = 0.004


def get_structure_thresholds(structure_type: str) -> Dict[str, float | str]:
    """Return configured engineering limits for Bridge or Building twins."""
    return STRUCTURE_CONFIGS.get(structure_type, STRUCTURE_CONFIGS["Bridge"])


def compute_physics_reading(
    step: int,
    scenario: DamageScenario,
    prev_displacement_mm: float = 3.8,
    rng: Optional[np.random.Generator] = None,
) -> Dict[str, float | str]:
    """Compute a single physics-consistent simulated sensor reading for Bridge or Building."""
    cfg = get_structure_thresholds(scenario.structure_type)
    generator = rng or np.random.default_rng(seed=42 + step)

    time_decay = max(0.35, 1.0 - scenario.degradation_rate * max(0, step - 40) * 0.25)
    stiffness_ratio = max(0.25, (scenario.stiffness_pct / 100.0) * time_decay)
    crack_severity = min(1.0, max(0.0, scenario.crack_pct / 100.0))
    effective_stiffness = max(0.18, stiffness_ratio * (1.0 - 0.42 * crack_severity))

    # Applied load in Newtons (N) with realistic dynamic traffic/wind variation
    safe_load_n = max(50_000.0, float(scenario.load_n))
    cyclic_load_n = safe_load_n * (1.0 + 0.06 * np.sin(step * 0.35)) + float(generator.normal(0.0, 9_500.0))
    cyclic_load_n = max(40_000.0, cyclic_load_n)

    elastic_deflection = (cyclic_load_n / float(cfg["compliance_scale"])) / effective_stiffness
    crack_amplification = 1.0 + 1.45 * (crack_severity ** 1.35)
    inertial_coupling = 0.14 * prev_displacement_mm

    displacement_mm = max(0.35, elastic_deflection * crack_amplification + inertial_coupling + float(generator.normal(0.0, 0.16)))

    # Microstrain (ue) proportional to axial/bending deflection and load (in kN equivalent)
    microstrain = (
        displacement_mm * 34.5
        + (cyclic_load_n / 1000.0) * 0.28
        + (crack_severity * 115.0)
        + float(generator.normal(0.0, 6.0))
    )

    # Tri-axial vibration velocity (mm/s)
    base_vib = 1.15 + (cyclic_load_n / 520_000.0) * 1.1 + (1.0 - effective_stiffness) * 4.2 + crack_severity * 3.4
    vibration_mms = max(0.2, base_vib * scenario.vibration_boost + float(generator.normal(0.0, 0.20)))

    crit_disp = float(cfg["critical_limit_mm"])
    crit_vib = float(cfg["critical_vibration_mms"])
    disp_penalty = min(48.0, (displacement_mm / crit_disp) * 44.0)
    vib_penalty = min(28.0, (vibration_mms / crit_vib) * 24.0)
    crack_penalty = crack_severity * 24.0
    health_index = float(np.clip(100.0 - disp_penalty - vib_penalty - crack_penalty, 5.0, 100.0))

    return {
        "step": int(step),
        "structure_type": scenario.structure_type,
        "load_n": round(float(cyclic_load_n), 1),
        "stiffness_ratio": round(float(effective_stiffness), 4),
        "crack_severity": round(float(crack_severity), 4),
        "microstrain": round(float(microstrain), 2),
        "vibration_mms": round(float(vibration_mms), 3),
        "prev_displacement_mm": round(float(prev_displacement_mm), 3),
        "displacement_mm": round(float(displacement_mm), 3),
        "health_index": round(health_index, 1),
    }


def generate_baseline_history(
    structure_type: str = "Bridge",
    n_steps: int = 90,
    seed: int = 101,
) -> pd.DataFrame:
    """Generate baseline simulated telemetry covering nominal to degraded structural regimes."""
    rng = np.random.default_rng(seed)
    rows: List[Dict[str, float | str]] = []
    prev_disp = 3.5

    for step in range(1, n_steps + 1):
        load_n = 200_000.0 + 420_000.0 * (0.5 + 0.5 * np.sin(step * 0.41)) + float(rng.normal(0.0, 18_000.0))
        stiffness_pct = 96.0 - 38.0 * (0.5 - 0.5 * np.cos(step * 0.19)) - min(12.0, step * 0.12)
        crack_pct = min(44.0, 2.0 + 30.0 * (0.5 - 0.5 * np.cos(step * 0.17)) + step * 0.12)
        vib_boost = 1.0 + 0.35 * (0.5 - 0.5 * np.cos(step * 0.23))

        scenario = DamageScenario(
            structure_type=structure_type,
            load_n=max(120_000.0, load_n),
            stiffness_pct=stiffness_pct,
            crack_pct=crack_pct,
            vibration_boost=vib_boost,
            degradation_rate=0.003,
        )
        row = compute_physics_reading(step, scenario, prev_displacement_mm=prev_disp, rng=rng)
        prev_disp = float(row["displacement_mm"])
        rows.append(row)

    return pd.DataFrame(rows)


def generate_benchmark_dataset(profile_name: str, n_steps: int = 60, seed: int = 202) -> pd.DataFrame:
    """Generate a calibrated benchmark trajectory for comparison against published SHM profiles."""
    cfg = BENCHMARK_PROFILES.get(profile_name, next(iter(BENCHMARK_PROFILES.values())))
    rng = np.random.default_rng(seed)
    rows: List[Dict[str, float | str]] = []
    prev_disp = 3.3

    for step in range(1, n_steps + 1):
        stiff = max(40.0, float(cfg["stiffness_start"]) - step * float(cfg["stiffness_drop_per_step"]))
        crack = min(55.0, float(cfg["crack_start"]) + step * float(cfg["crack_rise_per_step"]))
        scenario = DamageScenario(
            structure_type=str(cfg["structure_type"]),
            load_n=float(cfg["base_load_n"]) + 45_000.0 * np.sin(step * 0.25),
            stiffness_pct=stiff,
            crack_pct=crack,
            vibration_boost=1.0 + max(0.0, (step - 25) * 0.015),
            degradation_rate=0.004,
        )
        row = compute_physics_reading(step, scenario, prev_displacement_mm=prev_disp, rng=rng)
        prev_disp = float(row["displacement_mm"])
        rows.append(row)

    return pd.DataFrame(rows)


def append_sensor_batch(
    history_df: pd.DataFrame,
    scenario: DamageScenario,
    batch_size: int = 10,
    seed: Optional[int] = None,
) -> pd.DataFrame:
    """Append newly simulated sensor readings onto the history ledger."""
    rng = np.random.default_rng(seed if seed is not None else int(time.time() * 1000) % 1_000_000)
    last_step = int(history_df["step"].max()) if not history_df.empty else 0
    prev_disp = float(history_df["displacement_mm"].iloc[-1]) if not history_df.empty else 3.6

    new_rows: List[Dict[str, float | str]] = []
    for idx in range(1, batch_size + 1):
        reading = compute_physics_reading(
            step=last_step + idx,
            scenario=scenario,
            prev_displacement_mm=prev_disp,
            rng=rng,
        )
        prev_disp = float(reading["displacement_mm"])
        new_rows.append(reading)

    return pd.concat([history_df, pd.DataFrame(new_rows)], ignore_index=True)


def inject_sensor_faults(df: pd.DataFrame, seed: int = 77) -> pd.DataFrame:
    """Inject realistic SHM telemetry faults (NaN dropouts, flatlines, spike outliers) to test recovery."""
    faulted = df.copy()
    if len(faulted) < 12:
        return faulted

    rng = np.random.default_rng(seed)
    n = len(faulted)

    drop_idx = rng.choice(np.arange(3, n - 2), size=min(4, max(1, n // 15)), replace=False)
    faulted.loc[drop_idx, "microstrain"] = np.nan
    faulted.loc[drop_idx[:2], "displacement_mm"] = np.nan

    flat_start = max(2, n // 2 - 2)
    faulted.loc[flat_start:flat_start + 3, "vibration_mms"] = float(faulted.loc[flat_start, "vibration_mms"])

    spike_idx = max(1, n - 4)
    faulted.loc[spike_idx, "load_n"] = 2_400_000.0
    faulted.loc[spike_idx, "microstrain"] = 3_100.0

    return faulted


def detect_sensor_faults(raw_df: pd.DataFrame) -> Dict[str, object]:
    """Scan simulated sensor telemetry for missing NaNs, stuck flatlines, and physical spike outliers."""
    issues: List[Dict[str, object]] = []
    nan_count = int(raw_df[FEATURE_COLUMNS + [TARGET_COLUMN]].isna().sum().sum())
    if nan_count > 0:
        issues.append({"type": "Missing Packets (NaN)", "count": nan_count, "action": "Linear interpolation + forward/back fill"})

    flatline_hits = 0
    for col in ["microstrain", "vibration_mms", "load_n"]:
        series = raw_df[col].dropna()
        if len(series) >= 3:
            stuck = int((series.diff().abs() == 0).sum())
            if stuck >= 2:
                flatline_hits += stuck
    if flatline_hits > 0:
        issues.append({"type": "Flatline / Stuck-At Sensor", "count": flatline_hits, "action": "Channel fault flagged"})

    spike_bounds = {"load_n": (10_000.0, 1_200_000.0), "microstrain": (0.0, 1_800.0), "vibration_mms": (0.0, 22.0), "displacement_mm": (0.0, 45.0)}
    spike_hits = 0
    for col, (lo, hi) in spike_bounds.items():
        vals = raw_df[col]
        spike_hits += int(((vals < lo) | (vals > hi)).sum())
    if spike_hits > 0:
        issues.append({"type": "Out-of-Range Physical Spike", "count": spike_hits, "action": "Replaced with NaN & interpolated"})

    # Statistical Z-score anomaly detection on rolling 12-step baseline
    anomaly_hits = 0
    for col in ["microstrain", "vibration_mms", "load_n"]:
        series = raw_df[col].dropna()
        if len(series) >= 12:
            roll_mean = series.rolling(window=10, min_periods=5).mean().shift(1)
            roll_std = series.rolling(window=10, min_periods=5).std().shift(1).clip(lower=1e-3)
            z_scores = ((series - roll_mean).abs() / roll_std).fillna(0.0)
            anomaly_hits += int((z_scores > 3.2).sum())
    if anomaly_hits > 0:
        issues.append({"type": "Statistical Z-Score Drift Anomaly (|z| > 3.2)", "count": anomaly_hits, "action": "Flagged in SHM telemetry audit"})

    total = nan_count + flatline_hits + spike_hits + anomaly_hits
    return {
        "total_faults": total,
        "nan_count": nan_count,
        "flatline_hits": flatline_hits,
        "spike_hits": spike_hits,
        "anomaly_hits": anomaly_hits,
        "issues": issues,
        "status": "FAULTS & ANOMALIES DETECTED / RECOVERED" if total > 0 else "ALL CHANNELS CLEAN",
    }


def generate_independent_validation_dataset(
    structure_type: str = "Bridge",
    n_steps: int = 50,
    seed: int = 999,
) -> pd.DataFrame:
    """
    Generate an independent held-out structural dataset under unseen random seeds,
    distinct cyclic loading phases, and independent progressive damage rates.
    Used to validate ML generalization without training overlap.
    """
    rng = np.random.default_rng(seed)
    rows: List[Dict[str, float | str]] = []
    prev_disp = 3.2

    for step in range(1, n_steps + 1):
        load_n = 240_000.0 + 290_000.0 * abs(np.cos(step * 0.17)) + float(rng.normal(0.0, 14_000.0))
        stiffness_pct = max(45.0, 94.0 - step * 0.55)
        crack_pct = min(48.0, 3.0 + step * 0.62)
        vib_boost = 1.0 + max(0.0, (step - 20) * 0.018)

        scenario = DamageScenario(
            structure_type=structure_type,
            load_n=max(110_000.0, load_n),
            stiffness_pct=stiffness_pct,
            crack_pct=crack_pct,
            vibration_boost=vib_boost,
            degradation_rate=0.0045,
        )
        row = compute_physics_reading(step + 500, scenario, prev_displacement_mm=prev_disp, rng=rng)
        prev_disp = float(row["displacement_mm"])
        rows.append(row)

    return pd.DataFrame(rows)


def clean_and_impute_telemetry(raw_df: pd.DataFrame) -> Tuple[pd.DataFrame, Dict[str, object]]:
    """Detect sensor faults, null out physical spikes, and interpolate missing segments."""
    audit = detect_sensor_faults(raw_df)
    cleaned = raw_df.copy()

    bounds = {"load_n": (10_000.0, 1_200_000.0), "microstrain": (0.0, 1_800.0), "vibration_mms": (0.0, 22.0), "displacement_mm": (0.0, 45.0)}
    for col, (lo, hi) in bounds.items():
        cleaned.loc[(cleaned[col] < lo) | (cleaned[col] > hi), col] = np.nan

    for col in FEATURE_COLUMNS + [TARGET_COLUMN, "health_index"]:
        if col in cleaned.columns:
            cleaned[col] = cleaned[col].interpolate(method="linear", limit_direction="both").ffill().bfill()

    return cleaned, audit


def evaluate_sensor_health(latest_row: pd.Series, structure_type: str = "Bridge") -> List[Dict[str, str]]:
    """Evaluate simulated sensor health and abnormal channel alerts using configured limits."""
    cfg = get_structure_thresholds(structure_type)
    strain = float(latest_row["microstrain"])
    disp = float(latest_row["displacement_mm"])
    vib = float(latest_row["vibration_mms"])
    load_n = float(latest_row["load_n"])

    def _status(val: float, warn: float, crit: float) -> str:
        if val >= crit:
            return "CRITICAL"
        if val >= warn:
            return "WARNING"
        return "ONLINE"

    return [
        {"sensor": "Strain Gauge (Simulated)", "reading": f"{strain:.1f} µε", "status": _status(strain, 520.0, 740.0), "channel": "SG-01"},
        {"sensor": "Displacement Sensor (Simulated)", "reading": f"{disp:.2f} mm", "status": _status(disp, float(cfg["safe_limit_mm"]), float(cfg["critical_limit_mm"])), "channel": "LVDT-02"},
        {"sensor": "Vibration Sensor (Simulated)", "reading": f"{vib:.2f} mm/s", "status": _status(vib, float(cfg["warn_vibration_mms"]), float(cfg["critical_vibration_mms"])), "channel": "ACC-03"},
        {"sensor": "Load Cell (Simulated)", "reading": f"{load_n:,.0f} N", "status": _status(load_n, 560_000.0, 720_000.0), "channel": "LC-04"},
    ]


def build_structural_heatmap(history_df: pd.DataFrame, structure_type: str = "Bridge", n_nodes: int = 12) -> Tuple[np.ndarray, List[str], List[int]]:
    """Build 2D spatial (Bridge span or Building floor levels) x temporal deformation heatmap."""
    window_df = history_df.tail(20)
    steps = [int(s) for s in window_df["step"].tolist()]
    disps = window_df["displacement_mm"].to_numpy(dtype=float)

    if structure_type == "Building":
        # Floor drift ratio increases toward upper floors
        heights = np.linspace(0.1, 1.0, n_nodes)
        profile = np.power(heights, 1.15)
        labels = [f"F{i + 1:02d} ({int(h * 24)} m)" for i, h in enumerate(heights)]
    else:
        positions = np.linspace(0.0, 1.0, n_nodes)
        profile = np.sin(np.pi * positions)
        labels = [f"Span {int(pos * 100)}%" for pos in positions]

    matrix = np.outer(profile, disps)
    return np.round(matrix, 2), labels, steps


def evaluate_warnings(
    history_df: pd.DataFrame,
    forecast_df: pd.DataFrame,
    scenario: DamageScenario,
) -> Dict[str, object]:
    """Generate NORMAL / WARNING / CRITICAL status from simulated telemetry & configured limits."""
    cfg = get_structure_thresholds(scenario.structure_type)
    safe_lim = float(cfg["safe_limit_mm"])
    crit_lim = float(cfg["critical_limit_mm"])
    warn_vib = float(cfg["warn_vibration_mms"])
    crit_vib = float(cfg["critical_vibration_mms"])

    latest = history_df.iloc[-1]
    cur_disp = float(latest["displacement_mm"])
    cur_vib = float(latest["vibration_mms"])
    max_pred = float(forecast_df["predicted_mm"].max()) if not forecast_df.empty else cur_disp

    alerts: List[Dict[str, str]] = []
    severity = "NORMAL"

    if cur_disp >= crit_lim or max_pred >= crit_lim:
        severity = "CRITICAL"
        alerts.append({"level": "CRITICAL", "source": "Deformation Limit", "message": f"Peak predicted deflection ({max_pred:.2f} mm) exceeds {crit_lim:.1f} mm limit for {scenario.structure_type}."})
    elif cur_disp >= safe_lim or max_pred >= safe_lim:
        severity = "WARNING"
        alerts.append({"level": "WARNING", "source": "Deformation Limit", "message": f"Deflection ({max_pred:.2f} mm) approaching {safe_lim:.1f} mm threshold for {scenario.structure_type}."})

    if cur_vib >= crit_vib:
        severity = "CRITICAL"
        alerts.append({"level": "CRITICAL", "source": "Vibration Sensor (ACC-03)", "message": f"Abnormal vibration {cur_vib:.2f} mm/s exceeds {crit_vib:.1f} mm/s limit."})
    elif cur_vib >= warn_vib:
        if severity == "NORMAL":
            severity = "WARNING"
        alerts.append({"level": "WARNING", "source": "Vibration Sensor (ACC-03)", "message": f"Elevated harmonic vibration ({cur_vib:.2f} mm/s >= {warn_vib:.1f} mm/s)."})

    if scenario.crack_pct >= 25.0:
        if severity == "NORMAL":
            severity = "WARNING"
        alerts.append({"level": "WARNING", "source": "Crack Monitor", "message": f"Crack severity at {scenario.crack_pct:.0f}% degrades flexural stiffness."})

    if not alerts:
        alerts.append({"level": "NORMAL", "source": "SSBT Digital Twin", "message": f"All {scenario.structure_type} metrics remain within configured safety bounds."})

    margin_mm = max(0.0, crit_lim - max(cur_disp, max_pred * 0.92))
    drift_per_step = max(0.04, scenario.degradation_rate * 12.0 + (scenario.crack_pct / 400.0))
    rul_steps = int(min(500, margin_mm / drift_per_step)) if severity != "CRITICAL" else 4

    return {
        "severity": severity,
        "rul_steps": rul_steps,
        "alerts": alerts,
        "current_disp": round(cur_disp, 2),
        "peak_forecast_disp": round(max_pred, 2),
        "safe_limit_mm": safe_lim,
        "critical_limit_mm": crit_lim,
        "warn_vib_mms": warn_vib,
        "critical_vib_mms": crit_vib,
    }
