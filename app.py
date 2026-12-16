"""
SSBT Smart Structure Digital Twin — Self-Learning Deformation Prediction System
10-Section Modular Streamlit Platform preserving Bridge & Building 3D simulation,
online/batch ML retraining, TimeSeriesSplit CV, 5/10/15-step forecasting, fault recovery,
and engineering validation exports.
"""

from __future__ import annotations

from datetime import datetime, timezone

import numpy as np
import pandas as pd
import plotly.graph_objects as go
import streamlit as st

from ml_engine import (
    build_engineering_validation_report,
    compare_transfer_vs_no_transfer,
    evaluate_horizon_accuracy,
    forecast_future_deformation,
    run_timeseries_cv,
    save_model_artifact,
    serialize_model_bytes,
    train_self_learning_model,
    validate_on_independent_dataset,
)
from simulation import (
    BENCHMARK_PROFILES,
    FEATURE_COLUMNS,
    STRUCTURE_CONFIGS,
    TARGET_COLUMN,
    DamageScenario,
    append_sensor_batch,
    build_structural_heatmap,
    calibrate_commissioning_baseline,
    compute_load_normalized_deviation,
    compute_thermal_offset,
    diagnose_fault_vs_defect,
    evaluate_sensor_health,
    evaluate_warnings,
    generate_baseline_history,
    generate_benchmark_dataset,
    generate_independent_validation_dataset,
    get_structure_thresholds,
    inject_sensor_faults,
    run_fem_mesh_convergence,
)
from visualization_3d import (
    build_bridge_3d_figure,
    build_building_3d_figure,
    build_deflection_gauge,
    build_fft_spectrum,
    build_forecast_figure,
)

NAV_SECTIONS = [
    "1. Overview Dashboard",
    "2. 3D Digital Twin",
    "3. Live Sensor Monitoring",
    "4. AI Self-Learning Engine",
    "5. Deformation Prediction",
    "6. Structural Damage Simulation",
    "7. Structural Health Analysis",
    "8. AI Model Performance",
    "9. Simulation History",
    "10. Reports and Export",
]

st.set_page_config(
    page_title="SSBT Digital Twin | Smart Structure SHM",
    page_icon="🌉",
    layout="wide",
    initial_sidebar_state="expanded",
)

st.markdown(
    """
    <style>
      .stApp {
        background: radial-gradient(circle at top right, #0f1b33 0%, #070b14 55%, #04070d 100%);
        color: #f1f5f9;
      }
      .shm-hero {
        background: linear-gradient(135deg, rgba(15, 23, 42, 0.92), rgba(6, 78, 107, 0.28));
        border: 1px solid rgba(6, 182, 212, 0.38);
        border-radius: 16px;
        padding: 18px 22px;
        margin-bottom: 16px;
      }
      .shm-badge {
        display: inline-block;
        padding: 5px 13px;
        border-radius: 999px;
        font-size: 0.78rem;
        font-weight: 700;
        letter-spacing: 0.06em;
        text-transform: uppercase;
      }
      .badge-normal { background: rgba(16, 185, 129, 0.16); color: #34d399; border: 1px solid rgba(52, 211, 153, 0.45); }
      .badge-warning { background: rgba(245, 158, 11, 0.18); color: #fbbf24; border: 1px solid rgba(251, 191, 36, 0.45); }
      .badge-critical { background: rgba(239, 68, 68, 0.22); color: #f87171; border: 1px solid rgba(248, 113, 113, 0.55); }
      .alert-panel { border-radius: 14px; padding: 15px 20px; margin-bottom: 14px; }
      .alert-critical { background: rgba(127, 29, 29, 0.36); border: 1px solid rgba(248, 113, 113, 0.65); }
      .alert-warning { background: rgba(120, 53, 15, 0.36); border: 1px solid rgba(251, 191, 36, 0.55); }
      .alert-normal { background: rgba(6, 78, 59, 0.32); border: 1px solid rgba(52, 211, 153, 0.45); }
      div[data-testid="stMetric"] {
        background: rgba(15, 23, 42, 0.84);
        border: 1px solid rgba(148, 163, 184, 0.18);
        border-radius: 12px;
        padding: 12px 14px;
      }
    </style>
    """,
    unsafe_allow_html=True,
)


def init_state() -> None:
    if "structure_type" not in st.session_state:
        st.session_state.structure_type = "Bridge"
    if "history_df" not in st.session_state:
        st.session_state.history_df = generate_baseline_history(structure_type="Bridge", n_steps=90, seed=101)
    if "model_choice" not in st.session_state:
        st.session_state.model_choice = "Online SGD"
    if "online_model" not in st.session_state:
        st.session_state.online_model = None
    if "new_batch_df" not in st.session_state:
        st.session_state.new_batch_df = None
    if "training_history" not in st.session_state:
        st.session_state.training_history = []
    if "prediction_history" not in st.session_state:
        st.session_state.prediction_history = []
    if "load_n" not in st.session_state:
        st.session_state.load_n = 420_000.0
    if "stiffness_pct" not in st.session_state:
        st.session_state.stiffness_pct = 90.0
    if "crack_pct" not in st.session_state:
        st.session_state.crack_pct = 10.0
    if "vibration_boost" not in st.session_state:
        st.session_state.vibration_boost = 1.0
    if "degradation_rate" not in st.session_state:
        st.session_state.degradation_rate = 0.004
    if "temp_c" not in st.session_state:
        st.session_state.temp_c = 25.0
    if "commissioning_baseline" not in st.session_state:
        st.session_state.commissioning_baseline = calibrate_commissioning_baseline("Bridge", 350_000.0, 25.0)
    if "benchmark_name" not in st.session_state:
        st.session_state.benchmark_name = list(BENCHMARK_PROFILES.keys())[0]
    if "cache_key" not in st.session_state:
        st.session_state.cache_key = None
    if "cached_artifacts" not in st.session_state:
        st.session_state.cached_artifacts = None
    if "data_version" not in st.session_state:
        st.session_state.data_version = 1


def record_training_and_predictions(train_result: dict, forecast_df: pd.DataFrame, structure_type: str) -> None:
    entry = {
        "timestamp_utc": train_result["trained_at_utc"],
        "structure": structure_type,
        "model": train_result["model_label"],
        "samples": train_result["sample_count"],
        "mae_mm": train_result["mae"],
        "rmse_mm": train_result["rmse"],
        "r2": train_result["r2"],
        "train_ms": train_result["train_ms"],
    }
    st.session_state.training_history.append(entry)

    p5 = float(forecast_df.loc[forecast_df["horizon_offset"] == 5, "predicted_mm"].iloc[0])
    p10 = float(forecast_df.loc[forecast_df["horizon_offset"] == 10, "predicted_mm"].iloc[0])
    p15 = float(forecast_df.loc[forecast_df["horizon_offset"] == 15, "predicted_mm"].iloc[0])
    st.session_state.prediction_history.append(
        {
            "timestamp_utc": train_result["trained_at_utc"],
            "structure": structure_type,
            "model": train_result["model_label"],
            "pred_5_mm": round(p5, 3),
            "pred_10_mm": round(p10, 3),
            "pred_15_mm": round(p15, 3),
        }
    )


def ensure_trained_pipeline(scenario: DamageScenario) -> dict:
    """Cache trained ML artifacts across navigation switches; only retrain when inputs/data change."""
    key = (scenario.structure_type, st.session_state.model_choice, st.session_state.data_version, len(st.session_state.history_df))
    if st.session_state.cache_key != key or st.session_state.cached_artifacts is None:
        train_result = train_self_learning_model(
            st.session_state.history_df,
            model_choice=st.session_state.model_choice,
            online_model=st.session_state.online_model,
            new_rows_df=st.session_state.new_batch_df,
        )
        st.session_state.online_model = train_result["online_model"]
        st.session_state.new_batch_df = None
        clean_df = train_result["clean_df"]
        cv_result = run_timeseries_cv(clean_df, model_choice=st.session_state.model_choice, n_splits=5)
        horizon_df = evaluate_horizon_accuracy(clean_df, train_result["model"], horizons=(5, 10, 15))
        ind_df = generate_independent_validation_dataset(structure_type=scenario.structure_type, n_steps=50, seed=999)
        independent_result = validate_on_independent_dataset(train_result["model"], ind_df)
        other_struct = "Building" if scenario.structure_type == "Bridge" else "Bridge"
        source_transfer_df = generate_baseline_history(structure_type=other_struct, n_steps=90, seed=303)
        transfer_result = compare_transfer_vs_no_transfer(source_transfer_df, ind_df, target_adapt_count=16)
        forecast_tmp = forecast_future_deformation(
            train_result["model"], clean_df, scenario, horizon=15, residual_sigma=float(train_result["residual_sigma"])
        )
        record_training_and_predictions(train_result, forecast_tmp, scenario.structure_type)
        st.session_state.cache_key = key
        st.session_state.cached_artifacts = {
            "train_result": train_result,
            "cv_result": cv_result,
            "horizon_df": horizon_df,
            "independent_result": independent_result,
            "transfer_result": transfer_result,
        }

    artifacts = st.session_state.cached_artifacts
    train_result = artifacts["train_result"]
    clean_df = train_result["clean_df"]
    forecast_df = forecast_future_deformation(
        train_result["model"],
        clean_df,
        scenario,
        horizon=15,
        residual_sigma=float(train_result["residual_sigma"]),
    )
    warning_info = evaluate_warnings(clean_df, forecast_df, scenario)
    fem_df = run_fem_mesh_convergence(scenario.load_n, scenario.stiffness_pct, scenario.structure_type)
    diagnosis_result = diagnose_fault_vs_defect(clean_df.iloc[-1], train_result["fault_audit"], st.session_state.commissioning_baseline, scenario)
    return {
        "train_result": train_result,
        "cv_result": artifacts["cv_result"],
        "horizon_df": artifacts["horizon_df"],
        "independent_result": artifacts["independent_result"],
        "transfer_result": artifacts["transfer_result"],
        "forecast_df": forecast_df,
        "warning_info": warning_info,
        "fem_df": fem_df,
        "diagnosis_result": diagnosis_result,
        "clean_df": clean_df,
    }


def render_3d_twin(structure_type: str, latest_row: pd.Series, scenario: DamageScenario, warning_info: dict) -> None:
    if structure_type == "Building":
        fig = build_building_3d_figure(
            float(latest_row["displacement_mm"]), scenario.crack_pct, scenario.load_n, float(warning_info["critical_limit_mm"])
        )
    else:
        fig = build_bridge_3d_figure(
            float(latest_row["displacement_mm"]), scenario.crack_pct, scenario.load_n, float(warning_info["critical_limit_mm"])
        )
    st.plotly_chart(fig, use_container_width=True)


def main() -> None:
    init_state()

    with st.sidebar:
        st.title("🌉 SSBT Digital Twin")
        active_page = st.radio("Dashboard Navigation", NAV_SECTIONS)
        st.divider()

        st.subheader("1. Structure & Operating State")
        new_struct = st.selectbox("Select Structure Type", ["Bridge", "Building"], index=0 if st.session_state.structure_type == "Bridge" else 1)
        if new_struct != st.session_state.structure_type:
            st.session_state.structure_type = new_struct
            st.session_state.history_df = generate_baseline_history(structure_type=new_struct, n_steps=90, seed=101)
            st.session_state.commissioning_baseline = calibrate_commissioning_baseline(new_struct, 350_000.0, 25.0)
            st.session_state.online_model = None
            st.session_state.new_batch_df = None
            st.session_state.data_version += 1

        st.session_state.load_n = st.slider("Applied Load (N)", 100_000.0, 900_000.0, float(st.session_state.load_n), 10_000.0, format="%.0f N")
        st.session_state.stiffness_pct = st.slider("Structural Stiffness (%)", 30.0, 100.0, float(st.session_state.stiffness_pct), 1.0)
        st.session_state.crack_pct = st.slider("Crack Severity (%)", 0.0, 85.0, float(st.session_state.crack_pct), 1.0)
        st.session_state.temp_c = st.slider("Ambient Temperature (°C)", -10.0, 50.0, float(st.session_state.temp_c), 0.5)
        st.session_state.vibration_boost = st.slider("Vibration Intensity (x)", 0.7, 2.5, float(st.session_state.vibration_boost), 0.05)
        st.session_state.degradation_rate = st.slider("Time Degradation Rate", 0.0, 0.03, float(st.session_state.degradation_rate), 0.001, format="%.3f")

        if st.button("Recalibrate Commissioning Baseline", use_container_width=True):
            st.session_state.commissioning_baseline = calibrate_commissioning_baseline(st.session_state.structure_type, st.session_state.load_n, st.session_state.temp_c)

        st.divider()
        st.subheader("2. Self-Learning Engine Controls")
        st.session_state.model_choice = st.selectbox(
            "ML Regressor",
            ["Online SGD", "Random Forest", "XGBoost"],
            index=["Online SGD", "Random Forest", "XGBoost"].index(st.session_state.model_choice),
        )

        scenario_side = DamageScenario(
            structure_type=st.session_state.structure_type,
            load_n=st.session_state.load_n,
            stiffness_pct=st.session_state.stiffness_pct,
            crack_pct=st.session_state.crack_pct,
            vibration_boost=st.session_state.vibration_boost,
            degradation_rate=st.session_state.degradation_rate,
            temp_c=st.session_state.temp_c,
        )

        if st.button("Ingest +10 New Readings & Update AI", type="primary", use_container_width=True):
            prev_len = len(st.session_state.history_df)
            st.session_state.history_df = append_sensor_batch(st.session_state.history_df, scenario_side, batch_size=10)
            st.session_state.new_batch_df = st.session_state.history_df.iloc[prev_len:]
            st.session_state.data_version += 1

        if st.button("Inject Sensor Faults (Test Recovery)", use_container_width=True):
            st.session_state.history_df = inject_sensor_faults(st.session_state.history_df)
            st.session_state.new_batch_df = None
            st.session_state.data_version += 1

        if st.button("Reset Baseline History", use_container_width=True):
            st.session_state.history_df = generate_baseline_history(structure_type=st.session_state.structure_type, n_steps=90, seed=101)
            st.session_state.online_model = None
            st.session_state.new_batch_df = None
            st.session_state.data_version += 1

    scenario = DamageScenario(
        structure_type=st.session_state.structure_type,
        load_n=st.session_state.load_n,
        stiffness_pct=st.session_state.stiffness_pct,
        crack_pct=st.session_state.crack_pct,
        vibration_boost=st.session_state.vibration_boost,
        degradation_rate=st.session_state.degradation_rate,
        temp_c=st.session_state.temp_c,
    )

    bundle = ensure_trained_pipeline(scenario)
    train_result = bundle["train_result"]
    cv_result = bundle["cv_result"]
    horizon_df = bundle["horizon_df"]
    independent_result = bundle["independent_result"]
    transfer_result = bundle["transfer_result"]
    forecast_df = bundle["forecast_df"]
    warning_info = bundle["warning_info"]
    fem_df = bundle["fem_df"]
    diagnosis_result = bundle["diagnosis_result"]
    clean_df = bundle["clean_df"]
    latest_row = clean_df.iloc[-1]
    thermal_info = compute_thermal_offset(scenario.temp_c, scenario.structure_type, float(st.session_state.commissioning_baseline["ref_temp_c"]))
    norm_dev = compute_load_normalized_deviation(latest_row, st.session_state.commissioning_baseline)
    sensor_cards = evaluate_sensor_health(latest_row, scenario.structure_type)
    sev = warning_info["severity"]
    badge_cls = "badge-critical" if sev == "CRITICAL" else ("badge-warning" if sev == "WARNING" else "badge-normal")

    pred_5 = float(forecast_df.loc[forecast_df["horizon_offset"] == 5, "predicted_mm"].iloc[0])
    pred_10 = float(forecast_df.loc[forecast_df["horizon_offset"] == 10, "predicted_mm"].iloc[0])
    pred_15 = float(forecast_df.loc[forecast_df["horizon_offset"] == 15, "predicted_mm"].iloc[0])

    # Persistent Engineering Header
    st.markdown(
        f"""
        <div class="shm-hero">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
            <div>
              <div style="font-size:0.78rem; color:#38bdf8; font-weight:700; letter-spacing:0.08em;">
                SSBT DIGITAL TWIN // {scenario.structure_type.upper()} SHM PLATFORM
              </div>
              <h1 style="margin:4px 0; font-size:1.7rem;">Smart Structure — Self-Learning Deformation Prediction System</h1>
              <p style="margin:0; color:#cbd5e1; font-size:0.9rem;">
                Structure: <strong>{STRUCTURE_CONFIGS[scenario.structure_type]['label']}</strong> • {train_result['learning_mode']}
              </p>
            </div>
            <span class="shm-badge {badge_cls}">CONDITION: {sev}</span>
          </div>
        </div>
        """,
        unsafe_allow_html=True,
    )

    # =========================================================================
    # SECTION VIEWS (10-SECTION SIDEBAR NAVIGATION)
    # =========================================================================

    if active_page == "1. Overview Dashboard":
        st.subheader("Overview Dashboard")
        if st.button("▶ Run Live End-to-End Demo (Damage Preset + Fault Recovery + AI Retrain)", type="primary"):
            st.session_state.load_n = 660_000.0
            st.session_state.stiffness_pct = 56.0
            st.session_state.crack_pct = 38.0
            st.session_state.vibration_boost = 1.6
            demo_scenario = DamageScenario(
                structure_type=st.session_state.structure_type,
                load_n=660_000.0,
                stiffness_pct=56.0,
                crack_pct=38.0,
                vibration_boost=1.6,
                degradation_rate=0.012,
            )
            prev_len = len(st.session_state.history_df)
            stepped = append_sensor_batch(st.session_state.history_df, demo_scenario, batch_size=12)
            st.session_state.history_df = inject_sensor_faults(stepped)
            st.session_state.new_batch_df = st.session_state.history_df.iloc[prev_len:]
            st.session_state.data_version += 1
            st.session_state.demo_completed = True
            st.rerun()

        if st.session_state.get("demo_completed"):
            st.success(
                f"Live Demo Verified: Applied Damage Preset (660,000 N, 56% stiffness, 38% crack) -> "
                f"Recovered {train_result['fault_audit']['total_faults']} sensor faults/anomalies -> "
                f"Retrained {train_result['model_label']} -> Zero-Shot Independent R² = {independent_result['r2']:.4f}"
            )
        r1 = st.columns(4)
        r1[0].metric("Structural Health Index (SHI)", f"{latest_row['health_index']:.1f} / 100")
        r1[1].metric("Current Deformation", f"{latest_row['displacement_mm']:.2f} mm", f"Limit {warning_info['safe_limit_mm']} mm")
        r1[2].metric("Predicted Deformation (+5 / +15)", f"{pred_5:.2f} / {pred_15:.2f} mm", f"{pred_5 - latest_row['displacement_mm']:+.2f} mm")
        r1[3].metric("Applied Load", f"{scenario.load_n:,.0f} N")

        r2 = st.columns(4)
        r2[0].metric("Structural Stiffness", f"{scenario.stiffness_pct:.1f}%")
        r2[1].metric("AI Model R² Accuracy", f"{train_result['r2']:.4f}", f"CV R² {cv_result['mean_r2']:.4f}")
        active_ok = sum(1 for s in sensor_cards if s["status"] == "ONLINE")
        r2[2].metric("Active Sensors (Simulated)", f"{active_ok} / {len(sensor_cards)} Nominal", "4 Total Channels")
        r2[3].metric("Structural Condition", sev, f"RUL {warning_info['rul_steps']} steps")

        c_left, c_right = st.columns([1.6, 1.0])
        with c_left:
            render_3d_twin(scenario.structure_type, latest_row, scenario, warning_info)
        with c_right:
            st.plotly_chart(build_deflection_gauge(float(latest_row["displacement_mm"]), float(warning_info["safe_limit_mm"]), float(warning_info["critical_limit_mm"])), use_container_width=True)
            st.plotly_chart(build_forecast_figure(clean_df, forecast_df, float(warning_info["safe_limit_mm"]), float(warning_info["critical_limit_mm"])), use_container_width=True)

    elif active_page == "2. 3D Digital Twin":
        st.subheader(f"Interactive 3D Digital Twin — {scenario.structure_type}")
        st.caption("Select Bridge or Building in the sidebar and adjust Applied Load (N), Stiffness (%), or Crack Severity (%) to inspect dynamic structural deflection and stress hotspots.")
        col3d, colheat = st.columns([1.45, 1.0])
        with col3d:
            render_3d_twin(scenario.structure_type, latest_row, scenario, warning_info)
        with colheat:
            heat_z, node_labels, heat_steps = build_structural_heatmap(clean_df, scenario.structure_type)
            fig_h = go.Figure(data=go.Heatmap(z=heat_z, x=[str(s) for s in heat_steps], y=node_labels, colorscale="Turbo", colorbar=dict(title="mm")))
            fig_h.update_layout(template="plotly_dark", paper_bgcolor="rgba(15,23,42,0.5)", plot_bgcolor="rgba(7,11,20,0.6)", height=420, margin=dict(l=10, r=10, t=34, b=10), title=f"{scenario.structure_type} Spatial-Temporal Deformation Heatmap")
            st.plotly_chart(fig_h, use_container_width=True)

    elif active_page == "3. Live Sensor Monitoring":
        st.subheader("Simulated Live Sensor Monitoring & Fault Handling")
        st.caption("All telemetry values below are generated by the physics-informed sensor simulator (clearly marked as Simulated).")
        s_cols = st.columns(4)
        for col_box, s in zip(s_cols, sensor_cards):
            col_box.metric(s["sensor"], s["reading"], f"{s['channel']} • {s['status']}")

        audit = train_result["fault_audit"]
        if audit["total_faults"] > 0:
            st.warning(
                f"Missing-Data, Fault & Anomaly Audit: Recovered {audit['nan_count']} NaNs, {audit['flatline_hits']} flatline hits, "
                f"{audit['spike_hits']} out-of-range spikes, and flagged {audit.get('anomaly_hits', 0)} statistical Z-score drift anomalies."
            )
        else:
            st.success("Sensor Integrity Check: ALL SIMULATED CHANNELS CLEAN (0 failures, 0 statistical drift anomalies).")

        w_col, f_col = st.columns([1.4, 1.0])
        with w_col:
            recent = clean_df.tail(45)
            fig_w = go.Figure()
            fig_w.add_trace(go.Scatter(x=recent["step"], y=recent["microstrain"], name="Strain (µε)", line=dict(color="#10b981", width=2)))
            fig_w.add_trace(go.Scatter(x=recent["step"], y=recent["vibration_mms"] * 45, name="Vibration (scaled ×45)", line=dict(color="#38bdf8", width=2)))
            fig_w.update_layout(template="plotly_dark", paper_bgcolor="rgba(15,23,42,0.5)", plot_bgcolor="rgba(7,11,20,0.6)", height=260, margin=dict(l=10, r=10, t=34, b=10), title="Cleaned Sensor Channel History (Simulated)")
            st.plotly_chart(fig_w, use_container_width=True)
        with f_col:
            st.plotly_chart(build_fft_spectrum(float(latest_row["vibration_mms"]), scenario.crack_pct), use_container_width=True)

    elif active_page == "4. AI Self-Learning Engine":
        st.subheader("AI Self-Learning Engine (Online partial_fit vs Batch Retraining)")
        st.info(f"**Active Strategy:** {train_result['learning_mode']} | **Active Model:** {train_result['model_label']}")

        if len(st.session_state.training_history) >= 2:
            prev_run = st.session_state.training_history[-2]
            curr_run = st.session_state.training_history[-1]
            d1, d2, d3, d4 = st.columns(4)
            d1.metric("Previous vs Updated MAE", f"{curr_run['mae_mm']:.4f} mm", f"{curr_run['mae_mm'] - prev_run['mae_mm']:+.4f} mm", delta_color="inverse")
            d2.metric("Previous vs Updated RMSE", f"{curr_run['rmse_mm']:.4f} mm", f"{curr_run['rmse_mm'] - prev_run['rmse_mm']:+.4f} mm", delta_color="inverse")
            d3.metric("Previous vs Updated R²", f"{curr_run['r2']:.4f}", f"{curr_run['r2'] - prev_run['r2']:+.4f}")
            d4.metric("Dataset Growth", f"{curr_run['samples']} samples", f"+{curr_run['samples'] - prev_run['samples']}")

        c_save, c_dl = st.columns(2)
        if c_save.button("Save Trained Model Artifact (.joblib)", use_container_width=True):
            saved_path = save_model_artifact(train_result["model"])
            st.success(f"Saved model artifact to `{saved_path}`")
        c_dl.download_button("Download Trained Model (.joblib)", data=serialize_model_bytes(train_result["model"]), file_name="ssbt_active_model.joblib", use_container_width=True)

        st.markdown("**Model Training History**")
        st.dataframe(pd.DataFrame(st.session_state.training_history).iloc[::-1], use_container_width=True, hide_index=True)

    elif active_page == "5. Deformation Prediction":
        st.subheader("Future Deformation Prediction (5 / 10 / 15 Steps + Uncertainty)")
        p_cols = st.columns(4)
        p_cols[0].metric("Current Actual", f"{latest_row['displacement_mm']:.2f} mm")
        p_cols[1].metric("+5 Steps Forecast", f"{pred_5:.2f} mm", f"±{forecast_df.loc[forecast_df['horizon_offset']==5,'uncertainty_mm'].iloc[0]:.2f} mm")
        p_cols[2].metric("+10 Steps Forecast", f"{pred_10:.2f} mm", f"±{forecast_df.loc[forecast_df['horizon_offset']==10,'uncertainty_mm'].iloc[0]:.2f} mm")
        p_cols[3].metric("+15 Steps Forecast", f"{pred_15:.2f} mm", f"±{forecast_df.loc[forecast_df['horizon_offset']==15,'uncertainty_mm'].iloc[0]:.2f} mm")

        st.plotly_chart(build_forecast_figure(clean_df, forecast_df, float(warning_info["safe_limit_mm"]), float(warning_info["critical_limit_mm"])), use_container_width=True)
        st.dataframe(forecast_df, use_container_width=True, hide_index=True)

    elif active_page == "6. Structural Damage Simulation":
        st.subheader("Structural Damage Simulation Studio")
        st.caption("Use presets below or fine-tune sidebar parameters to observe immediate damage impact on deformation, alerts, and 3D stress distribution.")
        b1, b2, b3 = st.columns(3)
        if b1.button("Apply Healthy Baseline", use_container_width=True):
            st.session_state.load_n, st.session_state.stiffness_pct, st.session_state.crack_pct, st.session_state.vibration_boost, st.session_state.degradation_rate = 340_000.0, 96.0, 4.0, 1.0, 0.002
            st.rerun()
        if b2.button("Simulate Warning Stage", use_container_width=True):
            st.session_state.load_n, st.session_state.stiffness_pct, st.session_state.crack_pct, st.session_state.vibration_boost, st.session_state.degradation_rate = 560_000.0, 68.0, 28.0, 1.4, 0.01
            st.rerun()
        if b3.button("Simulate Critical Failure Risk", use_container_width=True):
            st.session_state.load_n, st.session_state.stiffness_pct, st.session_state.crack_pct, st.session_state.vibration_boost, st.session_state.degradation_rate = 780_000.0, 44.0, 52.0, 1.85, 0.02
            st.rerun()

        m_cols = st.columns(5)
        m_cols[0].metric("Applied Load", f"{scenario.load_n:,.0f} N")
        m_cols[1].metric("Stiffness", f"{scenario.stiffness_pct:.0f}%")
        m_cols[2].metric("Crack Severity", f"{scenario.crack_pct:.0f}%")
        m_cols[3].metric("Projected Peak (+15)", f"{pred_15:.2f} mm")
        m_cols[4].metric("Safety Condition", sev)
        render_3d_twin(scenario.structure_type, latest_row, scenario, warning_info)

    elif active_page == "7. Structural Health Analysis":
        st.subheader("Structural Warning System & Benchmark Comparison")
        alert_cls = "alert-critical" if sev == "CRITICAL" else ("alert-warning" if sev == "WARNING" else "alert-normal")
        alert_lines = "".join(f"<li><strong>[{a['level']}] {a['source']}:</strong> {a['message']}</li>" for a in warning_info["alerts"])
        st.markdown(f"""<div class="alert-panel {alert_cls}"><strong>System Status: {sev} | Peak Predicted: {warning_info['peak_forecast_disp']} mm | RUL: {warning_info['rul_steps']} steps</strong><ul style="margin:6px 0 0 18px;">{alert_lines}</ul></div>""", unsafe_allow_html=True)

        st.session_state.benchmark_name = st.selectbox("Compare with Literature-Calibrated Reference Profile", list(BENCHMARK_PROFILES.keys()))
        bench_df = generate_benchmark_dataset(st.session_state.benchmark_name, n_steps=min(len(clean_df), 60))
        st.caption(BENCHMARK_PROFILES[st.session_state.benchmark_name]["description"])

        eval_df = train_result["eval_df"]
        fig_cmp = go.Figure()
        fig_cmp.add_trace(go.Scatter(x=eval_df["step"].head(60), y=eval_df["displacement_mm"].head(60), name="Active Digital Twin (Actual)", line=dict(color="#60a5fa", width=2)))
        fig_cmp.add_trace(go.Scatter(x=eval_df["step"].head(60), y=eval_df["predicted_mm"].head(60), name="ML Predicted", line=dict(color="#f43f5e", width=2, dash="dot")))
        fig_cmp.add_trace(go.Scatter(x=bench_df["step"], y=bench_df["displacement_mm"], name=st.session_state.benchmark_name, line=dict(color="#a78bfa", width=2, dash="dash")))
        fig_cmp.update_layout(template="plotly_dark", paper_bgcolor="rgba(15,23,42,0.5)", plot_bgcolor="rgba(7,11,20,0.6)", height=330, margin=dict(l=10, r=10, t=34, b=10), title="Actual vs. Predicted & Benchmark Reference Trajectory")
        st.plotly_chart(fig_cmp, use_container_width=True)

        st.markdown("**Zero-Shot Validation Against Independent Held-Out Structural Dataset**")
        iv1, iv2, iv3, iv4 = st.columns(4)
        iv1.metric("Independent Samples", f"{independent_result['samples']}")
        iv2.metric("Independent MAE", f"{independent_result['mae']:.4f} mm")
        iv3.metric("Independent RMSE", f"{independent_result['rmse']:.4f} mm")
        iv4.metric("Independent R²", f"{independent_result['r2']:.4f}")

        st.markdown("**Commissioning Baseline, Temperature Compensation & Load-Normalized Deviation**")
        cb = st.session_state.commissioning_baseline
        c_cols = st.columns(4)
        c_cols[0].metric("As-Built Compliance", f"{cb['baseline_compliance_mm_per_100kn']} mm/100kN", f"Proof Load {cb['proof_load_n']:,.0f} N")
        c_cols[1].metric("Load-Normalized Deviation", f"{norm_dev['load_normalized_deviation_pct']:+.2f}%", f"{norm_dev['normalized_mm_per_100kn']} mm/100kN")
        c_cols[2].metric("Thermal Deflection Offset", f"{thermal_info['thermal_disp_mm']:+.3f} mm", f"Temp {scenario.temp_c:.1f} °C")
        c_cols[3].metric("Diagnosis (Fault vs Defect)", diagnosis_result["diagnosis"].split(" ")[0], f"Confidence {diagnosis_result['confidence_pct']}%")
        st.info(f"**Cross-Channel Diagnosis ({diagnosis_result['diagnosis']}):** " + " ".join(diagnosis_result["reasons"]))

        st.markdown("**FEM Mesh Convergence Validation (Euler-Bernoulli Cubic Elements, N = 4..64)**")
        st.dataframe(fem_df, use_container_width=True, hide_index=True)

    elif active_page == "8. AI Model Performance":
        st.subheader("AI Model Performance, Time-Series CV & Horizon Backtest")
        k_cols = st.columns(4)
        k_cols[0].metric("Holdout MAE", f"{train_result['mae']:.4f} mm")
        k_cols[1].metric("Holdout RMSE", f"{train_result['rmse']:.4f} mm")
        k_cols[2].metric("Holdout R²", f"{train_result['r2']:.4f}")
        k_cols[3].metric("Training Time", f"{train_result['train_ms']} ms")

        t1, t2 = st.columns(2)
        with t1:
            st.markdown(f"**Walk-Forward TimeSeriesSplit CV (k={cv_result['n_splits']}) — Mean MAE: `{cv_result['mean_mae']} ± {cv_result['std_mae']} mm`**")
            st.dataframe(cv_result["folds_df"], use_container_width=True, hide_index=True)
        with t2:
            st.markdown("**Forecast Accuracy by Horizon (+5 / +10 / +15 Steps)**")
            st.dataframe(horizon_df, use_container_width=True, hide_index=True)

        eval_df = train_result["eval_df"]
        fig_avp = go.Figure()
        fig_avp.add_trace(go.Scatter(x=eval_df["step"], y=eval_df["displacement_mm"], name="Actual (mm)", line=dict(color="#38bdf8", width=2)))
        fig_avp.add_trace(go.Scatter(x=eval_df["step"], y=eval_df["predicted_mm"], name="Predicted (mm)", line=dict(color="#f43f5e", width=2, dash="dot")))
        fig_avp.update_layout(template="plotly_dark", paper_bgcolor="rgba(15,23,42,0.5)", plot_bgcolor="rgba(7,11,20,0.6)", height=310, margin=dict(l=10, r=10, t=34, b=10), title="Chronological Actual vs. Predicted Deformation")
        st.plotly_chart(fig_avp, use_container_width=True)

        st.markdown("**With Transfer Learning vs. Without Transfer Learning Comparison**")
        tf1, tf2, tf3 = st.columns(3)
        tf1.metric("Without Transfer R²", f"{transfer_result['cold_r2']:.4f}", f"MAE {transfer_result['cold_mae']:.4f} mm")
        tf2.metric("With Transfer R²", f"{transfer_result['transfer_r2']:.4f}", f"MAE {transfer_result['transfer_mae']:.4f} mm")
        tf3.metric("Transfer MAE Change", f"{transfer_result['mae_reduction_pct']:+.1f}%", f"{transfer_result['target_adapt_samples']} target adapt rows")
        st.dataframe(transfer_result["summary_df"], use_container_width=True, hide_index=True)

        st.markdown("**Independent Structural Dataset Parity Verification (Unseen Seed & Phase)**")
        ind_eval = independent_result["eval_df"]
        fig_ind = go.Figure()
        fig_ind.add_trace(go.Scatter(x=ind_eval["step"], y=ind_eval["displacement_mm"], name="Independent Actual (mm)", line=dict(color="#a78bfa", width=2)))
        fig_ind.add_trace(go.Scatter(x=ind_eval["step"], y=ind_eval["predicted_mm"], name="Model Zero-Shot Predicted (mm)", line=dict(color="#34d399", width=2, dash="dash")))
        fig_ind.update_layout(template="plotly_dark", paper_bgcolor="rgba(15,23,42,0.5)", plot_bgcolor="rgba(7,11,20,0.6)", height=280, margin=dict(l=10, r=10, t=34, b=10), title=f"Independent Test Set Validation (MAE={independent_result['mae']} mm, R²={independent_result['r2']})")
        st.plotly_chart(fig_ind, use_container_width=True)

    elif active_page == "9. Simulation History":
        st.subheader("Simulation, Sensor & Prediction History")
        uploaded_csv = st.file_uploader("Load Experimental / Lab Telemetry CSV", type=["csv"])
        if uploaded_csv is not None:
            try:
                ext_df = pd.read_csv(uploaded_csv)
                if all(col in ext_df.columns for col in FEATURE_COLUMNS + [TARGET_COLUMN]):
                    if "step" not in ext_df.columns:
                        ext_df["step"] = np.arange(1, len(ext_df) + 1)
                    if "health_index" not in ext_df.columns:
                        ext_df["health_index"] = 85.0
                    st.session_state.history_df = ext_df
                    st.session_state.online_model = None
                    st.session_state.data_version += 1
                    st.success(f"Loaded {len(ext_df)} CSV records.")
                else:
                    st.error(f"CSV must contain: {', '.join(FEATURE_COLUMNS + [TARGET_COLUMN])}")
            except Exception as exc:
                st.error(f"Error reading CSV: {exc}")

        merged = clean_df.merge(train_result["eval_df"][["step", "predicted_mm", "residual_mm"]], on="step", how="left")
        st.markdown("**Sensor & Prediction Ledger**")
        st.dataframe(merged.tail(40).iloc[::-1], use_container_width=True, height=280)
        if st.session_state.prediction_history:
            st.markdown("**Multi-Step Forecast History Log**")
            st.dataframe(pd.DataFrame(st.session_state.prediction_history).iloc[::-1], use_container_width=True, hide_index=True)

    elif active_page == "10. Reports and Export":
        st.subheader("Engineering Validation Reports & Exports")
        report_md = build_engineering_validation_report(
            structure_type=scenario.structure_type,
            scenario=scenario,
            train_result=train_result,
            cv_result=cv_result,
            horizon_df=horizon_df,
            forecast_df=forecast_df,
            warning_info=warning_info,
            benchmark_name=st.session_state.benchmark_name,
            independent_result=independent_result,
            transfer_result=transfer_result,
            diagnosis_result=diagnosis_result,
            fem_df=fem_df,
        )
        st.markdown(report_md)

        e1, e2, e3 = st.columns(3)
        e1.download_button("Download Validation Report (.md)", data=report_md.encode("utf-8"), file_name="ssbt_validation_report.md", mime="text/markdown", use_container_width=True)
        e2.download_button("Download Cleaned Telemetry (.csv)", data=clean_df.to_csv(index=False).encode("utf-8"), file_name="ssbt_telemetry_history.csv", mime="text/csv", use_container_width=True)
        pred_csv = pd.DataFrame(st.session_state.prediction_history).to_csv(index=False).encode("utf-8") if st.session_state.prediction_history else b"empty\n"
        e3.download_button("Download Prediction Log (.csv)", data=pred_csv, file_name="ssbt_prediction_history.csv", mime="text/csv", use_container_width=True)


if __name__ == "__main__":
    main()
