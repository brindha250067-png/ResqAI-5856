import { db } from '../db.ts';
import { haversineKm } from './navicAgent.ts';
import type { Incident, RoadSegment } from '../../src/types.ts';

export interface RouteRecommendation {
  target_incident: string;
  corridor_name: string;
  status: string;
  distance_km: number | null;
  est_minutes: number | null;
  warning: string;
}

export function runRouteIntelligenceAgent(): {
  status: 'Completed' | 'Warning';
  confidence: number;
  input_summary: string;
  output: Record<string, unknown>;
  conflicts: string[];
  missing_info: string[];
  execution_ms: number;
  recommendations: RouteRecommendation[];
} {
  const started = Date.now();
  const rows = db.prepare('SELECT * FROM road_segments').all() as Array<
    Omit<RoadSegment, 'coordinates'> & { coordinates_json: string }
  >;
  const incidents = db.prepare('SELECT * FROM incidents').all() as Incident[];

  const blocked = rows.filter((r) => r.status === 'Blocked' || r.status === 'Flooded');
  const unverified = rows.filter((r) => r.verified === 0 || r.status === 'Unverified');
  const accessible = rows.filter((r) => r.status === 'Accessible' && r.verified === 1);

  const recommendations: RouteRecommendation[] = [];
  const conflicts: string[] = [];
  const missing: string[] = [];

  for (const inc of incidents) {
    if (inc.lat === null || inc.lon === null) {
      recommendations.push({
        target_incident: inc.title,
        corridor_name: 'Route Not Computed',
        status: 'Unverified',
        distance_km: null,
        est_minutes: null,
        warning: 'Incident lacks NavIC coordinates; cannot compute verified rescue route.',
      });
      continue;
    }

    // Find closest verified accessible road segment
    const nearestVerified = accessible
      .map((r) => ({
        road: r,
        distToIncident: haversineKm(r.end_lat, r.end_lon, inc.lat!, inc.lon!),
      }))
      .sort((a, b) => a.distToIncident - b.distToIncident)[0];

    const nearestBlocked = blocked
      .map((r) => ({
        road: r,
        distToIncident: haversineKm(r.end_lat, r.end_lon, inc.lat!, inc.lon!),
      }))
      .sort((a, b) => a.distToIncident - b.distToIncident)[0];

    if (nearestVerified && nearestVerified.distToIncident <= 4.5) {
      const road = nearestVerified.road;
      recommendations.push({
        target_incident: inc.title,
        corridor_name: road.name,
        status: road.status,
        distance_km: road.distance_km,
        est_minutes: road.est_minutes,
        warning:
          nearestVerified.distToIncident > 1.2
            ? `Verified road terminates ${nearestVerified.distToIncident.toFixed(1)} km from incident; last-mile boat or foot assessment needed.`
            : 'Verified accessible staging corridor; confirm local water depth before entry.',
      });
    } else if (nearestBlocked) {
      recommendations.push({
        target_incident: inc.title,
        corridor_name: `${nearestBlocked.road.name} (OBSTRUCTED — DO NOT USE)`,
        status: nearestBlocked.road.status,
        distance_km: null,
        est_minutes: null,
        warning: `Direct corridor ${nearestBlocked.road.status.toLowerCase()}. Alternative boat deployment or elevated detour required; unverified feeder roads not marked safe.`,
      });
      conflicts.push(`Access to ${inc.title} impaired by ${nearestBlocked.road.name} (${nearestBlocked.road.status}).`);
    } else {
      recommendations.push({
        target_incident: inc.title,
        corridor_name: 'Unverified Local Roads Only',
        status: 'Unverified',
        distance_km: null,
        est_minutes: null,
        warning: 'SAFETY HOLD: No verified road data to target. Never treat unverified routes as safe for rescue vehicles.',
      });
    }
  }

  if (unverified.length > 0) {
    missing.push(
      `${unverified.length} road segment(s) remain Unverified and are excluded from safe travel-time calculations.`
    );
  }

  return {
    status: unverified.length > 0 || blocked.length > 0 ? 'Warning' : 'Completed',
    confidence: accessible.length > 0 ? 0.82 : 0.5,
    input_summary: `${rows.length} road corridors · ${incidents.length} target incidents`,
    output: {
      accessible_verified_corridors: accessible.length,
      blocked_or_flooded_corridors: blocked.length,
      unverified_corridors: unverified.length,
      route_recommendations: recommendations,
    },
    conflicts,
    missing_info: missing,
    execution_ms: Math.max(12, Date.now() - started),
    recommendations,
  };
}
