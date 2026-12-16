import unittest

from model_engine import (
    BENCHMARK_PROFILES,
    DamageScenario,
    OnlineAdaptiveModel,
    append_sensor_batch,
    build_engineering_validation_report,
    clean_and_impute_telemetry,
    evaluate_horizon_accuracy,
    forecast_future_deformation,
    generate_baseline_history,
    generate_benchmark_dataset,
    inject_sensor_faults,
    run_timeseries_cv,
    train_self_learning_model,
)


class TestValidatedStructuralEngine(unittest.TestCase):
    def test_online_sgd_partial_fit_preserves_incremental_updates(self) -> None:
        df = generate_baseline_history(n_steps=80, seed=7)
        res1 = train_self_learning_model(df, model_choice="Online SGD")
        self.assertIsInstance(res1["online_model"], OnlineAdaptiveModel)
        self.assertEqual(res1["online_model"].updates, 1)

        scenario = DamageScenario(load_kn=540.0, stiffness_pct=78.0, crack_pct=18.0)
        expanded = append_sensor_batch(df, scenario, batch_size=12, seed=9)
        res2 = train_self_learning_model(
            expanded,
            model_choice="Online SGD",
            online_model=res1["online_model"],
            new_rows_df=expanded.tail(12),
        )
        self.assertEqual(res2["online_model"].updates, 2)
        self.assertGreater(res2["r2"], 0.65)

    def test_timeseries_cv_and_horizon_backtest_5_10_15(self) -> None:
        df = generate_baseline_history(n_steps=90, seed=21)
        train_res = train_self_learning_model(df, model_choice="Random Forest")

        cv = run_timeseries_cv(df, model_choice="Random Forest", n_splits=5)
        self.assertEqual(cv["n_splits"], 5)
        self.assertEqual(len(cv["folds_df"]), 5)

        horizon_df = evaluate_horizon_accuracy(df, train_res["model"], horizons=(5, 10, 15))
        self.assertListEqual(horizon_df["horizon_steps"].tolist(), [5, 10, 15])
        self.assertTrue((horizon_df["windows_tested"] > 0).all())

    def test_sensor_fault_detection_imputation_benchmarks_and_report(self) -> None:
        df = generate_baseline_history(n_steps=70, seed=31)
        faulted = inject_sensor_faults(df)
        cleaned, audit = clean_and_impute_telemetry(faulted)
        self.assertGreater(audit["total_faults"], 0)
        self.assertEqual(int(cleaned.isna().sum().sum()), 0)

        bench_name = next(iter(BENCHMARK_PROFILES.keys()))
        bench_df = generate_benchmark_dataset(bench_name, n_steps=50)
        self.assertEqual(len(bench_df), 50)

        train_res = train_self_learning_model(cleaned, model_choice="Random Forest")
        cv = run_timeseries_cv(cleaned, model_choice="Random Forest", n_splits=4)
        horizon_df = evaluate_horizon_accuracy(cleaned, train_res["model"])
        forecast_df = forecast_future_deformation(train_res["model"], cleaned, DamageScenario(), horizon=15)
        report = build_engineering_validation_report(
            train_res, cv, horizon_df, forecast_df, {"severity": "NOMINAL", "rul_steps": 120}, bench_name
        )
        self.assertIn("Walk-Forward Time-Series Cross-Validation", report)
        self.assertIn("Sensor Fault Detection & Missing-Data Imputation Audit", report)


if __name__ == "__main__":
    unittest.main()
