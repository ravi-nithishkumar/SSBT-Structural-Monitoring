"""Pydantic schemas for request/response validation across all SHM modules."""

from __future__ import annotations

from typing import List, Literal, Optional
from pydantic import BaseModel, Field


class StructureCreate(BaseModel):
    id: str = Field(..., min_length=3, max_length=32)
    name: str = Field(..., min_length=3, max_length=120)
    structure_type: Literal["new", "existing"]
    typology: str
    location: str
    thermal_ref_c: float = 20.0
    thermal_beta_disp: float = 0.045
    thermal_beta_strain: float = 4.2
    # Optional Existing Structure inspection/FEM initialization fields
    inspection_condition_factor: Optional[float] = Field(default=0.90, ge=0.3, le=1.0)
    fem_reference_displacement_mm: Optional[float] = 6.5
    fem_reference_strain_ue: Optional[float] = 280.0
    fem_reference_frequency_hz: Optional[float] = 4.8
    initial_op_disp_mm: Optional[float] = 6.8
    initial_op_strain_ue: Optional[float] = 295.0
    initial_op_freq_hz: Optional[float] = 4.65


class ConstructionStageCreate(BaseModel):
    stage_order: int = Field(..., ge=1, le=4)
    stage_key: Literal["foundation", "column_beam", "slab", "completion"]
    stage_name: str
    recorded_date: str
    displacement_mm: float
    strain_ue: float
    vibration_hz: float = Field(..., gt=0)
    temperature_c: float
    fem_displacement_mm: float
    fem_frequency_hz: float = Field(..., gt=0)
    concrete_maturity_pct: float = Field(default=100.0, ge=0, le=100)
    confidence_weight: float = Field(default=0.25, gt=0, le=1.0)
    notes: str = ""


class SSBTTransferRequest(BaseModel):
    gamma_disp: float = Field(default=1.05, ge=0.5, le=2.0)
    gamma_strain: float = Field(default=1.04, ge=0.5, le=2.0)
    delta_disp_commissioning_mm: float = Field(default=0.35, ge=-5.0, le=10.0)
    delta_strain_commissioning_ue: float = Field(default=18.0, ge=-200.0, le=500.0)
    eta_boundary: float = Field(default=0.98, ge=0.5, le=1.5)


class ExistingBaselineRequest(BaseModel):
    inspection_condition_factor: float = Field(default=0.88, ge=0.3, le=1.0)
    fem_reference_displacement_mm: float = Field(..., gt=0)
    fem_reference_strain_ue: float = Field(..., gt=0)
    fem_reference_frequency_hz: float = Field(..., gt=0)
    initial_op_window_disp_mm: float = Field(..., gt=0)
    initial_op_window_strain_ue: float = Field(..., gt=0)
    initial_op_window_freq_hz: float = Field(..., gt=0)


class ESP32TelemetryChannels(BaseModel):
    displacement_mm: float
    strain_ue: float
    vibration_hz: float = Field(..., gt=0)
    vibration_rms_g: float = 0.015
    temperature_c: float


class ESP32TelemetryPacket(BaseModel):
    device_id: str = "ESP32-SHM-NODE-01"
    firmware_version: str = "0.9.2-proto"
    structure_id: str
    protocol: Literal["REST", "MQTT", "REST_OR_MQTT", "SIMULATED"] = "REST"
    timestamp_utc: Optional[str] = None
    is_simulated: bool = True
    channels: ESP32TelemetryChannels


class FEMMemberUpdate(BaseModel):
    id: str
    type: Literal["Column", "Beam", "Slab"]
    label: str
    nominal_ei: float = 1.0
    calibrated_ei: float = Field(..., gt=0.1, le=1.5)
    fem_disp_mm: float
    measured_disp_mm: float


class FEMUpdateRequest(BaseModel):
    youngs_modulus_gpa: float = Field(..., gt=1.0)
    calibrated_e_factor: float = Field(..., ge=0.4, le=1.5)
    mode1_fem_hz: float = Field(..., gt=0.1)
    mode1_measured_hz: float = Field(..., gt=0.1)
    members: List[FEMMemberUpdate]


class AITrainRequest(BaseModel):
    model_type: Literal["LSTM", "GRU"] = "LSTM"
    seq_length: int = Field(default=4, ge=2, le=12)
    hidden_units: int = Field(default=16, ge=4, le=128)
    epochs: int = Field(default=25, ge=5, le=200)
    use_only_validated: bool = True


class QuarantineDecision(BaseModel):
    reading_ids: List[int]
    decision: Literal["approve", "reject"]
    notes: str = ""
