# Smart Structure — Self-Learning Deformation Prediction System (SSBT Digital Twin)

A modular **Structural Health Monitoring (SHM) & AI Digital Twin** built with **Python**, **Streamlit**, **Plotly 3D**, **Scikit-Learn**, and **XGBoost**. Supports both **Interactive 3D Bridge Span** and **3D 6-Story Building** simulations, genuine incremental online learning (`SGDRegressor.partial_fit`), documented batch retraining (`RandomForestRegressor` / `XGBRegressor`), walk-forward `TimeSeriesSplit` cross-validation, 5/10/15-step forecast accuracy backtesting, sensor fault recovery, and downloadable validation reports.

## Modular Project Structure

```text
SSBT-Structural-Monitoring/
├── app.py                         # 10-page Streamlit Digital Twin dashboard & session cache
├── simulation.py                  # Bridge/Building physics (load in N), simulated sensors & fault recovery
├── ml_engine.py                   # Online SGD partial_fit, Batch RF/XGBoost, TimeSeriesSplit CV, horizon backtest & joblib export
├── visualization_3d.py            # Plotly 3D Bridge & Building twins, FFT spectrum, gauges & forecast charts
├── tests/
│   └── test_structural_engine.py  # Automated unit tests across simulation, ML, CV, warnings & exports
├── .streamlit/config.toml         # Dark cyber-navy control room theme
├── requirements.txt               # Python runtime dependencies
└── README.md
```

## 10 Sidebar Navigation Sections

1. **Overview Dashboard** — SHI, current & predicted deformation (`mm`), applied load (`N`), stiffness (`%`), model R², active simulated sensors, and `NORMAL / WARNING / CRITICAL` status.
2. **3D Digital Twin** — Bridge & Building selector with live nodal deflection, crack hotspots, and spatial-temporal heatmap.
3. **Live Sensor Monitoring** — Simulated Strain Gauge, Displacement LVDT, Tri-Axial Vibration, and Load Cell channels + fault injection & linear interpolation recovery.
4. **AI Self-Learning Engine** — Compare `Online SGD (partial_fit)` vs `Random Forest / XGBoost (Batch Retraining)`, view Previous vs. Updated deltas, save & download `.joblib` models.
5. **Deformation Prediction** — +5, +10, and +15 step forecasts with empirically calibrated uncertainty bands.
6. **Structural Damage Simulation** — Applied load (`N`), stiffness reduction, crack severity, vibration intensity, and time degradation controls.
7. **Structural Health Analysis** — Documented thresholds (`NORMAL / WARNING / CRITICAL`) & calibrated literature benchmark comparison (`Z24 Bridge`, `I-40 Girder`, `6-Story Frame`).
8. **AI Model Performance** — Holdout MAE/RMSE/R², `TimeSeriesSplit` CV table, and 5/10/15-step horizon accuracy.
9. **Simulation History** — Telemetry, sensor, prediction history logs & CSV upload.
10. **Reports and Export** — Complete Engineering Validation Report (`.md`), cleaned telemetry CSV, and prediction log CSV.

## Running Locally

```bash
pip install -r requirements.txt
streamlit run app.py
```

## Deploying on Streamlit Community Cloud

1. Open [share.streamlit.io](https://share.streamlit.io/) and click **Create app**.
2. Select repository **`ravi-nithishkumar/SSBT-Structural-Monitoring`**, branch **`main`**, and main file **`app.py`**.
3. Click **Deploy** (dependencies install automatically from `requirements.txt`).
