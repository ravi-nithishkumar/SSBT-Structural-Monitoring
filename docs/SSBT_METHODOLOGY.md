# SSBT Mathematical Formulation, Assumptions & Research Positioning

> **Important Research Disclaimer:**  
> All datasets included in this prototype are **simulated** for research and software engineering demonstration. The **Stage-to-Service Baseline Transfer (SSBT)** workflow is a **proposed algorithmic prototype**, NOT a clinically/experimentally validated structural standard. No claims of validated novelty or real-world structural safety diagnosis are made.

---

## 1. Separation of Established Methods vs. Proposed SSBT Prototype

| Domain | Established / Standard Methods | Proposed SSBT Prototype (This System) |
| :--- | :--- | :--- |
| **Baseline Initialization** | Operational Modal Analysis (OMA) or ambient vibration baseline established *after* commissioning; ignores locked-in construction history. | **SSBT Transfer Operator $\mathcal{T}$**: Maps cumulative construction-stage stiffness, dead-load strain, and boundary evolution into an initial operational service baseline $B_{\text{service},0}$. |
| **FEM Updating** | Sensitivity-based model updating (e.g., Friswell & Mottershead) minimizing modal frequency & MAC residuals. | Uses standard stiffness scaling $E_{\text{eff}} = \alpha E_0$ on simulated FEM nodal/modal data to align with stage measurements. |
| **Time-Series Prediction** | Standard LSTM (Hochreiter & Schmidhuber, 1997) and GRU (Cho et al., 2014) sequence regressors. | Dual LSTM / GRU deformation forecasters evaluated via standard MAE and RMSE on sliding windows. |
| **Model Adaptation** | Periodic offline retraining or naive online learning (risks catastrophic forgetting / poisoning by sensor faults). | **Gated Self-Learning Loop**: Requires explicit data validation (completeness, thermal bounds, non-fault verification) before updating model weights. |

---

## 2. Proposed SSBT Mathematical Formulation (Prototype)

Let a newly constructed structure progress through discrete construction stages $s \in \{1, 2, 3, 4\}$ corresponding to:
1. Foundation Stage ($s = 1$)
2. Column and Beam Construction ($s = 2$)
3. Slab Construction ($s = 3$)
4. Structural Completion ($s = 4$)

At each stage $s$, the measured structural state vector is:
$$\mathbf{x}_s = \left[ \delta_s,\; \varepsilon_s,\; f_{1,s},\; T_s \right]^T$$
where:
- $\delta_s$ = characteristic displacement (mm)
- $\varepsilon_s$ = characteristic strain ($\mu\varepsilon$)
- $f_{1,s}$ = fundamental natural frequency (Hz)
- $T_s$ = ambient/structural temperature ($^\circ\text{C}$)

### Step 2.1: Thermal Normalization (Linear Compensation Assumption)
To remove seasonal/diurnal thermal bias relative to reference temperature $T_{\text{ref}} = 20^\circ\text{C}$:
$$\tilde{\delta}_s = \delta_s - \beta_{\delta}(T_s - T_{\text{ref}}), \qquad \tilde{\varepsilon}_s = \varepsilon_s - \beta_{\varepsilon}(T_s - T_{\text{ref}})$$
where $\beta_{\delta}$ (mm/$^\circ\text{C}$) and $\beta_{\varepsilon}$ ($\mu\varepsilon$/$^\circ\text{C}$) are empirical thermal sensitivity coefficients.

### Step 2.2: Stage-Wise Cumulative Baseline Vector
The construction baseline at completion ($s = 4$) aggregates locked-in dead-load response and normalized stiffness proxy $k_s \propto f_{1,s}^2$:
$$B_{\text{const}} = \left\{ \tilde{\delta}_{\text{cum}},\; \tilde{\varepsilon}_{\text{cum}},\; \hat{K}_{\text{comp}},\; \sigma_{\text{const}} \right\}$$
where:
$$\tilde{\delta}_{\text{cum}} = \sum_{s=1}^{4} w_s \tilde{\delta}_s, \qquad \tilde{\varepsilon}_{\text{cum}} = \sum_{s=1}^{4} w_s \tilde{\varepsilon}_s, \qquad \hat{K}_{\text{comp}} = \left(\frac{f_{1,4}}{f_{1,\text{FEM}}}\right)^2$$
with stage confidence weights $w_s \ge 0$, $\sum w_s = 1$.

### Step 2.3: Stage-to-Service Baseline Transfer Operator ($\mathcal{T}$)
During commissioning into operational service ($t = 0$), non-structural finishes, live-load boundary conditions, and early-age concrete creep/shrinkage modify the effective operational baseline:
$$B_{\text{service},0} = \mathcal{T}\left(B_{\text{const}}\right) = \begin{bmatrix} \delta_{0,\text{op}} \\ \varepsilon_{0,\text{op}} \\ K_{0,\text{op}} \end{bmatrix} = \begin{bmatrix} \gamma_{\delta}\,\tilde{\delta}_{\text{cum}} + \Delta\delta_{\text{commissioning}} \\ \gamma_{\varepsilon}\,\tilde{\varepsilon}_{\text{cum}} + \Delta\varepsilon_{\text{commissioning}} \\ \eta_{\text{bc}}\,\hat{K}_{\text{comp}} \end{bmatrix}$$
where:
- $\gamma_{\delta}, \gamma_{\varepsilon}$ = service-load redistribution factors (prototype defaults: $1.05, 1.04$)
- $\Delta\delta_{\text{commissioning}}, \Delta\varepsilon_{\text{commissioning}}$ = superimposed dead-load (SDL) increment from MEP/cladding
- $\eta_{\text{bc}}$ = operational boundary stiffness adjustment factor (typically $0.95 - 1.08$)

### Step 2.4: Transfer Confidence Index ($C_{\text{SSBT}}$)
$$C_{\text{SSBT}} = \exp\left( -\lambda \left| 1 - \frac{f_{1,\text{op},0}}{f_{1,\text{const},4} \sqrt{\eta_{\text{bc}}}} \right| \right) \cdot \left(1 - \text{NRMSE}_{\text{FEM}}\right)$$
bounded in $[0, 1]$.

### Step 2.5: Existing Structures Pathway (Workflow B)
When construction-stage data is unavailable ($B_{\text{const}} = \varnothing$), the platform initializes $B_{\text{service},0}$ directly from:
1. Visual/NDT Inspection Condition Factor $\psi_{\text{insp}} \in (0, 1]$
2. Calibrated FEM reference response $\mathbf{x}_{\text{FEM}}$
3. Initial operational monitoring window $\mathbf{X}_{\text{op}}[0:N_0]$
$$B_{\text{service},0}^{\text{existing}} = \psi_{\text{insp}} \cdot \mathbf{x}_{\text{FEM}} + (1 - \psi_{\text{insp}}) \cdot \overline{\mathbf{X}}_{\text{op}}[0:N_0]$$

---

## 3. Documented Assumptions & Limitations

1. **Linear Thermal Compensation**: Assumes linear elastic thermal expansion/contraction within $[5^\circ\text{C}, 45^\circ\text{C}]$; nonlinear thermal gradients across thick concrete sections are not modeled.
2. **Proportional Stiffness Proxy**: Uses $K/K_0 \approx (f_1 / f_{1,0})^2$ assuming mass remains constant during operational monitoring.
3. **Simulated Datasets**: Sensor streams, FEM nodal responses, and stage measurements are synthetic approximations with controlled Gaussian noise and injected drift scenarios.
4. **No Structural Safety Diagnosis**: Condition labels (`Normal`, `Warning`, `Critical`) reflect mathematical threshold deviations on simulated data and must not be used for life-safety or structural certification decisions.
