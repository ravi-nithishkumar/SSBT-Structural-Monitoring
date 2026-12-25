# SSBT Prototype Demonstration Guide

This guide walks through a clear, reproducible academic demonstration of the **SSBT – Construction-to-Operation Smart Structural Health Monitoring System**.

> **Disclaimer:** All structural telemetry, FEM responses, and sensor fault/anomaly scenarios in this prototype are **simulated**. Do not represent synthetic outputs as physical field validation.

---

## 1. Local Setup & Startup Commands

### Start Backend (FastAPI + SQLite + JWT Auth)
```powershell
cd "d:\SSBT Project"
.\.venv\Scripts\Activate.ps1
cd backend
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```
- Health check: http://127.0.0.1:8000/api/health
- Interactive Swagger API docs: http://127.0.0.1:8000/docs

### Start Frontend (React + Vite)
In a second terminal:
```powershell
cd "d:\SSBT Project"
npm --prefix frontend run dev
```
- Local UI: http://localhost:5173/ (Vite proxies `/api` to `http://127.0.0.1:8000`)

### Run Automated Tests
```powershell
# Backend tests (run inside backend/)
cd "d:\SSBT Project\backend"
..\.venv\Scripts\python.exe -m pytest -v tests

# Frontend tests & production build
cd "d:\SSBT Project"
npm --prefix frontend test
npm --prefix frontend run build
```

---

## 2. Recommended Live Demo Sequence (5–8 Minutes)

1. **Authentication Gate (`/login`)**
   - Show the dark SSBT login screen (`Continue with Google`, `GitHub`, `Microsoft`, `Apple`, `Email & Password`, `Forgot Password`, `Create Account`).
   - Explain the **fail-closed security model**: no hardcoded credentials, no fake frontend-only login bypass, and backend JWT verification (`401 Unauthorized` on unauthenticated API calls).
2. **Construction Baseline (`Module 2: Construction Stage`)**
   - Show staged construction monitoring (`Foundation`, `Column & Beam`, `Slab`, `Completion`) with concrete maturity, thermal measurements, and FEM references.
3. **SSBT Baseline Transfer (`Module 3: SSBT Baseline Transfer`)**
   - Walk through the documented SSBT equations (thermal normalization, maturity weighting, FEM-consistency weighting, transfer operator).
   - Compare **Proposed SSBT vs. OMA-Only vs. Nominal FEM** and show the commissioning calibration factor (`2.3287 / 2.222222 = 1.047915`).
4. **Operational Monitoring & ESP32 Interface (`Module 4: Sensor Monitoring`)**
   - Demonstrate multi-channel telemetry, simulated live streaming, Web Serial USB button, `.ino` firmware download, and packet quarantine routing.
5. **FEM Analysis & 3D Digital Twin (`Module 5: FEM Analysis`)**
   - Orbit/zoom the **Composite Bridge** (`STR-EXT-002`) and **4-Story RC Building** (`STR-NEW-001`) 3D twins.
   - Toggle **Scenario Controls**:
     - `Normal` → healthy baseline
     - `Load +25%` → elastic deflection increase (no structural fault)
     - `Stiffness Loss` → uniform deflection rise (`δ = PL³ / 3EI`)
     - `Spike Fault`, `Drift Fault`, `Stuck-at-0`, `Missing Data`, `Out-of-Range` → banner displays **`SUSPECTED SENSOR FAULT`** and **`3D Twin Deformation: SUPPRESSED`**
     - `Left Defect` / `Right Defect` → correlated displacement + strain + inclination trigger **`POSSIBLE STRUCTURAL ANOMALY`** and asymmetric **rose** highlighting on the affected side
   - Walk through the **10-Channel Sensor Health Table** (`D-L1..3`, `D-R1..3`, `SG-L/R`, `I-L/R`) and **With-Transfer vs. Without-Transfer** ablation (`0.00%` vs `16.88%` false alarm rate on `seed=42`).
6. **AI Prediction & Self-Learning Gate (`Modules 6 & 7`)**
   - Show real BPTT-trained **LSTM vs. GRU** chronological 70/30 holdout metrics (`MAE`, `RMSE`, `MAPE`, `R²`).
   - Demonstrate the strict quarantine approval/rejection gate preventing unverified packets from entering retraining.
7. **Reports & Research Validation (`Modules 10 & 11`)**
   - Export the downloadable **Engineering PDF Report** and review dataset provenance, test methodology, limitations, and conclusions on `11. Research Validation`.

---

## 3. Key Known Limitations to Mention Transparently
- **Simulated data only:** All operational streams, fault scenarios, and missing-data experiments are synthetic (`seed=42` / `1..20`); no physical field validation is claimed.
- **Display-only 3D exaggeration:** Clearly badged on the 3D viewport (`SIMULATED • DISPLAY X×`).
- **1D Euler-Bernoulli FEM benchmark:** No live ANSYS/ABAQUS/OpenSees solver coupling.
- **External auth credentials pending:** Live Supabase/Google OAuth sign-in requires `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `SUPABASE_JWT_SECRET` (see `docs/AUTH_SETUP.md`).
- **TensorFlow on Python 3.15:** Backend runs using its NumPy fallback (`tensorflow_available: false`); use Python 3.11/3.12 if Keras/TF training is needed.
