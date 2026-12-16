import unittest

from model_engine import (
    DamageScenario,
    append_sensor_batch,
    build_structural_heatmap,
    compute_physics_reading,
    evaluate_sensor_health,
    evaluate_warnings,
    forecast_future_deformation,
    generate_baseline_history,
    train_self_learning_model,
)


class TestStructuralEngine(unittest.TestCase):
    def test_physics_reading_increases_deflection_under_crack_and_low_stiffness(self) -> None:
        nominal = compute_physics_reading(10, DamageScenario(load_kn=350.0, stiffness_pct=96.0, crack_pct=4.0))
        damaged = compute_physics_reading(10, DamageScenario(load_kn=650.0, stiffness_pct=55.0, crack_pct=45.0))
        self.assertGreater(damaged["displacement_mm"], nominal["displacement_mm"])
        self.assertGreater(damaged["microstrain"], nominal["microstrain"])
        self.assertLess(damaged["health_index"], nominal["health_index"])

    def test_self_learning_retrain_and_multi_step_forecast(self) -> None:
        df = generate_baseline_history(n_steps=60, seed=7)
        train_res = train_self_learning_model(df, model_choice="Random Forest")
        self.assertEqual(train_res["sample_count"], 60)
        self.assertGreater(train_res["r2"], 0.7)
        self.assertGreaterEqual(train_res["mae"], 0.0)
        self.assertGreaterEqual(train_res["rmse"], 0.0)

        scenario = DamageScenario(load_kn=500.0, stiffness_pct=80.0, crack_pct=15.0)
        updated_df = append_sensor_batch(df, scenario, batch_size=10, seed=9)
        self.assertEqual(len(updated_df), 70)

        retrained = train_self_learning_model(updated_df, model_choice="Random Forest")
        self.assertEqual(retrained["sample_count"], 70)

        forecast_df = forecast_future_deformation(retrained["model"], updated_df, scenario, horizon=15)
        self.assertEqual(len(forecast_df), 15)
        self.assertListEqual(forecast_df["horizon_offset"].tolist(), list(range(1, 16)))

    def test_sensor_health_heatmap_and_warnings(self) -> None:
        df = generate_baseline_history(n_steps=30, seed=11)
        scenario = DamageScenario(load_kn=720.0, stiffness_pct=45.0, crack_pct=50.0, vibration_boost=1.9)
        df = append_sensor_batch(df, scenario, batch_size=5, seed=12)

        sensors = evaluate_sensor_health(df.iloc[-1])
        self.assertEqual(len(sensors), 4)

        matrix, nodes, steps = build_structural_heatmap(df)
        self.assertEqual(matrix.shape, (len(nodes), len(steps)))

        train_res = train_self_learning_model(df, model_choice="Random Forest")
        forecast_df = forecast_future_deformation(train_res["model"], df, scenario, horizon=15)
        warnings = evaluate_warnings(df, forecast_df, scenario)
        self.assertIn(warnings["severity"], {"WARNING", "CRITICAL"})
        self.assertTrue(len(warnings["alerts"]) >= 1)


if __name__ == "__main__":
    unittest.main()
