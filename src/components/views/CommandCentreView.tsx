import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Download,
  MapPin,
  Play,
  Radio,
  ShieldAlert,
  Truck,
  Users,
} from 'lucide-react';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { LeafletCommandMap } from '../LeafletCommandMap.tsx';
import { exportDisasterAssessmentPDF } from '../../utils/exportReports.ts';
import type { NavSection, PlatformState } from '../../types.ts';

interface CommandCentreViewProps {
  state: PlatformState;
  demoRunning: boolean;
  onStartDemoMission: () => void;
  onNavigate: (section: NavSection) => void;
}

export function CommandCentreView({
  state,
  demoRunning,
  onStartDemoMission,
  onNavigate,
}: CommandCentreViewProps) {
  const activeDetections = state.detections.filter((d) => d.verification_status !== 'Rejected');
  const candidateSurvivors = activeDetections.filter((d) => d.object_class === 'person').length;
  const criticalLocations = state.incidents.filter((i) => i.priority === 'Critical').length;
  const damagedBuildings = activeDetections.filter(
    (d) =>
      ['building', 'bridge_deck'].includes(d.object_class) &&
      ['Moderate', 'Severe'].includes(d.damage_level)
  ).length;
  const blockedRoads = state.road_segments.filter(
    (r) => r.status === 'Blocked' || r.status === 'Flooded' || r.status === 'Unverified'
  ).length;
  const availableTeams = state.rescue_teams.filter((t) => t.availability === 'Available').length;
  const pendingSos = state.citizen_sos.filter((s) => s.verification_status === 'Pending').length;
  const activeIncidents = state.incidents.filter((i) => i.status === 'Active').length;
  const completedAgents = state.agent_runs.filter((a) => a.status === 'Completed' || a.status === 'Warning').length;
  const analysisPct =
    state.agent_runs.length > 0 ? Math.round((completedAgents / 9) * 100) : 0;

  const severityChartData = state.incidents.map((inc) => ({
    name: inc.sector,
    severity: inc.severity,
    priority: inc.priority,
  }));

  const kpis = [
    { label: 'Total Detected Objects', value: activeDetections.length, meta: `${state.detections.filter((d) => d.verification_status === 'Confirmed').length} verified`, tone: 'text-slate-900', icon: Activity },
    { label: 'Candidate Survivors (Verify)', value: candidateSurvivors, meta: 'Imagery unconfirmed', tone: candidateSurvivors > 0 ? 'text-red-600' : 'text-slate-900', icon: Users },
    { label: 'Critical Affected Locations', value: criticalLocations, meta: 'Priority >= 78/100', tone: criticalLocations > 0 ? 'text-red-600' : 'text-slate-900', icon: ShieldAlert },
    { label: 'Damaged Structures', value: damagedBuildings, meta: 'Moderate or Severe', tone: damagedBuildings > 0 ? 'text-amber-600' : 'text-slate-900', icon: Building2 },
    { label: 'Blocked / Unverified Roads', value: blockedRoads, meta: `${state.road_segments.filter((r) => r.status === 'Accessible').length} clear corridors`, tone: blockedRoads > 0 ? 'text-amber-600' : 'text-emerald-600', icon: AlertTriangle },
    { label: 'Available Rescue Teams', value: availableTeams, meta: `${state.rescue_teams.length} total units`, tone: 'text-emerald-700', icon: Truck },
    { label: 'Pending SOS Reports', value: pendingSos, meta: `${state.citizen_sos.length} total received`, tone: pendingSos > 0 ? 'text-amber-600' : 'text-slate-900', icon: Radio },
    { label: 'Active Disaster Incidents', value: activeIncidents, meta: state.demo_loaded ? 'Includes Simulated Demo' : 'Real Operations', tone: 'text-slate-900', icon: MapPin },
    { label: 'AI Analysis Completion', value: `${analysisPct}%`, meta: `${state.agent_runs.length}/9 agents ran`, tone: analysisPct >= 100 ? 'text-emerald-700' : 'text-slate-900', icon: CheckCircle2 },
  ];

  return (
    <div className="space-y-6">
      {/* Top Operational Mission Banner */}
      <div className="rounded-lg bg-[#0F172A] text-white border border-slate-800 p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-amber-300 font-mono">
            <span>EMERGENCY OPERATIONS COMMAND CENTRE</span>
            <span aria-hidden="true">·</span>
            <span>ISRO NavIC SPS GEOREFERENCING</span>
            <span aria-hidden="true">·</span>
            <span>{state.demo_loaded ? 'SIMULATED CHENNAI FLOOD SCENARIO ACTIVE' : 'STANDBY MODE'}</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            See the Disaster. Understand the Risk. Coordinate the Rescue.
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Multisource vision detection, damage assessment, NavIC positioning, and 8 specialist AI agents
            synthesized for human-verified rescue coordination.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onStartDemoMission}
            disabled={demoRunning}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current" />
            {demoRunning ? 'Running 9-Agent Pipeline...' : 'Start Demo Mission'}
          </button>
          {state.demo_loaded && (
            <button
              type="button"
              onClick={() => exportDisasterAssessmentPDF(state, 'RESQAI Chennai Flood Demo Report (Simulated)')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Sample Report PDF
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('disaster-intelligence')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 font-medium text-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            Upload Imagery
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 9-Card Operational KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="rounded-lg bg-white border border-slate-200 p-4 flex items-start justify-between gap-3"
            >
              <div>
                <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                <p className={`text-2xl font-bold font-mono tabular-nums mt-1 ${kpi.tone}`}>
                  {kpi.value}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">{kpi.meta}</p>
              </div>
              <div className="p-2 rounded-md bg-slate-50 border border-slate-100 text-slate-500 shrink-0">
                <Icon className="w-4 h-4" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Map Preview + Disaster Severity Overview */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-stretch">
        <div className="xl:col-span-2 flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-base font-bold text-slate-900">Geospatial Operational Preview</h2>
            <button
              type="button"
              onClick={() => onNavigate('live-map')}
              className="text-xs font-semibold text-amber-700 hover:text-amber-800 cursor-pointer"
            >
              Open Full Command Map &rarr;
            </button>
          </div>
          <LeafletCommandMap state={state} compact heightClass="h-[360px]" />
        </div>

        <div className="rounded-lg bg-white border border-slate-200 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Disaster Severity Overview</h2>
                <p className="text-xs text-slate-500">Composite risk index across active sectors</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('risk-intelligence')}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Details
              </button>
            </div>

            {severityChartData.length === 0 ? (
              <div className="py-16 text-center text-xs text-slate-500">
                No active incidents yet. Click <span className="font-semibold text-slate-800">Start Demo Mission</span> or upload imagery.
              </div>
            ) : (
              <div className="h-56 mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={severityChartData} layout="vertical" margin={{ left: 10, right: 20 }}>
                    <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} />
                    <YAxis dataKey="name" type="category" width={85} tick={{ fontSize: 11, fill: '#0F172A' }} />
                    <Tooltip />
                    <Bar dataKey="severity" radius={[0, 4, 4, 0]}>
                      {severityChartData.map((entry, idx) => (
                        <Cell
                          key={idx}
                          fill={entry.priority === 'Critical' ? '#DC2626' : entry.priority === 'High' ? '#EA580C' : '#F59E0B'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 text-xs text-slate-600 flex items-center justify-between">
            <span>Human-approved deployments</span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {state.allocations.filter((a) => a.human_approved === 1).length} / {state.allocations.length}
            </span>
          </div>
        </div>
      </div>

      {/* Recent Alerts + Agent Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-lg bg-white border border-slate-200 p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900">Recent Operational Alerts</h2>
            <button
              type="button"
              onClick={() => onNavigate('citizen-sos')}
              className="text-xs font-medium text-amber-700 hover:underline cursor-pointer"
            >
              View Citizen SOS
            </button>
          </div>
          <div className="mt-3 divide-y divide-slate-100">
            {state.incidents.length === 0 && state.citizen_sos.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">No active alerts in queue.</p>
            ) : (
              <>
                {state.incidents.map((inc) => (
                  <div key={inc.id} className="py-3 flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{inc.title}</p>
                      <p className="text-xs text-slate-600 mt-0.5">{inc.description}</p>
                      <p className="text-[11px] font-mono text-slate-500 mt-1">
                        {inc.priority} · Severity {inc.severity}/100 · {inc.data_mode}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        inc.priority === 'Critical' ? 'text-red-600' : 'text-amber-600'
                      }`}
                    >
                      {inc.priority}
                    </span>
                  </div>
                ))}
                {state.citizen_sos.slice(0, 3).map((sos) => (
                  <div key={sos.id} className="py-3 flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {sos.tracking_code} · {sos.parsed_incident_type}
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {sos.parsed_location} ({sos.people_count} person(s)) · {sos.language}
                      </p>
                    </div>
                    <span className="text-xs font-mono text-slate-700 shrink-0">{sos.verification_status}</span>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>

        <div className="rounded-lg bg-white border border-slate-200 p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900">AI Agent Activity Feed</h2>
            <button
              type="button"
              onClick={() => onNavigate('agent-council')}
              className="text-xs font-medium text-amber-700 hover:underline cursor-pointer"
            >
              Open Agent Council
            </button>
          </div>
          <div className="mt-3 divide-y divide-slate-100 max-h-80 overflow-y-auto">
            {state.agent_runs.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Agents on standby. Start Demo Mission or upload data to run the Council.
              </p>
            ) : (
              state.agent_runs.map((run) => (
                <div key={run.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{run.agent_name}</p>
                    <p className="text-xs text-slate-600 truncate">{run.input_summary}</p>
                  </div>
                  <div className="text-right shrink-0 font-mono text-xs tabular-nums">
                    <span
                      className={
                        run.status === 'Completed'
                          ? 'text-emerald-700 font-semibold'
                          : run.status === 'Warning'
                            ? 'text-amber-600 font-semibold'
                            : 'text-red-600 font-semibold'
                      }
                    >
                      {run.status}
                    </span>
                    <p className="text-[11px] text-slate-500">{Math.round(run.confidence * 100)}% · {run.execution_ms}ms</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Rescue Team Availability + Resource Inventory + Disaster Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="rounded-lg bg-white border border-slate-200 p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="text-sm font-bold text-slate-900">Rescue Team Availability</h2>
            <button
              type="button"
              onClick={() => onNavigate('rescue-operations')}
              className="text-xs text-amber-700 hover:underline cursor-pointer"
            >
              Manage
            </button>
          </div>
          <div className="mt-3 divide-y divide-slate-100 text-xs">
            {state.rescue_teams.map((t) => (
              <div key={t.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">{t.name}</p>
                  <p className="text-slate-500 truncate">{t.team_type} · {t.personnel_count} staff</p>
                </div>
                <span
                  className={`font-mono font-semibold shrink-0 ${
                    t.availability === 'Available' ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {t.availability}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg bg-white border border-slate-200 p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="text-sm font-bold text-slate-900">Emergency Resource Inventory</h2>
            <button
              type="button"
              onClick={() => onNavigate('rescue-operations')}
              className="text-xs text-amber-700 hover:underline cursor-pointer"
            >
              Allocate
            </button>
          </div>
          <div className="mt-3 space-y-3 text-xs">
            {state.resources.map((r) => {
              const pct = r.total_qty > 0 ? Math.round((r.available_qty / r.total_qty) * 100) : 0;
              return (
                <div key={r.id}>
                  <div className="flex justify-between mb-1">
                    <span className="font-medium text-slate-800 truncate">{r.name}</span>
                    <span className="font-mono tabular-nums text-slate-700 shrink-0">
                      {r.available_qty}/{r.total_qty} {r.unit}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${pct > 50 ? 'bg-emerald-600' : pct > 20 ? 'bg-amber-500' : 'bg-red-600'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-lg bg-white border border-slate-200 p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="text-sm font-bold text-slate-900">Timeline of Disaster Events</h2>
            <span className="text-[11px] font-mono text-slate-500">{state.timeline_events.length} logs</span>
          </div>
          <div className="mt-3 space-y-3 max-h-64 overflow-y-auto text-xs">
            {state.timeline_events.length === 0 ? (
              <p className="py-8 text-center text-slate-500">No events logged yet.</p>
            ) : (
              state.timeline_events.slice(0, 10).map((evt) => (
                <div key={evt.id} className="pb-2.5 border-b border-slate-100 last:border-b-0">
                  <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                    <span>{evt.category} · {evt.data_mode}</span>
                    <span>{new Date(evt.event_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                  <p className="font-semibold text-slate-900 mt-0.5">{evt.title}</p>
                  <p className="text-slate-600 mt-0.5">{evt.detail}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
