"""
Smart Structure — Self-Learning Deformation Prediction System (SSBT Digital Twin)
Includes genuine online learning (`SGDRegressor.partial_fit`), documented batch retraining,
walk-forward TimeSeriesSplit CV, 5/10/15-step forecast accuracy testing, benchmark dataset
comparison, sensor fault/imputation handling, and a detailed engineering validation report.
"""

from __future__ import annotations

from datetime import datetime, timezone

import numpy as np
import pandas as pd
import plotly.graph_objects as go
import streamlit as st

from model_engine import (
    BENCHMARK_PROFILES,
    CRITICAL_DISPLACEMENT_LIMIT_MM,
    CRITICAL_VIBRATION_MMS,
    FEATURE_COLUMNS,
    SAFE_DISPLACEMENT_LIMIT_MM,
    TARGET_COLUMN,
    WARNING_VIBRATION_MMS,
    DamageScenario,
    append_sensor_batch,
    build_engineering_validation_report,
    build_structural_heatmap,
    evaluate_horizon_accuracy,
    evaluate_sensor_health,
    evaluate_warnings,
    forecast_future_deformation,
    generate_baseline_history,
    generate_benchmark_dataset,
    inject_sensor_faults,
    run_timeseries_cv,
    train_self_learning_model,
)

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
        border: 1px solid rgba(6, 182, 212, 0.35);
        border-radius: 16px;
        padding: 20px 24px;
        margin-bottom: 18px;
      }
      .shm-badge {
        display: inline-block;
        padding: 4px 12px;
        border-radius: 999px;
        font-size: 0.78rem;
        font-weight: 700;
        letter-spacing: 0.06em;
        text-transform: uppercase;
      }
      .badge-nominal { background: rgba(16, 185, 129, 0.16); color: #34d399; border: 1px solid rgba(52, 211, 153, 0.45); }
      .badge-warning { background: rgba(245, 158, 11, 0.18); color: #fbbf24; border: 1px solid rgba(251, 191, 36, 0.45); }
      .badge-critical { background: rgba(239, 68, 68, 0.2); color: #f87171; border: 1px solid rgba(248, 113, 113, 0.55); }
      .alert-panel { border-radius: 14px; padding: 16px 20px; margin-bottom: 14px; }
      .alert-critical { background: rgba(127, 29, 29, 0.36); border: 1px solid rgba(248, 113, 113, 0.65); }
      .alert-warning { background: rgba(120, 53, 15, 0.36); border: 1px solid rgba(251, 191, 36, 0.55); }
      .alert-nominal { background: rgba(6, 78, 59, 0.32); border: 1px solid rgba(52, 211, 153, 0.45); }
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


def init_session_state() -> None:
    if "history_df" not in st.session_state:
        st.session_state.history_df = generate_baseline_history(n_steps=90, seed=101)
    if "model_choice" not in st.session_state:
        st.session_state.model_choice = "Online SGD"
    if "online_model" not in st.session_state:
        st.session_state.online_model = None
    if "new_batch_df" not in st.session_state:
        st.session_state.new_batch_df = None
    if "last_retrained" not in st.session_state:
        st.session_state.last_retrained = datetime.now(timezone.utc).strftime("%H:%M:%S UTC")
    if "load_kn" not in st.session_state:
        st.session_state.load_kn = 430.0
    if "stiffness_pct" not in st.session_state:
        st.session_state.stiffness_pct = 90.0
    if "crack_pct" not in st.session_state:
        st.session_state.crack_pct = 10.0
    if "vibration_boost" not in st.session_state:
        st.session_state.vibration_boost = 1.0
    if "degradation_rate" not in st.session_state:
        st.session_state.degradation_rate = 0.004
    if "benchmark_name" not in st.session_state:
        st.session_state.benchmark_name = list(BENCHMARK_PROFILES.keys())[0]


def build_3d_structure_figure(displacement_mm: float, crack_pct: float, load_kn: float) -> go.Figure:
    n_bays = 12
    x = np.linspace(0, 100, n_bays + 1)
    sag_scale = min(4.2, displacement_mm * 0.22)
    deflection = -sag_scale * np.sin(np.pi * (x / 100.0))

    y_front = np.zeros_like(x)
    y_back = np.full_like(x, 12.0)
    z_deck = deflection
    z_top = 8.0 + deflection * 0.85
    stress_intensity = np.sin(np.pi * (x / 100.0)) * (displacement_mm / CRITICAL_DISPLACEMENT_LIMIT_MM + crack_pct / 120.0)

    fig = go.Figure()
    for y_pos, name in [(y_front, "Front Girder"), (y_back, "Rear Girder")]:
        fig.add_trace(
            go.Scatter3d(
                x=x, y=y_pos, z=z_deck, mode="lines+markers", name=name,
                line=dict(color=stress_intensity, colorscale="Turbo", width=7, cmin=0, cmax=1.2),
                marker=dict(size=5, color=stress_intensity, colorscale="Turbo", cmin=0, cmax=1.2),
            )
        )
        fig.add_trace(go.Scatter3d(x=x[1:-1], y=y_pos[1:-1], z=z_top[1:-1], mode="lines+markers", showlegend=False, line=dict(color="#38bdf8", width=4), marker=dict(size=3, color="#38bdf8")))

    strut_x, strut_y, strut_z = [], [], []
    for i in range(n_bays + 1):
        strut_x += [x[i], x[i], None]
        strut_y += [0.0, 12.0, None]
        strut_z += [z_deck[i], z_deck[i], None]
        if 0 < i < n_bays:
            strut_x += [x[i], x[i], None, x[i], x[i], None]
            strut_y += [0.0, 0.0, None, 12.0, 12.0, None]
            strut_z += [z_deck[i], z_top[i], None, z_deck[i], z_top[i], None]

    fig.add_trace(go.Scatter3d(x=strut_x, y=strut_y, z=strut_z, mode="lines", name="Cross Bracing", line=dict(color="rgba(148, 163, 184, 0.6)", width=3)))
    fig.add_trace(go.Scatter3d(x=[0, 0, None, 0, 0, None, 100, 100, None, 100, 100], y=[0, 0, None, 12, 12, None, 0, 0, None, 12, 12], z=[0, -10, None, 0, -10, None, 0, -10, None, 0, -10], mode="lines", name="Support Piers", line=dict(color="#64748b", width=8)))
    fig.add_trace(go.Scatter3d(x=[50, 50], y=[6, 6], z=[z_deck[6] + 4.5, z_deck[6] + 0.4], mode="lines+markers+text", text=[f"Load {load_kn:.0f} kN", ""], textposition="top center", name="Midspan Load", line=dict(color="#f43f5e", width=6), marker=dict(size=6, color="#f43f5e")))

    fig.update_layout(
        template="plotly_dark", paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)", margin=dict(l=0, r=0, t=25, b=0), height=410,
        scene=dict(xaxis=dict(title="Span Length (m)", backgroundcolor="#070b14", gridcolor="#1e293b"), yaxis=dict(title="Width (m)", backgroundcolor="#070b14", gridcolor="#1e293b"), zaxis=dict(title="Vertical Profile", range=[-10, 11], backgroundcolor="#070b14", gridcolor="#1e293b"), aspectmode="manual", aspectratio=dict(x=2.3, y=0.7, z=0.8)),
        legend=dict(orientation="h", yanchor="bottom", y=1.01, x=0.01),
    )
    return fig


def build_fft_spectrum(vibration_mms: float, crack_pct: float) -> go.Figure:
    fs = 200.0
    t = np.linspace(0, 2.0, int(fs * 2), endpoint=False)
    fundamental_hz = max(4.2, 11.5 - crack_pct * 0.07)
    signal = vibration_mms * 0.72 * np.sin(2 * np.pi * fundamental_hz * t) + vibration_mms * 0.35 * np.sin(2 * np.pi * (fundamental_hz * 2.1) * t)
    freqs = np.fft.rfftfreq(len(t), d=1.0 / fs)
    amps = np.abs(np.fft.rfft(signal)) * (2.0 / len(t))

    fig = go.Figure(go.Scatter(x=freqs, y=amps, mode="lines", fill="tozeroy", line=dict(color="#22d3ee", width=2), name="Modal PSD"))
    fig.update_layout(template="plotly_dark", paper_bgcolor="rgba(15,23,42,0.5)", plot_bgcolor="rgba(7,11,20,0.6)", height=260, margin=dict(l=10, r=10, t=34, b=10), title="Vibration Frequency Spectrum (FFT)", xaxis_title="Frequency (Hz)", yaxis_title="Amplitude (mm/s)", xaxis=dict(range=[0, 50]))
    return fig


def main() -> None:
    init_session_state()

    with st.sidebar:
        st.header("🎛️ Twin, ML & Validation Controls")
        st.session_state.model_choice = st.selectbox(
            "Learning Paradigm & Model",
            ["Online SGD", "Random Forest", "XGBoost"],
            index=["Online SGD", "Random Forest", "XGBoost"].index(st.session_state.model_choice),
            help="Online SGD uses partial_fit() incremental weight updates; Random Forest & XGBoost use documented full batch retraining.",
        )

        st.subheader("Structural Damage Controls")
        c1, c2 = st.columns(2)
        if c1.button("Nominal Preset", use_container_width=True):
            st.session_state.load_kn, st.session_state.stiffness_pct, st.session_state.crack_pct, st.session_state.vibration_boost, st.session_state.degradation_rate = 360.0, 95.0, 5.0, 1.0, 0.002
        if c2.button("Damage Preset", use_container_width=True):
            st.session_state.load_kn, st.session_state.stiffness_pct, st.session_state.crack_pct, st.session_state.vibration_boost, st.session_state.degradation_rate = 640.0, 58.0, 42.0, 1.65, 0.015

        st.session_state.crack_pct = st.slider("Crack Development (%)", 0.0, 85.0, float(st.session_state.crack_pct), 1.0)
        st.session_state.stiffness_pct = st.slider("Effective Stiffness (%)", 30.0, 100.0, float(st.session_state.stiffness_pct), 1.0)
        st.session_state.load_kn = st.slider("Applied Load (kN)", 120.0, 850.0, float(st.session_state.load_kn), 10.0)
        st.session_state.vibration_boost = st.slider("Abnormal Vibration Multiplier", 0.7, 2.5, float(st.session_state.vibration_boost), 0.05)
        st.session_state.degradation_rate = st.slider("Time Degradation Rate", 0.0, 0.03, float(st.session_state.degradation_rate), 0.001, format="%.3f")

        st.divider()
        st.subheader("🔄 Stream Ingestion & Fault Lab")
        scenario_btn = DamageScenario(
            load_kn=st.session_state.load_kn, stiffness_pct=st.session_state.stiffness_pct,
            crack_pct=st.session_state.crack_pct, vibration_boost=st.session_state.vibration_boost,
            degradation_rate=st.session_state.degradation_rate,
        )
        if st.button("Ingest +10 Sensor Steps (Online/Batch)", type="primary", use_container_width=True):
            prev_len = len(st.session_state.history_df)
            st.session_state.history_df = append_sensor_batch(st.session_state.history_df, scenario_btn, batch_size=10)
            st.session_state.new_batch_df = st.session_state.history_df.iloc[prev_len:]
            st.session_state.last_retrained = datetime.now(timezone.utc).strftime("%H:%M:%S UTC")

        if st.button("Inject Faults (NaN / Flatline / Spike)", use_container_width=True):
            st.session_state.history_df = inject_sensor_faults(st.session_state.history_df)
            st.session_state.new_batch_df = None

        if st.button("Reset Baseline History", use_container_width=True):
            st.session_state.history_df = generate_baseline_history(n_steps=90, seed=101)
            st.session_state.online_model = None
            st.session_state.new_batch_df = None
            st.session_state.last_retrained = datetime.now(timezone.utc).strftime("%H:%M:%S UTC")

        st.divider()
        st.subheader("📂 Upload Experimental CSV")
        uploaded_csv = st.file_uploader("Upload structural telemetry (.csv)", type=["csv"])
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
                    st.success(f"Loaded {len(ext_df)} experimental records!")
                else:
                    st.error(f"CSV must contain columns: {', '.join(FEATURE_COLUMNS + [TARGET_COLUMN])}")
            except Exception as exc:
                st.error(f"Failed to parse CSV: {exc}")

    scenario = DamageScenario(
        load_kn=st.session_state.load_kn, stiffness_pct=st.session_state.stiffness_pct,
        crack_pct=st.session_state.crack_pct, vibration_boost=st.session_state.vibration_boost,
        degradation_rate=st.session_state.degradation_rate,
    )

    raw_df: pd.DataFrame = st.session_state.history_df
    train_result = train_self_learning_model(
        raw_df, model_choice=st.session_state.model_choice,
        online_model=st.session_state.online_model, new_rows_df=st.session_state.new_batch_df,
    )
    st.session_state.online_model = train_result["online_model"]
    st.session_state.new_batch_df = None

    clean_df: pd.DataFrame = train_result["clean_df"]
    cv_result = run_timeseries_cv(clean_df, model_choice=st.session_state.model_choice, n_splits=5)
    horizon_df = evaluate_horizon_accuracy(clean_df, train_result["model"], horizons=(5, 10, 15))
    forecast_df = forecast_future_deformation(train_result["model"], clean_df, scenario, horizon=15)
    warning_info = evaluate_warnings(clean_df, forecast_df, scenario)

    latest_row = clean_df.iloc[-1]
    sensor_cards = evaluate_sensor_health(latest_row)
    sev = warning_info["severity"]
    badge_cls = "badge-critical" if sev == "CRITICAL" else ("badge-warning" if sev == "WARNING" else "badge-nominal")

    # 1. SSBT DIGITAL TWIN HEADER
    st.markdown(
        f"""
        <div class="shm-hero">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
            <div>
              <div style="font-size:0.8rem; color:#38bdf8; font-weight:700; letter-spacing:0.08em;">
                1. SSBT DIGITAL TWIN // ONLINE LEARNING &amp; VALIDATED SHM
              </div>
              <h1 style="margin:4px 0;">Smart Structure — Self-Learning Deformation Prediction System</h1>
              <p style="margin:0; color:#cbd5e1; font-size:0.94rem;">{train_result["learning_mode"]} • Model: <strong>{train_result["model_label"]}</strong></p>
            </div>
            <span class="shm-badge {badge_cls}">SYSTEM STATUS: {sev}</span>
          </div>
        </div>
        """,
        unsafe_allow_html=True,
    )

    k1, k2, k3, k4, k5 = st.columns(5)
    k1.metric("Structural Health Index", f"{latest_row['health_index']:.1f} / 100")
    k2.metric("Current Deflection", f"{latest_row['displacement_mm']:.2f} mm")
    k3.metric("TimeSeriesSplit Mean R²", f"{cv_result['mean_r2']:.4f}")
    k4.metric("Cleaned Samples", f"{train_result['sample_count']}")
    k5.metric("Estimated RUL", f"{warning_info['rul_steps']} steps")

    # 2. INTERACTIVE 3D STRUCTURE
    st.subheader("2. Interactive 3D Structure")
    col_3d, col_gauge = st.columns([2.2, 1.0])
    with col_3d:
        st.plotly_chart(build_3d_structure_figure(float(latest_row["displacement_mm"]), scenario.crack_pct, float(latest_row["load_kn"])), use_container_width=True)
    with col_gauge:
        fig_dial = go.Figure(go.Indicator(
            mode="gauge+number+delta", value=float(latest_row["displacement_mm"]),
            delta={"reference": SAFE_DISPLACEMENT_LIMIT_MM}, title={"text": "Midspan Deflection (mm)"},
            gauge={"axis": {"range": [0, 24]}, "bar": {"color": "#06b6d4"}, "steps": [
                {"range": [0, SAFE_DISPLACEMENT_LIMIT_MM], "color": "rgba(16,185,129,0.22)"},
                {"range": [SAFE_DISPLACEMENT_LIMIT_MM, CRITICAL_DISPLACEMENT_LIMIT_MM], "color": "rgba(245,158,11,0.25)"},
                {"range": [CRITICAL_DISPLACEMENT_LIMIT_MM, 24], "color": "rgba(239,68,68,0.28)"},
            ], "threshold": {"line": {"color": "#ef4444", "width": 3}, "value": CRITICAL_DISPLACEMENT_LIMIT_MM}},
        ))
        fig_dial.update_layout(template="plotly_dark", paper_bgcolor="rgba(15,23,42,0.5)", height=260, margin=dict(l=15, r=15, t=40, b=10))
        st.plotly_chart(fig_dial, use_container_width=True)

    # 3. LIVE SENSOR MONITORING & FAULT AUDIT
    st.subheader("3. Live Sensor Monitoring, Fault Detection & Missing-Data Handling")
    s_cols = st.columns(4)
    for col_box, sensor in zip(s_cols, sensor_cards):
        col_box.metric(sensor["sensor"], sensor["reading"], f"{sensor['channel']} • {sensor['status']}")

    audit = train_result["fault_audit"]
    if audit["total_faults"] > 0:
        st.warning(f"Sensor Fault Handler Active: {audit['status']} — Recovered {audit['nan_count']} NaNs, {audit['flatline_hits']} flatline hits, and {audit['spike_hits']} physical spikes via linear interpolation & bounding.")
    else:
        st.success("Sensor Fault Handler: ALL CHANNELS CLEAN (0 NaNs, 0 flatline stuck-at faults, 0 spike outliers).")

    wave_col, fft_col = st.columns([1.4, 1.0])
    with wave_col:
        recent_w = clean_df.tail(45)
        fig_wave = go.Figure()
        fig_wave.add_trace(go.Scatter(x=recent_w["step"], y=recent_w["microstrain"], name="Cleaned Strain (µε)", line=dict(color="#10b981", width=2)))
        fig_wave.add_trace(go.Scatter(x=recent_w["step"], y=recent_w["vibration_mms"] * 45, name="Cleaned Vibration (×45)", line=dict(color="#38bdf8", width=2)))
        fig_wave.update_layout(template="plotly_dark", paper_bgcolor="rgba(15,23,42,0.5)", plot_bgcolor="rgba(7,11,20,0.6)", height=260, margin=dict(l=10, r=10, t=34, b=10), title="Cleaned Sensor Telemetry Channels")
        st.plotly_chart(fig_wave, use_container_width=True)
    with fft_col:
        st.plotly_chart(build_fft_spectrum(float(latest_row["vibration_mms"]), scenario.crack_pct), use_container_width=True)

    # 4 & 5. ONLINE/BATCH ENGINE & 5/10/15-STEP FORECAST ACCURACY TESTING
    st.subheader("4. Self-Learning Engine & 5. Multi-Step Forecast Accuracy (+5 / +10 / +15 Steps)")
    pred_5 = float(forecast_df.loc[forecast_df["horizon_offset"] == 5, "predicted_mm"].iloc[0])
    pred_10 = float(forecast_df.loc[forecast_df["horizon_offset"] == 10, "predicted_mm"].iloc[0])
    pred_15 = float(forecast_df.loc[forecast_df["horizon_offset"] == 15, "predicted_mm"].iloc[0])
    cur_d = float(latest_row["displacement_mm"])

    p1, p2, p3, p4 = st.columns(4)
    p1.metric("Active Training Mode", "Online partial_fit" if st.session_state.model_choice == "Online SGD" else "Batch Retrain", f"{train_result['train_ms']} ms")
    p2.metric("+5 Steps Forecast", f"{pred_5:.2f} mm", f"{pred_5 - cur_d:+.2f} mm")
    p3.metric("+10 Steps Forecast", f"{pred_10:.2f} mm", f"{pred_10 - cur_d:+.2f} mm")
    p4.metric("+15 Steps Forecast", f"{pred_15:.2f} mm", f"{pred_15 - cur_d:+.2f} mm")

    f_col1, f_col2 = st.columns([1.45, 1.0])
    with f_col1:
        recent_hist = clean_df.tail(30)
        fig_forecast = go.Figure()
        fig_forecast.add_trace(go.Scatter(x=recent_hist["step"], y=recent_hist["displacement_mm"], name="Historical Actual", line=dict(color="#38bdf8", width=2.5)))
        fig_forecast.add_trace(go.Scatter(x=forecast_df["step"], y=forecast_df["predicted_mm"], name="Forecast (+15 Steps)", line=dict(color="#f59e0b", width=3, dash="dash")))
        fig_forecast.add_hline(y=SAFE_DISPLACEMENT_LIMIT_MM, line_dash="dot", line_color="#fbbf24")
        fig_forecast.add_hline(y=CRITICAL_DISPLACEMENT_LIMIT_MM, line_dash="dot", line_color="#ef4444")
        fig_forecast.update_layout(template="plotly_dark", paper_bgcolor="rgba(15,23,42,0.5)", plot_bgcolor="rgba(7,11,20,0.6)", height=310, margin=dict(l=10, r=10, t=34, b=10), title="Future Deformation Prediction (+5 / +10 / +15)")
        st.plotly_chart(fig_forecast, use_container_width=True)

    with f_col2:
        st.markdown("**Walk-Forward Horizon Backtest Accuracy**")
        st.dataframe(horizon_df, use_container_width=True, hide_index=True)
        fig_hbar = go.Figure(go.Bar(x=[f"+{int(h)} steps" for h in horizon_df["horizon_steps"]], y=horizon_df["rmse_mm"], marker_color=["#34d399", "#38bdf8", "#f59e0b"]))
        fig_hbar.update_layout(template="plotly_dark", paper_bgcolor="rgba(15,23,42,0.5)", plot_bgcolor="rgba(7,11,20,0.6)", height=195, margin=dict(l=10, r=10, t=30, b=10), title="Horizon Error Growth (RMSE mm)")
        st.plotly_chart(fig_hbar, use_container_width=True)

    # 6 & 7. STRUCTURAL HEATMAP & PUBLISHED BENCHMARK COMPARISON
    st.subheader("6. Structural Heatmap & 7. Benchmark Dataset Comparison")
    st.session_state.benchmark_name = st.selectbox("Published SHM Reference Profile for Comparison", list(BENCHMARK_PROFILES.keys()))
    bench_df = generate_benchmark_dataset(st.session_state.benchmark_name, n_steps=min(len(clean_df), 60))
    st.caption(BENCHMARK_PROFILES[st.session_state.benchmark_name]["description"])

    c_bench, c_heat = st.columns(2)
    with c_bench:
        eval_df = train_result["eval_df"]
        fig_cmp = go.Figure()
        fig_cmp.add_trace(go.Scatter(x=eval_df["step"].head(60), y=eval_df["displacement_mm"].head(60), name="Active Digital Twin (Actual)", line=dict(color="#60a5fa", width=2)))
        fig_cmp.add_trace(go.Scatter(x=eval_df["step"].head(60), y=eval_df["predicted_mm"].head(60), name="ML Predicted", line=dict(color="#f43f5e", width=2, dash="dot")))
        fig_cmp.add_trace(go.Scatter(x=bench_df["step"], y=bench_df["displacement_mm"], name=st.session_state.benchmark_name, line=dict(color="#a78bfa", width=2, dash="dash")))
        fig_cmp.update_layout(template="plotly_dark", paper_bgcolor="rgba(15,23,42,0.5)", plot_bgcolor="rgba(7,11,20,0.6)", height=320, margin=dict(l=10, r=10, t=34, b=10), title="SSBT vs. Calibrated Literature Benchmark Trajectory")
        st.plotly_chart(fig_cmp, use_container_width=True)

    with c_heat:
        heat_z, node_labels, heat_steps = build_structural_heatmap(clean_df)
        fig_heat = go.Figure(data=go.Heatmap(z=heat_z, x=[str(s) for s in heat_steps], y=node_labels, colorscale="Turbo", colorbar=dict(title="mm")))
        fig_heat.update_layout(template="plotly_dark", paper_bgcolor="rgba(15,23,42,0.5)", plot_bgcolor="rgba(7,11,20,0.6)", height=320, margin=dict(l=10, r=10, t=34, b=10), title="Spatial-Temporal Structural Deformation Heatmap")
        st.plotly_chart(fig_heat, use_container_width=True)

    # 8. PREDICTIVE WARNING SYSTEM
    st.subheader("8. Predictive Warning System")
    alert_cls = "alert-critical" if sev == "CRITICAL" else ("alert-warning" if sev == "WARNING" else "alert-nominal")
    alert_lines = "".join(f"<li><strong>[{a['level']}] {a['source']}:</strong> {a['message']}</li>" for a in warning_info["alerts"])
    st.markdown(f"""<div class="alert-panel {alert_cls}"><strong>Status: {sev} | Peak Predicted: {warning_info['peak_forecast_disp']} mm | RUL: {warning_info['rul_steps']} steps</strong><ul style="margin:6px 0 0 18px;">{alert_lines}</ul></div>""", unsafe_allow_html=True)

    # 9. TIME-SERIES CROSS-VALIDATION & MODEL PERFORMANCE
    st.subheader("9. Time-Series Cross-Validation (`TimeSeriesSplit`) & Model Metrics")
    m1, m2, m3, m4 = st.columns(4)
    m1.metric("Holdout MAE", f"{train_result['mae']:.4f} mm")
    m2.metric("Holdout RMSE", f"{train_result['rmse']:.4f} mm")
    m3.metric("CV Mean ± Std MAE", f"{cv_result['mean_mae']} ± {cv_result['std_mae']} mm")
    m4.metric("CV Mean R²", f"{cv_result['mean_r2']:.4f}")
    st.dataframe(cv_result["folds_df"], use_container_width=True, hide_index=True)

    # 10. ENGINEERING VALIDATION REPORT & TELEMETRY EXPORT
    st.subheader("10. Engineering Validation Report & Simulation Ledger")
    report_md = build_engineering_validation_report(
        train_result=train_result,
        cv_result=cv_result,
        horizon_df=horizon_df,
        forecast_df=forecast_df,
        warning_info=warning_info,
        benchmark_name=st.session_state.benchmark_name,
    )
    with st.expander("Preview Full Engineering Validation Report", expanded=True):
        st.markdown(report_md)

    exp1, exp2 = st.columns(2)
    exp1.download_button(
        "Download Validation Report (.md)",
        data=report_md.encode("utf-8"),
        file_name="ssbt_engineering_validation_report.md",
        mime="text/markdown",
        use_container_width=True,
    )
    exp2.download_button(
        "Download Cleaned Telemetry CSV",
        data=clean_df.to_csv(index=False).encode("utf-8"),
        file_name="ssbt_cleaned_telemetry.csv",
        mime="text/csv",
        use_container_width=True,
    )


if __name__ == "__main__":
    main()
