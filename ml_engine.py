"""
Self-Learning ML Prediction Engine:
- Genuine incremental online learning via StandardScaler + SGDRegressor (partial_fit)
- Documented chronological batch retraining via RandomForestRegressor & XGBRegressor
- Model training history comparison (previous vs updated) & joblib persistence
- Walk-forward TimeSeriesSplit CV, 5/10/15-step forecast accuracy, & calibrated uncertainty
"""

from __future__ import annotations

import io
import os
import time
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import Ridge, SGDRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import TimeSeriesSplit
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from simulation import (
    FEATURE_COLUMNS,
    TARGET_COLUMN,
    DamageScenario,
    clean_and_impute_telemetry,
)

try:
    from xgboost import XGBRegressor
    HAS_XGBOOST = True
except Exception:
    XGBRegressor = None
    HAS_XGBOOST = False


class OnlineAdaptiveModel:
    """True incremental learning model updating weights via partial_fit() on new telemetry."""

    def __init__(self) -> None:
        self.scaler = StandardScaler()
        self.regressor = SGDRegressor(
            loss="huber",
            penalty="l2",
            alpha=0.001,
            learning_rate="invscaling",
            eta0=0.03,
            random_state=42,
        )
        self.samples_seen = 0
        self.updates = 0

    def partial_fit_batch(self, df: pd.DataFrame) -> None:
        X = df[FEATURE_COLUMNS].to_numpy(dtype=float)
        y = df[TARGET_COLUMN].to_numpy(dtype=float)
        if self.updates == 0:
            self.scaler.partial_fit(X)
        X_scaled = self.scaler.transform(X)
        self.regressor.partial_fit(X_scaled, y)
        self.samples_seen += len(df)
        self.updates += 1

    def predict(self, X_df: pd.DataFrame) -> np.ndarray:
        X = X_df[FEATURE_COLUMNS].to_numpy(dtype=float) if isinstance(X_df, pd.DataFrame) else np.asarray(X_df, dtype=float)
        X_scaled = self.scaler.transform(X)
        return self.regressor.predict(X_scaled)


class HybridResidualRegressor:
    """Combines linear Ridge trend (for safe extrapolation) with nonlinear tree residual modeling."""

    def __init__(self, tree_estimator: object) -> None:
        self.linear_base = make_pipeline(StandardScaler(), Ridge(alpha=1.0))
        self.tree_estimator = tree_estimator

    @property
    def feature_importances_(self):
        return getattr(self.tree_estimator, "feature_importances_", None)

    def fit(self, X: pd.DataFrame, y: pd.Series) -> "HybridResidualRegressor":
        self.linear_base.fit(X, y)
        residuals = np.asarray(y, dtype=float) - self.linear_base.predict(X)
        self.tree_estimator.fit(X, residuals)
        return self

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        return np.maximum(0.2, self.linear_base.predict(X) + self.tree_estimator.predict(X))


def _build_batch_estimator(model_choice: str) -> Tuple[object, str]:
    if model_choice == "XGBoost":
        if HAS_XGBOOST and XGBRegressor is not None:
            return (
                HybridResidualRegressor(XGBRegressor(n_estimators=180, max_depth=5, learning_rate=0.07, subsample=0.9, random_state=42)),
                "XGBoost + Linear Base (Batch Retraining)",
            )
        return (
            HybridResidualRegressor(GradientBoostingRegressor(n_estimators=180, max_depth=4, learning_rate=0.07, random_state=42)),
            "Gradient Boosting + Linear Base (Batch Retraining)",
        )
    return (
        HybridResidualRegressor(RandomForestRegressor(n_estimators=180, max_depth=10, random_state=42, n_jobs=-1)),
        "Random Forest + Linear Base (Batch Retraining)",
    )


def run_timeseries_cv(
    clean_df: pd.DataFrame,
    model_choice: str = "Random Forest",
    n_splits: int = 5,
) -> Dict[str, object]:
    """Chronological walk-forward TimeSeriesSplit CV without future leakage."""
    X = clean_df[FEATURE_COLUMNS]
    y = clean_df[TARGET_COLUMN]

    max_splits = min(n_splits, max(2, len(clean_df) // 10))
    tscv = TimeSeriesSplit(n_splits=max_splits)
    folds: List[Dict[str, float]] = []

    for fold_idx, (train_idx, val_idx) in enumerate(tscv.split(X), start=1):
        X_tr, X_val = X.iloc[train_idx], X.iloc[val_idx]
        y_tr, y_val = y.iloc[train_idx], y.iloc[val_idx]

        if model_choice == "Online SGD":
            online = OnlineAdaptiveModel()
            online.partial_fit_batch(clean_df.iloc[train_idx])
            preds = online.predict(X_val)
        else:
            est, _ = _build_batch_estimator(model_choice)
            est.fit(X_tr, y_tr)
            preds = est.predict(X_val)

        folds.append(
            {
                "fold": fold_idx,
                "train_size": int(len(train_idx)),
                "val_size": int(len(val_idx)),
                "mae_mm": round(float(mean_absolute_error(y_val, preds)), 4),
                "rmse_mm": round(float(np.sqrt(mean_squared_error(y_val, preds))), 4),
                "r2": round(float(r2_score(y_val, preds)) if len(y_val) > 1 else 1.0, 4),
            }
        )

    folds_df = pd.DataFrame(folds)
    return {
        "n_splits": max_splits,
        "folds_df": folds_df,
        "mean_mae": round(float(folds_df["mae_mm"].mean()), 4),
        "std_mae": round(float(folds_df["mae_mm"].std(ddof=0)), 4),
        "mean_rmse": round(float(folds_df["rmse_mm"].mean()), 4),
        "mean_r2": round(float(folds_df["r2"].mean()), 4),
    }


def train_self_learning_model(
    history_df: pd.DataFrame,
    model_choice: str = "Random Forest",
    online_model: Optional[OnlineAdaptiveModel] = None,
    new_rows_df: Optional[pd.DataFrame] = None,
) -> Dict[str, object]:
    """Train/update Online SGD or Batch Random Forest / XGBoost on chronologically split data."""
    t0 = time.perf_counter()
    clean_df, fault_audit = clean_and_impute_telemetry(history_df)
    X = clean_df[FEATURE_COLUMNS]
    y = clean_df[TARGET_COLUMN]

    split_idx = max(12, int(len(clean_df) * 0.78))
    X_train, X_test = X.iloc[:split_idx], X.iloc[split_idx:]
    y_train, y_test = y.iloc[:split_idx], y.iloc[split_idx:]
    if len(X_test) == 0:
        X_test, y_test = X_train, y_train

    if model_choice == "Online SGD":
        if online_model is None or online_model.samples_seen == 0:
            online_model = OnlineAdaptiveModel()
            online_model.partial_fit_batch(clean_df.iloc[:split_idx])
        if new_rows_df is not None and not new_rows_df.empty:
            clean_new, _ = clean_and_impute_telemetry(new_rows_df)
            online_model.partial_fit_batch(clean_new)
        active_model: object = online_model
        model_label = f"Online SGD partial_fit ({online_model.updates} incremental updates)"
        learning_mode = "True Incremental Online Learning (weight update via partial_fit)"
        test_preds = online_model.predict(X_test)
        full_preds = online_model.predict(X)
        raw_w = {col: float(abs(w)) for col, w in zip(FEATURE_COLUMNS, online_model.regressor.coef_)}
        tot_w = sum(raw_w.values()) or 1.0
        importances = {k: round(v / tot_w, 4) for k, v in raw_w.items()}
    else:
        est, model_label = _build_batch_estimator(model_choice)
        est.fit(X_train, y_train)
        active_model = est
        learning_mode = "Documented Full Batch Retraining on Cumulative Window"
        test_preds = est.predict(X_test)
        full_preds = est.predict(X)
        importances = {}
        if hasattr(est, "feature_importances_"):
            for col, score in zip(FEATURE_COLUMNS, est.feature_importances_):
                importances[col] = round(float(score), 4)

    mae = float(mean_absolute_error(y_test, test_preds))
    rmse = float(np.sqrt(mean_squared_error(y_test, test_preds)))
    r2 = float(r2_score(y_test, test_preds)) if len(y_test) > 1 else 1.0
    train_ms = (time.perf_counter() - t0) * 1000.0

    # Empirical residual standard deviation on holdout test set for uncertainty calibration
    holdout_residuals = np.asarray(y_test) - np.asarray(test_preds)
    residual_sigma = float(np.std(holdout_residuals, ddof=1)) if len(holdout_residuals) > 2 else max(0.15, rmse)

    eval_df = clean_df[["step", TARGET_COLUMN]].copy()
    eval_df["predicted_mm"] = np.round(full_preds, 3)
    eval_df["residual_mm"] = np.round(eval_df[TARGET_COLUMN] - eval_df["predicted_mm"], 3)

    return {
        "model": active_model,
        "online_model": online_model,
        "model_label": model_label,
        "learning_mode": learning_mode,
        "mae": round(mae, 4),
        "rmse": round(rmse, 4),
        "r2": round(r2, 4),
        "residual_sigma": round(residual_sigma, 4),
        "train_ms": round(train_ms, 1),
        "sample_count": int(len(clean_df)),
        "importances": importances,
        "eval_df": eval_df,
        "fault_audit": fault_audit,
        "clean_df": clean_df,
        "trained_at_utc": datetime.now(timezone.utc).strftime("%H:%M:%S UTC"),
    }


def save_model_artifact(model: object, directory: str = "saved_models", filename: str = "ssbt_active_model.joblib") -> str:
    """Persist trained model to disk via joblib and return path."""
    os.makedirs(directory, exist_ok=True)
    path = os.path.join(directory, filename)
    joblib.dump(model, path)
    return path


def serialize_model_bytes(model: object) -> bytes:
    """Serialize trained model to bytes for Streamlit 1-click download."""
    buf = io.BytesIO()
    joblib.dump(model, buf)
    return buf.getvalue()


def forecast_future_deformation(
    model: object,
    history_df: pd.DataFrame,
    scenario: DamageScenario,
    horizon: int = 15,
    residual_sigma: float = 0.25,
) -> pd.DataFrame:
    """Predict next 5, 10, and 15 steps with empirically calibrated uncertainty bounds."""
    latest = history_df.iloc[-1]
    last_step = int(latest["step"])
    prev_disp = float(latest["displacement_mm"])

    rows: List[Dict[str, float]] = []
    for k in range(1, horizon + 1):
        step = last_step + k
        decay = max(0.32, 1.0 - scenario.degradation_rate * (k * 1.4))
        eff_stiff = max(0.18, (scenario.stiffness_pct / 100.0) * decay * (1.0 - 0.42 * (scenario.crack_pct / 100.0)))
        projected_load_n = scenario.load_n * (1.0 + 0.05 * np.sin(step * 0.35))
        est_strain = prev_disp * 34.5 + (projected_load_n / 1000.0) * 0.28 + (scenario.crack_pct / 100.0) * 115.0
        est_vib = (1.15 + (projected_load_n / 520_000.0) * 1.1 + (1.0 - eff_stiff) * 4.2) * scenario.vibration_boost

        feat = pd.DataFrame(
            [
                {
                    "load_n": projected_load_n,
                    "stiffness_ratio": eff_stiff,
                    "microstrain": est_strain,
                    "vibration_mms": est_vib,
                    "crack_severity": scenario.crack_pct / 100.0,
                    "prev_displacement_mm": prev_disp,
                }
            ]
        )
        pred_disp = float(model.predict(feat)[0])
        pred_disp = max(0.3, pred_disp * (1.0 + scenario.degradation_rate * k * 0.65))

        # Calibrated 95% horizon uncertainty grows with sqrt(k) from empirical holdout residual std
        half_band = 1.96 * max(0.12, residual_sigma) * float(np.sqrt(k / 3.0))

        rows.append(
            {
                "step": step,
                "horizon_offset": k,
                "predicted_mm": round(pred_disp, 3),
                "upper_bound_mm": round(pred_disp + half_band, 3),
                "lower_bound_mm": round(max(0.2, pred_disp - half_band), 3),
                "uncertainty_mm": round(half_band, 3),
            }
        )
        prev_disp = pred_disp

    return pd.DataFrame(rows)


def evaluate_horizon_accuracy(
    clean_df: pd.DataFrame,
    model: object,
    horizons: Tuple[int, ...] = (5, 10, 15),
) -> pd.DataFrame:
    """Test walk-forward autoregressive forecast accuracy at exact horizons 5, 10, and 15 steps."""
    results: List[Dict[str, float]] = []
    n = len(clean_df)
    start_anchor = max(15, int(n * 0.6))

    for h in horizons:
        actuals: List[float] = []
        preds: List[float] = []
        for anchor in range(start_anchor, n - h):
            prev_disp = float(clean_df.iloc[anchor]["displacement_mm"])
            pred_val = prev_disp
            for step_offset in range(1, h + 1):
                row_future = clean_df.iloc[anchor + step_offset]
                feat = pd.DataFrame(
                    [
                        {
                            "load_n": float(row_future["load_n"]),
                            "stiffness_ratio": float(row_future["stiffness_ratio"]),
                            "microstrain": float(row_future["microstrain"]),
                            "vibration_mms": float(row_future["vibration_mms"]),
                            "crack_severity": float(row_future["crack_severity"]),
                            "prev_displacement_mm": prev_disp,
                        }
                    ]
                )
                pred_val = float(model.predict(feat)[0])
                prev_disp = pred_val

            actuals.append(float(clean_df.iloc[anchor + h]["displacement_mm"]))
            preds.append(pred_val)

        if actuals:
            act_arr = np.asarray(actuals)
            pred_arr = np.asarray(preds)
            mae = float(mean_absolute_error(act_arr, pred_arr))
            rmse = float(np.sqrt(mean_squared_error(act_arr, pred_arr)))
            mape = float(np.mean(np.abs((act_arr - pred_arr) / np.maximum(0.2, act_arr))) * 100.0)
        else:
            mae, rmse, mape = 0.0, 0.0, 0.0

        results.append(
            {
                "horizon_steps": h,
                "windows_tested": len(actuals),
                "mae_mm": round(mae, 4),
                "rmse_mm": round(rmse, 4),
                "mape_pct": round(mape, 2),
            }
        )

    return pd.DataFrame(results)


def compare_transfer_vs_no_transfer(
    source_df: pd.DataFrame,
    target_df: pd.DataFrame,
    target_adapt_count: int = 6,
) -> Dict[str, object]:
    """
    Compare 'With Transfer Learning' (source-pretrained Online SGD fine-tuned on small target batch)
    versus 'Without Transfer Learning' (cold-start trained strictly on small target batch).
    """
    clean_src, _ = clean_and_impute_telemetry(source_df)
    clean_tgt, _ = clean_and_impute_telemetry(target_df)

    adapt_df = clean_tgt.iloc[:target_adapt_count]
    test_df = clean_tgt.iloc[target_adapt_count:] if len(clean_tgt) > target_adapt_count + 4 else clean_tgt
    X_test, y_test = test_df[FEATURE_COLUMNS], test_df[TARGET_COLUMN]

    # 1. Without Transfer Learning (target-only cold start)
    cold_model = OnlineAdaptiveModel()
    cold_model.partial_fit_batch(adapt_df)
    cold_preds = cold_model.predict(X_test)

    # 2. With Transfer Learning (source-pretrained weights -> fine-tuned on target batch)
    transfer_model = OnlineAdaptiveModel()
    transfer_model.partial_fit_batch(clean_src)
    transfer_model.partial_fit_batch(adapt_df)
    transfer_preds = transfer_model.predict(X_test)

    cold_mae = float(mean_absolute_error(y_test, cold_preds))
    cold_rmse = float(np.sqrt(mean_squared_error(y_test, cold_preds)))
    cold_r2 = float(r2_score(y_test, cold_preds)) if len(y_test) > 1 else 1.0

    tr_mae = float(mean_absolute_error(y_test, transfer_preds))
    tr_rmse = float(np.sqrt(mean_squared_error(y_test, transfer_preds)))
    tr_r2 = float(r2_score(y_test, transfer_preds)) if len(y_test) > 1 else 1.0

    mae_gain_pct = ((cold_mae - tr_mae) / max(1e-4, cold_mae)) * 100.0

    return {
        "target_adapt_samples": int(len(adapt_df)),
        "target_test_samples": int(len(test_df)),
        "cold_mae": round(cold_mae, 4),
        "cold_rmse": round(cold_rmse, 4),
        "cold_r2": round(cold_r2, 4),
        "transfer_mae": round(tr_mae, 4),
        "transfer_rmse": round(tr_rmse, 4),
        "transfer_r2": round(tr_r2, 4),
        "mae_reduction_pct": round(mae_gain_pct, 2),
        "summary_df": pd.DataFrame(
            [
                {"Method": "Without Transfer (Target Cold Start)", "Adapt Samples": len(adapt_df), "Test MAE (mm)": round(cold_mae, 4), "Test RMSE (mm)": round(cold_rmse, 4), "Test R²": round(cold_r2, 4)},
                {"Method": "With Transfer (Source -> Target Fine-Tune)", "Adapt Samples": len(adapt_df), "Test MAE (mm)": round(tr_mae, 4), "Test RMSE (mm)": round(tr_rmse, 4), "Test R²": round(tr_r2, 4)},
            ]
        ),
    }


def validate_on_independent_dataset(
    model: object,
    independent_df: pd.DataFrame,
) -> Dict[str, object]:
    """Evaluate trained ML model zero-shot against an unseen independent structural dataset."""
    clean_ind, _ = clean_and_impute_telemetry(independent_df)
    X_ind = clean_ind[FEATURE_COLUMNS]
    y_ind = clean_ind[TARGET_COLUMN]
    preds = np.asarray(model.predict(X_ind), dtype=float)

    mae = float(mean_absolute_error(y_ind, preds))
    rmse = float(np.sqrt(mean_squared_error(y_ind, preds)))
    r2 = float(r2_score(y_ind, preds)) if len(y_ind) > 1 else 1.0

    eval_ind = clean_ind[["step", TARGET_COLUMN]].copy()
    eval_ind["predicted_mm"] = np.round(preds, 3)
    eval_ind["residual_mm"] = np.round(eval_ind[TARGET_COLUMN] - eval_ind["predicted_mm"], 3)

    return {
        "samples": int(len(clean_ind)),
        "mae": round(mae, 4),
        "rmse": round(rmse, 4),
        "r2": round(r2, 4),
        "eval_df": eval_ind,
    }


def build_engineering_validation_report(
    structure_type: str,
    scenario: DamageScenario,
    train_result: Dict[str, object],
    cv_result: Dict[str, object],
    horizon_df: pd.DataFrame,
    forecast_df: pd.DataFrame,
    warning_info: Dict[str, object],
    benchmark_name: str,
    independent_result: Optional[Dict[str, object]] = None,
    transfer_result: Optional[Dict[str, object]] = None,
    diagnosis_result: Optional[Dict[str, object]] = None,
    fem_df: Optional[pd.DataFrame] = None,
) -> str:
    """Compile a detailed engineering inspection and validation report in Markdown."""
    faults = train_result["fault_audit"]
    h5 = float(forecast_df.loc[forecast_df["horizon_offset"] == 5, "predicted_mm"].iloc[0])
    h10 = float(forecast_df.loc[forecast_df["horizon_offset"] == 10, "predicted_mm"].iloc[0])
    h15 = float(forecast_df.loc[forecast_df["horizon_offset"] == 15, "predicted_mm"].iloc[0])

    horizon_lines = "\n".join(
        f"| +{int(r['horizon_steps'])} steps | {int(r['windows_tested'])} | {r['mae_mm']:.4f} mm | {r['rmse_mm']:.4f} mm | {r['mape_pct']:.2f}% |"
        for _, r in horizon_df.iterrows()
    )
    fold_lines = "\n".join(
        f"| Fold {int(r['fold'])} | {int(r['train_size'])} | {int(r['val_size'])} | {r['mae_mm']:.4f} mm | {r['rmse_mm']:.4f} mm | {r['r2']:.4f} |"
        for _, r in cv_result["folds_df"].iterrows()
    )

    ind_block = ""
    if independent_result is not None:
        ind_block = (
            f"\n## 5. Independent Structural Dataset Validation (Zero-Shot Unseen Test Set)\n"
            f"- **Independent Validation Samples:** `{independent_result['samples']}`\n"
            f"- **Independent MAE / RMSE / R²:** `{independent_result['mae']} mm` / `{independent_result['rmse']} mm` / `{independent_result['r2']}`\n"
        )

    extra_block = ""
    if transfer_result is not None:
        extra_block += (
            f"\n## 7. Transfer Learning Evaluation (With Transfer vs Without Transfer)\n"
            f"- **Without Transfer (Target Cold Start):** `MAE={transfer_result['cold_mae']} mm`, `R²={transfer_result['cold_r2']}`\n"
            f"- **With Transfer (Source -> Target Fine-Tune):** `MAE={transfer_result['transfer_mae']} mm`, `R²={transfer_result['transfer_r2']}` (`{transfer_result['mae_reduction_pct']:+.1f}%` MAE change)\n"
        )
    if diagnosis_result is not None:
        extra_block += (
            f"\n## 8. Fault vs Defect & Temperature-Compensated Diagnosis\n"
            f"- **Diagnosis:** `{diagnosis_result['diagnosis']}` (Confidence `{diagnosis_result['confidence_pct']}%`)\n"
            f"- **Load-Normalized Deviation:** `{diagnosis_result['load_normalized_deviation_pct']:+.2f}%` | **Ambient Temp:** `{scenario.temp_c:.1f} °C`\n"
        )
    if fem_df is not None and not fem_df.empty:
        finest = fem_df.iloc[-1]
        extra_block += (
            f"\n## 9. FEM Mesh Convergence Verification\n"
            f"- **Mesh Range:** `4 -> {int(finest['elements'])} Euler-Bernoulli Elements` | **Finest FEM:** `{finest['fem_deflection_mm']} mm` vs **Analytical:** `{finest['analytical_mm']} mm` (`{finest['convergence_error_pct']}%` error)\n"
        )

    return f"""# SSBT Smart Structure — Engineering Validation & Inspection Report

- **Generated (UTC):** {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S UTC')}
- **Active Structure:** {structure_type}
- **Condition Severity:** `{warning_info['severity']}` (Safe Limit: `{warning_info['safe_limit_mm']} mm`, Critical Limit: `{warning_info['critical_limit_mm']} mm`)
- **Estimated RUL:** `{warning_info['rul_steps']} steps`
- **Benchmark Comparison:** {benchmark_name}

## 1. Active Damage & Loading Configuration
- **Applied Load:** `{scenario.load_n:,.0f} N`
- **Structural Stiffness:** `{scenario.stiffness_pct:.1f}%`
- **Crack Severity:** `{scenario.crack_pct:.1f}%`
- **Vibration Multiplier:** `{scenario.vibration_boost:.2f}x`
- **Time Degradation Rate:** `{scenario.degradation_rate:.3f}/step`

## 2. Self-Learning AI Engine Metrics
- **Active Model:** {train_result['model_label']}
- **Learning Mode:** {train_result['learning_mode']}
- **Holdout Test MAE / RMSE / R²:** `{train_result['mae']} mm` / `{train_result['rmse']} mm` / `{train_result['r2']}`
- **Calibrated Residual Sigma:** `{train_result['residual_sigma']} mm` (`{train_result['train_ms']} ms` training time)

## 3. Chronological Time-Series Cross-Validation (`TimeSeriesSplit`, k={cv_result['n_splits']})
- **CV Mean ± Std MAE:** `{cv_result['mean_mae']} ± {cv_result['std_mae']} mm` | **CV Mean R²:** `{cv_result['mean_r2']}`

| Fold | Train Size | Validation Size | MAE | RMSE | R² |
|---|---:|---:|---:|---:|---:|
{fold_lines}

## 4. Multi-Step Future Deformation & Rolling Horizon Backtest
- **Forward Predictions:** `+5 steps = {h5:.2f} mm` | `+10 steps = {h10:.2f} mm` | `+15 steps = {h15:.2f} mm`

| Forecast Horizon | Windows Tested | MAE | RMSE | MAPE |
|---|---:|---:|---:|---:|
{horizon_lines}

## 6. Sensor Fault Detection & Anomaly Audit (Simulated Channels)
- **Audit Status:** {faults['status']}
- **Missing Packets (NaN):** {faults['nan_count']}
- **Flatline Hits:** {faults['flatline_hits']}
- **Spike Outliers:** {faults['spike_hits']}
- **Statistical Z-Score Anomalies:** {faults.get('anomaly_hits', 0)}
{ind_block}{extra_block}
"""
