import React from 'react';
import { BookOpen, X } from 'lucide-react';

export const MethodologyModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-700 bg-[#0a1628] shadow-2xl">
        <div className="sticky top-0 flex items-center justify-between border-b border-slate-800 bg-[#0a1628]/95 px-6 py-4 backdrop-blur">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-5 w-5 text-cyan-400" />
            <h2 className="text-base font-bold text-white">
              Mathematical Formulation, SSBT Algorithm & Research Assumptions
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:border-cyan-500 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-6 p-6 text-sm text-slate-300">
          <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-4 text-xs text-amber-200">
            <strong>Research Positioning Statement:</strong> This platform implements <strong>SSBT</strong> as a{' '}
            <em>proposed algorithmic prototype</em> with documented assumptions. It clearly separates established
            SHM/FEM/LSTM/GRU methods from the proposed transfer workflow and makes no claim of experimentally
            validated novelty.
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold tracking-wider text-cyan-400 uppercase">
              1. Separation of Established Methods vs. Proposed SSBT Prototype
            </h3>
            <div className="overflow-x-auto rounded-lg border border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#060d1a] text-slate-300">
                  <tr>
                    <th className="px-4 py-2.5">Domain</th>
                    <th className="px-4 py-2.5">Established / Standard Methods</th>
                    <th className="px-4 py-2.5">Proposed SSBT Prototype</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-white">Baseline Init</td>
                    <td className="px-4 py-2.5">Operational Modal Analysis (OMA) post-commissioning</td>
                    <td className="px-4 py-2.5 text-cyan-200">
                      SSBT Operator T(B_const) mapping construction history to B_service,0
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-white">FEM Calibration</td>
                    <td className="px-4 py-2.5">Sensitivity-based Young&apos;s modulus updating</td>
                    <td className="px-4 py-2.5 text-cyan-200">
                      Simulated elastic frame calibration & ΔK/K₀ proxy tracking
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 font-medium text-white">AI Forecasting</td>
                    <td className="px-4 py-2.5">LSTM & GRU sequence regressors (MAE / RMSE)</td>
                    <td className="px-4 py-2.5 text-cyan-200">
                      Dual LSTM/GRU interface with strict human-gated retraining
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-xs font-semibold tracking-wider text-cyan-400 uppercase">
              2. Proposed SSBT Mathematical Equations
            </h3>
            <div className="space-y-2 rounded-lg border border-slate-800 bg-[#060d1a] p-4 font-mono text-xs text-slate-200">
              <p className="text-cyan-300">// Step 1: Linear Thermal Normalization relative to T_ref = 20°C</p>
              <p>δ̃_s = δ_s - β_δ · (T_s - T_ref),   ε̃_s = ε_s - β_ε · (T_s - T_ref)</p>
              <p className="pt-2 text-cyan-300">// Step 2: Maturity &amp; FEM-Consistency Weighted Construction Baseline B_const</p>
              <p>ϕ_s = 0.65 + 0.35 · (M_s / 100),   e_s = |δ_s - δ_FEM,s| / max(δ_FEM,s, 10⁻⁶)</p>
              <p>w̃_s = w_base,s · ϕ_s · exp(-α_FEM · min(e_s, 1)),   w_s = w̃_s / Σ w̃_j</p>
              <p>δ̃_cum = Σ w_s · δ̃_s,   ε̃_cum = Σ w_s · ε̃_s,   K̂_comp = (f_1,final / f_1,FEM)²</p>
              <p className="pt-2 text-cyan-300">// Step 3: Proposed SSBT Transfer Operator T(B_const) → B_service,0</p>
              <p>δ_0,op = γ_δ · δ̃_cum + Δδ_commissioning</p>
              <p>ε_0,op = γ_ε · ε̃_cum + Δε_commissioning</p>
              <p>K_0,op = η_bc · K̂_comp,   f_0,op = f_1,final · √max(η_bc, 0.1)</p>
              <p>C_SSBT = exp(-0.5 · |1 - η_bc|) · (1 - min(√mean(e_s²), 0.8))</p>
              <p className="pt-2 text-cyan-300">// Step 4: Existing Structures (Workflow B, without construction data)</p>
              <p>B_service,0 = ψ_insp · x_FEM + (1 - ψ_insp) · x̄_op[0:N_0]</p>
              <p className="pt-2 text-cyan-300">// Step 5: Model Evaluation &amp; FEM Modal Assurance Criterion (MAC)</p>
              <p>MAE = (1/n)Σ|y-ŷ|,   RMSE = √((1/n)Σ(y-ŷ)²),   R² = 1 - SS_res / SS_tot</p>
              <p>MAC = (u_FEMᵀ · u_meas)² / (||u_FEM||² · ||u_meas||²)</p>
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold tracking-wider text-cyan-400 uppercase">
              3. Documented Assumptions & Scope Limits
            </h3>
            <ul className="list-disc space-y-1.5 pl-5 text-xs text-slate-300">
              <li>Linear thermal sensitivity coefficients (β_δ, β_ε) within [5°C, 45°C].</li>
              <li>Constant modal mass assumption for stiffness proxy ΔK/K₀ ≈ (f / f₀)² - 1.</li>
              <li>Simulated FEM and ESP32 sensor feeds; physical hardware and external FEA solvers are decoupled future stages.</li>
              <li>Self-Learning Engine enforces a mandatory verification gate and never retrains on unverified packets.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};
