import { useState } from 'react';
import { AlertCircle, CheckCircle2, ShieldAlert, Target } from 'lucide-react';
import type { PlatformState } from '../../types.ts';

interface RiskIntelligenceViewProps {
  state: PlatformState;
  onStateUpdate: (next: PlatformState) => void;
  onNotify: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

export function RiskIntelligenceView({
  state,
  onStateUpdate,
  onNotify,
}: RiskIntelligenceViewProps) {
  const [gtJson, setGtJson] = useState(
    JSON.stringify(
      [
        { object_class: 'person', lat: 12.98138, lon: 80.21831 },
        { object_class: 'bridge_deck', lat: 13.01552, lon: 80.22501 },
      ],
      null,
      2
    )
  );
  const [evaluating, setEvaluating] = useState(false);

  const rankings = state.council_summary?.priority_rankings || [];
  const evalData = state.evaluation;

  const handleRunEvaluation = async () => {
    setEvaluating(true);
    try {
      const parsed = JSON.parse(gtJson);
      const res = await fetch('/api/evaluation/ground-truth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ points: parsed }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify(data.error || 'Evaluation failed.', 'error');
        return;
      }
      onStateUpdate(data.state);
      onNotify('Ground-truth evaluation completed against supplied reference coordinates.', 'success');
    } catch {
      onNotify('Invalid JSON format for ground-truth points.', 'error');
    } finally {
      setEvaluating(false);
    }
  };

  const handleClearEvaluation = async () => {
    const res = await fetch('/api/evaluation/ground-truth', { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) {
      onStateUpdate(data.state);
      onNotify('Cleared ground-truth evaluation dataset (returned to Not Evaluated).', 'info');
    }
  };

  return (
    <div className="space-y-6">
      {/* Priority Rankings */}
      <div className="rounded-lg bg-white border border-slate-200 p-5 space-y-4">
        <div className="border-b border-slate-100 pb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-bold text-slate-900">Risk Intelligence &amp; Priority Ranking</h1>
            <p className="text-xs text-slate-500">
              Multi-factor explainable prioritization combining damage severity, candidate presence, road isolation, and SOS urgency
            </p>
          </div>
          <span className="text-xs font-mono text-red-700 font-semibold">
            Safety Guardrail: Imagery alone never confirms medical survival status
          </span>
        </div>

        {rankings.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">
            No prioritized incidents available. Run Start Demo Mission or upload disaster data.
          </p>
        ) : (
          <div className="space-y-3">
            {rankings.map((item, idx) => (
              <div key={item.incident_id} className="rounded-lg border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-sm font-bold text-slate-500">#{idx + 1}</span>
                    <h2 className="text-sm font-bold text-slate-900">{item.title}</h2>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                    <span className="text-slate-600">Score: {item.score}/100</span>
                    <span
                      className={`font-bold ${
                        item.priority === 'Critical'
                          ? 'text-red-600'
                          : item.priority === 'High'
                            ? 'text-amber-600'
                            : 'text-slate-700'
                      }`}
                    >
                      {item.priority}
                    </span>
                  </div>
                </div>
                <ul className="mt-2.5 space-y-1 text-xs text-slate-700 list-disc list-inside">
                  {item.factors.map((f, fIdx) => (
                    <li key={fIdx}>{f}</li>
                  ))}
                </ul>
                <p className="mt-2.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  {item.caution_note}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Evaluation and Accuracy Module */}
      <div className="rounded-lg bg-white border border-slate-200 p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Evaluation &amp; Georeferencing Accuracy Module
            </h2>
            <p className="text-xs text-slate-500">
              Challenge target: Mean Positional Error &le; 10 metres (never claimed without ground-truth survey coordinates)
            </p>
          </div>
          <span
            className={`text-xs font-mono font-bold ${
              !evalData.evaluated
                ? 'text-slate-600'
                : evalData.target_10m_achieved
                  ? 'text-emerald-700'
                  : 'text-red-600'
            }`}
          >
            {!evalData.evaluated
              ? 'STATUS: NOT EVALUATED'
              : evalData.target_10m_achieved
                ? '10m TARGET ACHIEVED'
                : 'EXCEEDS 10m TARGET'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="rounded border border-slate-200 p-3 bg-slate-50">
            <p className="text-[11px] text-slate-500">Precision</p>
            <p className="text-lg font-mono font-bold text-slate-900 tabular-nums mt-0.5">
              {evalData.evaluated && evalData.precision !== null ? `${Math.round(evalData.precision * 100)}%` : 'Not Evaluated'}
            </p>
          </div>
          <div className="rounded border border-slate-200 p-3 bg-slate-50">
            <p className="text-[11px] text-slate-500">Recall</p>
            <p className="text-lg font-mono font-bold text-slate-900 tabular-nums mt-0.5">
              {evalData.evaluated && evalData.recall !== null ? `${Math.round(evalData.recall * 100)}%` : 'Not Evaluated'}
            </p>
          </div>
          <div className="rounded border border-slate-200 p-3 bg-slate-50">
            <p className="text-[11px] text-slate-500">Mean Positional Error</p>
            <p className="text-lg font-mono font-bold text-slate-900 tabular-nums mt-0.5">
              {evalData.evaluated && evalData.mean_positional_error_m !== null
                ? `${evalData.mean_positional_error_m} m`
                : 'Not Evaluated'}
            </p>
          </div>
          <div className="rounded border border-slate-200 p-3 bg-slate-50">
            <p className="text-[11px] text-slate-500">Verified Detections</p>
            <p className="text-lg font-mono font-bold text-emerald-700 tabular-nums mt-0.5">
              {evalData.verified_detections}
            </p>
          </div>
          <div className="rounded border border-slate-200 p-3 bg-slate-50">
            <p className="text-[11px] text-slate-500">Uncertain Detections</p>
            <p className="text-lg font-mono font-bold text-amber-700 tabular-nums mt-0.5">
              {evalData.uncertain_detections}
            </p>
          </div>
          <div className="rounded border border-slate-200 p-3 bg-slate-50">
            <p className="text-[11px] text-slate-500">Avg Agent Time</p>
            <p className="text-lg font-mono font-bold text-slate-900 tabular-nums mt-0.5">
              {evalData.avg_processing_ms} ms
            </p>
          </div>
        </div>

        <p className="text-xs text-slate-700 flex items-center gap-2 bg-slate-50 border border-slate-200 rounded p-3">
          {evalData.evaluated ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          )}
          {evalData.note}
        </p>

        {/* Ground-Truth Evaluator Input */}
        <div className="rounded-lg border border-slate-200 p-4 bg-slate-50 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Target className="w-4 h-4 text-amber-600" /> Supply Ground-Truth NavIC Reference Coordinates (JSON)
            </h3>
            {evalData.evaluated && (
              <button
                type="button"
                onClick={handleClearEvaluation}
                className="text-xs text-red-600 hover:underline cursor-pointer"
              >
                Reset Ground Truth
              </button>
            )}
          </div>
          <textarea
            value={gtJson}
            onChange={(e) => setGtJson(e.target.value)}
            rows={5}
            className="w-full rounded border border-slate-300 bg-white p-2.5 font-mono text-xs text-slate-900"
          />
          <button
            type="button"
            onClick={handleRunEvaluation}
            disabled={evaluating}
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            {evaluating ? 'Evaluating...' : 'Evaluate Against Ground Truth'}
          </button>
        </div>
      </div>
    </div>
  );
}
