"""
Physics-informed Structural Health Monitoring (SHM) simulator and
self-learning deformation prediction engine for SSBT Digital Twin.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split

try:
    from xgboost import XGBRegressor
    HAS_XGBOOST = True
except Exception:
    XGBRegressor = None
    HAS_XGBOOST = False


FEATURE_COLUMNS = [
    "load_kn",
    "stiffness_ratio",
    "microstrain",
    "vibration_mms",
    "crack_severity",
    "prev_displacement_mm",
]
TARGET_COLUMN = "displacement_mm"

SAFE_DISPLACEMENT_LIMIT_MM = 12.0
CRITICAL_DISPLACEMENT_LIMIT_MM = 18.0
WARNING_VIBRATION_MMS = 4.5
CRITICAL_VIBRATION_MMS = 7.0


@dataclass
class DamageScenario:
    """Interactive structural damage and loading parameters."""

    load_kn: float = 420.0
    stiffness_pct: float = 92.0
    crack_pct: float = 8.0
    vibration_boost: float = 1.0
    degradation_rate: float = 0.004


def compute_physics_reading(
    step: int,
    scenario: DamageScenario,
    prev_displacement_mm: float = 3.8,
    rng: Optional[np.random.Generator] = None,
) -> Dict[str, float]:
    """Compute a single physics-consistent sensor snapshot for a bridge/frame span."""
    generator = rng or np.random.default_rng(seed=42 + step)

    time_decay = max(0.35, 1.0 - scenario.degradation_rate * max(0, step - 40) * 0.25)
    stiffness_ratio = max(0.25, (scenario.stiffness_pct / 100.0) * time_decay)
    crack_severity = min(1.0, max(0.0, scenario.crack_pct / 100.0))

    effective_stiffness = max(0.18, stiffness_ratio * (1.0 - 0.42 * crack_severity))

    # Euler-Bernoulli inspired nonlinear compliance + dynamic load excitation
    cyclic_load = scenario.load_kn * (1.0 + 0.06 * np.sin(step * 0.35)) + float(generator.normal(0.0, 9.5))
    cyclic_load = max(40.0, cyclic_load)

    elastic_deflection = (cyclic_load / 110.0) / effective_stiffness
    crack_amplification = 1.0 + 1.45 * (crack_severity ** 1.35)
    inertial_coupling = 0.14 * prev_displacement_mm

    noise_mm = float(generator.normal(0.0, 0.18))
    displacement_mm = max(0.4, elastic_deflection * crack_amplification + inertial_coupling + noise_mm)

    # Strain gauge response (microstrain)
    microstrain = (
        displacement_mm * 34.5
        + (cyclic_load * 0.28)
        + (crack_severity * 115.0)
        + float(generator.normal(0.0, 6.0))
    )

    # Tri-axial vibration velocity (mm/s) rises sharply with crack growth & stiffness loss
    base_vib = 1.15 + (cyclic_load / 520.0) * 1.1 + (1.0 - effective_stiffness) * 4.2 + crack_severity * 3.4
    vibration_mms = max(0.2, base_vib * scenario.vibration_boost + float(generator.normal(0.0, 0.22)))

    # Structural Health Index (0 = severe failure risk, 100 = pristine)
    disp_penalty = min(48.0, (displacement_mm / CRITICAL_DISPLACEMENT_LIMIT_MM) * 44.0)
    vib_penalty = min(28.0, (vibration_mms / CRITICAL_VIBRATION_MMS) * 24.0)
    crack_penalty = crack_severity * 24.0
    health_index = float(np.clip(100.0 - disp_penalty - vib_penalty - crack_penalty, 5.0, 100.0))

    return {
        "step": int(step),
        "load_kn": round(float(cyclic_load), 2),
        "stiffness_ratio": round(float(effective_stiffness), 4),
        "crack_severity": round(float(crack_severity), 4),
        "microstrain": round(float(microstrain), 2),
        "vibration_mms": round(float(vibration_mms), 3),
        "prev_displacement_mm": round(float(prev_displacement_mm), 3),
        "displacement_mm": round(float(displacement_mm), 3),
        "health_index": round(health_index, 1),
    }


def generate_baseline_history(n_steps: int = 80, seed: int = 101) -> pd.DataFrame:
    """Generate diverse initial structural telemetry covering healthy to stressed states."""
    rng = np.random.default_rng(seed)
    rows: List[Dict[str, float]] = []
    prev_disp = 3.6

    for step in range(1, n_steps + 1):
        # Sweep operating regimes so initial ML model learns varied load & stiffness states
        load = 280.0 + 210.0 * (0.5 + 0.5 * np.sin(step * 0.22)) + float(rng.normal(0.0, 18.0))
        stiffness_pct = 96.0 - min(32.0, step * 0.28)
        crack_pct = min(38.0, max(2.0, (step - 15) * 0.42))
        vib_boost = 1.0 if step < 48 else 1.25

        scenario = DamageScenario(
            load_kn=max(120.0, load),
            stiffness_pct=stiffness_pct,
            crack_pct=crack_pct,
            vibration_boost=vib_boost,
            degradation_rate=0.003,
        )
        reading = compute_physics_reading(step, scenario, prev_displacement_mm=prev_disp, rng=rng)
        prev_disp = reading["displacement_mm"]
        rows.append(reading)

    return pd.DataFrame(rows)


def append_sensor_batch(
    history_df: pd.DataFrame,
    scenario: DamageScenario,
    batch_size: int = 10,
    seed: Optional[int] = None,
) -> pd.DataFrame:
    """Append newly arrived simulated sensor packets onto the active history dataset."""
    rng = np.random.default_rng(seed if seed is not None else int(time.time() * 1000) % 1_000_000)
    last_step = int(history_df["step"].max()) if not history_df.empty else 0
    prev_disp = float(history_df["displacement_mm"].iloc[-1]) if not history_df.empty else 3.6

    new_rows: List[Dict[str, float]] = []
    for idx in range(1, batch_size + 1):
        reading = compute_physics_reading(
            step=last_step + idx,
            scenario=scenario,
            prev_displacement_mm=prev_disp,
            rng=rng,
        )
        prev_disp = reading["displacement_mm"]
        new_rows.append(reading)

    return pd.concat([history_df, pd.DataFrame(new_rows)], ignore_index=True)


def evaluate_sensor_health(latest_row: pd.Series) -> List[Dict[str, str]]:
    """Evaluate operational health status for each simulated physical sensor."""
    strain = float(latest_row["microstrain"])
    disp = float(latest_row["displacement_mm"])
    vib = float(latest_row["vibration_mms"])
    load = float(latest_row["load_kn"])

    def _status(val: float, warn: float, crit: float) -> str:
        if val >= crit:
            return "CRITICAL"
        if val >= warn:
            return "WARNING"
        return "ONLINE / NOMINAL"

    return [
        {
            "sensor": "FBG Strain Gauge Array",
            "reading": f"{strain:.1f} µε",
            "status": _status(strain, 520.0, 740.0),
            "channel": "SG-MIDSPAN-01",
        },
        {
            "sensor": "Laser LVDT Displacement",
            "reading": f"{disp:.2f} mm",
            "status": _status(disp, SAFE_DISPLACEMENT_LIMIT_MM, CRITICAL_DISPLACEMENT_LIMIT_MM),
            "channel": "LVDT-Z-02",
        },
        {
            "sensor": "MEMS Tri-Axial Accelerometer",
            "reading": f"{vib:.2f} mm/s",
            "status": _status(vib, WARNING_VIBRATION_MMS, CRITICAL_VIBRATION_MMS),
            "channel": "ACC-PIER-03",
        },
        {
            "sensor": "Bridge Deck Load Cell",
            "reading": f"{load:.1f} kN",
            "status": _status(load, 560.0, 720.0),
            "channel": "LC-DECK-04",
        },
    ]


def train_self_learning_model(
    history_df: pd.DataFrame,
    model_choice: str = "Random Forest",
) -> Dict[str, object]:
    """Train or retrain Random Forest / XGBoost regressor on latest telemetry history."""
    t0 = time.perf_counter()
    clean_df = history_df.dropna(subset=FEATURE_COLUMNS + [TARGET_COLUMN]).copy()

    X = clean_df[FEATURE_COLUMNS]
    y = clean_df[TARGET_COLUMN]

    if len(clean_df) >= 20:
        X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.22, random_state=42)
    else:
        X_train, X_test, y_train, y_test = X, X, y, y

    effective_model_name = model_choice
    if model_choice == "XGBoost":
        if HAS_XGBOOST and XGBRegressor is not None:
            model = XGBRegressor(
                n_estimators=180,
                max_depth=5,
                learning_rate=0.07,
                subsample=0.9,
                random_state=42,
            )
        else:
            model = GradientBoostingRegressor(n_estimators=180, max_depth=4, learning_rate=0.07, random_state=42)
            effective_model_name = "Gradient Boosting (XGBoost Fallback)"
    else:
        model = RandomForestRegressor(n_estimators=180, max_depth=10, random_state=42, n_jobs=-1)

    model.fit(X_train, y_train)
    test_preds = model.predict(X_test)
    full_preds = model.predict(X)

    mae = float(mean_absolute_error(y_test, test_preds))
    rmse = float(np.sqrt(mean_squared_error(y_test, test_preds)))
    r2 = float(r2_score(y_test, test_preds)) if len(y_test) > 1 else 1.0
    train_ms = (time.perf_counter() - t0) * 1000.0

    importances = {}
    if hasattr(model, "feature_importances_"):
        for col, score in zip(FEATURE_COLUMNS, model.feature_importances_):
            importances[col] = round(float(score), 4)

    eval_df = clean_df[["step", TARGET_COLUMN]].copy()
    eval_df["predicted_mm"] = np.round(full_preds, 3)
    eval_df["residual_mm"] = np.round(eval_df[TARGET_COLUMN] - eval_df["predicted_mm"], 3)

    return {
        "model": model,
        "model_label": effective_model_name,
        "mae": round(mae, 4),
        "rmse": round(rmse, 4),
        "r2": round(r2, 4),
        "train_ms": round(train_ms, 1),
        "sample_count": int(len(clean_df)),
        "importances": importances,
        "eval_df": eval_df,
    }


def forecast_future_deformation(
    model: object,
    history_df: pd.DataFrame,
    scenario: DamageScenario,
    horizon: int = 15,
) -> pd.DataFrame:
    """Autoregressively forecast future deformation across the next 5, 10, and 15 steps."""
    latest = history_df.iloc[-1]
    last_step = int(latest["step"])
    prev_disp = float(latest["displacement_mm"])

    rows: List[Dict[str, float]] = []
    for k in range(1, horizon + 1):
        step = last_step + k
        decay = max(0.32, 1.0 - scenario.degradation_rate * (k * 1.4))
        eff_stiff = max(0.18, (scenario.stiffness_pct / 100.0) * decay * (1.0 - 0.42 * (scenario.crack_pct / 100.0)))
        projected_load = scenario.load_kn * (1.0 + 0.05 * np.sin(step * 0.35))
        est_strain = prev_disp * 34.5 + projected_load * 0.28 + (scenario.crack_pct / 100.0) * 115.0
        est_vib = (1.15 + (projected_load / 520.0) * 1.1 + (1.0 - eff_stiff) * 4.2) * scenario.vibration_boost

        feat = pd.DataFrame(
            [
                {
                    "load_kn": projected_load,
                    "stiffness_ratio": eff_stiff,
                    "microstrain": est_strain,
                    "vibration_mms": est_vib,
                    "crack_severity": scenario.crack_pct / 100.0,
                    "prev_displacement_mm": prev_disp,
                }
            ]
        )
        pred_disp = float(model.predict(feat)[0])
        # Account for progressive degradation drift on longer horizons
        pred_disp = max(0.3, pred_disp * (1.0 + scenario.degradation_rate * k * 0.65))
        band = 0.25 + 0.055 * k

        rows.append(
            {
                "step": step,
                "horizon_offset": k,
                "predicted_mm": round(pred_disp, 3),
                "upper_bound_mm": round(pred_disp + band, 3),
                "lower_bound_mm": round(max(0.2, pred_disp - band), 3),
            }
        )
        prev_disp = pred_disp

    return pd.DataFrame(rows)


def build_structural_heatmap(history_df: pd.DataFrame, n_nodes: int = 12) -> Tuple[np.ndarray, List[str], List[int]]:
    """Build 2D spatial (span nodes P0..P11) x temporal strain/deformation heatmap matrix."""
    window_df = history_df.tail(20)
    steps = [int(s) for s in window_df["step"].tolist()]
    disps = window_df["displacement_mm"].to_numpy(dtype=float)

    # Half-sine mode shape peaks at midspan (nodes 5 & 6)
    node_positions = np.linspace(0.0, 1.0, n_nodes)
    mode_shape = np.sin(np.pi * node_positions)
    matrix = np.outer(mode_shape, disps)
    node_labels = [f"N{i:02d} ({int(pos * 100)}%)" for i, pos in enumerate(node_positions)]
    return np.round(matrix, 2), node_labels, steps


def evaluate_warnings(
    history_df: pd.DataFrame,
    forecast_df: pd.DataFrame,
    scenario: DamageScenario,
) -> Dict[str, object]:
    """Generate predictive maintenance severity, RUL steps, and recent alert logs."""
    latest = history_df.iloc[-1]
    cur_disp = float(latest["displacement_mm"])
    cur_vib = float(latest["vibration_mms"])
    max_pred = float(forecast_df["predicted_mm"].max()) if not forecast_df.empty else cur_disp

    alerts: List[Dict[str, str]] = []
    severity = "NOMINAL"

    if cur_disp >= CRITICAL_DISPLACEMENT_LIMIT_MM or max_pred >= CRITICAL_DISPLACEMENT_LIMIT_MM:
        severity = "CRITICAL"
        alerts.append(
            {
                "level": "CRITICAL",
                "source": "LVDT-Z-02 / AI Forecaster",
                "message": f"Predicted peak deflection {max_pred:.2f} mm exceeds critical threshold ({CRITICAL_DISPLACEMENT_LIMIT_MM:.1f} mm).",
            }
        )
    elif cur_disp >= SAFE_DISPLACEMENT_LIMIT_MM or max_pred >= SAFE_DISPLACEMENT_LIMIT_MM:
        severity = "WARNING"
        alerts.append(
            {
                "level": "WARNING",
                "source": "Deformation Monitor",
                "message": f"Span deflection approaching warning limit ({max_pred:.2f} mm vs {SAFE_DISPLACEMENT_LIMIT_MM:.1f} mm limit).",
            }
        )

    if cur_vib >= CRITICAL_VIBRATION_MMS:
        severity = "CRITICAL"
        alerts.append(
            {
                "level": "CRITICAL",
                "source": "ACC-PIER-03",
                "message": f"Vibration anomaly detected ({cur_vib:.2f} mm/s >= {CRITICAL_VIBRATION_MMS:.1f} mm/s).",
            }
        )
    elif cur_vib >= WARNING_VIBRATION_MMS:
        if severity == "NOMINAL":
            severity = "WARNING"
        alerts.append(
            {
                "level": "WARNING",
                "source": "ACC-PIER-03",
                "message": f"Elevated harmonic vibration ({cur_vib:.2f} mm/s).",
            }
        )

    if scenario.crack_pct >= 25.0:
        if severity == "NOMINAL":
            severity = "WARNING"
        alerts.append(
            {
                "level": "WARNING",
                "source": "Crack Propagation Model",
                "message": f"Simulated crack severity at {scenario.crack_pct:.0f}% reducing flexural rigidity.",
            }
        )

    if not alerts:
        alerts.append(
            {
                "level": "OK",
                "source": "SSBT Digital Twin",
                "message": "All structural sensors and predicted deflections remain inside elastic safety limits.",
            }
        )

    # Estimate RUL (simulation steps before critical threshold)
    margin_mm = max(0.0, CRITICAL_DISPLACEMENT_LIMIT_MM - max(cur_disp, max_pred * 0.92))
    drift_per_step = max(0.04, scenario.degradation_rate * 12.0 + (scenario.crack_pct / 400.0))
    rul_steps = int(min(500, margin_mm / drift_per_step)) if severity != "CRITICAL" else 4

    return {
        "severity": severity,
        "rul_steps": rul_steps,
        "alerts": alerts,
        "current_disp": round(cur_disp, 2),
        "peak_forecast_disp": round(max_pred, 2),
    }
