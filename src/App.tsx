import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bot,
  Compass,
  FileWarning,
  LifeBuoy,
  Map as MapIcon,
  Menu,
  Play,
  Radio,
  Settings,
  ShieldAlert,
  Sliders,
  X,
} from 'lucide-react';
import { CommandCentreView } from './components/views/CommandCentreView.tsx';
import { DisasterIntelligenceView } from './components/views/DisasterIntelligenceView.tsx';
import { AgentCouncilView } from './components/views/AgentCouncilView.tsx';
import { LiveMapView } from './components/views/LiveMapView.tsx';
import { DamageAssessmentView } from './components/views/DamageAssessmentView.tsx';
import { RiskIntelligenceView } from './components/views/RiskIntelligenceView.tsx';
import { RescueOperationsView } from './components/views/RescueOperationsView.tsx';
import { WhatIfSimulatorView } from './components/views/WhatIfSimulatorView.tsx';
import { CitizenSosView } from './components/views/CitizenSosView.tsx';
import { ReportsAnalyticsView } from './components/views/ReportsAnalyticsView.tsx';
import { SettingsView } from './components/views/SettingsView.tsx';
import type { NavSection, PlatformState } from './types.ts';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof Activity }> = [
  { id: 'command-centre', label: 'Command Centre', icon: Activity },
  { id: 'disaster-intelligence', label: 'Disaster Intelligence', icon: Compass },
  { id: 'agent-council', label: 'AI Agent Council', icon: Bot },
  { id: 'live-map', label: 'Live Geospatial Map', icon: MapIcon },
  { id: 'damage-assessment', label: 'Damage Assessment', icon: FileWarning },
  { id: 'risk-intelligence', label: 'Risk Intelligence', icon: ShieldAlert },
  { id: 'rescue-operations', label: 'Rescue Operations', icon: LifeBuoy },
  { id: 'what-if-simulator', label: 'What-If Simulator', icon: Sliders },
  { id: 'citizen-sos', label: 'Citizen SOS', icon: Radio },
  { id: 'reports-analytics', label: 'Reports and Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('command-centre');
  const [state, setState] = useState<PlatformState | null>(null);
  const [loading, setLoading] = useState(true);
  const [demoRunning, setDemoRunning] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'error' | 'success' } | null>(null);

  const notify = useCallback((msg: string, tone: 'info' | 'error' | 'success' = 'info') => {
    setToast({ msg, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(id);
  }, [toast]);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      if (!res.ok) throw new Error('Failed to load RESQAI state');
      const data = (await res.json()) as PlatformState;
      setState(data);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to reach backend', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    fetchState();
  }, [fetchState]);

  const handleStartDemoMission = async () => {
    setDemoRunning(true);
    try {
      const res = await fetch('/api/demo/start', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || 'Demo mission failed.', 'error');
        return;
      }
      setState(data.state);
      notify(
        'Chennai Flood Demo Mission (Simulated) complete: 9 agents executed, map updated, proposals awaiting human approval.',
        'success'
      );
    } catch {
      notify('Network error starting Demo Mission.', 'error');
    } finally {
      setDemoRunning(false);
    }
  };

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeSection)?.label || 'Command Centre';

  return (
    <div className="min-h-screen flex bg-[#0A1120] text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-[#0A1120] text-slate-200 border-r border-slate-800 shrink-0">
        <div className="px-5 py-5 border-b border-slate-800">
          <div className="font-display text-xl font-extrabold tracking-tight text-amber-400">
            RESQAI
          </div>
          <p className="text-[11px] text-slate-400 mt-1 leading-snug">
            Disaster Intelligence &amp; Rescue Coordination
          </p>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 text-[11px] text-slate-400 space-y-1">
          <p className="font-mono text-slate-300">NavIC SPS Overlay Ready</p>
          <p>Human approval required for all dispatches.</p>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-72 max-w-full bg-[#0A1120] text-slate-200 flex flex-col z-10">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <span className="font-display text-lg font-extrabold text-amber-400">RESQAI</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors ${
                      active
                        ? 'bg-amber-400 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Operational Workspace */}
      <div className="flex-1 flex flex-col min-w-0 bg-[#F1F5F9]">
        {/* Top Command Bar */}
        <header className="sticky top-0 z-30 bg-[#0F172A] text-white border-b border-slate-800 px-4 lg:px-8 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-md bg-slate-800 text-slate-200"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm font-semibold truncate">
              <span className="text-amber-400 font-display font-bold lg:hidden">RESQAI</span>
              <span className="text-slate-500 lg:hidden">/</span>
              <span className="truncate">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {state?.demo_loaded && (
              <span className="hidden sm:inline text-xs font-mono text-amber-300 whitespace-nowrap">
                Simulated Chennai Flood Active
              </span>
            )}
            <button
              type="button"
              onClick={handleStartDemoMission}
              disabled={demoRunning}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              {demoRunning ? 'Running Demo...' : 'Start Demo Mission'}
            </button>
          </div>
        </header>

        {/* Toast Feedback */}
        {toast && (
          <div className="fixed bottom-4 right-4 z-50 max-w-md rounded-lg shadow-xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 bg-white border-slate-200 text-slate-900">
            <span
              className={
                toast.tone === 'error'
                  ? 'text-red-700 font-semibold'
                  : toast.tone === 'success'
                    ? 'text-emerald-700 font-semibold'
                    : 'text-slate-800'
              }
            >
              {toast.msg}
            </span>
            <button type="button" onClick={() => setToast(null)} className="text-slate-400 hover:text-slate-700">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Active View Content */}
        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {loading || !state ? (
            <div className="rounded-lg bg-white border border-slate-200 p-12 text-center text-sm text-slate-600">
              Initializing RESQAI Command Centre...
            </div>
          ) : (
            <>
              {activeSection === 'command-centre' && (
                <CommandCentreView
                  state={state}
                  demoRunning={demoRunning}
                  onStartDemoMission={handleStartDemoMission}
                  onNavigate={setActiveSection}
                />
              )}
              {activeSection === 'disaster-intelligence' && (
                <DisasterIntelligenceView
                  state={state}
                  onStateUpdate={setState}
                  onNotify={notify}
                />
              )}
              {activeSection === 'agent-council' && (
                <AgentCouncilView state={state} onStateUpdate={setState} onNotify={notify} />
              )}
              {activeSection === 'live-map' && <LiveMapView state={state} />}
              {activeSection === 'damage-assessment' && (
                <DamageAssessmentView state={state} onStateUpdate={setState} onNotify={notify} />
              )}
              {activeSection === 'risk-intelligence' && (
                <RiskIntelligenceView state={state} onStateUpdate={setState} onNotify={notify} />
              )}
              {activeSection === 'rescue-operations' && (
                <RescueOperationsView state={state} onStateUpdate={setState} onNotify={notify} />
              )}
              {activeSection === 'what-if-simulator' && <WhatIfSimulatorView state={state} />}
              {activeSection === 'citizen-sos' && (
                <CitizenSosView state={state} onStateUpdate={setState} onNotify={notify} />
              )}
              {activeSection === 'reports-analytics' && (
                <ReportsAnalyticsView state={state} onNotify={notify} />
              )}
              {activeSection === 'settings' && (
                <SettingsView state={state} onStateUpdate={setState} onNotify={notify} />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
