# SSBT Mathematical Formulation, Numerical Validation & Research Positioning

> **Important Research Disclaimer:**  
> All datasets, sensor streams, and FEM proxies in this prototype are **simulated**. The **Stage-to-Service Baseline Transfer (SSBT)** workflow is a **proposed algorithmic prototype** verified through controlled numerical simulations (`SCN-01`–`SCN-04`), NOT an experimentally validated field standard.

---

## 1. Simulated Results vs. Experimental Validation Status

| Verification Level | Status in Prototype | Evidence / Artifact |
| :--- | :--- | :--- |
| **Mathematical Formulation & Dimensional Consistency** | Implemented | `ssbtMath.ts`, `ssbt.py`, unit tests (`ssbtMath.test.ts`) |
| **Simulated Numerical Validation (`SCN-01`–`SCN-04`)** | Implemented | Controlled synthetic thermal, outlier, and creep scenarios comparing SSBT vs. OMA-Only vs. Nominal FEM |
| **Simulated AI Sequence Evaluation (BPTT LSTM/GRU)** | Implemented | Chronological 70% Train / 30% Holdout Test `MAE`, `RMSE`, `MAPE`, `R²` |
| **Experimental Field Validation (Physical Structure)** | **Pending (Not Claimed)** | Requires multi-month physical ESP32 hardware deployment from construction through commissioning |

---

## 2. Proposed SSBT Mathematical Formulation

Let a newly constructed structure progress through discrete construction stages $s \in \{1, 2, 3, 4\}$:
1. Foundation Stage ($s = 1$)
2. Column and Beam Construction ($s = 2$)
3. Slab Construction ($s = 3$)
4. Structural Completion ($s = 4$)

At each stage $s$, the measured state vector is $\mathbf{x}_s = [\delta_s,\; \varepsilon_s,\; f_{1,s},\; T_s]^T$.

### Step 2.1: Linear Thermal Compensation
$$\tilde{\delta}_s = \delta_s - \beta_{\delta}(T_s - T_{\text{ref}}), \qquad \tilde{\varepsilon}_s = \varepsilon_s - \beta_{\varepsilon}(T_s - T_{\text{ref}})$$

### Step 2.2: Maturity- & FEM-Consistency-Weighted Construction Prior
Each stage receives an effective Bayesian prior weight incorporating concrete maturity ($\phi_{\text{mat},s} = 0.65 + 0.35\cdot\text{Maturity}_s/100$) and thermally-normalized FEM consistency regularization ($\alpha_{\text{FEM}} \ge 0$), while projecting each cumulative stage response to structural completion via the FEM stage-progression ratio ($\delta_{\text{FEM},4}/\delta_{\text{FEM},s}$):
$$w_s^{\text{eff}} = \frac{w_s \cdot \phi_{\text{mat},s} \cdot \exp\left(-\alpha_{\text{FEM}}\left|\frac{\tilde{\delta}_s - \delta_{\text{FEM},s}}{\delta_{\text{FEM},s}}\right|\right)}{\sum_{j} w_j \cdot \phi_{\text{mat},j} \cdot \exp\left(-\alpha_{\text{FEM}}\left|\frac{\tilde{\delta}_j - \delta_{\text{FEM},j}}{\delta_{\text{FEM},j}}\right|\right)}$$

$$\tilde{\delta}_{\text{cum}} = \sum_{s} w_s^{\text{eff}} \left(\tilde{\delta}_s \cdot \frac{\delta_{\text{FEM},4}}{\delta_{\text{FEM},s}}\right), \qquad \tilde{\varepsilon}_{\text{cum}} = 0.75\,\tilde{\varepsilon}_4 + 0.25\sum_{s} w_s^{\text{eff}} \tilde{\varepsilon}_s, \qquad \hat{K}_{\text{comp}} = \left(\frac{f_{1,4}}{f_{1,\text{FEM}}}\right)^2$$

### Step 2.3: Stage-to-Service Baseline Transfer Operator ($\mathcal{T}$)
$$B_{\text{service},0} = \mathcal{T}(B_{\text{const}}) = \begin{bmatrix} \delta_{0,\text{op}} \\ \varepsilon_{0,\text{op}} \\ K_{0,\text{op}} \\ f_{0,\text{op}} \end{bmatrix} = \begin{bmatrix} \gamma_{\delta}\tilde{\delta}_{\text{cum}} + \Delta\delta_{\text{SDL}} \\ \gamma_{\varepsilon}\tilde{\varepsilon}_{\text{cum}} + \Delta\varepsilon_{\text{SDL}} \\ \eta_{\text{bc}}\hat{K}_{\text{comp}} \\ f_{1,4}\sqrt{\eta_{\text{bc}}} \end{bmatrix}$$

### Step 2.4: Transfer Confidence & 95% Uncertainty Interval
$$C_{\text{SSBT}} = \exp\left(-0.5|1 - \eta_{\text{bc}}|\right)\cdot\left(1 - \text{NRMSE}_{\text{FEM}}\right), \qquad \text{CI}_{95\%} = \delta_{0,\text{op}} \pm 1.96\,\sigma_{\text{transfer}}$$
where $\sigma_{\text{transfer}} = \max\left(0.08,\; 0.5\cdot \delta_{0,\text{op}} \cdot \text{NRMSE}_{\text{FEM}}\right)$.

### Step 2.5: Existing Structures Pathway (Workflow B)
$$B_{\text{service},0}^{\text{existing}} = \psi_{\text{insp}} \cdot \mathbf{x}_{\text{FEM}} + (1 - \psi_{\text{insp}}) \cdot \overline{\mathbf{X}}_{\text{op}}[0:N_0]$$

---

## 3. Numerical Validation Scenarios (`SCN-01`–`SCN-04`)

1. **`SCN-01` (Nominal Commissioning):** Mild $+3^\circ\text{C}$ drift and $\pm 0.04\text{ mm}$ measurement noise.
2. **`SCN-02` (High Thermal Gradient $+15^\circ\text{C}$):** Demonstrates thermal compensation preserving baseline stability when uncompensated OMA-only snapshots inherit seasonal thermal bias.
3. **`SCN-03` (Stage-2 $+25\%$ Outlier Spike):** Demonstrates $\exp(-\alpha_{\text{FEM}}|e_{\text{FEM},s}|)$ down-weighting corrupted stage data.
4. **`SCN-04` (Early-Age Creep Shift $+6\%$):** Evaluates service-load redistribution alignment against post-commissioning drift.

---

## 4. Documented Assumptions & Limitations

1. Linear thermal sensitivity within $[5^\circ\text{C}, 45^\circ\text{C}]$.
2. Constant modal mass assumption for $K/K_0 \approx (f_1/f_{1,0})^2$.
3. Synthetic datasets; physical hardware and external FEA solvers remain decoupled future stages.
4. No real-world structural safety diagnosis is performed.
