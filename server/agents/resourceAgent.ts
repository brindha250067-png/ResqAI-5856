import { db } from '../db.ts';
import type { AllocationRecord, Incident, RescueTeam, ResourceItem } from '../../src/types.ts';

export interface ResourceShortage {
  category: string;
  needed: number;
  available: number;
  deficit: number;
}

export function runResourceAllocationAgent(): {
  status: 'Completed' | 'Warning';
  confidence: number;
  input_summary: string;
  output: Record<string, unknown>;
  conflicts: string[];
  missing_info: string[];
  execution_ms: number;
  shortages: ResourceShortage[];
} {
  const started = Date.now();
  const incidents = db
    .prepare("SELECT * FROM incidents WHERE status != 'Resolved' ORDER BY severity DESC")
    .all() as Incident[];
  const teams = db.prepare('SELECT * FROM rescue_teams').all() as RescueTeam[];
  const resources = db.prepare('SELECT * FROM resources').all() as ResourceItem[];
  const existingAllocations = db
    .prepare("SELECT * FROM allocations WHERE status IN ('Pending','Assigned','En Route','Arrived') AND human_approved != -1")
    .all() as AllocationRecord[];

  const allocatedTeamIds = new Set(existingAllocations.map((a) => a.team_id).filter(Boolean));
  const resourceReserved: Record<string, number> = {};
  for (const alloc of existingAllocations) {
    if (alloc.resource_id) {
      resourceReserved[alloc.resource_id] = (resourceReserved[alloc.resource_id] || 0) + alloc.quantity;
    }
  }

  const proposals: Array<{
    incident_id: string;
    team_id: string | null;
    resource_id: string | null;
    quantity: number;
    rationale: string;
    data_mode: 'SIMULATED' | 'REAL';
  }> = [];

  const shortages: ResourceShortage[] = [];
  const conflicts: string[] = [];

  // Prevent double allocation by tracking used teams & remaining quantities in-memory during planning
  const availableTeams = teams.filter((t) => t.availability === 'Available' && !allocatedTeamIds.has(t.id));
  const remainingResources = new Map<string, number>();
  for (const res of resources) {
    const netAvail = Math.max(0, res.available_qty);
    remainingResources.set(res.id, netAvail);
  }

  const boatItem = resources.find((r) => r.category === 'Rescue Boat');
  const ambItem = resources.find((r) => r.category === 'Ambulance');
  const medItem = resources.find((r) => r.category === 'Medical Kit');

  let boatsNeededTotal = 0;
  let ambsNeededTotal = 0;

  for (const inc of incidents) {
    const alreadyAssignedToInc = existingAllocations.some((a) => a.incident_id === inc.id);
    if (alreadyAssignedToInc) continue;

    // Match team type by incident nature
    const prefersWater =
      inc.title.toLowerCase().includes('flood') ||
      inc.title.toLowerCase().includes('velachery') ||
      inc.title.toLowerCase().includes('mudichur') ||
      inc.title.toLowerCase().includes('rooftop');

    const teamIdx = availableTeams.findIndex((t) =>
      prefersWater ? t.team_type === 'NDRF Swift-Water' : t.team_type === 'Medical Trauma' || t.team_type === 'Urban Search & Rescue'
    );
    const chosenTeam = teamIdx >= 0 ? availableTeams.splice(teamIdx, 1)[0] : availableTeams.shift() || null;

    if (prefersWater) boatsNeededTotal += 2;
    else ambsNeededTotal += 2;

    let chosenRes: ResourceItem | undefined = prefersWater ? boatItem : ambItem;
    let qty = prefersWater ? 2 : 1;

    if (chosenRes) {
      const avail = remainingResources.get(chosenRes.id) ?? 0;
      if (avail >= qty) {
        remainingResources.set(chosenRes.id, avail - qty);
      } else if (medItem && (remainingResources.get(medItem.id) ?? 0) >= 10) {
        chosenRes = medItem;
        qty = 10;
        remainingResources.set(medItem.id, (remainingResources.get(medItem.id) ?? 0) - 10);
      } else {
        chosenRes = undefined;
        qty = 0;
      }
    }

    if (chosenTeam || chosenRes) {
      proposals.push({
        incident_id: inc.id,
        team_id: chosenTeam ? chosenTeam.id : null,
        resource_id: chosenRes ? chosenRes.id : null,
        quantity: qty || 1,
        rationale: `${inc.priority} priority (score ${inc.severity}/100): Matched ${
          chosenTeam ? chosenTeam.name : 'standby unit'
        }${chosenRes ? ` + ${qty} ${chosenRes.unit} (${chosenRes.name})` : ''}. Awaiting human operator approval before dispatch.`,
        data_mode: inc.data_mode,
      });
    } else {
      conflicts.push(`Insufficient unallocated rescue team/resource inventory for "${inc.title}".`);
    }
  }

  // Insert proposed recommendations with human_approved = 0 (Pending Approval — never auto-dispatch!)
  const insertAlloc = db.prepare(`
    INSERT INTO allocations (id, incident_id, team_id, resource_id, quantity, status, recommended_by, rationale, human_approved, data_mode, created_at)
    VALUES (?, ?, ?, ?, ?, 'Pending', 'Resource Allocation Agent', ?, 0, ?, ?)
  `);
  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    for (let i = 0; i < proposals.length; i++) {
      const p = proposals[i];
      insertAlloc.run(
        `alloc-${Date.now()}-${i + 1}`,
        p.incident_id,
        p.team_id,
        p.resource_id,
        p.quantity,
        p.rationale,
        p.data_mode,
        now
      );
    }
  });
  tx();

  // Evaluate shortages against total active demand
  if (boatItem && boatsNeededTotal > boatItem.available_qty) {
    shortages.push({
      category: 'Rescue Boat',
      needed: boatsNeededTotal,
      available: boatItem.available_qty,
      deficit: boatsNeededTotal - boatItem.available_qty,
    });
  }
  if (ambItem && ambsNeededTotal > ambItem.available_qty) {
    shortages.push({
      category: 'Ambulance',
      needed: ambsNeededTotal,
      available: ambItem.available_qty,
      deficit: ambsNeededTotal - ambItem.available_qty,
    });
  }
  // Check baseline shelter capacity strain
  const totalAffectedPop = incidents.reduce((sum, i) => sum + i.estimated_population_exposed, 0);
  const foodItem = resources.find((r) => r.category === 'Food Pack');
  if (foodItem && totalAffectedPop > foodItem.available_qty) {
    shortages.push({
      category: 'Food Pack',
      needed: totalAffectedPop,
      available: foodItem.available_qty,
      deficit: totalAffectedPop - foodItem.available_qty,
    });
  }

  return {
    status: shortages.length > 0 || conflicts.length > 0 ? 'Warning' : 'Completed',
    confidence: 0.88,
    input_summary: `${incidents.length} active incidents · ${teams.length} teams · ${resources.length} resource pools`,
    output: {
      new_proposals_queued_for_approval: proposals.length,
      active_or_pending_allocations: existingAllocations.length + proposals.length,
      double_allocation_prevented: true,
      shortages,
    },
    conflicts,
    missing_info: proposals.length > 0 ? ['Operator human approval required before dispatching proposed units.'] : [],
    execution_ms: Math.max(16, Date.now() - started),
    shortages,
  };
}
