# Smart Structure – Self-Learning Deformation Prediction System (SSBT)

- **Live Website (GitHub Pages – Demo Mode):** https://ravi-nithishkumar.github.io/SSBT-Structural-Monitoring/
- **Login Page:** https://ravi-nithishkumar.github.io/SSBT-Structural-Monitoring/login
- **Academic Project Report:** [Markdown](docs/SSBT_FINAL_PROJECT_REPORT.md) · [Word (.docx)](docs/SSBT_FINAL_PROJECT_REPORT.docx) · [PDF (.pdf)](docs/SSBT_FINAL_PROJECT_REPORT.pdf)
- **Validation Results:** [docs/VALIDATION_RESULTS.md](docs/VALIDATION_RESULTS.md) · [docs/FINAL_QA_REPORT.md](docs/FINAL_QA_REPORT.md)

> **Research Prototype & Simulation Notice:**  
> This repository hosts a **research-oriented software prototype** for Construction-to-Operation Smart Structural Health Monitoring. All included datasets, sensor telemetry streams, and Finite Element Method (FEM) responses are **simulated**. The **Stage-to-Service Baseline Transfer (SSBT)** algorithm is presented as a **proposed algorithmic prototype** with documented assumptions; no experimentally validated novelty or real-world structural safety diagnosis is claimed.

---

## 1. Project Introduction

Structural Health Monitoring (SHM) systems traditionally establish a baseline only *after* a structure is commissioned, discarding locked-in construction-stage stiffness evolution, dead-load strain, and thermal history. At the same time, legacy structures without construction records require inspection- and FEM-informed baseline initialization.

**Smart Structure – Self-Learning Deformation Prediction System (SSBT)** unifies:
1. A **Full-Stack React + TypeScript + FastAPI + TensorFlow/Keras Web Platform** (`frontend/`, `backend/`, `api/`) supporting both **Workflow A (New Structures)** and **Workflow B (Existing Structures)**.
2. The existing **Streamlit 3D Digital Twin Prototype** (`app.py`, `simulation.py`, `ml_engine.py`, `visualization_3d.py`) preserved in this repository.

---

## 2. Project Objectives

- Monitor construction-stage structural behaviour across **Foundation**, **Column & Beam**, **Slab**, and **Structural Completion** stages.
- Demonstrate a proposed **Stage-to-Service Baseline Transfer (SSBT)** prototype mapping thermally normalized construction states into an initial operational baseline.
- Support both **Newly Constructed** and **Existing** structures in a unified monitoring registry.
- Integrate simulated **Displacement**, **Strain**, **Vibration**, and **Temperature** channels with an **ESP32 REST/MQTT-compatible** ingestion architecture for future hardware integration.
- Provide **FEM response comparison**, modulus calibration, and stiffness degradation ($\Delta EI / EI_0$) indicators using simulated FEM data.
- Forecast structural deformation using **LSTM** and **GRU** neural networks evaluated dynamically via **MAE** and **RMSE**.
- Enforce a **validation-gated Self-Learning Engine** that never retrains automatically on unverified sensor data.
- Generate downloadable **engineering PDF reports** and health condition summaries (`Normal`, `Warning`, `Critical`).

---

## 3. Proposed Technical Contributions & Research Positioning

> **Important Distinction:** Established SHM/FEM/ML techniques are clearly separated from the proposed SSBT prototype.

| Component | Established Foundation | Proposed Prototype Contribution |
| :--- | :--- | :--- |
| **Baseline Transfer (SSBT)** | Post-commissioning Operational Modal Analysis (OMA) & stage-wise FEM updating | **Proposed SSBT Operator $\mathcal{T}(B_{\text{const}}) \to B_{\text{service},0}$**: aggregates thermally normalized stage measurements with commissioning load offsets ($\Delta\delta, \Delta\varepsilon$) and boundary factor ($\eta_{\text{bc}}$). |
| **Dual Structure Onboarding** | Separate workflows for new vs. legacy assets | Unified platform supporting construction-stage SSBT (**Workflow A**) and inspection + FEM + initial operational window initialization (**Workflow B**). |
| **Self-Learning Validation Gate** | Periodic offline retraining or sliding-window updates | Mandatory 6-stage **Quarantine Buffer** requiring z-score, thermal-bound, and engineer verification before any model update. |
| **Hardware-Ready Ingestion** | Standard REST/MQTT telemetry schemas | Decoupled ESP32 JSON ingestion pipeline (`/api/sensors/esp32/ingest`) isolated from simulated datasets. |

*Documented mathematical formulations and assumptions are available in [docs/SSBT_METHODOLOGY.md](docs/SSBT_METHODOLOGY.md).*

---

## 4. System Architecture

```text
+-----------------------------------------------------------------------+
|  React + TypeScript + Tailwind CSS + Recharts Web App (frontend/)     |
|  - Public Landing Website (www.smartstructure.in ready)               |
|  - 10 Interactive SHM & SSBT Modules + Client PDF Fallback            |
+-----------------------------------+-----------------------------------+
                                    | REST / JSON (/api/*)
                                    v
+-----------------------------------------------------------------------+
|  Python FastAPI Backend (backend/app/main.py & api/index.py)          |
|  - SSBT Transfer Engine (ssbt.py)                                     |
|  - Simulated FEM Calibration & Stiffness Proxy (fem.py)               |
|  - TensorFlow/Keras LSTM & GRU + NumPy Fallback (ai_models.py)        |
|  - Gated Self-Learning Quarantine Engine (self_learning.py)           |
|  - Health Classification & ReportLab PDF Generator                    |
+-----------------------------------+-----------------------------------+
                                    |
                                    v
+-----------------------------------------------------------------------+
|  SQLite Persistence (ssbt_shm.db) + Sample Datasets (sample_datasets/)|
+-----------------------------------------------------------------------+

Preserved Streamlit Digital Twin Modules (Root):
├── app.py, simulation.py, ml_engine.py, model_engine.py, visualization_3d.py
└── tests/test_structural_engine.py
```

---

## 5. Technologies Used

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide Icons, jsPDF
- **Backend:** Python 3.10+, FastAPI, Pydantic, SQLite, ReportLab
- **AI / ML:** TensorFlow / Keras (`LSTM`, `GRU`), NumPy, Scikit-Learn & XGBoost (in preserved Streamlit twin)
- **Hardware Architecture (Future Stage):** ESP32 REST / MQTT JSON Telemetry ([hardware/esp32_shm_node.ino](hardware/esp32_shm_node.ino))
- **Deployment Configs:** Netlify (`netlify.toml`, `CNAME`), Vercel (`vercel.json`, `api/index.py`)

---

## 6. Installation Instructions

### Prerequisites
- **Node.js** >= 20 and **npm** >= 10
- **Python** >= 3.10

### Frontend Setup
```powershell
cd frontend
npm install
```

### FastAPI + TensorFlow Backend Setup
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### Preserved Streamlit Digital Twin Setup (Optional)
```powershell
pip install -r requirements.txt
```

---

## 7. Execution Instructions

### Run the Full-Stack Web Application Locally
1. **Start FastAPI Backend** (Terminal 1):
   ```powershell
   cd backend
   uvicorn app.main:app --reload --port 8000
   ```
2. **Start React Frontend** (Terminal 2):
   ```powershell
   cd frontend
   npm run dev
   ```
3. Open `http://localhost:5173`. *(If the FastAPI backend is offline, the frontend automatically operates in **Local Simulation Sandbox** mode.)*

### Run the Preserved Streamlit Digital Twin
```powershell
streamlit run app.py
```

### Run Automated Tests & Production Build
```powershell
# Frontend unit tests (6 tests) & TypeScript/Vite build
cd frontend
npm test
npm run build

# Backend FastAPI pytest suite
cd ..\backend
pytest -v

# Existing Streamlit engine tests
cd ..
pytest tests/test_structural_engine.py -v
```

---

## 8. Dashboard Modules & Visual Views (Screenshots Section)

The web application provides a responsive dark-navy and cyan engineering interface across 10 core modules plus a public project overview page:

1. **Public Website Home (`LandingPage`)** — Project summary, `www.smartstructure.in` branding, and 1-click module launcher.
2. **Project Overview** — Health condition badge, displacement vs. baseline area chart, and channel connectivity.
3. **Construction Stage Monitoring** — 4-stage stepper, bar/line charts for deflection and modal frequency shifts.
4. **SSBT Baseline Transfer** — Interactive transfer operator controls ($\gamma_\delta, \gamma_\varepsilon, \Delta\delta, \Delta\varepsilon, \eta_{\text{bc}}$) and baseline comparison charts.
5. **Structural Sensor Monitoring** — Live-style multi-channel plots + ESP32 JSON packet simulator.
6. **FEM Structural Analysis** — Color-coded SVG structural frame wireframe and calibration controls.
7. **AI Deformation Prediction** — LSTM vs. GRU benchmark, actual vs. predicted plot, and residual error bars.
8. **Self-Learning Engine** — 6-stage pipeline with engineer approve/reject quarantine review table.
9. **Structural Health Assessment** — Normal/Warning/Critical threshold envelopes and alert acknowledgement log.
10. **New & Existing Structures / Analytics & PDF Reports** — Dual onboarding workflows and downloadable PDF reports.

*(To add static image captures to this repository, save dashboard screenshots into a `docs/screenshots/` folder and link them here.)*

---

## 9. Future Enhancements

- **Physical ESP32 Field Deployment:** Connect physical LVDT, strain gauge (HX711/ADS1115), MEMS accelerometer (MPU6050), and temperature (DS18B20) nodes via MQTT broker / REST.
- **External FEA Solver Bridge:** Integrate OpenSeesPy or ANSYS/ABAQUS export adapters to replace simulated elastic approximations.
- **Experimental Field Validation:** Collect real multi-month construction-to-operation datasets to empirically benchmark the proposed SSBT transfer operator against OMA-only baselines.
- **Role-Based Authentication & Cloud Database:** Upgrade SQLite to PostgreSQL/TimescaleDB with multi-user engineer sign-off audit trails.
