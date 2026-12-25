"""10-channel sensor health & structural anomaly diagnostics (Simulated Prototype)."""

from __future__ import annotations

import math
from dataclasses import asdict, dataclass
from typing import Any, Dict, List, Literal, Sequence

import numpy as np

from .health import DISCLAIMER

ScenarioType = Literal[
    "normal",
    "missing_readings",
    "sudden_spike",
    "gradual_drift",
    "stuck_at_zero",
    "out_of_range",
    "left_localized_defect",
    "right_localized_defect",
    "insufficient_data",
]


@dataclass(frozen=True)
class SensorChannelSpec:
    channel_id: str
    family: Literal["displacement", "strain", "inclination"]
    side: Literal["left", "right"]
    unit: str
    baseline: float
    noise_std: float
    min_valid: float
    max_valid: float


SENSOR_CHANNELS: tuple[SensorChannelSpec, ...] = (
    SensorChannelSpec("D-L1", "displacement", "left", "mm", 1.2000, 0.020, 0.0, 25.0),
    SensorChannelSpec("D-L2", "displacement", "left", "mm", 2.3287, 0.025, 0.0, 25.0),
    SensorChannelSpec("D-L3", "displacement", "left", "mm", 1.8000, 0.022, 0.0, 25.0),
    SensorChannelSpec("D-R1", "displacement", "right", "mm", 1.2000, 0.020, 0.0, 25.0),
    SensorChannelSpec("D-R2", "displacement", "right", "mm", 2.3287, 0.025, 0.0, 25.0),
    SensorChannelSpec("D-R3", "displacement", "right", "mm", 1.8000, 0.022, 0.0, 25.0),
    SensorChannelSpec("SG-L", "strain", "left", "ue", 185.0, 2.5, 0.0, 1200.0),
    SensorChannelSpec("SG-R", "strain", "right", "ue", 185.0, 2.5, 0.0, 1200.0),
    SensorChannelSpec("I-L", "inclination", "left", "deg", 0.080, 0.004, -5.0, 5.0),
    SensorChannelSpec("I-R", "inclination", "right", "deg", 0.080, 0.004, -5.0, 5.0),
)

CHANNEL_MAP: Dict[str, SensorChannelSpec] = {c.channel_id: c for c in SENSOR_CHANNELS}


@dataclass
class DiagnosticThresholds:
    """Editable diagnostic thresholds controlling fault vs. anomaly classification."""

    deviation_pct_threshold: float = 8.0
    spike_z_threshold: float = 3.5
    drift_slope_threshold_pct_per_step: float = 0.12
    stuck_zero_eps: float = 1e-4
    stuck_zero_min_samples: int = 4
    min_valid_fraction: float = 0.60
    min_correlated_channels: int = 2
    min_correlated_families: int = 2
    missing_flag_fraction: float = 0.20

    def to_dict(self) -> Dict[str, float | int]:
        return asdict(self)


def generate_10ch_dataset(
    scenario: ScenarioType = "normal",
    n_steps: int = 60,
    seed: int = 42,
    fault_channel: str = "D-L2",
    defect_magnitude_pct: float = 18.0,
) -> Dict[str, np.ndarray]:
    """Generate deterministic 10-channel synthetic sensor time series for a test scenario."""
    if fault_channel not in CHANNEL_MAP:
        raise ValueError(f"Unknown channel_id '{fault_channel}'. Expected one of {list(CHANNEL_MAP)}.")

    rng = np.random.default_rng(seed)
    t = np.arange(n_steps, dtype=np.float64)
    load_cycle = 1.0 + 0.015 * np.sin(2.0 * math.pi * t / 30.0)

    data: Dict[str, np.ndarray] = {}
    for ch in SENSOR_CHANNELS:
        series = ch.baseline * load_cycle + rng.normal(0.0, ch.noise_std, size=n_steps)
        data[ch.channel_id] = series

    tail_start = max(int(n_steps * 0.65), 1)
    factor = 1.0 + (defect_magnitude_pct / 100.0)

    if scenario == "normal":
        return data

    if scenario == "missing_readings":
        arr = data[fault_channel]
        arr[tail_start:] = np.nan
    elif scenario == "sudden_spike":
        ch = CHANNEL_MAP[fault_channel]
        spike_idx = min(n_steps - 5, tail_start + 3)
        data[fault_channel][spike_idx] = ch.baseline * 2.2
    elif scenario == "gradual_drift":
        ch = CHANNEL_MAP[fault_channel]
        ramp = np.linspace(0.0, 0.28 * ch.baseline, n_steps)
        data[fault_channel] = data[fault_channel] + ramp
    elif scenario == "stuck_at_zero":
        data[fault_channel][tail_start:] = 0.0
    elif scenario == "out_of_range":
        ch = CHANNEL_MAP[fault_channel]
        data[fault_channel][-6:] = ch.max_valid * 1.35
    elif scenario == "left_localized_defect":
        for cid in ("D-L1", "D-L2", "D-L3", "SG-L", "I-L"):
            data[cid][tail_start:] *= factor
    elif scenario == "right_localized_defect":
        for cid in ("D-R1", "D-R2", "D-R3", "SG-R", "I-R"):
            data[cid][tail_start:] *= factor
    elif scenario == "insufficient_data":
        for cid in CHANNEL_MAP:
            data[cid][:] = np.nan
        # Keep only 2 sparse samples on 1 channel
        data["D-L1"][:2] = CHANNEL_MAP["D-L1"].baseline
    else:
        raise ValueError(f"Unsupported scenario: {scenario}")

    return data


def _max_consecutive_zero_run(values: np.ndarray, eps: float) -> int:
    best = 0
    cur = 0
    for v in values:
        if math.isfinite(v) and abs(v) <= eps:
            cur += 1
            if cur > best:
                best = cur
        else:
            cur = 0
    return best


def diagnose_channel(
    spec: SensorChannelSpec,
    series: np.ndarray,
    thresholds: DiagnosticThresholds,
) -> Dict[str, Any]:
    """Inspect a single sensor channel and return fault classification + explanation."""
    n_total = len(series)
    finite_mask = np.isfinite(series)
    valid_vals = series[finite_mask]
    n_valid = int(np.sum(finite_mask))
    missing_frac = 1.0 - (n_valid / max(n_total, 1))

    if n_valid == 0:
        return {
            "channel_id": spec.channel_id,
            "family": spec.family,
            "side": spec.side,
            "status": "missing_readings",
            "abnormal": True,
            "is_sensor_fault": True,
            "missing_fraction": round(missing_frac, 3),
            "tail_deviation_pct": 0.0,
            "max_z_score": 0.0,
            "drift_slope_pct_per_step": 0.0,
            "explanation": f"{spec.channel_id} has 0 valid samples (100% missing).",
        }

    # Check physical range bounds
    out_of_range = np.any((valid_vals < spec.min_valid) | (valid_vals > spec.max_valid))
    if out_of_range:
        return {
            "channel_id": spec.channel_id,
            "family": spec.family,
            "side": spec.side,
            "status": "out_of_range",
            "abnormal": True,
            "is_sensor_fault": True,
            "missing_fraction": round(missing_frac, 3),
            "tail_deviation_pct": round(float((np.max(np.abs(valid_vals)) / max(spec.baseline, 1e-6) - 1.0) * 100.0), 2),
            "max_z_score": 0.0,
            "drift_slope_pct_per_step": 0.0,
            "explanation": (
                f"{spec.channel_id} exceeded physical range [{spec.min_valid}, {spec.max_valid}] {spec.unit}."
            ),
        }

    # Check stuck-at-zero
    zero_run = _max_consecutive_zero_run(series, thresholds.stuck_zero_eps)
    if zero_run >= thresholds.stuck_zero_min_samples and abs(spec.baseline) > thresholds.stuck_zero_eps * 10:
        return {
            "channel_id": spec.channel_id,
            "family": spec.family,
            "side": spec.side,
            "status": "stuck_at_zero",
            "abnormal": True,
            "is_sensor_fault": True,
            "missing_fraction": round(missing_frac, 3),
            "tail_deviation_pct": -100.0,
            "max_z_score": 0.0,
            "drift_slope_pct_per_step": 0.0,
            "explanation": (
                f"{spec.channel_id} reported near-zero readings for {zero_run} consecutive samples."
            ),
        }

    # Check excessive missing readings
    if missing_frac >= thresholds.missing_flag_fraction:
        return {
            "channel_id": spec.channel_id,
            "family": spec.family,
            "side": spec.side,
            "status": "missing_readings",
            "abnormal": True,
            "is_sensor_fault": True,
            "missing_fraction": round(missing_frac, 3),
            "tail_deviation_pct": 0.0,
            "max_z_score": 0.0,
            "drift_slope_pct_per_step": 0.0,
            "explanation": f"{spec.channel_id} is missing {missing_frac * 100:.1f}% of readings.",
        }

    # Statistical checks relative to baseline & noise std
    z_scores = np.abs(valid_vals - spec.baseline) / max(spec.noise_std, 1e-6)
    max_z = float(np.max(z_scores))
    tail_window = valid_vals[-min(len(valid_vals), max(5, n_valid // 4)) :]
    tail_mean = float(np.mean(tail_window))
    tail_dev_pct = ((tail_mean - spec.baseline) / max(abs(spec.baseline), 1e-6)) * 100.0

    # Linear drift slope over valid indices (% of baseline per step)
    valid_idx = np.where(finite_mask)[0].astype(np.float64)
    if len(valid_idx) >= 6:
        slope = float(np.polyfit(valid_idx, valid_vals, 1)[0])
        slope_pct = (slope / max(abs(spec.baseline), 1e-6)) * 100.0
    else:
        slope_pct = 0.0

    # Isolated spike: very large z-score on only a few samples (<= 3) without sustained shift across the tail
    extreme_count = int(np.sum(z_scores >= thresholds.spike_z_threshold * 3.0))
    if (
        1 <= extreme_count <= 3
        and abs(tail_dev_pct) < thresholds.deviation_pct_threshold
    ):
        return {
            "channel_id": spec.channel_id,
            "family": spec.family,
            "side": spec.side,
            "status": "sudden_spike",
            "abnormal": True,
            "is_sensor_fault": True,
            "missing_fraction": round(missing_frac, 3),
            "tail_deviation_pct": round(tail_dev_pct, 2),
            "max_z_score": round(max_z, 2),
            "drift_slope_pct_per_step": round(slope_pct, 4),
            "explanation": f"{spec.channel_id} recorded an isolated spike (z={max_z:.1f}) with normal tail mean.",
        }

    # Gradual drift: sustained slope without abrupt step
    if abs(slope_pct) >= thresholds.drift_slope_threshold_pct_per_step and abs(tail_dev_pct) >= thresholds.deviation_pct_threshold:
        return {
            "channel_id": spec.channel_id,
            "family": spec.family,
            "side": spec.side,
            "status": "gradual_drift",
            "abnormal": True,
            "is_sensor_fault": False,
            "missing_fraction": round(missing_frac, 3),
            "tail_deviation_pct": round(tail_dev_pct, 2),
            "max_z_score": round(max_z, 2),
            "drift_slope_pct_per_step": round(slope_pct, 4),
            "explanation": (
                f"{spec.channel_id} shows gradual upward/downward drift ({slope_pct:.3f}%/step, tail dev {tail_dev_pct:.1f}%)."
            ),
        }

    # Sustained shift (potential structural response or bias)
    if abs(tail_dev_pct) >= thresholds.deviation_pct_threshold:
        return {
            "channel_id": spec.channel_id,
            "family": spec.family,
            "side": spec.side,
            "status": "sustained_shift",
            "abnormal": True,
            "is_sensor_fault": False,
            "missing_fraction": round(missing_frac, 3),
            "tail_deviation_pct": round(tail_dev_pct, 2),
            "max_z_score": round(max_z, 2),
            "drift_slope_pct_per_step": round(slope_pct, 4),
            "explanation": f"{spec.channel_id} shows sustained deviation ({tail_dev_pct:.1f}% vs. baseline).",
        }

    return {
        "channel_id": spec.channel_id,
        "family": spec.family,
        "side": spec.side,
        "status": "normal",
        "abnormal": False,
        "is_sensor_fault": False,
        "missing_fraction": round(missing_frac, 3),
        "tail_deviation_pct": round(tail_dev_pct, 2),
        "max_z_score": round(max_z, 2),
        "drift_slope_pct_per_step": round(slope_pct, 4),
        "explanation": f"{spec.channel_id} operating normally (tail dev {tail_dev_pct:.2f}%).",
    }


def diagnose_10ch_health(
    dataset: Dict[str, np.ndarray],
    thresholds: DiagnosticThresholds | None = None,
) -> Dict[str, Any]:
    """
    Cross-channel diagnostic decision engine separating isolated sensor faults
    from correlated structural anomalies across displacement, strain, and inclination.
    """
    cfg = thresholds or DiagnosticThresholds()
    channel_reports: List[Dict[str, Any]] = []
    sufficient_channels = 0

    for spec in SENSOR_CHANNELS:
        series = dataset.get(spec.channel_id)
        if series is None:
            series = np.array([], dtype=np.float64)
        rep = diagnose_channel(spec, np.asarray(series, dtype=np.float64), cfg)
        channel_reports.append(rep)
        if rep["missing_fraction"] <= (1.0 - cfg.min_valid_fraction) and len(series) >= 5:
            sufficient_channels += 1

    # Insufficient evidence check first (never guess structural damage without data)
    if sufficient_channels < 4:
        return {
            "diagnosis": "insufficient_data",
            "affected_side": None,
            "apply_to_3d_twin": False,
            "abnormal_channels": [r["channel_id"] for r in channel_reports if r["abnormal"]],
            "thresholds": cfg.to_dict(),
            "explanation": (
                f"Insufficient valid telemetry ({sufficient_channels}/10 channels meet minimum {cfg.min_valid_fraction * 100:.0f}% coverage). "
                "Diagnosis withheld; 3D digital twin will not be deformed."
            ),
            "channel_reports": channel_reports,
            "disclaimer": DISCLAIMER,
        }

    abnormal = [r for r in channel_reports if r["abnormal"]]
    if not abnormal:
        return {
            "diagnosis": "normal",
            "affected_side": None,
            "apply_to_3d_twin": False,
            "abnormal_channels": [],
            "thresholds": cfg.to_dict(),
            "explanation": "All 10 channels (D-L1..3, D-R1..3, SG-L/R, I-L/R) operate within nominal baseline thresholds.",
            "channel_reports": channel_reports,
            "disclaimer": DISCLAIMER,
        }

    # Check side-specific correlated structural response across multiple families
    non_fault_abnormal = [r for r in abnormal if not r["is_sensor_fault"]]
    for side in ("left", "right"):
        side_ab = [r for r in non_fault_abnormal if r["side"] == side]
        families = {r["family"] for r in side_ab}
        if len(side_ab) >= cfg.min_correlated_channels and len(families) >= cfg.min_correlated_families:
            return {
                "diagnosis": "possible_structural_anomaly",
                "affected_side": side,
                "apply_to_3d_twin": True,
                "abnormal_channels": [r["channel_id"] for r in side_ab],
                "correlated_families": sorted(families),
                "thresholds": cfg.to_dict(),
                "explanation": (
                    f"Correlated abnormal readings on {side} side across {sorted(families)} "
                    f"({[r['channel_id'] for r in side_ab]}). Possible localized structural anomaly — review and inspect."
                ),
                "channel_reports": channel_reports,
                "disclaimer": DISCLAIMER,
            }

    # Otherwise: isolated abnormal reading(s) -> suspected sensor fault (DO NOT deform 3D twin!)
    fault_ids = [r["channel_id"] for r in abnormal]
    reasons = [r["status"] for r in abnormal]
    return {
        "diagnosis": "suspected_sensor_fault",
        "affected_side": None,
        "apply_to_3d_twin": False,
        "abnormal_channels": fault_ids,
        "fault_types": reasons,
        "thresholds": cfg.to_dict(),
        "explanation": (
            f"Isolated abnormal channel(s) {fault_ids} ({reasons}) with independent nearby channels and "
            "cross-family sensors remaining normal. Suspected sensor fault — 3D digital twin deformation suppressed."
        ),
        "channel_reports": channel_reports,
        "disclaimer": DISCLAIMER,
    }


def run_diagnostic_benchmark(seed: int = 42) -> List[Dict[str, Any]]:
    """Run all 9 required scenarios deterministically for validation reporting."""
    scenarios: Sequence[tuple[ScenarioType, str, str]] = (
        ("normal", "D-L2", "normal"),
        ("missing_readings", "D-L2", "suspected_sensor_fault"),
        ("sudden_spike", "D-L2", "suspected_sensor_fault"),
        ("gradual_drift", "D-R2", "suspected_sensor_fault"),
        ("stuck_at_zero", "SG-L", "suspected_sensor_fault"),
        ("out_of_range", "I-R", "suspected_sensor_fault"),
        ("left_localized_defect", "D-L2", "possible_structural_anomaly"),
        ("right_localized_defect", "D-R2", "possible_structural_anomaly"),
        ("insufficient_data", "D-L1", "insufficient_data"),
    )
    rows: List[Dict[str, Any]] = []
    for scenario, ch, expected in scenarios:
        ds = generate_10ch_dataset(scenario=scenario, seed=seed, fault_channel=ch)
        res = diagnose_10ch_health(ds)
        rows.append(
            {
                "scenario": scenario,
                "fault_or_focus_channel": ch,
                "expected_diagnosis": expected,
                "actual_diagnosis": res["diagnosis"],
                "passed": res["diagnosis"] == expected,
                "affected_side": res["affected_side"],
                "apply_to_3d_twin": res["apply_to_3d_twin"],
                "abnormal_channels": res["abnormal_channels"],
                "explanation": res["explanation"],
            }
        )
    return rows
