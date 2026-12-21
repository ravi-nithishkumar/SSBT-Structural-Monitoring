import React, { useEffect, useState } from 'react';
import { Cpu, Download, Pause, Play, Radio, Send, Thermometer, Usb, Waves } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { shmApi } from '../../services/apiClient';
import type { StructureDashboard } from '../../types/shm';
import { MetricTile, SectionCard, SimulatedBanner } from '../ui';

const ESP32_FIRMWARE_TEMPLATE = `// ESP32 SHM Telemetry Firmware Template (REST + JSON)
#include <WiFi.h>
#include <HTTPClient.h>

const char* SSID = "YOUR_WIFI_SSID";
const char* PASSWORD = "YOUR_WIFI_PASSWORD";
const char* INGEST_URL = "https://your-backend-host/api/sensors/esp32/ingest";

void setup() {
  Serial.begin(115200);
  WiFi.begin(SSID, PASSWORD);
  while (WiFi.status() != WL_CONNECTED) delay(500);
}

void loop() {
  // Replace with calibrated LVDT / HX711 / MPU6050 / DS18B20 sensor reads
  String json = "{\\"device_id\\":\\"ESP32-SHM-NODE-04\\",\\"structure_id\\":\\"STR-NEW-001\\",\\"protocol\\":\\"REST\\",\\"is_simulated\\":false,\\"channels\\":{\\"displacement_mm\\":5.28,\\"strain_ue\\":272.0,\\"vibration_hz\\":5.68,\\"vibration_rms_g\\":0.014,\\"temperature_c\\":21.5}}";
  Serial.println(json); // Compatible with Web Serial USB live capture
  delay(5000);
}
`;

export const SensorMonitoringModule: React.FC<{
  dashboard: StructureDashboard;
  onRefresh: () => Promise<void>;
}> = ({ dashboard, onRefresh }) => {
  const { structure, sensor_readings } = dashboard;
  const latest = sensor_readings[sensor_readings.length - 1];

  const [deviceId, setDeviceId] = useState('ESP32-SHM-NODE-04');
  const [protocol, setProtocol] = useState<'REST' | 'MQTT' | 'SIMULATED'>('REST');
  const [disp, setDisp] = useState<number>(latest ? Number((latest.displacement_mm + 0.05).toFixed(2)) : 5.3);
  const [strain, setStrain] = useState<number>(latest ? Number((latest.strain_ue + 2.5).toFixed(1)) : 275.0);
  const [vibHz, setVibHz] = useState<number>(latest ? Number((latest.vibration_hz - 0.01).toFixed(2)) : 5.6);
  const [tempC, setTempC] = useState<number>(latest ? Number(latest.temperature_c.toFixed(1)) : 21.5);
  const [sending, setSending] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [packetCount, setPacketCount] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Simulated 2.5s ESP32 streaming loop
  useEffect(() => {
    if (!streaming) return;
    const timer = setInterval(async () => {
      const jitterD = Number(((Math.random() - 0.45) * 0.14).toFixed(3));
      const nextDisp = Number(Math.max(0.5, (latest?.displacement_mm ?? disp) + jitterD).toFixed(2));
      const nextStrain = Number(Math.max(10, (latest?.strain_ue ?? strain) + jitterD * 38).toFixed(1));
      const nextFreq = Number(Math.max(1.5, (latest?.vibration_hz ?? vibHz) - jitterD * 0.08).toFixed(2));
      const nextTemp = Number(((latest?.temperature_c ?? tempC) + (Math.random() - 0.5) * 0.3).toFixed(1));

      await shmApi.ingestESP32Packet({
        device_id: deviceId,
        structure_id: structure.id,
        protocol: 'SIMULATED',
        channels: {
          displacement_mm: nextDisp,
          strain_ue: nextStrain,
          vibration_hz: nextFreq,
          vibration_rms_g: Number((0.012 + Math.random() * 0.008).toFixed(4)),
          temperature_c: nextTemp,
        },
      });
      setPacketCount((c) => c + 1);
      await onRefresh();
    }, 2500);
    return () => clearInterval(timer);
  }, [streaming, structure.id, deviceId, latest, disp, strain, vibHz, tempC, onRefresh]);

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
      setPacketCount((c) => c + 1);
      setStatusMsg(
        'Packet ingested into Quarantine Buffer (awaiting engineer verification in Self-Learning Engine).'
      );
      await onRefresh();
    } finally {
      setSending(false);
    }
  };

  const handleConnectWebSerial = async () => {
    const nav = navigator as unknown as {
      serial?: { requestPort: () => Promise<{ open: (o: { baudRate: number }) => Promise<void> }> };
    };
    if (!nav.serial) {
      setStatusMsg(
        'Web Serial API is available in Chrome/Edge desktop over HTTPS. Use simulated streaming or REST POST for browser testing.'
      );
      return;
    }
    try {
      const port = await nav.serial.requestPort();
      await port.open({ baudRate: 115200 });
      setStatusMsg('USB ESP32 Serial port connected at 115200 baud (awaiting JSON telemetry frames).');
    } catch {
      setStatusMsg('Web Serial port selection cancelled or unavailable.');
    }
  };

  const handleDownloadFirmware = () => {
    const blob = new Blob([ESP32_FIRMWARE_TEMPLATE], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'esp32_shm_node.ino';
    a.click();
    URL.revokeObjectURL(url);
  };

  const chartData = sensor_readings.map((r) => ({
    time: r.timestamp_utc.slice(5, 19).replace('T', ' '),
    disp: r.displacement_mm,
    strain: r.strain_ue,
    vib: r.vibration_hz,
    temp: r.temperature_c,
  }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SimulatedBanner text="Simulated Sensor Interfaces + ESP32 REST/MQTT/Serial Ready — Incoming packets enter Quarantine until verified." />
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setStreaming((s) => !s)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              streaming
                ? 'border border-rose-500/40 bg-rose-500/15 text-rose-300'
                : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
            }`}
          >
            {streaming ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {streaming ? `Stop Live Stream (${packetCount} pkts)` : 'Start Simulated ESP32 Stream'}
          </button>
          <button
            onClick={handleConnectWebSerial}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0a1628] px-3 py-2 text-xs text-slate-200 hover:border-cyan-500/40"
          >
            <Usb className="h-3.5 w-3.5 text-cyan-400" /> Connect USB ESP32
          </button>
          <button
            onClick={handleDownloadFirmware}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0a1628] px-3 py-2 text-xs text-slate-200 hover:border-cyan-500/40"
          >
            <Download className="h-3.5 w-3.5 text-cyan-400" /> .ino Firmware
          </button>
        </div>
      </div>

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
          title="ESP32 Packet Injector"
          subtitle="Manually transmit a simulated ESP32 REST/MQTT packet"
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
    </div>
  );
};
