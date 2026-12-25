# SSBT FEM & Baseline Transfer Validation Summary

## 1. FEM Mesh Convergence Table
| Elements | Nodes | Free DOFs | Analytical (mm) | FEM (mm) | Abs Error (mm) | Rel Error (%) |
|---:|---:|---:|---:|---:|---:|---:|
| 2 | 3 | 4 | 2.222222 | 2.222222 | 8.882e-16 | 3.997e-14 |
| 4 | 5 | 8 | 2.222222 | 2.222222 | 4.352e-14 | 1.958e-12 |
| 8 | 9 | 16 | 2.222222 | 2.222222 | 8.007e-13 | 3.603e-11 |
| 10 | 11 | 20 | 2.222222 | 2.222222 | 7.470e-13 | 3.361e-11 |
| 20 | 21 | 40 | 2.222222 | 2.222222 | 2.299e-11 | 1.034e-09 |

## 2. Commissioning Calibration & Transfer
- Construction Baseline: `2.222222 mm`
- Commissioning Mean: `2.328700 mm`
- Calibration Factor: `1.047915`
- Transferred Operational Baseline: `2.328700 mm`

## 3. With-Transfer vs Without-Transfer Ablation (seed=42)
| Mode | Baseline (mm) | Mean Healthy Dev (mm) | Mean Healthy Dev (%) | False Alarm (%) | Missed Det (%) | Accuracy (%) | Healthy MAE (mm) | Healthy RMSE (mm) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| without_transfer | 2.222222 | 0.107044 | 4.8170 | 16.88 | 0.00 | 88.75 | 0.106588 | 0.106594 |
| with_transfer | 2.328700 | 0.000566 | 0.0243 | 0.00 | 0.00 | 100.00 | 0.000000 | 0.000000 |

## 4. Stiffness Degradation (100% -> 60%)
| Stiffness (%) | E_eff (GPa) | Theoretical (mm) | FEM (mm) | Abs Error (mm) | Rel Error (%) | Increase vs Nominal (%) |
|---:|---:|---:|---:|---:|---:|---:|
| 100.0 | 30.000 | 2.222222 | 2.222222 | 2.222e-09 | 1.000e-07 | -0.0000 |
| 90.0 | 27.000 | 2.469136 | 2.469136 | 2.469e-09 | 1.000e-07 | 11.1111 |
| 80.0 | 24.000 | 2.777778 | 2.777778 | 2.222e-09 | 8.000e-08 | 25.0000 |
| 70.0 | 21.000 | 3.174603 | 3.174603 | 4.603e-09 | 1.450e-07 | 42.8571 |
| 60.0 | 18.000 | 3.703704 | 3.703704 | 3.704e-09 | 1.000e-07 | 66.6667 |

## 5. Gaussian Noise & Missing Data Reconstruction (0% -> 50%)
| Missing (%) | Missing Count | Observed Count | MAE (mm) | RMSE (mm) | Max Error (mm) | Rel MAE (%) |
|---:|---:|---:|---:|---:|---:|---:|
| 0.0 | 0 | 200 | 0.021315 | 0.026408 | 0.087416 | 0.8719 |
| 10.0 | 20 | 180 | 0.021046 | 0.026181 | 0.087416 | 0.8609 |
| 20.0 | 40 | 160 | 0.019995 | 0.025311 | 0.087416 | 0.8180 |
| 30.0 | 60 | 140 | 0.019614 | 0.024643 | 0.087416 | 0.8024 |
| 40.0 | 80 | 120 | 0.017378 | 0.021948 | 0.063961 | 0.7109 |
| 50.0 | 100 | 100 | 0.019525 | 0.025505 | 0.087416 | 0.7987 |
