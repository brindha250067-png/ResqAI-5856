import { db } from '../db.ts';
import { haversineKm } from './navicAgent.ts';
import type { CitizenSOS, DetectionRecord, Incident, PriorityLevel, RoadSegment } from '../../src/types.ts';

export interface RiskRanking {
  incident_id: string;
  title: string;
  priority: PriorityLevel;
  score: number;
  factors: string[];
  caution_note: string;
}

export function runRiskAndPriorityAgent(): {
  status: 'Completed' | 'Warning';
  confidence: number;
  input_summary: string;
  output: Record<string, unknown>;
  conflicts: string[];
  missing_info: string[];
  execution_ms: number;
  rankings: RiskRanking[];
} {
  const started = Date.now();
  const incidents = db.prepare('SELECT * FROM incidents').all() as Incident[];
  const detections = db.prepare('SELECT * FROM detections').all() as DetectionRecord[];
  const sosList = db.prepare('SELECT * FROM citizen_sos').all() as CitizenSOS[];
  const roads = db.prepare('SELECT * FROM road_segments').all() as Array<
    Omit<RoadSegment, 'coordinates'> & { coordinates_json: string }
  >;

  const rankings: RiskRanking[] = [];
  const missing: string[] = [];

  for (const inc of incidents) {
    const factors: string[] = [];
    let score = inc.severity * 0.45;

    // Linked detections or nearby detections (< 2.5km)
    const linkedDetections = detections.filter((d) => {
      if (d.incident_id === inc.id) return true;
      if (d.lat !== null && d.lon !== null && inc.lat !== null && inc.lon !== null) {
        return haversineKm(d.lat, d.lon, inc.lat, inc.lon) <= 2.5;
      }
      return false;
    });

    const personCount = linkedDetections.filter(
      (d) => d.object_class === 'person' && d.verification_status !== 'Rejected'
    ).length;
    const severeCount = linkedDetections.filter((d) => d.damage_level === 'Severe').length;
    const verifiedCount = linkedDetections.filter((d) => d.verification_status === 'Confirmed').length;

    if (personCount > 0) {
      score += Math.min(25, personCount * 10);
      factors.push(`${personCount} potential human detection(s) requiring verification`);
    }
    if (severeCount > 0) {
      score += Math.min(20, severeCount * 8);
      factors.push(`${severeCount} severe infrastructure/vehicle damage signature(s)`);
    }

    // Nearby blocked/flooded roads
    const nearbyBlocked = roads.filter((r) => {
      if (r.status !== 'Blocked' && r.status !== 'Flooded') return false;
      if (inc.lat === null || inc.lon === null) return false;
      return haversineKm(r.start_lat, r.start_lon, inc.lat, inc.lon) <= 2.5;
    });
    if (nearbyBlocked.length > 0) {
      score += 12;
      factors.push(`${nearbyBlocked.length} obstructed access corridor(s) (${nearbyBlocked.map((r) => r.name).join(', ')})`);
    }

    // Matching SOS reports
    const matchingSos = sosList.filter(
      (s) =>
        s.verification_status !== 'Dismissed' &&
        s.verification_status !== 'Duplicate' &&
        (s.parsed_location.toLowerCase().includes(inc.sector.toLowerCase()) ||
          (s.lat !== null && s.lon !== null && inc.lat !== null && inc.lon !== null && haversineKm(s.lat, s.lon, inc.lat, inc.lon) <= 2.5))
    );
    if (matchingSos.length > 0) {
      score += Math.min(18, matchingSos.length * 9);
      factors.push(`${matchingSos.length} citizen SOS report(s) linked to sector`);
    }

    if (verifiedCount === 0 && linkedDetections.length > 0) {
      factors.push('Visual detections remain unverified by human operator');
    }
    if (inc.navic_verified === 0) {
      missing.push(`Incident "${inc.title}" lacks verified physical NavIC receiver lock.`);
    }

    const finalScore = Math.min(100, Math.round(score));
    let priority: PriorityLevel = 'Low';
    if (finalScore >= 78) priority = 'Critical';
    else if (finalScore >= 58) priority = 'High';
    else if (finalScore >= 36) priority = 'Medium';

    db.prepare('UPDATE incidents SET priority = ?, severity = ? WHERE id = ?').run(priority, finalScore, inc.id);

    rankings.push({
      incident_id: inc.id,
      title: inc.title,
      priority,
      score: finalScore,
      factors: factors.length > 0 ? factors : ['Baseline sector severity assessment'],
      caution_note: 'Imagery alone cannot confirm survivor medical condition or life status; ground/human verification required.',
    });
  }

  rankings.sort((a, b) => b.score - a.score);

  return {
    status: rankings.length > 0 ? 'Completed' : 'Warning',
    confidence: rankings.length > 0 ? 0.85 : 0.45,
    input_summary: `${incidents.length} incidents · ${detections.length} detections · ${sosList.length} SOS reports`,
    output: {
      prioritized_incidents: rankings,
      critical_count: rankings.filter((r) => r.priority === 'Critical').length,
      medical_claim_guardrail: 'Visual detection never implies confirmed medical survival status.',
    },
    conflicts: [],
    missing_info: missing,
    execution_ms: Math.max(14, Date.now() - started),
    rankings,
  };
}
