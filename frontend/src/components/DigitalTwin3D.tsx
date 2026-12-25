import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Play, Pause, RotateCcw } from 'lucide-react';
import type { TwinChannelReading } from '../services/digitalTwinEngine';
import type { FEMMember, SensorReading, Structure } from '../types/shm';

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function project3D(
  p: Vec3,
  yawDeg: number,
  pitchDeg: number,
  zoom: number,
  cx: number,
  cy: number
): { x: number; y: number; depth: number } {
  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;

  // Rotate around Y (yaw)
  const x1 = p.x * Math.cos(yaw) - p.z * Math.sin(yaw);
  const z1 = p.x * Math.sin(yaw) + p.z * Math.cos(yaw);
  const y1 = p.y;

  // Rotate around X (pitch)
  const y2 = y1 * Math.cos(pitch) - z1 * Math.sin(pitch);
  const z2 = y1 * Math.sin(pitch) + z1 * Math.cos(pitch);

  const perspective = 620 / (620 + z2);
  return {
    x: cx + x1 * zoom * perspective,
    y: cy - y2 * zoom * perspective,
    depth: z2,
  };
}

export const DigitalTwin3D: React.FC<{
  structure: Structure;
  members: FEMMember[];
  latestReading?: SensorReading;
  overrideDispMm?: number;
  applyAnomalyDeformation?: boolean;
  affectedSide?: 'left' | 'right' | null;
  channels10?: TwinChannelReading[];
}> = ({
  structure,
  members,
  latestReading,
  overrideDispMm,
  applyAnomalyDeformation = false,
  affectedSide = null,
  channels10 = [],
}) => {
  const isBridge =
    structure.typology.toLowerCase().includes('bridge') ||
    structure.typology.toLowerCase().includes('viaduct') ||
    structure.typology.toLowerCase().includes('girder') ||
    structure.structure_type === 'existing';

  const [yaw, setYaw] = useState<number>(isBridge ? -28 : -34);
  const [pitch, setPitch] = useState<number>(18);
  const [zoom, setZoom] = useState<number>(1.0);
  const [exaggeration, setExaggeration] = useState<number>(3.5);
  const [animateMode, setAnimateMode] = useState<boolean>(true);
  const [phase, setPhase] = useState<number>(0);
  const [selectedNode, setSelectedNode] = useState<number>(0);
  const dragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    if (!animateMode) return;
    const freq = latestReading?.vibration_hz ?? 5.0;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / 1000;
      setPhase(Math.sin(t * Math.min(freq, 8) * 1.4));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [animateMode, latestReading?.vibration_hz]);

  const dispMm = overrideDispMm ?? latestReading?.displacement_mm ?? 5.0;
  const vibOsc = animateMode ? phase * 0.35 : 0;

  const sideMultiplier = (side: 'left' | 'right') => {
    if (!applyAnomalyDeformation || !affectedSide) return 1.0;
    return affectedSide === side ? 1.85 : 1.0;
  };

  const colorForDegradation = (deg = 0, side?: 'left' | 'right') => {
    if (applyAnomalyDeformation && affectedSide && side === affectedSide) return '#f43f5e';
    if (deg <= -12) return '#f43f5e';
    if (deg <= -6) return '#f59e0b';
    return '#22d3ee';
  };

  const colorForChannel = (ch?: TwinChannelReading) => {
    if (!ch || ch.status === 'normal') return '#22d3ee';
    if (ch.is_sensor_fault) return '#f59e0b';
    return '#f43f5e';
  };

  // Build 3D wireframe geometry for either Bridge Girder Twin or 4-Story RC Frame Twin
  const scene = useMemo(() => {
    const cx = 260;
    const cy = 175;
    const deflScale = (dispMm / 5) * exaggeration * (1 + vibOsc);

    if (isBridge) {
      // 3-Bay Composite Bridge Deck + 2 Piers + 2 Abutments
      const xs = [-150, -50, 50, 150];
      const zs = [-36, 36];
      const deckY = 30;
      const baseY = -65;

      const edges: Array<{ a: Vec3; b: Vec3; color: string; dashed?: boolean; width?: number }> = [];
      const sag = (x: number) => {
        // Parabolic midspan sag with asymmetric localized amplification when structural anomaly is confirmed
        const norm = 1 - (x / 150) ** 2;
        const side: 'left' | 'right' = x < 0 ? 'left' : 'right';
        return Math.max(0, norm) * deflScale * 10 * sideMultiplier(side);
      };

      // Undeformed ghost deck
      for (const z of zs) {
        for (let i = 0; i < xs.length - 1; i++) {
          edges.push({
            a: { x: xs[i], y: deckY, z },
            b: { x: xs[i + 1], y: deckY, z },
            color: '#334155',
            dashed: true,
            width: 1.2,
          });
        }
      }

      // Deformed girders + cross-beams + piers
      const girderDeg = members[1]?.stiffness_degradation_pct ?? -8;
      const deckDeg = members[2]?.stiffness_degradation_pct ?? -10;
      const pierDeg = members[0]?.stiffness_degradation_pct ?? -5;

      for (const z of zs) {
        for (let i = 0; i < xs.length - 1; i++) {
          const midX = (xs[i] + xs[i + 1]) / 2;
          const segSide: 'left' | 'right' = midX < 0 ? 'left' : 'right';
          edges.push({
            a: { x: xs[i], y: deckY - sag(xs[i]), z },
            b: { x: xs[i + 1], y: deckY - sag(xs[i + 1]), z },
            color: colorForDegradation(girderDeg, segSide),
            width: 3.2,
          });
        }
      }
      for (const x of xs) {
        edges.push({
          a: { x, y: deckY - sag(x), z: zs[0] },
          b: { x, y: deckY - sag(x), z: zs[1] },
          color: colorForDegradation(deckDeg),
          width: 2.2,
        });
        // Support piers/abutments
        for (const z of zs) {
          edges.push({
            a: { x, y: baseY, z },
            b: { x, y: deckY - sag(x), z },
            color: colorForDegradation(pierDeg),
            width: x === -150 || x === 150 ? 2.8 : 2.2,
          });
        }
      }

      const findCh = (id: string) => channels10.find((c) => c.channel_id === id);
      const sensorNodes = [
        { id: 'D-L1', label: 'Left Disp D-L1', pos: { x: -115, y: deckY - sag(-115), z: -36 }, disp: findCh('D-L1')?.value ?? dispMm * 0.45, color: colorForChannel(findCh('D-L1')) },
        { id: 'D-L2', label: 'Left Disp D-L2', pos: { x: -50, y: deckY - sag(-50), z: -36 }, disp: findCh('D-L2')?.value ?? dispMm * 0.85, color: colorForChannel(findCh('D-L2')) },
        { id: 'D-R2', label: 'Right Disp D-R2', pos: { x: 50, y: deckY - sag(50), z: 36 }, disp: findCh('D-R2')?.value ?? dispMm * 0.85, color: colorForChannel(findCh('D-R2')) },
        { id: 'D-R3', label: 'Right Disp D-R3', pos: { x: 115, y: deckY - sag(115), z: 36 }, disp: findCh('D-R3')?.value ?? dispMm * 0.45, color: colorForChannel(findCh('D-R3')) },
        { id: 'SG-L', label: 'Left Strain SG-L', pos: { x: -50, y: deckY - sag(-50) - 8, z: 36 }, disp: findCh('SG-L')?.value ?? 185, color: colorForChannel(findCh('SG-L')) },
        { id: 'SG-R', label: 'Right Strain SG-R', pos: { x: 50, y: deckY - sag(50) - 8, z: -36 }, disp: findCh('SG-R')?.value ?? 185, color: colorForChannel(findCh('SG-R')) },
      ];

      return { edges, sensorNodes, cx, cy };
    }

    // 4-Story 3D Moment Frame Building
    const levels = [-90, -45, 0, 45, 90];
    const xs = [-65, 65];
    const zs = [-45, 45];
    const edges: Array<{ a: Vec3; b: Vec3; color: string; dashed?: boolean; width?: number }> = [];

    const sway = (y: number, side: 'left' | 'right' = 'left') => {
      const hFrac = (y - levels[0]) / (levels[levels.length - 1] - levels[0]);
      return hFrac * hFrac * deflScale * 6.5 * sideMultiplier(side);
    };

    // Undeformed reference frame (dashed)
    for (const x of xs) {
      for (const z of zs) {
        edges.push({
          a: { x, y: levels[0], z },
          b: { x, y: levels[levels.length - 1], z },
          color: '#334155',
          dashed: true,
          width: 1.2,
        });
      }
    }

    // Columns & floor slabs across 4 stories
    for (let l = 0; l < levels.length - 1; l++) {
      const y0 = levels[l];
      const y1 = levels[l + 1];
      const colDeg = members[Math.min(l, members.length - 1)]?.stiffness_degradation_pct ?? -4;
      const beamDeg = members[Math.min(l + 1, members.length - 1)]?.stiffness_degradation_pct ?? -6;

      for (const x of xs) {
        const colSide: 'left' | 'right' = x < 0 ? 'left' : 'right';
        for (const z of zs) {
          edges.push({
            a: { x: x + sway(y0, colSide), y: y0, z },
            b: { x: x + sway(y1, colSide), y: y1, z },
            color: colorForDegradation(colDeg, colSide),
            width: 3.0,
          });
        }
      }

      // Floor perimeter beams at y1
      const dxL = sway(y1, 'left');
      const dxR = sway(y1, 'right');
      const pts: Vec3[] = [
        { x: xs[0] + dxL, y: y1, z: zs[0] },
        { x: xs[1] + dxR, y: y1, z: zs[0] },
        { x: xs[1] + dxR, y: y1, z: zs[1] },
        { x: xs[0] + dxL, y: y1, z: zs[1] },
      ];
      for (let i = 0; i < 4; i++) {
        edges.push({
          a: pts[i],
          b: pts[(i + 1) % 4],
          color: colorForDegradation(beamDeg),
          width: 2.3,
        });
      }
    }

    const findCh = (id: string) => channels10.find((c) => c.channel_id === id);
    const sensorNodes = [
      { id: 'D-L1', label: 'Left Disp D-L1', pos: { x: xs[0] + sway(levels[1], 'left'), y: levels[1], z: zs[0] }, disp: findCh('D-L1')?.value ?? dispMm * 0.22, color: colorForChannel(findCh('D-L1')) },
      { id: 'D-L2', label: 'Left Disp D-L2', pos: { x: xs[0] + sway(levels[3], 'left'), y: levels[3], z: zs[0] }, disp: findCh('D-L2')?.value ?? dispMm * 0.68, color: colorForChannel(findCh('D-L2')) },
      { id: 'D-R2', label: 'Right Disp D-R2', pos: { x: xs[1] + sway(levels[3], 'right'), y: levels[3], z: zs[1] }, disp: findCh('D-R2')?.value ?? dispMm * 0.68, color: colorForChannel(findCh('D-R2')) },
      { id: 'D-R3', label: 'Right Disp D-R3', pos: { x: xs[1] + sway(levels[4], 'right'), y: levels[4], z: zs[0] }, disp: findCh('D-R3')?.value ?? dispMm, color: colorForChannel(findCh('D-R3')) },
    ];

    return { edges, sensorNodes, cx, cy };
  }, [isBridge, dispMm, exaggeration, vibOsc, members, applyAnomalyDeformation, affectedSide, channels10]);

  const projectedEdges = scene.edges.map((e) => ({
    ...e,
    pa: project3D(e.a, yaw, pitch, zoom, scene.cx, scene.cy),
    pb: project3D(e.b, yaw, pitch, zoom, scene.cx, scene.cy),
  }));

  const projectedNodes = scene.sensorNodes.map((n) => ({
    ...n,
    p: project3D(n.pos, yaw, pitch, zoom, scene.cx, scene.cy),
  }));

  const activeNode = projectedNodes[selectedNode] ?? projectedNodes[0];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => {
              setYaw(isBridge ? -28 : -34);
              setPitch(18);
              setZoom(1);
            }}
            className="rounded border border-slate-700 bg-[#060d1a] px-2.5 py-1 text-slate-300 hover:border-cyan-500/50"
          >
            <RotateCcw className="mr-1 inline h-3 w-3" /> Isometric
          </button>
          <button
            onClick={() => {
              setYaw(0);
              setPitch(0);
            }}
            className="rounded border border-slate-700 bg-[#060d1a] px-2.5 py-1 text-slate-300 hover:border-cyan-500/50"
          >
            Front
          </button>
          <button
            onClick={() => {
              setYaw(0);
              setPitch(72);
            }}
            className="rounded border border-slate-700 bg-[#060d1a] px-2.5 py-1 text-slate-300 hover:border-cyan-500/50"
          >
            Plan
          </button>
          <button
            onClick={() => setAnimateMode((v) => !v)}
            className={`rounded border px-2.5 py-1 font-medium ${
              animateMode
                ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                : 'border-slate-700 bg-[#060d1a] text-slate-300'
            }`}
          >
            {animateMode ? <Pause className="mr-1 inline h-3 w-3" /> : <Play className="mr-1 inline h-3 w-3" />}
            Mode 1 Vib
          </button>
        </div>

        <div className="flex items-center gap-3 font-mono text-[11px] text-slate-400">
          <label className="flex items-center gap-1.5">
            Scale:
            <input
              type="range"
              min={1}
              max={6}
              step={0.5}
              value={exaggeration}
              onChange={(e) => setExaggeration(Number(e.target.value))}
              className="w-16 accent-cyan-400"
            />
            {exaggeration}x
          </label>
          <label className="flex items-center gap-1.5">
            Zoom:
            <input
              type="range"
              min={0.7}
              max={1.4}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="w-16 accent-cyan-400"
            />
          </label>
        </div>
      </div>

      {/* Interactive 3D Viewport (Drag to Orbit) */}
      <div
        className="relative cursor-grab overflow-hidden rounded-xl border border-slate-800 bg-[#050b16] select-none active:cursor-grabbing"
        onMouseDown={(e) => {
          dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
        }}
        onMouseMove={(e) => {
          if (!dragRef.current.active) return;
          const dx = e.clientX - dragRef.current.lastX;
          const dy = e.clientY - dragRef.current.lastY;
          dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
          setYaw((y) => y + dx * 0.6);
          setPitch((p) => Math.max(-75, Math.min(75, p + dy * 0.5)));
        }}
        onMouseUp={() => {
          dragRef.current.active = false;
        }}
        onMouseLeave={() => {
          dragRef.current.active = false;
        }}
      >
        <div className="absolute top-2.5 left-3 z-10 flex flex-wrap items-center gap-1.5 rounded bg-slate-950/80 px-2.5 py-1 font-mono text-[10px] text-slate-300">
          <Eye className="h-3 w-3 text-cyan-400" />
          <span>Drag to orbit ({isBridge ? 'Composite Bridge Twin' : '4-Story RC Frame Twin'})</span>
          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300">
            SIMULATED &bull; DISPLAY {exaggeration}×
          </span>
          {applyAnomalyDeformation && affectedSide && (
            <span className="rounded bg-rose-500/25 px-1.5 py-0.5 text-[9px] font-semibold text-rose-200 uppercase">
              {affectedSide} Anomaly Active
            </span>
          )}
        </div>

        <svg viewBox="0 0 520 330" className="h-72 w-full">
          {/* Reference Ground Grid */}
          <line x1="40" y1="285" x2="480" y2="285" stroke="#1e293b" strokeWidth="1" />
          {projectedEdges.map((e, i) => (
            <line
              key={i}
              x1={e.pa.x}
              y1={e.pa.y}
              x2={e.pb.x}
              y2={e.pb.y}
              stroke={e.color}
              strokeWidth={e.width ?? 2}
              strokeDasharray={e.dashed ? '4 4' : undefined}
              strokeLinecap="round"
              opacity={e.dashed ? 0.55 : 0.95}
            />
          ))}

          {projectedNodes.map((n, idx) => (
            <g key={n.id} onClick={() => setSelectedNode(idx)} className="cursor-pointer">
              <circle
                cx={n.p.x}
                cy={n.p.y}
                r={selectedNode === idx ? 8 : 6}
                fill={(n as { color?: string }).color ?? (selectedNode === idx ? '#22d3ee' : '#0ea5e9')}
                stroke="#050b16"
                strokeWidth="2"
              />
              <text
                x={n.p.x + 9}
                y={n.p.y + 3}
                fill="#e2e8f0"
                fontSize="10"
                fontFamily="monospace"
              >
                {n.id}
              </text>
            </g>
          ))}
        </svg>

        {activeNode && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-[#081222]/90 px-4 py-2 font-mono text-[11px] text-slate-300">
            <span>
              Node: <strong className="text-cyan-300">{activeNode.label}</strong>
            </span>
            <span>
              δ={activeNode.disp.toFixed(2)} mm | ε={latestReading?.strain_ue.toFixed(1) ?? '—'} με | f₁=
              {latestReading?.vibration_hz.toFixed(2) ?? '—'} Hz | T={latestReading?.temperature_c.toFixed(1) ?? '—'}°C
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
