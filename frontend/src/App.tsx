import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Box,
  BrainCircuit,
  Building2,
  FlaskConical,
  GitMerge,
  HardHat,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  Radio,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { LandingPage } from './components/LandingPage';
import { LoginPage } from './components/LoginPage';
import { MethodologyModal } from './components/MethodologyModal';
import { AIPredictionModule } from './components/modules/AIPredictionModule';
import { AnalyticsReportsModule } from './components/modules/AnalyticsReportsModule';
import { ConstructionStageModule } from './components/modules/ConstructionStageModule';
import { FEMAnalysisModule } from './components/modules/FEMAnalysisModule';
import { HealthAssessmentModule } from './components/modules/HealthAssessmentModule';
import { ProjectOverviewModule } from './components/modules/ProjectOverviewModule';
import { ResearchValidationModule } from './components/modules/ResearchValidationModule';
import { SSBTTransferModule } from './components/modules/SSBTTransferModule';
import { SelfLearningModule } from './components/modules/SelfLearningModule';
import { SensorMonitoringModule } from './components/modules/SensorMonitoringModule';
import { StructuresWorkflowModule } from './components/modules/StructuresWorkflowModule';
import { ConditionBadge } from './components/ui';
import { type BackendMode, setAuthTokenProvider, shmApi } from './services/apiClient';
import {
  getAccessToken,
  getCurrentSession,
  getUserProfile,
  navigateAuthRoute,
  signOutUser,
  subscribeAuthChanges,
} from './services/authService';
import type { Structure, StructureDashboard } from './types/shm';

const NAV_ITEMS = [
  { id: 'overview', label: '1. Project Overview', icon: LayoutDashboard },
  { id: 'construction', label: '2. Construction Stage', icon: HardHat },
  { id: 'ssbt', label: '3. SSBT Baseline Transfer', icon: GitMerge },
  { id: 'sensors', label: '4. Sensor Monitoring', icon: Radio },
  { id: 'fem', label: '5. FEM Analysis', icon: Box },
  { id: 'ai', label: '6. AI Prediction', icon: BrainCircuit },
  { id: 'self_learning', label: '7. Self-Learning Engine', icon: Sparkles },
  { id: 'health', label: '8. Health Assessment', icon: ShieldAlert },
  { id: 'structures', label: '9. New & Existing Structures', icon: Building2 },
  { id: 'reports', label: '10. Analytics & Reports', icon: BarChart3 },
  { id: 'validation', label: '11. Research Validation', icon: FlaskConical },
];

const DEMO_SESSION_KEY = 'ssbt_demo_mode';

export default function App() {
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [session, setSession] = useState<Session | null>(null);
  const [demoMode, setDemoMode] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.sessionStorage.getItem(DEMO_SESSION_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [passwordRecovery, setPasswordRecovery] = useState<boolean>(false);
  const [showLanding, setShowLanding] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [structures, setStructures] = useState<Structure[]>([]);
  const [selectedId, setSelectedId] = useState<string>('STR-NEW-001');
  const [dashboard, setDashboard] = useState<StructureDashboard | null>(null);
  const [backendMode, setBackendMode] = useState<BackendMode>('local_simulation_fallback');
  const [tfAvailable, setTfAvailable] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [docsOpen, setDocsOpen] = useState<boolean>(false);
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState<boolean>(false);

  useEffect(() => {
    setAuthTokenProvider(() => getAccessToken());
    let mounted = true;

    getCurrentSession().then((initialSession) => {
      if (!mounted) return;
      setSession(initialSession);
      setAuthReady(true);
    });

    const unsubscribe = subscribeAuthChanges((event, nextSession) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecovery(true);
      }
      setSession(nextSession);
      if (!nextSession) {
        setPasswordRecovery(false);
        setStructures([]);
        setDashboard(null);
        setShowLanding(false);
        setActiveTab('overview');
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const handleEnterDemo = useCallback(() => {
    try {
      window.sessionStorage.setItem(DEMO_SESSION_KEY, 'true');
    } catch {
      // Ignore storage restrictions
    }
    setDemoMode(true);
    setPasswordRecovery(false);
    setShowLanding(false);
    navigateAuthRoute('dashboard');
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOutUser();
    try {
      window.sessionStorage.removeItem(DEMO_SESSION_KEY);
    } catch {
      // Ignore storage restrictions
    }
    setDemoMode(false);
    setSession(null);
    setStructures([]);
    setDashboard(null);
    setShowLanding(false);
    setAccountMenuOpen(false);
    setActiveTab('overview');
    navigateAuthRoute('signin');
  }, []);

  const loadData = useCallback(async (targetId: string) => {
    setLoading(true);
    try {
      const [health, listRes, dashRes] = await Promise.all([
        shmApi.checkHealth(),
        shmApi.listStructures(),
        shmApi.getDashboard(targetId),
      ]);
      setBackendMode(health.mode);
      setTfAvailable(health.tensorflowAvailable);
      setStructures(listRes.structures);
      setDashboard(dashRes.dashboard);
    } catch (err) {
      if (err instanceof Error && err.message.includes('401')) {
        await handleSignOut();
      }
    } finally {
      setLoading(false);
    }
  }, [handleSignOut]);

  useEffect(() => {
    if (!session && !demoMode) return;
    loadData(selectedId);
  }, [session, demoMode, selectedId, loadData]);

  const handleRefresh = async () => {
    if (!session && !demoMode) return;
    await loadData(selectedId);
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#060d1a] text-sm text-slate-300">
        Verifying session...
      </div>
    );
  }

  if ((!session && !demoMode) || passwordRecovery) {
    return (
      <LoginPage
        initialMode={passwordRecovery ? 'recovery' : 'signin'}
        onEnterDemo={handleEnterDemo}
        onAuthenticated={async () => {
          const next = await getCurrentSession();
          setDemoMode(false);
          setPasswordRecovery(false);
          setSession(next);
          setShowLanding(false);
        }}
      />
    );
  }

  const userProfile = session
    ? getUserProfile(session.user)
    : {
        fullName: 'Demo Researcher',
        email: 'demo-mode@local-sandbox',
        avatarUrl: null,
        provider: 'demo',
      };
  const userInitials = userProfile.fullName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || 'U';

  if (showLanding) {
    return (
      <>
        <LandingPage
          onLaunchPlatform={(initialModule) => {
            if (initialModule) setActiveTab(initialModule);
            setShowLanding(false);
          }}
          onOpenDocs={() => setDocsOpen(true)}
        />
        <MethodologyModal open={docsOpen} onClose={() => setDocsOpen(false)} />
      </>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#060d1a] text-slate-100">
      {mobileNavOpen && (
        <div
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-30 bg-black/65 backdrop-blur-xs lg:hidden"
        />
      )}
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-slate-800/90 bg-[#081222] transition-transform lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/15 text-cyan-400">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-bold tracking-wider text-white uppercase">SSBT Smart SHM</div>
              <div className="font-mono text-[10px] text-cyan-400">Research Prototype v0.9</div>
            </div>
          </div>
          <button onClick={() => setMobileNavOpen(false)} className="text-slate-400 lg:hidden">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Structure Selector */}
        <div className="border-b border-slate-800 px-4 py-3">
          <label className="mb-1.5 block text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            Active Monitored Structure
          </label>
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-[#060d1a] px-2.5 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
          >
            {structures.map((s) => (
              <option key={s.id} value={s.id}>
                [{s.structure_type === 'new' ? 'NEW' : 'EXT'}] {s.name}
              </option>
            ))}
          </select>
        </div>

        {/* 10 Modules Nav */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileNavOpen(false);
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-medium transition ${
                  active
                    ? 'border border-cyan-500/40 bg-cyan-500/15 text-cyan-300 shadow-sm'
                    : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-100'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-cyan-400' : 'text-slate-500'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Bottom Docs & Mode Indicator */}
        <div className="space-y-2 border-t border-slate-800 p-4 text-[11px]">
          <button
            onClick={() => setShowLanding(true)}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-[#060d1a] px-3 py-2 font-medium text-slate-200 hover:border-cyan-500/40"
          >
            <Home className="h-3.5 w-3.5 text-cyan-400" />
            Public Home (smartstructure.in)
          </button>
          <button
            onClick={() => setDocsOpen(true)}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 font-medium text-cyan-300 hover:bg-cyan-500/20"
          >
            <BookOpen className="h-3.5 w-3.5" />
            Math Formulation &amp; Docs
          </button>
          <div
            className={`rounded-lg border px-3 py-2 text-slate-300 ${
              demoMode
                ? 'border-amber-500/35 bg-amber-950/25'
                : 'border-emerald-500/25 bg-emerald-950/20'
            }`}
          >
            {demoMode && (
              <div className="mb-1.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-center text-[9px] font-bold tracking-wide text-amber-300 uppercase">
                Demo Mode – Not Secure Authentication
              </div>
            )}
            <div className="flex items-center gap-2.5">
              {userProfile.avatarUrl ? (
                <img
                  src={userProfile.avatarUrl}
                  alt={userProfile.fullName}
                  referrerPolicy="no-referrer"
                  className="h-8 w-8 shrink-0 rounded-full border border-emerald-500/40 object-cover"
                />
              ) : (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-emerald-500/40 bg-emerald-500/15 text-[11px] font-bold text-emerald-300">
                  {userInitials}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 truncate font-semibold text-white">
                  <UserCheck className="h-3 w-3 shrink-0 text-emerald-400" />
                  <span className="truncate">{userProfile.fullName}</span>
                </div>
                <div className="truncate text-[10px] text-slate-400">{userProfile.email}</div>
              </div>
            </div>
          </div>
          <button
            onClick={handleSignOut}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-rose-500/35 bg-rose-950/25 px-3 py-2 font-medium text-rose-200 transition hover:bg-rose-900/40"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
          <div className="rounded-lg border border-slate-800 bg-[#060d1a] px-3 py-2 text-slate-400">
            <div className="flex items-center justify-between">
              <span>API Engine:</span>
              <span
                className={`font-mono font-semibold ${
                  backendMode === 'fastapi_sqlite' ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {backendMode === 'fastapi_sqlite' ? 'FastAPI+SQLite' : 'Local Sandbox'}
              </span>
            </div>
            {backendMode === 'fastapi_sqlite' && (
              <div className="mt-1 flex items-center justify-between">
                <span>Keras TF:</span>
                <span className="font-mono text-cyan-300">{tfAvailable ? 'Active' : 'NumPy Fallback'}</span>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/90 bg-[#060d1a]/90 px-3.5 py-3 backdrop-blur sm:px-5 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open Navigation Menu"
              className="shrink-0 rounded-lg border border-slate-700 p-1.5 text-slate-300 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-xs font-bold tracking-wide text-white sm:text-base">
                SMART STRUCTURE – SELF-LEARNING DEFORMATION PREDICTION SYSTEM (SSBT)
              </h1>
              <p className="truncate text-[11px] text-slate-400 sm:text-xs">
                Active Module: <span className="text-cyan-300">{activeNav.label}</span>
                {dashboard && (
                  <span className="ml-2 hidden font-mono text-slate-500 sm:inline">
                    | {dashboard.structure.id} ({dashboard.structure.location})
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {dashboard && <ConditionBadge condition={dashboard.health_summary.condition} />}
            <button
              onClick={handleRefresh}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0a1628] px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-500/50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-cyan-400' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((open) => !open)}
                aria-label="Open account menu"
                aria-expanded={accountMenuOpen}
                className="flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0a1628] px-2 py-1 text-xs text-slate-200 transition hover:border-cyan-500/50"
              >
                {userProfile.avatarUrl ? (
                  <img
                    src={userProfile.avatarUrl}
                    alt={userProfile.fullName}
                    referrerPolicy="no-referrer"
                    className="h-6 w-6 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/20 text-[10px] font-bold text-emerald-300">
                    {userInitials}
                  </span>
                )}
                <span className="hidden max-w-[120px] truncate md:inline">{userProfile.fullName}</span>
              </button>
              {accountMenuOpen && (
                <div className="absolute right-0 z-50 mt-2 w-60 rounded-xl border border-slate-700 bg-[#0a1628] p-3 shadow-2xl">
                  <div className="border-b border-slate-800 pb-2.5">
                    <div className="truncate text-xs font-semibold text-white">{userProfile.fullName}</div>
                    <div className="truncate text-[11px] text-slate-400">{userProfile.email}</div>
                    <div className="mt-1 inline-flex rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[9px] text-cyan-300 uppercase">
                      Provider: {userProfile.provider}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-950/30 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-900/45"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Mobile Quick Module Selector */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-slate-800/80 bg-[#081222] px-3.5 py-2 lg:hidden">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                activeTab === item.id
                  ? 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/40'
                  : 'bg-[#060d1a] text-slate-400'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <main className="flex-1 p-3.5 sm:p-5 lg:p-6">
          {!dashboard ? (
            <div className="flex h-64 items-center justify-center text-sm text-slate-400">
              Loading structural monitoring workspace...
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <ProjectOverviewModule dashboard={dashboard} onNavigate={setActiveTab} />
              )}
              {activeTab === 'construction' && (
                <ConstructionStageModule dashboard={dashboard} onRefresh={handleRefresh} />
              )}
              {activeTab === 'ssbt' && (
                <SSBTTransferModule dashboard={dashboard} onRefresh={handleRefresh} />
              )}
              {activeTab === 'sensors' && (
                <SensorMonitoringModule dashboard={dashboard} onRefresh={handleRefresh} />
              )}
              {activeTab === 'fem' && (
                <FEMAnalysisModule dashboard={dashboard} onRefresh={handleRefresh} />
              )}
              {activeTab === 'ai' && (
                <AIPredictionModule dashboard={dashboard} onRefresh={handleRefresh} />
              )}
              {activeTab === 'self_learning' && (
                <SelfLearningModule dashboard={dashboard} onRefresh={handleRefresh} />
              )}
              {activeTab === 'health' && (
                <HealthAssessmentModule dashboard={dashboard} onRefresh={handleRefresh} />
              )}
              {activeTab === 'structures' && (
                <StructuresWorkflowModule
                  structures={structures}
                  dashboard={dashboard}
                  onSelectStructure={setSelectedId}
                  onRefresh={handleRefresh}
                />
              )}
              {activeTab === 'reports' && (
                <AnalyticsReportsModule dashboard={dashboard} backendMode={backendMode} />
              )}
              {activeTab === 'validation' && (
                <ResearchValidationModule
                  dashboard={dashboard}
                  backendMode={backendMode}
                  onRefresh={handleRefresh}
                />
              )}
            </>
          )}
        </main>
      </div>

      <MethodologyModal open={docsOpen} onClose={() => setDocsOpen(false)} />
    </div>
  );
}
