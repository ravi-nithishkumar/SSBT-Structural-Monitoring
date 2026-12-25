"""Reproducible runner generating SSBT FEM & baseline transfer validation outputs."""

from __future__ import annotations

import csv
import json
import sys
from pathlib import Path
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parents[2]
BACKEND = ROOT / "backend"
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

from app.services.fem_validation import (
    DEFAULT_INERTIA_M4,
    DEFAULT_LENGTH_M,
    DEFAULT_TIP_LOAD_N,
    DEFAULT_YOUNGS_MODULUS_PA,
    run_mesh_convergence,
    run_noise_missing_data_experiment,
    run_stiffness_degradation_experiment,
    run_transfer_ablation_experiment,
)

OUT_DIR = ROOT / "results" / "validation"


def _write_csv(path: Path, rows: List[Dict[str, Any]]) -> None:
    if not rows:
        return
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)


def _write_line_svg(
    path: Path,
    title: str,
    x_label: str,
    y_label: str,
    x_vals: List[float],
    series: List[Dict[str, Any]],
) -> None:
    """Write a crisp standalone SVG chart (no external matplotlib dependency required)."""
    w, h = 760, 400
    pad_l, pad_r, pad_t, pad_b = 72, 32, 52, 62
    pw, ph = w - pad_l - pad_r, h - pad_t - pad_b

    all_y = [v for s in series for v in s["values"]]
    y_min = min(all_y)
    y_max = max(all_y)
    if abs(y_max - y_min) < 1e-12:
        y_min -= 1.0
        y_max += 1.0
    else:
        margin = 0.08 * (y_max - y_min)
        y_min -= margin
        y_max += margin

    x_min, x_max = min(x_vals), max(x_vals)
    if abs(x_max - x_min) < 1e-12:
        x_max += 1.0

    def sx(x: float) -> float:
        return pad_l + ((x - x_min) / (x_max - x_min)) * pw

    def sy(y: float) -> float:
        return pad_t + ph - ((y - y_min) / (y_max - y_min)) * ph

    lines = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" font-family="Segoe UI, Arial, sans-serif">',
        f'<rect width="{w}" height="{h}" fill="#0a1628"/>',
        f'<text x="{w / 2:.1f}" y="28" fill="#f8fafc" font-size="16" font-weight="600" text-anchor="middle">{title}</text>',
    ]

    # Grid & Y ticks
    for i in range(6):
        frac = i / 5.0
        yv = y_min + frac * (y_max - y_min)
        yy = sy(yv)
        lines.append(f'<line x1="{pad_l}" y1="{yy:.1f}" x2="{w - pad_r}" y2="{yy:.1f}" stroke="#1e293b" stroke-dasharray="4 4"/>')
        lines.append(f'<text x="{pad_l - 8}" y="{yy + 4:.1f}" fill="#94a3b8" font-size="11" text-anchor="end">{yv:.4f}</text>')

    # X ticks
    for xv in x_vals:
        xx = sx(xv)
        lines.append(f'<line x1="{xx:.1f}" y1="{pad_t}" x2="{xx:.1f}" y2="{h - pad_b}" stroke="#1e293b" stroke-dasharray="2 4"/>')
        lines.append(f'<text x="{xx:.1f}" y="{h - pad_b + 18}" fill="#94a3b8" font-size="11" text-anchor="middle">{xv:g}</text>')

    # Axes
    lines.append(f'<line x1="{pad_l}" y1="{pad_t}" x2="{pad_l}" y2="{h - pad_b}" stroke="#64748b" stroke-width="1.5"/>')
    lines.append(f'<line x1="{pad_l}" y1="{h - pad_b}" x2="{w - pad_r}" y2="{h - pad_b}" stroke="#64748b" stroke-width="1.5"/>')
    lines.append(f'<text x="{pad_l + pw / 2:.1f}" y="{h - 18}" fill="#cbd5e1" font-size="12" text-anchor="middle">{x_label}</text>')
    lines.append(f'<text x="18" y="{pad_t + ph / 2:.1f}" fill="#cbd5e1" font-size="12" text-anchor="middle" transform="rotate(-90 18 {pad_t + ph / 2:.1f})">{y_label}</text>')

    # Series
    for idx, s in enumerate(series):
        pts = " ".join(f"{sx(x):.1f},{sy(y):.1f}" for x, y in zip(x_vals, s["values"]))
        dash = f' stroke-dasharray="{s["dash"]}"' if s.get("dash") else ""
        lines.append(f'<polyline fill="none" stroke="{s["color"]}" stroke-width="2.5"{dash} points="{pts}"/>')
        for x, y in zip(x_vals, s["values"]):
            lines.append(f'<circle cx="{sx(x):.1f}" cy="{sy(y):.1f}" r="4" fill="{s["color"]}"/>')
        lx = pad_l + idx * 210
        lines.append(f'<rect x="{lx}" y="38" width="12" height="3" fill="{s["color"]}"/>')
        lines.append(f'<text x="{lx + 18}" y="43" fill="#e2e8f0" font-size="11">{s["label"]}</text>')

    lines.append("</svg>")
    path.write_text("\n".join(lines), encoding="utf-8")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    mesh = run_mesh_convergence(
        DEFAULT_LENGTH_M, DEFAULT_YOUNGS_MODULUS_PA, DEFAULT_TIP_LOAD_N, DEFAULT_INERTIA_M4
    )
    degradation = run_stiffness_degradation_experiment(
        DEFAULT_LENGTH_M, DEFAULT_YOUNGS_MODULUS_PA, DEFAULT_TIP_LOAD_N, DEFAULT_INERTIA_M4
    )
    ablation = run_transfer_ablation_experiment()
    missing = run_noise_missing_data_experiment()

    payload = {
        "parameters": {
            "length_m": DEFAULT_LENGTH_M,
            "youngs_modulus_gpa": DEFAULT_YOUNGS_MODULUS_PA / 1e9,
            "tip_load_n": DEFAULT_TIP_LOAD_N,
            "inertia_m4": DEFAULT_INERTIA_M4,
        },
        "mesh_convergence": mesh,
        "stiffness_degradation": degradation,
        "baseline_transfer_ablation": ablation,
        "noise_and_missing_data": missing,
    }
    (OUT_DIR / "validation_results.json").write_text(json.dumps(payload, indent=2), encoding="utf-8")

    _write_csv(OUT_DIR / "fem_validation_table.csv", mesh)
    _write_csv(OUT_DIR / "stiffness_degradation_table.csv", degradation)
    _write_csv(
        OUT_DIR / "baseline_transfer_comparison.csv",
        [ablation["without_transfer"], ablation["with_transfer"]],
    )
    _write_csv(OUT_DIR / "missing_data_performance_table.csv", missing)

    _write_line_svg(
        OUT_DIR / "mesh_convergence.svg",
        "Cantilever Beam FEM Mesh Convergence (L=0.5m, E=30GPa, P=500N)",
        "Number of Euler-Bernoulli Elements",
        "Tip Deflection (mm)",
        [float(r["n_elements"]) for r in mesh],
        [
            {"label": "FEM Tip Deflection", "values": [r["fem_tip_mm"] for r in mesh], "color": "#22d3ee"},
            {
                "label": "Analytical (2.222222 mm)",
                "values": [r["analytical_tip_mm"] for r in mesh],
                "color": "#f59e0b",
                "dash": "6 4",
            },
        ],
    )

    _write_line_svg(
        OUT_DIR / "stiffness_degradation.svg",
        "Stiffness Degradation Response (100% to 60% EI)",
        "Retained Stiffness (%)",
        "Tip Deflection (mm)",
        [float(r["stiffness_pct"]) for r in degradation],
        [
            {"label": "FEM Tip Deflection", "values": [r["fem_tip_mm"] for r in degradation], "color": "#10b981"},
            {
                "label": "Theoretical (delta0 / alpha)",
                "values": [r["theoretical_tip_mm"] for r in degradation],
                "color": "#a78bfa",
                "dash": "6 4",
            },
        ],
    )

    md_lines = [
        "# SSBT FEM & Baseline Transfer Validation Summary",
        "",
        "## 1. FEM Mesh Convergence Table",
        "| Elements | Nodes | Free DOFs | Analytical (mm) | FEM (mm) | Abs Error (mm) | Rel Error (%) |",
        "|---:|---:|---:|---:|---:|---:|---:|",
        *[
            f"| {r['n_elements']} | {r['n_nodes']} | {r['free_dof']} | {r['analytical_tip_mm']:.6f} | {r['fem_tip_mm']:.6f} | {r['abs_error_mm']:.3e} | {r['rel_error_pct']:.3e} |"
            for r in mesh
        ],
        "",
        "## 2. Commissioning Calibration & Transfer",
        f"- Construction Baseline: `{ablation['transfer_summary']['construction_baseline_mm']:.6f} mm`",
        f"- Commissioning Mean: `{ablation['transfer_summary']['commissioning_mean_mm']:.6f} mm`",
        f"- Calibration Factor: `{ablation['transfer_summary']['calibration_factor']:.6f}`",
        f"- Transferred Operational Baseline: `{ablation['transfer_summary']['transferred_operational_baseline_mm']:.6f} mm`",
        "",
        "## 3. With-Transfer vs Without-Transfer Ablation (seed=42)",
        "| Mode | Baseline (mm) | Mean Healthy Dev (mm) | Mean Healthy Dev (%) | False Alarm (%) | Missed Det (%) | Accuracy (%) | Healthy MAE (mm) | Healthy RMSE (mm) |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---:|",
        *[
            f"| {m['mode']} | {m['baseline_mm']:.6f} | {m['mean_healthy_deviation_mm']:.6f} | {m['mean_healthy_deviation_pct']:.4f} | {m['false_alarm_rate_pct']:.2f} | {m['missed_detection_rate_pct']:.2f} | {m['detection_accuracy_pct']:.2f} | {m['healthy_mae_mm']:.6f} | {m['healthy_rmse_mm']:.6f} |"
            for m in (ablation["without_transfer"], ablation["with_transfer"])
        ],
        "",
        "## 4. Stiffness Degradation (100% -> 60%)",
        "| Stiffness (%) | E_eff (GPa) | Theoretical (mm) | FEM (mm) | Abs Error (mm) | Rel Error (%) | Increase vs Nominal (%) |",
        "|---:|---:|---:|---:|---:|---:|---:|",
        *[
            f"| {r['stiffness_pct']:.1f} | {r['effective_e_gpa']:.3f} | {r['theoretical_tip_mm']:.6f} | {r['fem_tip_mm']:.6f} | {r['abs_error_mm']:.3e} | {r['rel_error_pct']:.3e} | {r['increase_vs_nominal_pct']:.4f} |"
            for r in degradation
        ],
        "",
        "## 5. Gaussian Noise & Missing Data Reconstruction (0% -> 50%)",
        "| Missing (%) | Missing Count | Observed Count | MAE (mm) | RMSE (mm) | Max Error (mm) | Rel MAE (%) |",
        "|---:|---:|---:|---:|---:|---:|---:|",
        *[
            f"| {r['missing_rate_pct']:.1f} | {r['missing_count']} | {r['observed_count']} | {r['mae_mm']:.6f} | {r['rmse_mm']:.6f} | {r['max_error_mm']:.6f} | {r['rel_mae_pct']:.4f} |"
            for r in missing
        ],
    ]
    (OUT_DIR / "validation_summary.md").write_text("\n".join(md_lines) + "\n", encoding="utf-8")
    print(f"VALIDATION_ARTIFACTS_WRITTEN={OUT_DIR}")


if __name__ == "__main__":
    main()
