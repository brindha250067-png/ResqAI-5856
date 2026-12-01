import { useMemo, useState } from 'react';
import { AlertTriangle, RotateCcw, Sliders } from 'lucide-react';
import { Bar, BarChart, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { PlatformState } from '../../types.ts';

interface WhatIfSimulatorViewProps {
  state: PlatformState;
}

export function WhatIfSimulatorView({ state }: WhatIfSimulatorViewProps) {
  const [blockExtraRoad, setBlockExtraRoad] = useState(false);
  const [waterRiseMeters, setWaterRiseMeters] = useState(0.5);
  const [extraRescueTeams, setExtraRescueTeams] = useState(0);
  const [ambulanceUnavailable, setAmbulanceUnavailable] = useState(false);
  const [shelterFull, setShelterFull] = useState(false);
  const [incomingSosBurst, setIncomingSosBurst] = useState(0);

  const resetControls = () => {
    setBlockExtraRoad(false);
    setWaterRiseMeters(0);
    setExtraRescueTeams(0);
    setAmbulanceUnavailable(false);
    setShelterFull(false);
    setIncomingSosBurst(0);
  };

  const simulation = useMemo(() => {
    const baseIncidents =
      state.incidents.length > 0
        ? state.incidents
        : [
            {
              id: 'sim-base-1',
              title: 'Velachery Sector (Hypothetical Baseline)',
              sector: 'Velachery',
              severity: 76,
            },
            {
              id: 'sim-base-2',
              title: 'Adyar Corridor (Hypothetical Baseline)',
              sector: 'Adyar',
              severity: 68,
            },
            {
              id: 'sim-base-3',
              title: 'Mudichur Basin (Hypothetical Baseline)',
              sector: 'Mudichur',
              severity: 60,
            },
          ];

    const waterPenalty = Math.round(waterRiseMeters * 14);
    const roadPenalty = blockExtraRoad ? 12 : 0;
    const sosPenalty = incomingSosBurst * 5;
    const ambPenalty = ambulanceUnavailable ? 7 : 0;
    const teamRelief = extraRescueTeams * 6;

    const comparison = baseIncidents.map((inc, idx) => {
      const sectorWaterBias = idx === 0 || idx === 2 ? 1.15 : 0.85;
      const afterRisk = Math.min(
        100,
        Math.max(
          10,
          Math.round(inc.severity + waterPenalty * sectorWaterBias + roadPenalty + sosPenalty + ambPenalty - teamRelief)
        )
      );
      return {
        sector: inc.sector,
        title: inc.title,
        beforeRisk: inc.severity,
        afterRisk,
        delta: afterRisk - inc.severity,
      };
    });

    const accessibleBase = state.road_segments.filter((r) => r.status === 'Accessible').length;
    const accessibleAfter = Math.max(
      0,
      accessibleBase - (blockExtraRoad ? 1 : 0) - (waterRiseMeters >= 1.2 ? 1 : 0)
    );

    const baseTeams = state.rescue_teams.filter((t) => t.availability === 'Available').length;
    const afterTeams = Math.max(0, baseTeams + extraRescueTeams);

    const ambResource = state.resources.find((r) => r.category === 'Ambulance');
    const ambAfter = Math.max(0, (ambResource?.available_qty ?? 4) - (ambulanceUnavailable ? 1 : 0));

    const revisedRecommendations: string[] = [];
    if (waterRiseMeters >= 0.8) {
      revisedRecommendations.push(
        `Hypothetical +${waterRiseMeters.toFixed(1)}m water surge requires shifting ground ambulances to elevated staging and prioritizing inflatable rescue boats.`
      );
    }
    if (blockExtraRoad) {
      revisedRecommendations.push(
        'Additional corridor blockage cuts direct hospital transit; divert trauma cases via T. Nagar–Saidapet Elevated Link.'
      );
    }
    if (shelterFull) {
      revisedRecommendations.push(
        'Primary relief shelter at full capacity; redirect evacuees to Guindy Anna University Elevated Shelter.'
      );
    }
    if (ambulanceUnavailable) {
      revisedRecommendations.push(
        `1 ALS ambulance out of service (${ambAfter} remaining); pair Swift-Water teams with Trauma Medical Kits on boat staging.`
      );
    }
    if (extraRescueTeams > 0) {
      revisedRecommendations.push(
        `+${extraRescueTeams} additional rescue team(s) reduce response backlog in highest-delta sectors.`
      );
    }
    if (incomingSosBurst > 0) {
      revisedRecommendations.push(
        `+${incomingSosBurst} new SOS reports escalate Citizen Communication triage and require immediate deduplication.`
      );
    }
    if (revisedRecommendations.length === 0) {
      revisedRecommendations.push('Adjust simulation parameters on the left to model hypothetical operational changes.');
    }

    return {
      comparison,
      accessibleBase,
      accessibleAfter,
      baseTeams,
      afterTeams,
      ambAfter,
      revisedRecommendations,
    };
  }, [
    state.incidents,
    state.road_segments,
    state.rescue_teams,
    state.resources,
    blockExtraRoad,
    waterRiseMeters,
    extraRescueTeams,
    ambulanceUnavailable,
    shelterFull,
    incomingSosBurst,
  ]);

  return (
    <div className="space-y-6">
      {/* Mandatory Hypothetical Label */}
      <div className="rounded-lg bg-amber-50 border border-amber-300 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-amber-950 font-semibold">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
          HYPOTHETICAL WHAT-IF SIMULATION — Outcomes below are scenario stress-tests, not actual disaster forecasts.
        </div>
        <button
          type="button"
          onClick={resetControls}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 hover:text-slate-950 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Reset Controls
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Interactive Scenario Controls */}
        <div className="lg:col-span-5 rounded-lg bg-white border border-slate-200 p-5 space-y-5">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Sliders className="w-4 h-4 text-amber-600" />
            <h1 className="text-base font-bold text-slate-900">What-If Rescue Simulator Controls</h1>
          </div>

          <div className="space-y-4 text-xs">
            <div>
              <div className="flex justify-between font-semibold text-slate-800 mb-1">
                <span>Flood Water Level Increase</span>
                <span className="font-mono tabular-nums">+{waterRiseMeters.toFixed(1)} m</span>
              </div>
              <input
                type="range"
                min={0}
                max={2.5}
                step={0.1}
                value={waterRiseMeters}
                onChange={(e) => setWaterRiseMeters(Number(e.target.value))}
                className="w-full accent-amber-500 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between font-semibold text-slate-800 mb-1">
                <span>Additional Rescue Teams Available</span>
                <span className="font-mono tabular-nums">+{extraRescueTeams} teams</span>
              </div>
              <input
                type="range"
                min={0}
                max={5}
                step={1}
                value={extraRescueTeams}
                onChange={(e) => setExtraRescueTeams(Number(e.target.value))}
                className="w-full accent-emerald-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between font-semibold text-slate-800 mb-1">
                <span>New Incoming SOS Reports</span>
                <span className="font-mono tabular-nums">+{incomingSosBurst} reports</span>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                step={1}
                value={incomingSosBurst}
                onChange={(e) => setIncomingSosBurst(Number(e.target.value))}
                className="w-full accent-red-600 cursor-pointer"
              />
            </div>

            <div className="pt-2 space-y-2.5 border-t border-slate-100">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="font-medium text-slate-800">Simulate Additional Arterial Road Blocked</span>
                <input
                  type="checkbox"
                  checked={blockExtraRoad}
                  onChange={(e) => setBlockExtraRoad(e.target.checked)}
                  className="h-4 w-4 accent-red-600"
                />
              </label>

              <label className="flex items-center justify-between cursor-pointer">
                <span className="font-medium text-slate-800">1 ALS Ambulance Becomes Unavailable</span>
                <input
                  type="checkbox"
                  checked={ambulanceUnavailable}
                  onChange={(e) => setAmbulanceUnavailable(e.target.checked)}
                  className="h-4 w-4 accent-red-600"
                />
              </label>

              <label className="flex items-center justify-between cursor-pointer">
                <span className="font-medium text-slate-800">Primary Relief Shelter Reaches Full Capacity</span>
                <input
                  type="checkbox"
                  checked={shelterFull}
                  onChange={(e) => setShelterFull(e.target.checked)}
                  className="h-4 w-4 accent-amber-600"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Before vs After Impact Analysis */}
        <div className="lg:col-span-7 space-y-5">
          <div className="rounded-lg bg-white border border-slate-200 p-5">
            <h2 className="text-base font-bold text-slate-900 mb-1">
              Before vs After Sector Risk Comparison (Hypothetical)
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Simulated severity index shifts across priority zones
            </p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={simulation.comparison}>
                  <XAxis dataKey="sector" tick={{ fontSize: 12, fill: '#0F172A' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="beforeRisk" name="Current Risk" fill="#64748B" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="afterRisk" name="Hypothetical After Risk" fill="#DC2626" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="rounded-lg bg-white border border-slate-200 p-4">
              <p className="text-slate-500">Accessible Corridors</p>
              <p className="text-lg font-mono font-bold text-slate-900 tabular-nums mt-1">
                {simulation.accessibleBase} &rarr; {simulation.accessibleAfter}
              </p>
            </div>
            <div className="rounded-lg bg-white border border-slate-200 p-4">
              <p className="text-slate-500">Available Rescue Teams</p>
              <p className="text-lg font-mono font-bold text-slate-900 tabular-nums mt-1">
                {simulation.baseTeams} &rarr; {simulation.afterTeams}
              </p>
            </div>
            <div className="rounded-lg bg-white border border-slate-200 p-4">
              <p className="text-slate-500">Shelter / Ambulance Impact</p>
              <p className="text-lg font-mono font-bold text-slate-900 tabular-nums mt-1">
                {shelterFull ? 'Reroute Needed' : 'Capacity OK'} · {simulation.ambAfter} Amb
              </p>
            </div>
          </div>

          <div className="rounded-lg bg-white border border-slate-200 p-5">
            <h3 className="text-sm font-bold text-slate-900 mb-2">
              Revised Response Recommendations (Hypothetical)
            </h3>
            <ul className="space-y-2 text-xs text-slate-700">
              {simulation.revisedRecommendations.map((rec, i) => (
                <li key={i} className="p-2.5 rounded bg-slate-50 border border-slate-200">
                  {rec}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
