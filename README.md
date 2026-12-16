# Smart Structure — Self-Learning Deformation Prediction System (SSBT Digital Twin)

An interactive **Structural Health Monitoring (SHM) & Digital Twin** dashboard built with **Python**, **Streamlit**, **Plotly 3D**, and **Scikit-Learn / XGBoost**, combining real-time simulated sensor telemetry, structural damage modeling, incremental ML retraining, 5/10/15-step deformation forecasting, and predictive maintenance warnings.

## 10-Section Dashboard Architecture

1. **SSBT Digital Twin** — Live Structural Health Index (`SHI`), structural mode overview, and global safety status.
2. **Interactive 3D Structure** — Dynamic Plotly 3D bridge/truss geometry reflecting live nodal deflection, load vector, and stress hotspots.
3. **Live Sensor Monitoring** — Simulated Strain Gauge (`µε`), Displacement (`mm`), Vibration (`mm/s`), and Load (`kN`) channels, sensor health status, dual waveforms, and FFT vibration spectrum.
4. **AI Self-Learning Engine** — Switchable **Random Forest Regression** or **XGBoost** model trained on load, stiffness, strain, vibration, and crack metrics with live incremental batch updates (`+10` / `+25` samples).
5. **Future Deformation Prediction** — Multi-horizon forecasts for **+5, +10, and +15 simulation steps** with current vs. predicted comparison charts.
6. **Structural Damage Simulation** — Real-time simulation controls for Crack Development, Reduced Stiffness, Excessive Loading, Abnormal Vibration, and Time-Based Degradation.
7. **Actual vs. Predicted Analysis** — Overlay comparison chart, parity plot, and 2D spatial-temporal **Structural Strain/Deformation Heatmap**.
8. **Predictive Warning System** — Automated threshold monitoring (`NORMAL`, `WARNING`, `CRITICAL`), vibration & deformation trend alerts, Remaining Useful Life (RUL) estimate, and timestamped warning log.
9. **Model Accuracy & Performance** — Live **MAE**, **RMSE**, and **R²** evaluation metrics plus feature-importance breakdown.
10. **Simulation History & Reports** — Filterable telemetry ledger with 1-click CSV & Markdown inspection report export.

## Running Locally

```bash
pip install -r requirements.txt
streamlit run app.py
```

## Deploying on Streamlit Community Cloud

1. Push this repository (`main` branch) to GitHub.
2. Open [share.streamlit.io](https://share.streamlit.io/), select `ravi-nithishkumar/SSBT-Structural-Monitoring`, branch `main`, main file `app.py`, and click **Deploy**.
