# ESP32 Hardware Integration Architecture (Future Stage)

> **Current Status:** Simulated telemetry mode only. Real physical ESP32 sensor nodes are decoupled as a future integration stage.

## Supported Ingestion Interfaces

### 1. HTTP REST Endpoint
- **URL:** `POST http://<backend-host>:8000/api/sensors/esp32/ingest`
- **Content-Type:** `application/json`
- **Quarantine Policy:** Every incoming hardware packet lands in `quarantine_status = "pending_review"` (`validated = 0`) so corrupted or noisy hardware packets never trigger automatic AI model retraining.

### 2. MQTT Broker Topic Specification (Bridge-Ready)
- **Telemetry Topic:** `ssbt/structures/{structure_id}/telemetry`
- **Health / LWT Topic:** `ssbt/structures/{structure_id}/status`
- **Recommended QoS:** `1` (At least once)

### 3. Expected JSON Schema
```json
{
  "device_id": "ESP32-SHM-NODE-04",
  "firmware_version": "0.9.2-proto",
  "structure_id": "STR-NEW-001",
  "protocol": "REST",
  "timestamp_utc": "2026-12-18T06:55:00Z",
  "is_simulated": false,
  "channels": {
    "displacement_mm": 5.31,
    "strain_ue": 274.8,
    "vibration_hz": 5.66,
    "vibration_rms_g": 0.014,
    "temperature_c": 21.4
  }
}
```
