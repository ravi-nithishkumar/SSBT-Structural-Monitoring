"""
Plotly 3D Digital Twin & Telemetry Visualization builders for Bridge and Building structures.
"""

from __future__ import annotations

from typing import List

import numpy as np
import pandas as pd
import plotly.graph_objects as go


def build_bridge_3d_figure(
    displacement_mm: float,
    crack_pct: float,
    load_n: float,
    critical_limit_mm: float = 18.0,
) -> go.Figure:
    """Create interactive 3D bridge truss & deck figure reacting dynamically to deformation and cracks."""
    n_bays = 12
    x = np.linspace(0, 100, n_bays + 1)
    sag_scale = min(4.2, displacement_mm * 0.22)
    deflection = -sag_scale * np.sin(np.pi * (x / 100.0))

    y_front = np.zeros_like(x)
    y_back = np.full_like(x, 12.0)
    z_deck = deflection
    z_top = 8.0 + deflection * 0.85
    stress_intensity = np.sin(np.pi * (x / 100.0)) * (displacement_mm / critical_limit_mm + crack_pct / 120.0)

    fig = go.Figure()
    for y_pos, name in [(y_front, "Front Girder"), (y_back, "Rear Girder")]:
        fig.add_trace(
            go.Scatter3d(
                x=x, y=y_pos, z=z_deck, mode="lines+markers", name=name,
                line=dict(color=stress_intensity, colorscale="Turbo", width=7, cmin=0, cmax=1.2),
                marker=dict(size=5, color=stress_intensity, colorscale="Turbo", cmin=0, cmax=1.2),
            )
        )
        fig.add_trace(
            go.Scatter3d(
                x=x[1:-1], y=y_pos[1:-1], z=z_top[1:-1], mode="lines+markers",
                showlegend=False, line=dict(color="#38bdf8", width=4), marker=dict(size=3, color="#38bdf8"),
            )
        )

    strut_x, strut_y, strut_z = [], [], []
    for i in range(n_bays + 1):
        strut_x += [x[i], x[i], None]
        strut_y += [0.0, 12.0, None]
        strut_z += [z_deck[i], z_deck[i], None]
        if 0 < i < n_bays:
            strut_x += [x[i], x[i], None, x[i], x[i], None]
            strut_y += [0.0, 0.0, None, 12.0, 12.0, None]
            strut_z += [z_deck[i], z_top[i], None, z_deck[i], z_top[i], None]

    fig.add_trace(go.Scatter3d(x=strut_x, y=strut_y, z=strut_z, mode="lines", name="Cross Bracing", line=dict(color="rgba(148,163,184,0.6)", width=3)))
    fig.add_trace(go.Scatter3d(x=[0, 0, None, 0, 0, None, 100, 100, None, 100, 100], y=[0, 0, None, 12, 12, None, 0, 0, None, 12, 12], z=[0, -10, None, 0, -10, None, 0, -10, None, 0, -10], mode="lines", name="Support Piers", line=dict(color="#64748b", width=8)))
    fig.add_trace(go.Scatter3d(x=[50, 50], y=[6, 6], z=[z_deck[6] + 4.5, z_deck[6] + 0.4], mode="lines+markers+text", text=[f"Load {load_n:,.0f} N", ""], textposition="top center", name="Midspan Load", line=dict(color="#f43f5e", width=6), marker=dict(size=6, color="#f43f5e")))

    if crack_pct >= 20.0:
        fig.add_trace(go.Scatter3d(x=[42, 50, 58], y=[6, 6, 6], z=[z_deck[5], z_deck[6], z_deck[7]], mode="markers+text", text=["Crack Zone", "", ""], name="Damaged / Crack Zone", marker=dict(size=9, color="#ef4444", symbol="diamond")))

    fig.update_layout(
        template="plotly_dark", paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)",
        margin=dict(l=0, r=0, t=25, b=0), height=420,
        scene=dict(
            xaxis=dict(title="Span Length (m)", backgroundcolor="#070b14", gridcolor="#1e293b"),
            yaxis=dict(title="Deck Width (m)", backgroundcolor="#070b14", gridcolor="#1e293b"),
            zaxis=dict(title="Vertical Profile", range=[-10, 11], backgroundcolor="#070b14", gridcolor="#1e293b"),
            aspectmode="manual", aspectratio=dict(x=2.3, y=0.7, z=0.8),
        ),
        legend=dict(orientation="h", yanchor="bottom", y=1.01, x=0.01),
    )
    return fig


def build_building_3d_figure(
    displacement_mm: float,
    crack_pct: float,
    load_n: float,
    critical_limit_mm: float = 15.0,
) -> go.Figure:
    """Create interactive 3D 6-story structural building frame reacting dynamically to lateral drift and floor load."""
    n_floors = 6
    floor_h = 4.0
    width_x = 16.0
    depth_y = 14.0
    sway_scale = min(3.8, displacement_mm * 0.19)

    fig = go.Figure()
    corners = [(0.0, 0.0), (width_x, 0.0), (width_x, depth_y), (0.0, depth_y)]

    # Build 4 main corner columns deflecting smoothly with story height
    for idx, (cx, cy) in enumerate(corners):
        zs = np.array([f * floor_h for f in range(n_floors + 1)])
        drifts = sway_scale * np.power(zs / (n_floors * floor_h), 1.25)
        xs = cx + drifts
        ys = np.full_like(zs, cy)
        stress = (zs / (n_floors * floor_h)) * (displacement_mm / critical_limit_mm + crack_pct / 120.0)

        fig.add_trace(
            go.Scatter3d(
                x=xs, y=ys, z=zs, mode="lines+markers",
                name="Corner Columns" if idx == 0 else None, showlegend=(idx == 0),
                line=dict(color=stress, colorscale="Turbo", width=7, cmin=0, cmax=1.2),
                marker=dict(size=4, color=stress, colorscale="Turbo", cmin=0, cmax=1.2),
            )
        )

    # Story perimeter floor slabs / beams
    beam_x, beam_y, beam_z = [], [], []
    for f in range(1, n_floors + 1):
        z_f = f * floor_h
        dx = sway_scale * ((z_f / (n_floors * floor_h)) ** 1.25)
        ring = [(0 + dx, 0), (width_x + dx, 0), (width_x + dx, depth_y), (0 + dx, depth_y), (0 + dx, 0)]
        for rx, ry in ring:
            beam_x.append(rx)
            beam_y.append(ry)
            beam_z.append(z_f)
        beam_x.append(None)
        beam_y.append(None)
        beam_z.append(None)

    fig.add_trace(go.Scatter3d(x=beam_x, y=beam_y, z=beam_z, mode="lines", name="Floor Slabs & Beams", line=dict(color="#38bdf8", width=4)))

    # Applied lateral + gravity load indicator at roof level
    top_dx = sway_scale
    fig.add_trace(
        go.Scatter3d(
            x=[-5.0, top_dx], y=[depth_y / 2, depth_y / 2], z=[n_floors * floor_h, n_floors * floor_h],
            mode="lines+markers+text", text=[f"Load {load_n:,.0f} N", ""], textposition="top center",
            name="Lateral / Roof Load", line=dict(color="#f43f5e", width=6), marker=dict(size=6, color="#f43f5e"),
        )
    )

    if crack_pct >= 20.0:
        fig.add_trace(go.Scatter3d(x=[sway_scale * 0.35], y=[0.0], z=[floor_h * 2], mode="markers+text", text=["Lower Story Stress Zone"], name="Damage Hotspot", marker=dict(size=9, color="#ef4444", symbol="diamond")))

    fig.update_layout(
        template="plotly_dark", paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)",
        margin=dict(l=0, r=0, t=25, b=0), height=420,
        scene=dict(
            xaxis=dict(title="Frame Width (m)", range=[-6, 22], backgroundcolor="#070b14", gridcolor="#1e293b"),
            yaxis=dict(title="Depth (m)", range=[-2, 16], backgroundcolor="#070b14", gridcolor="#1e293b"),
            zaxis=dict(title="Elevation (m)", range=[0, 27], backgroundcolor="#070b14", gridcolor="#1e293b"),
            aspectmode="manual", aspectratio=dict(x=1.1, y=1.0, z=1.3),
        ),
        legend=dict(orientation="h", yanchor="bottom", y=1.01, x=0.01),
    )
    return fig


def build_deflection_gauge(value_mm: float, safe_limit_mm: float, critical_limit_mm: float) -> go.Figure:
    axis_max = max(24.0, critical_limit_mm * 1.35)
    fig = go.Figure(
        go.Indicator(
            mode="gauge+number+delta",
            value=value_mm,
            delta={"reference": safe_limit_mm, "increasing": {"color": "#f87171"}},
            title={"text": "Peak Deformation (mm)"},
            gauge={
                "axis": {"range": [0, axis_max]},
                "bar": {"color": "#06b6d4"},
                "steps": [
                    {"range": [0, safe_limit_mm], "color": "rgba(16,185,129,0.22)"},
                    {"range": [safe_limit_mm, critical_limit_mm], "color": "rgba(245,158,11,0.25)"},
                    {"range": [critical_limit_mm, axis_max], "color": "rgba(239,68,68,0.28)"},
                ],
                "threshold": {"line": {"color": "#ef4444", "width": 3}, "value": critical_limit_mm},
            },
        )
    )
    fig.update_layout(template="plotly_dark", paper_bgcolor="rgba(15,23,42,0.5)", height=260, margin=dict(l=15, r=15, t=40, b=10))
    return fig


def build_fft_spectrum(vibration_mms: float, crack_pct: float) -> go.Figure:
    fs = 200.0
    t = np.linspace(0, 2.0, int(fs * 2), endpoint=False)
    fundamental_hz = max(4.2, 11.5 - crack_pct * 0.07)
    signal = (
        vibration_mms * 0.72 * np.sin(2 * np.pi * fundamental_hz * t)
        + vibration_mms * 0.35 * np.sin(2 * np.pi * (fundamental_hz * 2.1) * t)
    )
    freqs = np.fft.rfftfreq(len(t), d=1.0 / fs)
    amps = np.abs(np.fft.rfft(signal)) * (2.0 / len(t))

    fig = go.Figure(go.Scatter(x=freqs, y=amps, mode="lines", fill="tozeroy", line=dict(color="#22d3ee", width=2), name="Modal PSD"))
    fig.update_layout(
        template="plotly_dark", paper_bgcolor="rgba(15,23,42,0.5)", plot_bgcolor="rgba(7,11,20,0.6)",
        height=260, margin=dict(l=10, r=10, t=34, b=10),
        title="Vibration Frequency Spectrum (FFT - Simulated)",
        xaxis_title="Frequency (Hz)", yaxis_title="Amplitude (mm/s)", xaxis=dict(range=[0, 50]),
    )
    return fig


def build_forecast_figure(clean_df: pd.DataFrame, forecast_df: pd.DataFrame, safe_lim: float, crit_lim: float) -> go.Figure:
    recent_hist = clean_df.tail(30)
    fig = go.Figure()
    fig.add_trace(go.Scatter(x=recent_hist["step"], y=recent_hist["displacement_mm"], mode="lines+markers", name="Actual Deformation (mm)", line=dict(color="#38bdf8", width=2.5)))
    fig.add_trace(go.Scatter(x=forecast_df["step"], y=forecast_df["predicted_mm"], mode="lines+markers", name="Predicted (+5 / +10 / +15 Steps)", line=dict(color="#f59e0b", width=3, dash="dash")))
    fig.add_trace(go.Scatter(
        x=list(forecast_df["step"]) + list(forecast_df["step"][::-1]),
        y=list(forecast_df["upper_bound_mm"]) + list(forecast_df["lower_bound_mm"][::-1]),
        fill="toself", fillcolor="rgba(245, 158, 11, 0.16)", line=dict(color="rgba(255,255,255,0)"),
        name="Calibrated 95% Uncertainty",
    ))
    fig.add_hline(y=safe_lim, line_dash="dot", line_color="#fbbf24", annotation_text=f"Warning ({safe_lim:.0f} mm)")
    fig.add_hline(y=crit_lim, line_dash="dot", line_color="#ef4444", annotation_text=f"Critical ({crit_lim:.0f} mm)")
    fig.update_layout(
        template="plotly_dark", paper_bgcolor="rgba(15,23,42,0.5)", plot_bgcolor="rgba(7,11,20,0.6)",
        height=330, margin=dict(l=10, r=10, t=36, b=10),
        title="Future Deformation Prediction & Uncertainty Band", xaxis_title="Simulation Step", yaxis_title="Deformation (mm)",
    )
    return fig
