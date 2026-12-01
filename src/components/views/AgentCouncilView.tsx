import { useState } from 'react';
import { AlertTriangle, Check, PlayCircle, ShieldAlert, X } from 'lucide-react';
import type { AgentRun, PlatformState } from '../../types.ts';

interface AgentCouncilViewProps {
  state: PlatformState;
  onStateUpdate: (next: PlatformState) => void;
  onNotify: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

export function AgentCouncilView({ state, onStateUpdate, onNotify }: AgentCouncilViewProps) {
  const [running, setRunning] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState<AgentRun | null>(state.agent_runs[0] || null);

  const handleRunCouncil = async () => {
    setRunning(true);
    try {
      const res = await fetch('/api/agents/run-all', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        onStateUpdate(data.state);
        onNotify('Supervisor Agent orchestrated all 8 specialist agents.', 'success');
      } else {
        onNotify(data.error || 'Agent Council execution failed.', 'error');
      }
    } finally {
      setRunning(false);
    }
  };

  const handleApproval = async (allocId: string, approve: boolean) => {
    const res = await fetch(`/api/allocations/${allocId}/approve`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approve }),
    });
    const data = await res.json();
    if (res.ok) {
      onStateUpdate(data.state);
      onNotify(approve ? 'Deployment approved by operator.' : 'Proposal rejected by operator.', 'info');
    }
  };

  const council = state.council_summary;
  const pendingApprovals = state.allocations.filter((a) => a.human_approved === 0);

  return (
    <div className="space-y-6">
      {/* Header + Orchestrator Trigger */}
      <div className="rounded-lg bg-white border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-bold text-slate-900">AI Agent Council &amp; Supervisor Orchestrator</h1>
          <p className="text-xs text-slate-500">
            8 specialised agents + ISRO NavIC Geospatial Intelligence Agent reporting structured evidence to the Supervisor
          </p>
        </div>
        <button
          type="button"
          onClick={handleRunCouncil}
          disabled={running}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
        >
          <PlayCircle className="w-4 h-4 text-amber-400" />
          {running ? 'Orchestrating Agents...' : 'Re-Run Agent Council'}
        </button>
      </div>

      {/* Why RESQAI Recommends This Action + Conflicts & Missing Info */}
      {council && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-lg bg-[#0F172A] text-white border border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-base font-bold text-amber-300">Why RESQAI Recommends This Action</h2>
                <p className="text-[11px] font-mono text-slate-400">
                  Synthesis Mode: {council.mode} · {new Date(council.generated_at).toLocaleString()}
                </p>
              </div>
            </div>
            <p className="text-sm text-slate-200 leading-relaxed">{council.situation_overview}</p>
            <ul className="space-y-2 text-xs text-slate-300">
              {council.why_resqai_recommends.map((reason, i) => (
                <li key={i} className="flex items-start gap-2.5 bg-slate-900/70 border border-slate-800 rounded-md p-2.5">
                  <span className="font-mono font-bold text-amber-400">0{i + 1}.</span>
                  <span>{reason}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-lg bg-white border border-slate-200 p-4">
              <h3 className="text-sm font-bold text-red-700 flex items-center gap-1.5 mb-2">
                <ShieldAlert className="w-4 h-4" /> Conflicting Results ({council.conflicts.length})
              </h3>
              {council.conflicts.length === 0 ? (
                <p className="text-xs text-slate-500">No cross-agent contradictions detected.</p>
              ) : (
                <ul className="space-y-1.5 text-xs text-slate-700">
                  {council.conflicts.map((c, idx) => (
                    <li key={idx} className="p-2 rounded bg-red-50 border border-red-200">
                      {c}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg bg-white border border-slate-200 p-4">
              <h3 className="text-sm font-bold text-amber-700 flex items-center gap-1.5 mb-2">
                <AlertTriangle className="w-4 h-4" /> Missing Information &amp; Verification Gaps ({council.missing_information.length})
              </h3>
              {council.missing_information.length === 0 ? (
                <p className="text-xs text-slate-500">All verification checks complete.</p>
              ) : (
                <ul className="space-y-1.5 text-xs text-slate-700 max-h-48 overflow-y-auto">
                  {council.missing_information.map((m, idx) => (
                    <li key={idx} className="p-2 rounded bg-amber-50 border border-amber-200">
                      {m}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Human Approval Queue for Coordinated Recommendations */}
      <div className="rounded-lg bg-white border border-slate-200 p-5">
        <h2 className="text-base font-bold text-slate-900 mb-1">
          Human Operator Approval Queue ({pendingApprovals.length} pending)
        </h2>
        <p className="text-xs text-slate-500 mb-3">
          RESQAI never auto-dispatches emergency services. Operators must explicitly approve or reject each agent proposal.
        </p>

        {pendingApprovals.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">No proposals awaiting approval.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {pendingApprovals.map((alloc) => (
              <div key={alloc.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 max-w-2xl">
                  <p className="text-xs font-mono text-slate-500">
                    {alloc.recommended_by} · {alloc.data_mode}
                  </p>
                  <p className="text-sm font-semibold text-slate-900 mt-0.5">{alloc.rationale}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleApproval(alloc.id, true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" /> Approve Dispatch
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApproval(alloc.id, false)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Individual Modular Agent Cards + Detailed Output Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {state.agent_runs.length === 0 ? (
            <div className="sm:col-span-2 rounded-lg bg-white border border-slate-200 p-8 text-center text-xs text-slate-500">
              No agent execution runs recorded yet. Click &ldquo;Re-Run Agent Council&rdquo; above.
            </div>
          ) : (
            state.agent_runs.map((agent) => (
              <button
                key={agent.id}
                type="button"
                onClick={() => setSelectedAgent(agent)}
                className={`text-left rounded-lg border p-4 transition-colors cursor-pointer ${
                  selectedAgent?.id === agent.id
                    ? 'bg-amber-50/70 border-amber-400'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-slate-500">{agent.agent_id}</span>
                  <span
                    className={`text-xs font-mono font-semibold ${
                      agent.status === 'Completed'
                        ? 'text-emerald-700'
                        : agent.status === 'Warning'
                          ? 'text-amber-700'
                          : 'text-red-700'
                    }`}
                  >
                    {agent.status}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-slate-900 mt-1">{agent.agent_name}</h3>
                <p className="text-xs text-slate-600 mt-0.5">{agent.role}</p>
                <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] font-mono text-slate-600 tabular-nums">
                  <span>Conf: {Math.round(agent.confidence * 100)}%</span>
                  <span>{agent.execution_ms} ms</span>
                </div>
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-5 rounded-lg bg-white border border-slate-200 p-5">
          <h3 className="text-sm font-bold text-slate-900 pb-2 border-b border-slate-100">
            Structured Agent Output Inspector
          </h3>
          {selectedAgent ? (
            <div className="mt-3 space-y-3 text-xs">
              <div>
                <p className="text-slate-500">Agent</p>
                <p className="font-semibold text-slate-900">{selectedAgent.agent_name}</p>
              </div>
              <div>
                <p className="text-slate-500">Input Summary</p>
                <p className="font-mono text-slate-800">{selectedAgent.input_summary}</p>
              </div>
              <div>
                <p className="text-slate-500 mb-1">Structured JSON Evidence</p>
                <pre className="p-3 rounded bg-slate-950 text-amber-200 font-mono text-[11px] overflow-x-auto max-h-96">
                  {JSON.stringify(selectedAgent.output, null, 2)}
                </pre>
              </div>
            </div>
          ) : (
            <p className="py-10 text-center text-xs text-slate-500">
              Select any agent card on the left to inspect its structured input, evidence, and output.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
