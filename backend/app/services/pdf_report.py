"""PDF Engineering Report Generator using ReportLab."""

from __future__ import annotations

import io
from datetime import datetime, timezone
from typing import Any, Dict, List

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def generate_shm_pdf_report(
    structure: Dict[str, Any],
    baseline: Dict[str, Any] | None,
    stages: List[Dict[str, Any]],
    health_summary: Dict[str, Any],
    ai_runs: List[Dict[str, Any]],
) -> bytes:
    """Render an enterprise structural engineering PDF report from live database state."""
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4, title=f"SSBT SHM Report - {structure['id']}")
    styles = getSampleStyleSheet()

    title_style = ParagraphStyle(
        "SSBTTitle",
        parent=styles["Heading1"],
        fontSize=15,
        textColor=colors.HexColor("#0a1628"),
        spaceAfter=6,
    )
    h2_style = ParagraphStyle(
        "SSBTH2",
        parent=styles["Heading2"],
        fontSize=11,
        textColor=colors.HexColor("#0e7490"),
        spaceBefore=10,
        spaceAfter=4,
    )
    small_warn = ParagraphStyle(
        "SSBTWarn",
        parent=styles["Normal"],
        fontSize=8.5,
        textColor=colors.HexColor("#991b1b"),
        backColor=colors.HexColor("#fef2f2"),
        borderPadding=6,
    )

    elements: List[Any] = [
        Paragraph("CONSTRUCTION-TO-OPERATION SMART SHM SYSTEM (SSBT)", title_style),
        Paragraph(
            f"Generated UTC: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S')} | "
            f"Structure: {structure['name']} ({structure['id']})",
            styles["Normal"],
        ),
        Spacer(1, 8),
        Paragraph(
            "RESEARCH PROTOTYPE DISCLAIMER: All datasets, FEM proxies, and baseline transfers in this report "
            "are simulated for research demonstration. This document does NOT diagnose real-world structural safety.",
            small_warn,
        ),
        Spacer(1, 10),
        Paragraph("1. Structure Profile & Health Summary", h2_style),
    ]

    profile_rows = [
        ["Field", "Value"],
        ["Structure ID / Name", f"{structure['id']} — {structure['name']}"],
        ["Workflow Type", "Workflow A: New Structure" if structure["structure_type"] == "new" else "Workflow B: Existing Structure"],
        ["Typology & Location", f"{structure['typology']} ({structure['location']})"],
        ["Simulated Condition Indicator", health_summary.get("condition", "Normal")],
        ["Latest Displacement Deviation", f"{health_summary.get('latest_disp_deviation_pct', 0.0)}%"],
        ["Latest Stiffness Proxy Change", f"{health_summary.get('latest_stiffness_change_pct', 0.0)}%"],
    ]
    elements.append(_styled_table(profile_rows))

    elements.append(Paragraph("2. Stage-to-Service Baseline Transfer (SSBT) Summary", h2_style))
    if baseline:
        b_rows = [
            ["Baseline Parameter", "Value"],
            ["Workflow Mode", baseline["workflow_mode"]],
            ["Construction-Derived Disp. (mm)", str(baseline.get("const_disp_mm") or "N/A (Existing)")],
            ["Operational Initial Disp. (mm)", f"{baseline['op_disp_mm']} mm"],
            ["Operational Initial Strain (ue)", f"{baseline['op_strain_ue']} ue"],
            ["Operational Frequency (Hz)", f"{baseline['op_freq_hz']} Hz"],
            ["Transfer Confidence Index", f"{baseline['transfer_confidence']}"],
        ]
        elements.append(_styled_table(b_rows))
    else:
        elements.append(Paragraph("No baseline initialized yet.", styles["Normal"]))

    if stages:
        elements.append(Paragraph("3. Construction Stage Progression", h2_style))
        s_rows = [["Order", "Stage", "Disp (mm)", "Strain (ue)", "Freq (Hz)", "Temp (C)"]]
        for s in stages:
            s_rows.append(
                [
                    str(s["stage_order"]),
                    s["stage_name"],
                    f"{s['displacement_mm']:.2f}",
                    f"{s['strain_ue']:.1f}",
                    f"{s['vibration_hz']:.2f}",
                    f"{s['temperature_c']:.1f}",
                ]
            )
        elements.append(_styled_table(s_rows))

    elements.append(Paragraph("4. AI Deformation Prediction Performance (LSTM / GRU)", h2_style))
    if ai_runs:
        a_rows = [["Model", "Engine", "Seq Len", "Epochs", "MAE (mm)", "RMSE (mm)"]]
        for r in ai_runs[:6]:
            a_rows.append(
                [
                    r["model_type"],
                    r["engine_mode"],
                    str(r["seq_length"]),
                    str(r["epochs"]),
                    f"{r['mae']:.4f}",
                    f"{r['rmse']:.4f}",
                ]
            )
        elements.append(_styled_table(a_rows))
    else:
        elements.append(Paragraph("No AI prediction runs recorded yet.", styles["Normal"]))

    doc.build(elements)
    return buffer.getvalue()


def _styled_table(data: List[List[str]]) -> Table:
    tbl = Table(data, hAlign="LEFT")
    tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0a1628")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    return tbl
