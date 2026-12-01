import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Layers } from 'lucide-react';
import type { DamageLevel, DetectionRecord, PlatformState } from '../../types.ts';

interface DamageAssessmentViewProps {
  state: PlatformState;
  onStateUpdate: (next: PlatformState) => void;
  onNotify: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

const DAMAGE_LEVELS: DamageLevel[] = ['None', 'Low', 'Moderate', 'Severe', 'Unknown'];

export function DamageAssessmentView({
  state,
  onStateUpdate,
  onNotify,
}: DamageAssessmentViewProps) {
  const [sliderPct, setSliderPct] = useState(50);

  const preDataset = state.datasets.find((d) => d.capture_phase === 'pre_disaster');
  const postDataset = state.datasets.find((d) => d.capture_phase === 'post_disaster');
  const temporal = state.council_summary?.temporal_summary;

  const uncertainDetections = state.detections.filter(
    (d) => d.damage_level === 'Unknown' || d.confidence < 0.72 || d.verification_status === 'Pending'
  );

  const handleUpdateDamage = async (det: DetectionRecord, newDamage: DamageLevel) => {
    const res = await fetch(`/api/detections/${det.id}/verify`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        verification_status: 'Confirmed',
        damage_level: newDamage,
        note: `Damage level reclassified from ${det.damage_level} to ${newDamage}`,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      onStateUpdate(data.state);
      onNotify(`Updated damage classification to ${newDamage} and logged audit entry.`, 'success');
    }
  };

  return (
    <div className="space-y-6">
      {/* Temporal Change Detection Comparison Panel */}
      <div className="rounded-lg bg-white border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              Damage Assessment &amp; Temporal Change Detection
            </h1>
            <p className="text-xs text-slate-500">
              Pre- vs post-disaster visual evidence comparison and operator damage classification verification
            </p>
          </div>
          {temporal && (
            <span className="text-xs font-mono font-semibold text-amber-700">
              Comparison Mode: {temporal.comparison_mode}
            </span>
          )}
        </div>

        {preDataset && postDataset ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-3">
              <div className="relative w-full h-80 rounded-lg overflow-hidden border border-slate-200 bg-slate-900 select-none">
                <img
                  src={postDataset.file_url}
                  alt="Post-disaster imagery"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div
                  className="absolute inset-y-0 left-0 overflow-hidden border-r-2 border-amber-400"
                  style={{ width: `${sliderPct}%` }}
                >
                  <img
                    src={preDataset.file_url}
                    alt="Pre-disaster imagery"
                    referrerPolicy="no-referrer"
                    className="h-full w-[100vw] max-w-none object-cover"
                    style={{ width: '100%' }}
                  />
                </div>
                <div className="absolute top-3 left-3 bg-slate-900/85 text-white text-[11px] font-mono px-2 py-1 rounded">
                  BEFORE: {preDataset.capture_phase}
                </div>
                <div className="absolute top-3 right-3 bg-red-700/90 text-white text-[11px] font-mono px-2 py-1 rounded">
                  AFTER: {postDataset.capture_phase}
                </div>
              </div>

              <div className="flex items-center gap-3 text-xs">
                <span className="font-mono text-slate-600 whitespace-nowrap">Swipe Compare</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={sliderPct}
                  onChange={(e) => setSliderPct(Number(e.target.value))}
                  className="w-full accent-amber-500 cursor-pointer"
                />
                <span className="font-mono tabular-nums text-slate-800 w-10 text-right">{sliderPct}%</span>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-3">
              <div className="rounded-md bg-slate-50 border border-slate-200 p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Layers className="w-4 h-4 text-amber-600" /> Temporal Delta Summary
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {temporal?.summary || 'Run the Supervisor Agent to compute temporal deltas.'}
                </p>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 text-center font-mono">
                  <div>
                    <p className="text-[11px] text-slate-500">Water Expand</p>
                    <p className="text-sm font-bold text-sky-700 tabular-nums">
                      {temporal?.water_coverage_change_pct !== null && temporal?.water_coverage_change_pct !== undefined
                        ? `+${temporal.water_coverage_change_pct}%`
                        : 'N/A'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Damaged</p>
                    <p className="text-sm font-bold text-red-700 tabular-nums">
                      {temporal?.newly_damaged_structures ?? 0}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Blocked Roads</p>
                    <p className="text-sm font-bold text-amber-700 tabular-nums">
                      {temporal?.newly_blocked_roads ?? 0}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-md bg-white border border-slate-200 p-4 space-y-2 text-xs">
                <p className="font-bold text-slate-900">Damage Breakdown Across Detections</p>
                {DAMAGE_LEVELS.map((lvl) => (
                  <div key={lvl} className="flex items-center justify-between">
                    <span className="text-slate-700">{lvl}</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900">
                      {state.evaluation.damage_breakdown[lvl] ?? 0}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="py-10 text-center text-xs text-slate-500">
            Both a pre-disaster and post-disaster image are required for temporal comparison. Upload them in Disaster Intelligence or run Start Demo Mission.
          </div>
        )}
      </div>

      {/* Uncertain & Structural Damage Verification Table */}
      <div className="rounded-lg bg-white border border-slate-200 p-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Structural Damage Evidence &amp; Uncertain Cases Queue
            </h2>
            <p className="text-xs text-slate-500">
              {uncertainDetections.length} detection(s) flagged for manual classification or confirmation
            </p>
          </div>
        </div>

        {state.detections.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">No detections available for assessment.</p>
        ) : (
          <div className="overflow-x-auto mt-3">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Object</th>
                  <th className="py-2 pr-3">Visual Evidence Explanation</th>
                  <th className="py-2 pr-3">Confidence</th>
                  <th className="py-2 pr-3">Classification</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Reclassify &amp; Verify</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.detections.map((det) => (
                  <tr key={det.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">
                      {det.object_class}
                      <div className="text-[11px] font-mono text-slate-500">{det.inference_mode}</div>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700 max-w-md">{det.evidence_notes}</td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums">{Math.round(det.confidence * 100)}%</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`font-semibold ${
                          det.damage_level === 'Severe'
                            ? 'text-red-600'
                            : det.damage_level === 'Moderate'
                              ? 'text-amber-600'
                              : det.damage_level === 'Unknown'
                                ? 'text-slate-600'
                                : 'text-emerald-700'
                        }`}
                      >
                        {det.damage_level}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      {det.verification_status === 'Confirmed' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Confirmed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-700">
                          <AlertTriangle className="w-3.5 h-3.5" /> {det.verification_status}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <select
                        value={det.damage_level}
                        onChange={(e) => handleUpdateDamage(det, e.target.value as DamageLevel)}
                        className="rounded border border-slate-300 px-2 py-1 bg-white text-xs text-slate-900 cursor-pointer"
                      >
                        {DAMAGE_LEVELS.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Verification Audit Log */}
      <div className="rounded-lg bg-white border border-slate-200 p-5">
        <h2 className="text-sm font-bold text-slate-900 pb-2 border-b border-slate-100">
          Human Verification Audit Trail
        </h2>
        {state.audit_logs.length === 0 ? (
          <p className="py-4 text-xs text-slate-500">No operator overrides recorded yet.</p>
        ) : (
          <div className="mt-2 divide-y divide-slate-100 text-xs max-h-52 overflow-y-auto">
            {state.audit_logs.map((log) => (
              <div key={log.id} className="py-2 flex items-center justify-between gap-4">
                <div>
                  <span className="font-mono font-semibold text-slate-800">{log.action_type}</span>
                  <span className="text-slate-500 mx-1.5">·</span>
                  <span className="text-slate-700">{log.note}</span>
                  {log.previous_value && (
                    <span className="text-slate-500 font-mono ml-2">
                      ({log.previous_value} &rarr; {log.new_value})
                    </span>
                  )}
                </div>
                <span className="font-mono text-[11px] text-slate-500 shrink-0">
                  {new Date(log.created_at).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
