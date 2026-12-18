import React from 'react';
import {
  Activity,
  ArrowRight,
  BookOpen,
  Box,
  BrainCircuit,
  Building2,
  FileDown,
  FlaskConical,
  GitMerge,
  HardHat,
  Radio,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

const MODULE_CARDS = [
  {
    id: 'overview',
    title: '1. Project Overview',
    desc: 'Unified structural health dashboard with deformation trends, baseline confidence, and telemetry KPIs.',
    icon: Activity,
  },
  {
    id: 'construction',
    title: '2. Construction Stage Monitoring',
    desc: 'Stage-wise acquisition across Foundation, Column & Beam, Slab, and Structural Completion.',
    icon: HardHat,
  },
  {
    id: 'ssbt',
    title: '3. SSBT Baseline Transfer',
    desc: 'Proposed prototype transferring thermally normalized construction history into initial service baselines.',
    icon: GitMerge,
  },
  {
    id: 'sensors',
    title: '4. Sensor & ESP32 Telemetry',
    desc: 'Simulated Displacement, Strain, Vibration, and Temperature channels with ESP32 REST/MQTT schema.',
    icon: Radio,
  },
  {
    id: 'fem',
    title: '5. FEM Structural Analysis',
    desc: 'Interactive structural wireframe stiffness map, modulus calibration, and ΔEI degradation proxy.',
    icon: Box,
  },
  {
    id: 'ai',
    title: '6. AI Deformation Prediction',
    desc: 'LSTM and GRU sequence forecasting interfaces with dynamically computed MAE and RMSE metrics.',
    icon: BrainCircuit,
  },
  {
    id: 'self_learning',
    title: '7. Self-Learning Engine',
    desc: '6-stage adaptation loop with mandatory quarantine gate — never retrains on unverified data.',
    icon: Sparkles,
  },
  {
    id: 'health',
    title: '8. Health & Alert Assessment',
    desc: 'Normal, Warning, and Critical deviation envelopes, stiffness shifts, and alert acknowledgement.',
    icon: ShieldCheck,
  },
  {
    id: 'structures',
    title: '9. New & Existing Structures',
    desc: 'Dual workflows for newly constructed structures (SSBT) and legacy structures (Inspection + FEM).',
    icon: Building2,
  },
  {
    id: 'reports',
    title: '10. Analytics & PDF Reports',
    desc: 'Longitudinal structural analytics and one-click engineering PDF report generation.',
    icon: FileDown,
  },
];

export const LandingPage: React.FC<{
  onLaunchPlatform: (initialModule?: string) => void;
  onOpenDocs: () => void;
}> = ({ onLaunchPlatform, onOpenDocs }) => {
  return (
    <div className="min-h-screen bg-[#060d1a] text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#060d1a]/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/40 bg-cyan-500/15 text-cyan-400">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-wide text-white">SMART STRUCTURE (SSBT)</div>
              <div className="font-mono text-[11px] text-cyan-400">www.smartstructure.in</div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onOpenDocs}
              className="hidden items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0a1628] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-cyan-500/50 sm:inline-flex"
            >
              <BookOpen className="h-3.5 w-3.5 text-cyan-400" />
              Math &amp; Methodology
            </button>
            <button
              onClick={() => onLaunchPlatform('overview')}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:bg-cyan-400"
            >
              Open Live Dashboard
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-800/70">
        <div className="mx-auto max-w-7xl px-5 py-16 lg:py-22">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3.5 py-1 text-xs font-medium text-cyan-300">
              Research Prototype • Construction-to-Operation Smart SHM
            </div>
            <h1 className="mt-5 text-3xl font-bold tracking-tight text-white sm:text-5xl sm:leading-tight">
              Smart Structure – Self-Learning Deformation Prediction System
            </h1>
            <p className="mt-5 text-base leading-relaxed text-slate-300 sm:text-lg">
              An enterprise-grade Structural Health Monitoring (SHM) software prototype integrating{' '}
              <span className="text-cyan-300">construction-stage structural data</span>, proposed{' '}
              <span className="text-cyan-300">Stage-to-Service Baseline Transfer (SSBT)</span>, simulated{' '}
              <span className="text-cyan-300">FEM calibration</span>, and validation-gated{' '}
              <span className="text-cyan-300">LSTM/GRU AI forecasting</span> for both newly constructed and existing
              structures.
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <button
                onClick={() => onLaunchPlatform('overview')}
                className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-6 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-500/25 transition hover:bg-cyan-400"
              >
                Launch Interactive SHM Platform
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                onClick={() => onLaunchPlatform('ssbt')}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#0a1628] px-5 py-3 text-sm font-medium text-slate-200 transition hover:border-cyan-500/50"
              >
                Explore SSBT Workflow
              </button>
              <button
                onClick={onOpenDocs}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-[#081222] px-5 py-3 text-sm font-medium text-cyan-300 transition hover:border-cyan-500/40"
              >
                <BookOpen className="h-4 w-4" />
                Mathematical Formulation
              </button>
            </div>
          </div>

          {/* Research Disclaimer */}
          <div className="mt-10 flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-950/20 p-4 text-xs text-amber-200">
            <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <strong>Academic Research Prototype Notice:</strong> All datasets, ESP32 sensor feeds, and FEM nodal
              responses in this public demonstration are <strong>simulated</strong>. The SSBT operator is a proposed
              algorithmic prototype with documented assumptions and does not diagnose real-world structural safety.
            </div>
          </div>
        </div>
      </section>

      {/* 10 Modules Grid */}
      <section className="mx-auto max-w-7xl px-5 py-14">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-white sm:text-2xl">10 Integrated Engineering Modules</h2>
            <p className="mt-1 text-sm text-slate-400">
              Click any module below to open it directly inside the interactive monitoring workspace.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {MODULE_CARDS.map((mod) => {
            const Icon = mod.icon;
            return (
              <button
                key={mod.id}
                onClick={() => onLaunchPlatform(mod.id)}
                className="group flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0a1628]/90 p-5 text-left transition hover:border-cyan-500/50 hover:bg-[#0d1d35]"
              >
                <div>
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-400 group-hover:bg-cyan-500/20">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="mt-3.5 text-sm font-semibold text-white group-hover:text-cyan-300">{mod.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{mod.desc}</p>
                </div>
                <div className="mt-4 inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-400">
                  Open Module <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 bg-[#081222]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-6 text-xs text-slate-400">
          <div>
            <strong className="text-slate-200">Smart Structure – Self-Learning Deformation Prediction System (SSBT)</strong>
            <span className="ml-2 font-mono text-cyan-400">• https://www.smartstructure.in</span>
          </div>
          <div>React • TypeScript • Tailwind CSS • Recharts • Python FastAPI • SQLite</div>
        </div>
      </footer>
    </div>
  );
};
