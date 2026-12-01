import { useState } from 'react';
import { Check, Plus, AlertTriangle, X } from 'lucide-react';
import type { AllocationStatus, PlatformState, ResourceItem, RescueTeam } from '../../types.ts';

interface RescueOperationsViewProps {
  state: PlatformState;
  onStateUpdate: (next: PlatformState) => void;
  onNotify: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

const ALLOCATION_STATUSES: AllocationStatus[] = [
  'Pending',
  'Assigned',
  'En Route',
  'Arrived',
  'Completed',
  'Cancelled',
];

export function RescueOperationsView({
  state,
  onStateUpdate,
  onNotify,
}: RescueOperationsViewProps) {
  const [teamName, setTeamName] = useState('');
  const [teamType, setTeamType] = useState<RescueTeam['team_type']>('NDRF Swift-Water');
  const [personnelCount, setPersonnelCount] = useState('6');
  const [vehicleType, setVehicleType] = useState('4x4 Rescue Tender');

  const [resName, setResName] = useState('');
  const [resCategory, setResCategory] = useState<ResourceItem['category']>('Medical Kit');
  const [resQty, setResQty] = useState('25');
  const [resUnit, setResUnit] = useState('kits');
  const [resLocation, setResLocation] = useState('Guindy Staging Hub');

  const handleRegisterTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: teamName,
        team_type: teamType,
        personnel_count: Number(personnelCount),
        vehicle_type: vehicleType,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      onNotify(data.error || 'Could not register team.', 'error');
      return;
    }
    onStateUpdate(data.state);
    setTeamName('');
    onNotify('Rescue team registered and available for allocation.', 'success');
  };

  const handleRegisterResource = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/resources', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: resName,
        category: resCategory,
        total_qty: Number(resQty),
        unit: resUnit,
        location_name: resLocation,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      onNotify(data.error || 'Could not register supply.', 'error');
      return;
    }
    onStateUpdate(data.state);
    setResName('');
    onNotify('Emergency resource added to inventory.', 'success');
  };

  const handleApproval = async (id: string, approve: boolean) => {
    const res = await fetch(`/api/allocations/${id}/approve`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approve }),
    });
    const data = await res.json();
    if (res.ok) {
      onStateUpdate(data.state);
      onNotify(approve ? 'Deployment approved.' : 'Deployment rejected.', 'info');
    }
  };

  const handleStatusChange = async (id: string, status: AllocationStatus) => {
    const res = await fetch(`/api/allocations/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (res.ok) {
      onStateUpdate(data.state);
      onNotify(`Allocation task updated to ${status}.`, 'success');
    }
  };

  const handleRoadStatus = async (id: string, status: string) => {
    const res = await fetch(`/api/roads/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (res.ok) {
      onStateUpdate(data.state);
      onNotify(`Road corridor status set to ${status}.`, 'info');
    }
  };

  return (
    <div className="space-y-6">
      {/* Resource Shortages Alert */}
      {state.council_summary && state.council_summary.resource_shortages.length > 0 && (
        <div className="rounded-lg bg-red-50 border border-red-200 p-4">
          <h2 className="text-sm font-bold text-red-800 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" /> Resource Shortages Detected by Allocation Agent
          </h2>
          <div className="mt-2 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            {state.council_summary.resource_shortages.map((s) => (
              <div key={s.category} className="bg-white rounded border border-red-200 p-2.5">
                <p className="font-semibold text-slate-900">{s.category}</p>
                <p className="font-mono text-red-700 mt-0.5">
                  Deficit: {s.deficit} (Need {s.needed}, Available {s.available})
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Human-Verified Allocation & Dispatch History */}
      <div className="rounded-lg bg-white border border-slate-200 p-5">
        <h1 className="text-lg font-bold text-slate-900">
          Rescue Dispatch &amp; Resource Allocation Operations
        </h1>
        <p className="text-xs text-slate-500 mb-4">
          Double-allocation prevention active · Human approval mandatory before dispatch
        </p>

        {state.allocations.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            No resource allocations yet. Run Start Demo Mission or Re-Run Agent Council.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Allocation Rationale</th>
                  <th className="py-2 pr-3">Qty</th>
                  <th className="py-2 pr-3">Approval</th>
                  <th className="py-2 pr-3">Task Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.allocations.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 max-w-md">
                      <p className="font-medium text-slate-900">{a.rationale}</p>
                      <p className="text-[11px] font-mono text-slate-500">
                        {a.recommended_by} · {a.data_mode}
                      </p>
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums">{a.quantity}</td>
                    <td className="py-2.5 pr-3 font-mono font-semibold">
                      {a.human_approved === 1 ? (
                        <span className="text-emerald-700">Approved</span>
                      ) : a.human_approved === -1 ? (
                        <span className="text-red-600">Rejected</span>
                      ) : (
                        <span className="text-amber-700">Awaiting Operator</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3">
                      <select
                        value={a.status}
                        onChange={(e) => handleStatusChange(a.id, e.target.value as AllocationStatus)}
                        disabled={a.human_approved === -1}
                        className="rounded border border-slate-300 px-2 py-1 bg-white text-xs cursor-pointer"
                      >
                        {ALLOCATION_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      {a.human_approved === 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleApproval(a.id, true)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white mr-1 cursor-pointer"
                          >
                            <Check className="w-3 h-3" /> Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApproval(a.id, false)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white cursor-pointer"
                          >
                            <X className="w-3 h-3" /> Reject
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Route Intelligence Corridors */}
      <div className="rounded-lg bg-white border border-slate-200 p-5">
        <h2 className="text-base font-bold text-slate-900 mb-1">Route Intelligence &amp; Road Verification</h2>
        <p className="text-xs text-slate-500 mb-3">
          Unverified roads are explicitly flagged and never recommended as safe for real rescue operations.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2 pr-3">Corridor</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Distance / ETA</th>
                <th className="py-2 pr-3">Field Note</th>
                <th className="py-2 text-right">Verify Condition</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.road_segments.map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 pr-3 font-semibold text-slate-900">{r.name}</td>
                  <td className="py-2.5 pr-3 font-mono font-semibold">
                    <span
                      className={
                        r.status === 'Accessible'
                          ? 'text-emerald-700'
                          : r.status === 'Unverified'
                            ? 'text-amber-700'
                            : 'text-red-600'
                      }
                    >
                      {r.status}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 font-mono tabular-nums">
                    {r.distance_km !== null ? `${r.distance_km} km` : '—'} ·{' '}
                    {r.est_minutes !== null ? `${r.est_minutes} min` : 'Unverified / Blocked'}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-600">{r.hazard_note}</td>
                  <td className="py-2.5 text-right">
                    <select
                      value={r.status}
                      onChange={(e) => handleRoadStatus(r.id, e.target.value)}
                      className="rounded border border-slate-300 px-2 py-1 bg-white text-xs cursor-pointer"
                    >
                      <option value="Accessible">Accessible</option>
                      <option value="Flooded">Flooded</option>
                      <option value="Blocked">Blocked</option>
                      <option value="Unverified">Unverified</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Registration Forms: Teams & Supplies */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleRegisterTeam} className="rounded-lg bg-white border border-slate-200 p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Register Rescue Team &amp; Vehicle</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <input
              type="text"
              placeholder="Team Callsign / Name"
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              className="rounded border border-slate-300 px-3 py-2"
              required
            />
            <select
              value={teamType}
              onChange={(e) => setTeamType(e.target.value as RescueTeam['team_type'])}
              className="rounded border border-slate-300 px-3 py-2 bg-white"
            >
              <option value="NDRF Swift-Water">NDRF Swift-Water</option>
              <option value="Medical Trauma">Medical Trauma</option>
              <option value="UAV Recon">UAV Recon</option>
              <option value="Urban Search & Rescue">Urban Search &amp; Rescue</option>
              <option value="Relief Logistics">Relief Logistics</option>
            </select>
            <input
              type="number"
              min={1}
              placeholder="Personnel Count"
              value={personnelCount}
              onChange={(e) => setPersonnelCount(e.target.value)}
              className="rounded border border-slate-300 px-3 py-2 font-mono"
              required
            />
            <input
              type="text"
              placeholder="Vehicle / Boat Asset"
              value={vehicleType}
              onChange={(e) => setVehicleType(e.target.value)}
              className="rounded border border-slate-300 px-3 py-2"
              required
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Register Team
          </button>
        </form>

        <form onSubmit={handleRegisterResource} className="rounded-lg bg-white border border-slate-200 p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Add Emergency Supplies &amp; Inventory</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <input
              type="text"
              placeholder="Supply / Vehicle Name"
              value={resName}
              onChange={(e) => setResName(e.target.value)}
              className="rounded border border-slate-300 px-3 py-2"
              required
            />
            <select
              value={resCategory}
              onChange={(e) => setResCategory(e.target.value as ResourceItem['category'])}
              className="rounded border border-slate-300 px-3 py-2 bg-white"
            >
              <option value="Ambulance">Ambulance</option>
              <option value="Rescue Boat">Rescue Boat</option>
              <option value="Medical Kit">Medical Kit</option>
              <option value="Food Pack">Food Pack</option>
              <option value="Water Supply">Water Supply</option>
              <option value="Shelter Capacity">Shelter Capacity</option>
            </select>
            <input
              type="number"
              min={1}
              placeholder="Quantity"
              value={resQty}
              onChange={(e) => setResQty(e.target.value)}
              className="rounded border border-slate-300 px-3 py-2 font-mono"
              required
            />
            <input
              type="text"
              placeholder="Unit (kits, boats, packs)"
              value={resUnit}
              onChange={(e) => setResUnit(e.target.value)}
              className="rounded border border-slate-300 px-3 py-2"
              required
            />
          </div>
          <input
            type="text"
            placeholder="Staging Hub Location"
            value={resLocation}
            onChange={(e) => setResLocation(e.target.value)}
            className="w-full rounded border border-slate-300 px-3 py-2 text-xs"
            required
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Resource Pool
          </button>
        </form>
      </div>
    </div>
  );
}
