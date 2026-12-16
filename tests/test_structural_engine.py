import tempfile
import unittest

from model_engine import (
    BENCHMARK_PROFILES,
    DamageScenario,
    OnlineAdaptiveModel,
    append_sensor_batch,
    build_bridge_3d_figure,
    build_building_3d_figure,
    build_engineering_validation_report,
    build_structural_heatmap,
    calibrate_commissioning_baseline,
    clean_and_impute_telemetry,
    compare_transfer_vs_no_transfer,
    compute_load_normalized_deviation,
    compute_physics_reading,
    compute_thermal_offset,
    diagnose_fault_vs_defect,
    evaluate_horizon_accuracy,
    evaluate_sensor_health,
    evaluate_warnings,
    forecast_future_deformation,
    generate_baseline_history,
    generate_benchmark_dataset,
    generate_independent_validation_dataset,
    inject_sensor_faults,
    run_fem_mesh_convergence,
    run_timeseries_cv,
    save_model_artifact,
    serialize_model_bytes,
    train_self_learning_model,
    validate_on_independent_dataset,
)


class TestMasterStructuralTwin(unittest.TestCase):
    def test_bridge_and_building_physics_load_and_stiffness_response(self) -> None:
        for stype in ("Bridge", "Building"):
            low = compute_physics_reading(10, DamageScenario(structure_type=stype, load_n=250_000.0, stiffness_pct=96.0, crack_pct=4.0))
            high = compute_physics_reading(10, DamageScenario(structure_type=stype, load_n=750_000.0, stiffness_pct=50.0, crack_pct=45.0))
            self.assertGreater(high["displacement_mm"], low["displacement_mm"])
            self.assertGreater(high["microstrain"], low["microstrain"])
            self.assertLess(high["health_index"], low["health_index"])

    def test_online_sgd_partial_fit_batch_retraining_and_joblib_persistence(self) -> None:
        df = generate_baseline_history(structure_type="Building", n_steps=85, seed=7)
        res1 = train_self_learning_model(df, model_choice="Online SGD")
        self.assertIsInstance(res1["online_model"], OnlineAdaptiveModel)
        self.assertEqual(res1["online_model"].updates, 1)

        expanded = append_sensor_batch(df, DamageScenario(structure_type="Building", load_n=540_000.0, stiffness_pct=78.0, crack_pct=18.0), batch_size=12, seed=9)
        res2 = train_self_learning_model(expanded, model_choice="Online SGD", online_model=res1["online_model"], new_rows_df=expanded.tail(12))
        self.assertEqual(res2["online_model"].updates, 2)
        self.assertGreater(res2["r2"], 0.65)

        rf_res = train_self_learning_model(expanded, model_choice="Random Forest")
        self.assertGreater(rf_res["r2"], 0.75)
        self.assertGreater(len(serialize_model_bytes(rf_res["model"])), 100)
        with tempfile.TemporaryDirectory() as tmpdir:
            path = save_model_artifact(rf_res["model"], directory=tmpdir, filename="test.joblib")
            self.assertTrue(path.endswith("test.joblib"))

    def test_cv_5_10_15_forecasts_faults_warnings_heatmap_and_3d(self) -> None:
        df = generate_baseline_history(structure_type="Bridge", n_steps=90, seed=21)
        faulted = inject_sensor_faults(df)
        cleaned, audit = clean_and_impute_telemetry(faulted)
        self.assertGreater(audit["total_faults"], 0)
        self.assertEqual(int(cleaned.isna().sum().sum()), 0)

        train_res = train_self_learning_model(cleaned, model_choice="Random Forest")
        cv = run_timeseries_cv(cleaned, model_choice="Random Forest", n_splits=5)
        self.assertEqual(cv["n_splits"], 5)

        horizon_df = evaluate_horizon_accuracy(cleaned, train_res["model"], horizons=(5, 10, 15))
        self.assertListEqual(horizon_df["horizon_steps"].tolist(), [5, 10, 15])

        crit_scenario = DamageScenario(structure_type="Bridge", load_n=800_000.0, stiffness_pct=42.0, crack_pct=52.0, vibration_boost=1.9)
        crit_df = append_sensor_batch(cleaned, crit_scenario, batch_size=5, seed=12)
        forecast_df = forecast_future_deformation(train_res["model"], crit_df, crit_scenario, horizon=15, residual_sigma=train_res["residual_sigma"])
        self.assertEqual(len(forecast_df), 15)

        warnings = evaluate_warnings(crit_df, forecast_df, crit_scenario)
        self.assertIn(warnings["severity"], {"WARNING", "CRITICAL"})
        self.assertEqual(len(evaluate_sensor_health(crit_df.iloc[-1], "Bridge")), 4)

        matrix, labels, steps = build_structural_heatmap(crit_df, "Building")
        self.assertEqual(matrix.shape, (len(labels), len(steps)))

        bridge_fig = build_bridge_3d_figure(8.5, 12.0, 450_000.0)
        building_fig = build_building_3d_figure(7.2, 24.0, 520_000.0)
        self.assertTrue(len(bridge_fig.data) > 0)
        self.assertTrue(len(building_fig.data) > 0)

        bench_name = next(iter(BENCHMARK_PROFILES.keys()))
        bench_df = generate_benchmark_dataset(bench_name, n_steps=50)
        self.assertEqual(len(bench_df), 50)
        ind_df = generate_independent_validation_dataset("Bridge", n_steps=40, seed=999)
        ind_res = validate_on_independent_dataset(train_res["model"], ind_df)
        self.assertGreater(ind_res["r2"], 0.6)

        baseline = calibrate_commissioning_baseline("Bridge", 350_000.0, 25.0)
        norm_dev = compute_load_normalized_deviation(crit_df.iloc[-1], baseline)
        self.assertIn("load_normalized_deviation_pct", norm_dev)

        thermal_hot = compute_thermal_offset(42.0, "Bridge", 25.0)
        self.assertGreater(thermal_hot["thermal_disp_mm"], 0.0)

        diagnosis = diagnose_fault_vs_defect(crit_df.iloc[-1], audit, baseline, crit_scenario)
        self.assertIn("DEFECT", diagnosis["diagnosis"])

        fem_df = run_fem_mesh_convergence(420_000.0, 92.0, "Bridge")
        self.assertEqual(len(fem_df), 5)
        self.assertLess(fem_df.iloc[-1]["convergence_error_pct"], fem_df.iloc[0]["convergence_error_pct"])

        src_df = generate_baseline_history(structure_type="Bridge", n_steps=80, seed=101)
        tgt_df = generate_independent_validation_dataset("Building", n_steps=50, seed=555)
        tr_cmp = compare_transfer_vs_no_transfer(src_df, tgt_df, target_adapt_count=14)
        self.assertIn("mae_reduction_pct", tr_cmp)

        report = build_engineering_validation_report(
            "Bridge", crit_scenario, train_res, cv, horizon_df, forecast_df, warnings, bench_name,
            independent_result=ind_res, transfer_result=tr_cmp, diagnosis_result=diagnosis, fem_df=fem_df
        )
        self.assertIn("Independent Structural Dataset Validation", report)
        self.assertIn("FEM Mesh Convergence Verification", report)
        self.assertIn("Transfer Learning Evaluation", report)


if __name__ == "__main__":
    unittest.main()
