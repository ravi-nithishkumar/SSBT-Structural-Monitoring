"""
Smart Structure — Self-Learning Deformation Prediction System (SSBT Digital Twin)
10-Section Structural Health Monitoring & Predictive Maintenance Dashboard
"""

from __future__ import annotations

from datetime import datetime, timezone

import numpy as np
import pandas as pd
import plotly.graph_objects as go
import streamlit as st

from model_engine import (
    CRITICAL_DISPLACEMENT_LIMIT_MM,
    CRITICAL_VIBRATION_MMS,
    SAFE_DISPLACEMENT_LIMIT_MM,
    WARNING_VIBRATION_MMS,
    DamageScenario,
    append_sensor_batch,
    build_structural_heatmap,
    evaluate_sensor_health,
    evaluate_warnings,
    forecast_future_deformation,
    generate_baseline_history,
    train_self_learning_model,
)

st.set_page_config(
    page_title="SSBT Digital Twin | Smart Structure SHM",
    page_icon="🌉",
    layout="wide",
    initial_sidebar_state="expanded",
)

# Custom cyber-industrial SHM theme styling matching dark control room aesthetics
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
      .alert-panel {
        border-radius: 14px;
        padding: 16px 20px;
        margin-bottom: 14px;
      }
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
        st.session_state.history_df = generate_baseline_history(n_steps=80, seed=101)
    if "model_choice" not in st.session_state:
        st.session_state.model_choice = "Random Forest"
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


def build_3d_structure_figure(
    displacement_mm: float,
    crack_pct: float,
    load_kn: float,
) -> go.Figure:
    """Create interactive 3D deflected bridge-truss Digital Twin."""
    n_bays = 12
    x = np.linspace(0, 100, n_bays + 1)
    # Exaggerate mm deflection cleanly in meters for 3D visual intuition
    sag_scale = min(4.2, displacement_mm * 0.22)
    deflection = -sag_scale * np.sin(np.pi * (x / 100.0))

    y_front = np.zeros_like(x)
    y_back = np.full_like(x, 12.0)
    z_deck = deflection
    z_top = 8.0 + deflection * 0.85

    stress_intensity = np.sin(np.pi * (x / 100.0)) * (displacement_mm / CRITICAL_DISPLACEMENT_LIMIT_MM + crack_pct / 120.0)

    fig = go.Figure()

    # Main deck edges
    for y_pos, name in [(y_front, "Front Girder"), (y_back, "Rear Girder")]:
        fig.add_trace(
            go.Scatter3d(
                x=x,
                y=y_pos,
                z=z_deck,
                mode="lines+markers",
                name=name,
                line=dict(color=stress_intensity, colorscale="Turbo", width=7, cmin=0, cmax=1.2),
                marker=dict(size=5, color=stress_intensity, colorscale="Turbo", cmin=0, cmax=1.2),
                hovertemplate="Span: %{x:.1f}m<br>Deflection Index: %{z:.2f}<extra></extra>",
            )
        )
        # Upper truss chord
        fig.add_trace(
            go.Scatter3d(
                x=x[1:-1],
                y=y_pos[1:-1],
                z=z_top[1:-1],
                mode="lines+markers",
                showlegend=False,
                line=dict(color="#38bdf8", width=4),
                marker=dict(size=3, color="#38bdf8"),
            )
        )

    # Cross-beams & diagonal truss struts
    strut_x, strut_y, strut_z = [], [], []
    for i in range(n_bays + 1):
        strut_x += [x[i], x[i], None]
        strut_y += [0.0, 12.0, None]
        strut_z += [z_deck[i], z_deck[i], None]
        if 0 < i < n_bays:
            strut_x += [x[i], x[i], None, x[i], x[i], None]
            strut_y += [0.0, 0.0, None, 12.0, 12.0, None]
            strut_z += [z_deck[i], z_top[i], None, z_deck[i], z_top[i], None]

    fig.add_trace(
        go.Scatter3d(
            x=strut_x,
            y=strut_y,
            z=strut_z,
            mode="lines",
            name="Cross Bracing & Verticals",
            line=dict(color="rgba(148, 163, 184, 0.6)", width=3),
        )
    )

    # Support piers at ends (x=0, x=100)
    pier_x = [0, 0, None, 0, 0, None, 100, 100, None, 100, 100]
    pier_y = [0, 0, None, 12, 12, None, 0, 0, None, 12, 12]
    pier_z = [0, -10, None, 0, -10, None, 0, -10, None, 0, -10]
    fig.add_trace(
        go.Scatter3d(
            x=pier_x,
            y=pier_y,
            z=pier_z,
            mode="lines",
            name="Support Piers",
            line=dict(color="#64748b", width=8),
        )
    )

    # Midspan applied load marker
    fig.add_trace(
        go.Scatter3d(
            x=[50, 50],
            y=[6, 6],
            z=[z_deck[6] + 4.5, z_deck[6] + 0.4],
            mode="lines+markers+text",
            text=[f"Load {load_kn:.0f} kN", ""],
            textposition="top center",
            name="Applied Midspan Load",
            line=dict(color="#f43f5e", width=6),
            marker=dict(size=6, color="#f43f5e"),
        )
    )

    fig.update_layout(
        template="plotly_dark",
        paper_bgcolor="rgba(0,0,0,0)",
        plot_bgcolor="rgba(0,0,0,0)",
        margin=dict(l=0, r=0, t=25, b=0),
        height=430,
        scene=dict(
            xaxis=dict(title="Span Length (m)", backgroundcolor="#070b14", gridcolor="#1e293b"),
            yaxis=dict(title="Deck Width (m)", backgroundcolor="#070b14", gridcolor="#1e293b"),
            zaxis=dict(title="Vertical Profile", range=[-10, 11], backgroundcolor="#070b14", gridcolor="#1e293b"),
            aspectmode="manual",
            aspectratio=dict(x=2.3, y=0.7, z=0.8),
        ),
        legend=dict(orientation="h", yanchor="bottom", y=1.01, x=0.01),
    )
    return fig


def build_fft_spectrum(vibration_mms: float, crack_pct: float) -> go.Figure:
    """Synthesize modal vibration waveform FFT spectrum for sensor diagnostics."""
    fs = 200.0
    t = np.linspace(0, 2.0, int(fs * 2), endpoint=False)
    fundamental_hz = max(4.2, 11.5 - crack_pct * 0.07)
    signal = (
        vibration_mms * 0.72 * np.sin(2 * np.pi * fundamental_hz * t)
        + vibration_mms * 0.35 * np.sin(2 * np.pi * (fundamental_hz * 2.1) * t)
    )
    freqs = np.fft.rfftfreq(len(t), d=1.0 / fs)
    amps = np.abs(np.fft.rfft(signal)) * (2.0 / len(t))

    fig = go.Figure()
    fig.add_trace(
        go.Scatter(
            x=freqs,
            y=amps,
            mode="lines",
            fill="tozeroy",
            line=dict(color="#22d3ee", width=2),
            name="Modal PSD",
        )
    )
    fig.update_layout(
        template="plotly_dark",
        paper_bgcolor="rgba(15,23,42,0.5)",
        plot_bgcolor="rgba(7,11,20,0.6)",
        height=260,
        margin=dict(l=10, r=10, t=34, b=10),
        title="Vibration Frequency Spectrum (FFT)",
        xaxis_title="Frequency (Hz)",
        yaxis_title="Amplitude (mm/s)",
        xaxis=dict(range=[0, 50]),
    )
    return fig


def main() -> None:
    init_session_state()

    # Sidebar — Section 6 & 4 Quick Controls
    with st.sidebar:
        st.header("🎛️ Twin & Damage Controls")
        st.caption("Simulate damage conditions and feed real-time sensor batches to retrain the ML model.")

        model_choice = st.selectbox(
            "Self-Learning AI Model",
            ["Random Forest", "XGBoost"],
            index=0 if st.session_state.model_choice == "Random Forest" else 1,
        )
        st.session_state.model_choice = model_choice

        st.subheader("Structural Damage Scenarios")
        preset_col1, preset_col2 = st.columns(2)
        if preset_col1.button("Nominal Preset", use_container_width=True):
            st.session_state.load_kn = 360.0
            st.session_state.stiffness_pct = 95.0
            st.session_state.crack_pct = 5.0
            st.session_state.vibration_boost = 1.0
            st.session_state.degradation_rate = 0.002
        if preset_col2.button("Damage Preset", use_container_width=True):
            st.session_state.load_kn = 640.0
            st.session_state.stiffness_pct = 58.0
            st.session_state.crack_pct = 42.0
            st.session_state.vibration_boost = 1.65
            st.session_state.degradation_rate = 0.015

        st.session_state.crack_pct = st.slider("Crack Development (%)", 0.0, 85.0, float(st.session_state.crack_pct), 1.0)
        st.session_state.stiffness_pct = st.slider("Effective Stiffness (%)", 30.0, 100.0, float(st.session_state.stiffness_pct), 1.0)
        st.session_state.load_kn = st.slider("Applied Load (kN)", 120.0, 850.0, float(st.session_state.load_kn), 10.0)
        st.session_state.vibration_boost = st.slider("Abnormal Vibration Multiplier", 0.7, 2.5, float(st.session_state.vibration_boost), 0.05)
        st.session_state.degradation_rate = st.slider("Time Degradation Rate", 0.0, 0.03, float(st.session_state.degradation_rate), 0.001, format="%.3f")

        st.divider()
        st.subheader("🔄 Live Sensor Ingestion")
        if st.button("Ingest +10 Sensor Steps & Retrain", type="primary", use_container_width=True):
            scenario = DamageScenario(
                load_kn=st.session_state.load_kn,
                stiffness_pct=st.session_state.stiffness_pct,
                crack_pct=st.session_state.crack_pct,
                vibration_boost=st.session_state.vibration_boost,
                degradation_rate=st.session_state.degradation_rate,
            )
            st.session_state.history_df = append_sensor_batch(st.session_state.history_df, scenario, batch_size=10)
            st.session_state.last_retrained = datetime.now(timezone.utc).strftime("%H:%M:%S UTC")

        if st.button("Ingest +25 Stress Batch", use_container_width=True):
            scenario = DamageScenario(
                load_kn=st.session_state.load_kn,
                stiffness_pct=st.session_state.stiffness_pct,
                crack_pct=st.session_state.crack_pct,
                vibration_boost=st.session_state.vibration_boost,
                degradation_rate=st.session_state.degradation_rate,
            )
            st.session_state.history_df = append_sensor_batch(st.session_state.history_df, scenario, batch_size=25)
            st.session_state.last_retrained = datetime.now(timezone.utc).strftime("%H:%M:%S UTC")

        if st.button("Reset Baseline History", use_container_width=True):
            st.session_state.history_df = generate_baseline_history(n_steps=80, seed=101)
            st.session_state.last_retrained = datetime.now(timezone.utc).strftime("%H:%M:%S UTC")

    scenario = DamageScenario(
        load_kn=st.session_state.load_kn,
        stiffness_pct=st.session_state.stiffness_pct,
        crack_pct=st.session_state.crack_pct,
        vibration_boost=st.session_state.vibration_boost,
        degradation_rate=st.session_state.degradation_rate,
    )

    history_df: pd.DataFrame = st.session_state.history_df
    train_result = train_self_learning_model(history_df, model_choice=st.session_state.model_choice)
    forecast_df = forecast_future_deformation(train_result["model"], history_df, scenario, horizon=15)
    warning_info = evaluate_warnings(history_df, forecast_df, scenario)

    latest_row = history_df.iloc[-1]
    sensor_cards = evaluate_sensor_health(latest_row)

    # =========================================================================
    # 1. SSBT DIGITAL TWIN HEADER
    # =========================================================================
    sev = warning_info["severity"]
    badge_cls = "badge-critical" if sev == "CRITICAL" else ("badge-warning" if sev == "WARNING" else "badge-nominal")

    st.markdown(
        f"""
        <div class="shm-hero">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
            <div>
              <div style="font-size:0.8rem; color:#38bdf8; font-weight:700; letter-spacing:0.08em;">
                1. SSBT DIGITAL TWIN // SELF-LEARNING SHM SYSTEM
              </div>
              <h1 style="margin:4px 0 4px 0; font-size:1.85rem;">Smart Structure — Deformation Prediction &amp; Fault Twin</h1>
              <p style="margin:0; color:#cbd5e1; font-size:0.95rem;">
                Real-time strain, displacement, vibration, and load telemetry coupled with incremental {train_result["model_label"]} forecasting.
              </p>
            </div>
            <span class="shm-badge {badge_cls}">SYSTEM STATUS: {sev}</span>
          </div>
        </div>
        """,
        unsafe_allow_html=True,
    )

    k1, k2, k3, k4, k5 = st.columns(5)
    k1.metric("Structural Health Index", f"{latest_row['health_index']:.1f} / 100")
    k2.metric("Current Deflection", f"{latest_row['displacement_mm']:.2f} mm", f"Limit {SAFE_DISPLACEMENT_LIMIT_MM:.0f} mm")
    k3.metric("Model R² Accuracy", f"{train_result['r2']:.4f}")
    k4.metric("Active Sensor Samples", f"{train_result['sample_count']}")
    k5.metric("Estimated RUL", f"{warning_info['rul_steps']} steps")

    # =========================================================================
    # 2. INTERACTIVE 3D STRUCTURE
    # =========================================================================
    st.subheader("2. Interactive 3D Structure")
    col_3d, col_gauge = st.columns([2.2, 1.0])
    with col_3d:
        fig_3d = build_3d_structure_figure(
            displacement_mm=float(latest_row["displacement_mm"]),
            crack_pct=scenario.crack_pct,
            load_kn=float(latest_row["load_kn"]),
        )
        st.plotly_chart(fig_3d, use_container_width=True)

    with col_gauge:
        fig_dial = go.Figure(
            go.Indicator(
                mode="gauge+number+delta",
                value=float(latest_row["displacement_mm"]),
                delta={"reference": SAFE_DISPLACEMENT_LIMIT_MM, "increasing": {"color": "#f87171"}},
                title={"text": "Midspan Deflection (mm)"},
                gauge={
                    "axis": {"range": [0, 24]},
                    "bar": {"color": "#06b6d4"},
                    "steps": [
                        {"range": [0, SAFE_DISPLACEMENT_LIMIT_MM], "color": "rgba(16,185,129,0.22)"},
                        {"range": [SAFE_DISPLACEMENT_LIMIT_MM, CRITICAL_DISPLACEMENT_LIMIT_MM], "color": "rgba(245,158,11,0.25)"},
                        {"range": [CRITICAL_DISPLACEMENT_LIMIT_MM, 24], "color": "rgba(239,68,68,0.28)"},
                    ],
                    "threshold": {"line": {"color": "#ef4444", "width": 3}, "value": CRITICAL_DISPLACEMENT_LIMIT_MM},
                },
            )
        )
        fig_dial.update_layout(template="plotly_dark", paper_bgcolor="rgba(15,23,42,0.5)", height=250, margin=dict(l=15, r=15, t=40, b=10))
        st.plotly_chart(fig_dial, use_container_width=True)
        st.info(
            f"**Damage State:** Stiffness `{latest_row['stiffness_ratio']*100:.1f}%` • Crack `{scenario.crack_pct:.0f}%` • Load `{latest_row['load_kn']:.0f} kN`"
        )

    # =========================================================================
    # 3. LIVE SENSOR MONITORING
    # =========================================================================
    st.subheader("3. Live Sensor Monitoring")
    s_cols = st.columns(4)
    for col_box, sensor in zip(s_cols, sensor_cards):
        col_box.metric(sensor["sensor"], sensor["reading"], f"{sensor['channel']} • {sensor['status']}")

    wave_col, fft_col = st.columns([1.4, 1.0])
    with wave_col:
        recent_w = history_df.tail(45)
        fig_wave = go.Figure()
        fig_wave.add_trace(go.Scatter(x=recent_w["step"], y=recent_w["microstrain"], name="Strain (µε)", line=dict(color="#10b981", width=2)))
        fig_wave.add_trace(go.Scatter(x=recent_w["step"], y=recent_w["vibration_mms"] * 45, name="Vibration (scaled ×45)", line=dict(color="#38bdf8", width=2)))
        fig_wave.update_layout(
            template="plotly_dark",
            paper_bgcolor="rgba(15,23,42,0.5)",
            plot_bgcolor="rgba(7,11,20,0.6)",
            height=260,
            margin=dict(l=10, r=10, t=34, b=10),
            title="Live Strain & Vibration Telemetry Channels",
            xaxis_title="Simulation Step",
        )
        st.plotly_chart(fig_wave, use_container_width=True)

    with fft_col:
        st.plotly_chart(build_fft_spectrum(float(latest_row["vibration_mms"]), scenario.crack_pct), use_container_width=True)

    # =========================================================================
    # 4 & 5. AI SELF-LEARNING ENGINE + FUTURE DEFORMATION PREDICTION
    # =========================================================================
    st.subheader("4. AI Self-Learning Engine & 5. Future Deformation Prediction (+5 / +10 / +15 Steps)")
    ai_col1, ai_col2, ai_col3, ai_col4 = st.columns(4)
    ai_col1.metric("Active Regressor", train_result["model_label"], f"Trained in {train_result['train_ms']} ms")
    pred_5 = float(forecast_df.loc[forecast_df["horizon_offset"] == 5, "predicted_mm"].iloc[0])
    pred_10 = float(forecast_df.loc[forecast_df["horizon_offset"] == 10, "predicted_mm"].iloc[0])
    pred_15 = float(forecast_df.loc[forecast_df["horizon_offset"] == 15, "predicted_mm"].iloc[0])
    cur_d = float(latest_row["displacement_mm"])
    ai_col2.metric("+5 Steps Forecast", f"{pred_5:.2f} mm", f"{pred_5 - cur_d:+.2f} mm vs current")
    ai_col3.metric("+10 Steps Forecast", f"{pred_10:.2f} mm", f"{pred_10 - cur_d:+.2f} mm vs current")
    ai_col4.metric("+15 Steps Forecast", f"{pred_15:.2f} mm", f"{pred_15 - cur_d:+.2f} mm vs current")

    st.caption(f"Self-Learning Status: **ACTIVE & SYNCHRONIZED** • Last Retrain: `{st.session_state.last_retrained}` • Features: Load, Stiffness, Strain, Vibration, Crack Index, Previous Displacement")

    recent_hist = history_df.tail(30)
    fig_forecast = go.Figure()
    fig_forecast.add_trace(
        go.Scatter(
            x=recent_hist["step"],
            y=recent_hist["displacement_mm"],
            mode="lines+markers",
            name="Historical Actual Deformation",
            line=dict(color="#38bdf8", width=2.5),
        )
    )
    fig_forecast.add_trace(
        go.Scatter(
            x=forecast_df["step"],
            y=forecast_df["predicted_mm"],
            mode="lines+markers",
            name="Predicted Future Deformation (Next 15 Steps)",
            line=dict(color="#f59e0b", width=3, dash="dash"),
        )
    )
    fig_forecast.add_trace(
        go.Scatter(
            x=list(forecast_df["step"]) + list(forecast_df["step"][::-1]),
            y=list(forecast_df["upper_bound_mm"]) + list(forecast_df["lower_bound_mm"][::-1]),
            fill="toself",
            fillcolor="rgba(245, 158, 11, 0.16)",
            line=dict(color="rgba(255,255,255,0)"),
            name="95% Prediction Band",
        )
    )
    fig_forecast.add_hline(y=SAFE_DISPLACEMENT_LIMIT_MM, line_dash="dot", line_color="#fbbf24", annotation_text="Warning (12 mm)")
    fig_forecast.add_hline(y=CRITICAL_DISPLACEMENT_LIMIT_MM, line_dash="dot", line_color="#ef4444", annotation_text="Critical (18 mm)")
    fig_forecast.update_layout(
        template="plotly_dark",
        paper_bgcolor="rgba(15,23,42,0.5)",
        plot_bgcolor="rgba(7,11,20,0.6)",
        height=330,
        margin=dict(l=10, r=10, t=36, b=10),
        title="Current vs. Future Multi-Step Deformation Forecast (+5, +10, +15 Steps)",
        xaxis_title="Simulation Step",
        yaxis_title="Deformation (mm)",
    )
    st.plotly_chart(fig_forecast, use_container_width=True)

    # =========================================================================
    # 6. STRUCTURAL DAMAGE SIMULATION SUMMARY
    # =========================================================================
    st.subheader("6. Structural Damage Simulation Active Profile")
    dmg_cols = st.columns(5)
    dmg_cols[0].metric("Crack Development", f"{scenario.crack_pct:.0f}%")
    dmg_cols[1].metric("Nominal Stiffness", f"{scenario.stiffness_pct:.0f}%")
    dmg_cols[2].metric("Excessive Load", f"{scenario.load_kn:.0f} kN")
    dmg_cols[3].metric("Vibration Factor", f"{scenario.vibration_boost:.2f}x")
    dmg_cols[4].metric("Degradation Rate", f"{scenario.degradation_rate:.3f}/step")

    # =========================================================================
    # 7. ACTUAL VS. PREDICTED ANALYSIS & STRUCTURAL HEATMAP
    # =========================================================================
    st.subheader("7. Actual vs. Predicted Analysis & Structural Heatmap")
    avp_col, heat_col = st.columns(2)
    eval_df: pd.DataFrame = train_result["eval_df"]

    with avp_col:
        fig_avp = go.Figure()
        fig_avp.add_trace(go.Scatter(x=eval_df["step"], y=eval_df["displacement_mm"], name="Actual (mm)", line=dict(color="#60a5fa", width=2)))
        fig_avp.add_trace(go.Scatter(x=eval_df["step"], y=eval_df["predicted_mm"], name="Predicted (mm)", line=dict(color="#f43f5e", width=2, dash="dot")))
        fig_avp.update_layout(
            template="plotly_dark",
            paper_bgcolor="rgba(15,23,42,0.5)",
            plot_bgcolor="rgba(7,11,20,0.6)",
            height=330,
            margin=dict(l=10, r=10, t=36, b=10),
            title="Actual vs. Predicted Deformation Overlay",
            xaxis_title="Step",
            yaxis_title="Deflection (mm)",
        )
        st.plotly_chart(fig_avp, use_container_width=True)

    with heat_col:
        heat_z, node_labels, heat_steps = build_structural_heatmap(history_df)
        fig_heat = go.Figure(
            data=go.Heatmap(
                z=heat_z,
                x=[str(s) for s in heat_steps],
                y=node_labels,
                colorscale="Turbo",
                colorbar=dict(title="mm"),
            )
        )
        fig_heat.update_layout(
            template="plotly_dark",
            paper_bgcolor="rgba(15,23,42,0.5)",
            plot_bgcolor="rgba(7,11,20,0.6)",
            height=330,
            margin=dict(l=10, r=10, t=36, b=10),
            title="Spatial-Temporal Structural Deformation Heatmap",
            xaxis_title="Recent Simulation Steps",
            yaxis_title="Span Node",
        )
        st.plotly_chart(fig_heat, use_container_width=True)

    # =========================================================================
    # 8. PREDICTIVE WARNING SYSTEM
    # =========================================================================
    st.subheader("8. Predictive Warning System")
    alert_cls = "alert-critical" if sev == "CRITICAL" else ("alert-warning" if sev == "WARNING" else "alert-nominal")
    alert_lines = "".join(
        f"<li><strong>[{a['level']}] {a['source']}:</strong> {a['message']}</li>" for a in warning_info["alerts"]
    )
    st.markdown(
        f"""
        <div class="alert-panel {alert_cls}">
          <div style="font-weight:700; font-size:1.05rem; margin-bottom:6px;">
            Predictive Maintenance Status: {sev} | Peak Predicted Deflection: {warning_info["peak_forecast_disp"]} mm | Remaining Useful Life: {warning_info["rul_steps"]} steps
          </div>
          <ul style="margin:0; padding-left:20px;">{alert_lines}</ul>
        </div>
        """,
        unsafe_allow_html=True,
    )

    vib_hist = history_df.tail(35)
    fig_warn = go.Figure()
    fig_warn.add_trace(go.Scatter(x=vib_hist["step"], y=vib_hist["vibration_mms"], name="Vibration (mm/s)", line=dict(color="#34d399", width=2.5)))
    fig_warn.add_hline(y=WARNING_VIBRATION_MMS, line_dash="dot", line_color="#fbbf24", annotation_text="Warning Threshold")
    fig_warn.add_hline(y=CRITICAL_VIBRATION_MMS, line_dash="dash", line_color="#ef4444", annotation_text="Critical Threshold")
    fig_warn.update_layout(
        template="plotly_dark",
        paper_bgcolor="rgba(15,23,42,0.5)",
        plot_bgcolor="rgba(7,11,20,0.6)",
        height=240,
        margin=dict(l=10, r=10, t=34, b=10),
        title="Vibration Anomaly & Threshold Monitor",
        xaxis_title="Step",
        yaxis_title="Velocity (mm/s)",
    )
    st.plotly_chart(fig_warn, use_container_width=True)

    # =========================================================================
    # 9. MODEL ACCURACY & PERFORMANCE
    # =========================================================================
    st.subheader("9. Model Accuracy & Performance")
    m1, m2, m3, m4 = st.columns(4)
    m1.metric("MAE (Mean Absolute Error)", f"{train_result['mae']:.4f} mm")
    m2.metric("RMSE (Root Mean Sq. Error)", f"{train_result['rmse']:.4f} mm")
    m3.metric("R² Score", f"{train_result['r2']:.4f}")
    m4.metric("Model Family", train_result["model_label"])

    imp_dict = train_result["importances"]
    if imp_dict:
        imp_series = pd.Series(imp_dict).sort_values(ascending=True)
        fig_imp = go.Figure(
            go.Bar(
                x=imp_series.values,
                y=imp_series.index,
                orientation="h",
                marker_color="#06b6d4",
            )
        )
        fig_imp.update_layout(
            template="plotly_dark",
            paper_bgcolor="rgba(15,23,42,0.5)",
            plot_bgcolor="rgba(7,11,20,0.6)",
            height=250,
            margin=dict(l=10, r=10, t=34, b=10),
            title="Self-Learning Feature Importance Drivers",
            xaxis_title="Relative Importance",
        )
        st.plotly_chart(fig_imp, use_container_width=True)

    # =========================================================================
    # 10. SIMULATION HISTORY & REPORTS
    # =========================================================================
    st.subheader("10. Simulation History & Inspection Reports")
    merged_hist = history_df.merge(eval_df[["step", "predicted_mm", "residual_mm"]], on="step", how="left")
    st.dataframe(merged_hist.tail(25).iloc[::-1], use_container_width=True, height=280)

    exp1, exp2 = st.columns(2)
    csv_bytes = merged_hist.to_csv(index=False).encode("utf-8")
    exp1.download_button(
        "Download Telemetry & Prediction CSV",
        data=csv_bytes,
        file_name="ssbt_structural_monitoring_history.csv",
        mime="text/csv",
        use_container_width=True,
    )

    report_md = (
        f"# SSBT Structural Health Inspection Report\n\n"
        f"- **Generated (UTC):** {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S UTC')}\n"
        f"- **Active Model:** {train_result['model_label']} (`MAE={train_result['mae']} mm`, `RMSE={train_result['rmse']} mm`, `R2={train_result['r2']}`)\n"
        f"- **System Status:** {sev} (Estimated RUL: `{warning_info['rul_steps']} steps`)\n"
        f"- **Current Deflection:** `{cur_d:.2f} mm`\n"
        f"- **Predicted Horizons:** `+5 steps = {pred_5:.2f} mm`, `+10 steps = {pred_10:.2f} mm`, `+15 steps = {pred_15:.2f} mm`\n"
    ).encode("utf-8")
    exp2.download_button(
        "Download Engineering Summary (.md)",
        data=report_md,
        file_name="ssbt_inspection_report.md",
        mime="text/markdown",
        use_container_width=True,
    )


if __name__ == "__main__":
    main()
