import React, { useState } from 'react';
import { Cpu, Radio, Send, Thermometer, Waves } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { shmApi } from '../../services/apiClient';
import type { StructureDashboard } from '../../types/shm';
import { MetricTile, SectionCard, SimulatedBanner } from '../ui';

export const SensorMonitoringModule: React.FC<{
  dashboard: StructureDashboard;
  onRefresh: () => Promise<void>;
}> = ({ dashboard, onRefresh }) => {
  const { structure, sensor_readings } = dashboard;
  const latest = sensor_readings[sensor_readings.length - 1];

  const [deviceId, setDeviceId] = useState('ESP32-SHM-NODE-04');
  const [protocol, setProtocol] = useState<'REST' | 'MQTT' | 'SIMULATED'>('REST');
  const [disp, setDisp] = useState<number>(latest ? Number((latest.displacement_mm + 0.08).toFixed(2)) : 5.3);
  const [strain, setStrain] = useState<number>(latest ? Number((latest.strain_ue + 3.5).toFixed(1)) : 275.0);
  const [vibHz, setVibHz] = useState<number>(latest ? Number((latest.vibration_hz - 0.02).toFixed(2)) : 5.6);
  const [tempC, setTempC] = useState<number>(latest ? Number(latest.temperature_c.toFixed(1)) : 21.5);
  const [sending, setSending] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setStatusMsg(null);
    try {
      await shmApi.ingestESP32Packet({
        device_id: deviceId,
        structure_id: structure.id,
        protocol,
        channels: {
          displacement_mm: disp,
          strain_ue: strain,
          vibration_hz: vibHz,
          vibration_rms_g: 0.015,
          temperature_c: tempC,
        },
      });
      setStatusMsg(
        'Simulated ESP32 packet ingested into Quarantine Buffer (pending engineer verification in Self-Learning Engine).'
      );
      await onRefresh();
    } finally {
      setSending(false);
    }
  };

  const chartData = sensor_readings.map((r) => ({
    time: r.timestamp_utc.slice(5, 16).replace('T', ' '),
    disp: r.displacement_mm,
    strain: r.strain_ue,
    vib: r.vibration_hz,
    temp: r.temperature_c,
  }));

  return (
    <div className="space-y-5">
      <SimulatedBanner text="Simulated Sensor Interfaces — Physical ESP32 hardware acquisition (REST/MQTT) is decoupled as a future integration stage." />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricTile
          label="Displacement Channel"
          value={latest?.displacement_mm.toFixed(2) ?? '—'}
          unit="mm"
          subtext="LVDT / Laser Proxy (Simulated)"
          accent="cyan"
          icon={<Radio className="h-4 w-4" />}
        />
        <MetricTile
          label="Strain Channel"
          value={latest?.strain_ue.toFixed(1) ?? '—'}
          unit="με"
          subtext="Wheatstone Bridge Proxy (Simulated)"
          accent="emerald"
          icon={<Cpu className="h-4 w-4" />}
        />
        <MetricTile
          label="Vibration Channel"
          value={latest?.vibration_hz.toFixed(2) ?? '—'}
          unit="Hz"
          subtext={`RMS: ${latest?.vibration_rms_g.toFixed(3) ?? '0.013'} g`}
          accent="amber"
          icon={<Waves className="h-4 w-4" />}
        />
        <MetricTile
          label="Temperature Channel"
          value={latest?.temperature_c.toFixed(1) ?? '—'}
          unit="°C"
          subtext={`Thermal Ref: ${structure.thermal_ref_c} °C`}
          accent="slate"
          icon={<Thermometer className="h-4 w-4" />}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <SectionCard
          title="Multi-Channel Telemetry Streams"
          subtitle="Synchronized simulated displacement, strain, vibration frequency, and temperature"
          className="lg:col-span-2"
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="time" stroke="#94a3b8" fontSize={10} />
                <YAxis yAxisId="left" stroke="#22d3ee" fontSize={11} />
                <YAxis yAxisId="right" orientation="right" stroke="#10b981" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#0a1628', borderColor: '#1e3a5f', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line yAxisId="left" type="monotone" dataKey="disp" name="Disp (mm)" stroke="#22d3ee" strokeWidth={2} />
                <Line yAxisId="left" type="monotone" dataKey="vib" name="Vibration (Hz)" stroke="#f59e0b" strokeWidth={2} />
                <Line yAxisId="right" type="monotone" dataKey="strain" name="Strain (με)" stroke="#10b981" strokeWidth={2} />
                <Line yAxisId="left" type="monotone" dataKey="temp" name="Temp (°C)" stroke="#94a3b8" strokeDasharray="3 3" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard
          title="ESP32 Telemetry Simulator"
          subtitle="Inject a simulated ESP32 REST/MQTT packet"
          badge="Future Hardware Schema"
        >
          <form onSubmit={handleIngest} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-slate-400">Device ID</label>
                <input
                  value={deviceId}
                  onChange={(e) => setDeviceId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">Protocol</label>
                <select
                  value={protocol}
                  onChange={(e) => setProtocol(e.target.value as 'REST' | 'MQTT' | 'SIMULATED')}
                  className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-1.5 font-mono text-white"
                >
                  <option value="REST">REST POST</option>
                  <option value="MQTT">MQTT Bridge</option>
                  <option value="SIMULATED">SIMULATED</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-slate-400">Disp. (mm)</label>
                <input
                  type="number"
                  step="0.01"
                  value={disp}
                  onChange={(e) => setDisp(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">Strain (με)</label>
                <input
                  type="number"
                  step="0.1"
                  value={strain}
                  onChange={(e) => setStrain(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">Vibration (Hz)</label>
                <input
                  type="number"
                  step="0.01"
                  value={vibHz}
                  onChange={(e) => setVibHz(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-1.5 font-mono text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-slate-400">Temp (°C)</label>
                <input
                  type="number"
                  step="0.1"
                  value={tempC}
                  onChange={(e) => setTempC(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-1.5 font-mono text-white"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={sending}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {sending ? 'Sending...' : 'Transmit Simulated ESP32 Packet'}
            </button>
            {statusMsg && <p className="rounded bg-cyan-950/40 p-2 text-[11px] text-cyan-200">{statusMsg}</p>}
          </form>
        </SectionCard>
      </div>

      {/* ESP32 Architecture Spec */}
      <SectionCard
        title="ESP32 Data Acquisition Architecture (Future Hardware Integration)"
        subtitle="REST & MQTT payload specification compatible with FastAPI /api/sensors/esp32/ingest"
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-lg border border-slate-800 bg-[#060d1a] p-4 font-mono text-xs text-slate-300">
            <div className="mb-2 font-sans text-xs font-semibold text-cyan-400">
              REST Endpoint &amp; MQTT Topic Spec
            </div>
            <p>POST /api/sensors/esp32/ingest</p>
            <p className="mt-1 text-slate-400">MQTT Topic: ssbt/structures/{structure.id}/telemetry (QoS 1)</p>
            <pre className="mt-3 overflow-x-auto text-[11px] text-cyan-200">{`{
  "device_id": "${deviceId}",
  "structure_id": "${structure.id}",
  "protocol": "${protocol}",
  "is_simulated": true,
  "channels": {
    "displacement_mm": ${disp},
    "strain_ue": ${strain},
    "vibration_hz": ${vibHz},
    "vibration_rms_g": 0.015,
    "temperature_c": ${tempC}
  }
}`}</pre>
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#060d1a] p-4 text-xs text-slate-300">
            <div className="mb-2 font-semibold text-cyan-400">Hardware-to-Cloud Pipeline Safeguards</div>
            <ul className="list-disc space-y-2 pl-4">
              <li>
                <strong>Decoupled Stage:</strong> Physical ESP32 nodes (LVDT, HX711/ADS1115 strain gauge, MPU6050
                accelerometer, DS18B20 thermal probe) connect via the standardized JSON contract in{' '}
                <code className="text-cyan-300">hardware/esp32_shm_node.ino</code>.
              </li>
              <li>
                <strong>Mandatory Quarantine:</strong> Incoming packets default to{' '}
                <code className="text-amber-300">validated = false</code> so sensor dropouts never corrupt AI training.
              </li>
              <li>
                <strong>Threshold Monitoring:</strong> Real-time alerts flag excursions against the active SSBT or
                Existing operational baseline.
              </li>
            </ul>
          </div>
        </div>
      </SectionCard>
    </div>
  );
};
