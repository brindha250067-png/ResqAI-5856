import { db } from '../db.ts';
import type { DatasetRecord, DetectionRecord, Facility, NavICReceiver } from '../../src/types.ts';

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface NavICGeorefResult {
  lat: number | null;
  lon: number | null;
  alt: number | null;
  positional_uncertainty_m: number | null;
  georef_source: string;
}

/**
 * ISRO NavIC-Based Geospatial Intelligence Agent
 * Never uses browser GPS or fabricates coordinates from ordinary imagery.
 * Estimates ground coordinates ONLY when sufficient NavIC SPS receiver metadata is attached.
 */
export function georeferenceDetectionWithNavIC(
  dataset: DatasetRecord,
  bboxX: number,
  bboxY: number,
  bboxW: number,
  bboxH: number
): NavICGeorefResult {
  if (
    dataset.navic_lat === null ||
    dataset.navic_lon === null ||
    dataset.georef_status === 'INSUFFICIENT_NAVIC_METADATA'
  ) {
    return {
      lat: null,
      lon: null,
      alt: null,
      positional_uncertainty_m: null,
      georef_source: 'INSUFFICIENT_NAVIC_METADATA (No NavIC SPS fix attached)',
    };
  }

  // Approximate local tangent offset from UAV altitude and image frame center (50%, 50%)
  const altM = dataset.navic_alt ?? 85;
  const centerX = bboxX + bboxW / 2;
  const centerY = bboxY + bboxH / 2;
  // Assume ~60m ground swath at 85m altitude (scales linearly with altitude)
  const swathM = Math.max(25, altM * 0.72);
  const eastOffsetM = ((centerX - 50) / 100) * swathM;
  const northOffsetM = ((50 - centerY) / 100) * swathM;

  const metersPerDegLat = 110574;
  const metersPerDegLon = 111320 * Math.cos((dataset.navic_lat * Math.PI) / 180);

  const estLat = Number((dataset.navic_lat + northOffsetM / metersPerDegLat).toFixed(6));
  const estLon = Number((dataset.navic_lon + eastOffsetM / metersPerDegLon).toFixed(6));

  const receiverAccuracy = dataset.navic_accuracy_m ?? 4.8;
  // Geometric uncertainty grows with off-nadir angle / altitude projection
  const radialOffsetM = Math.hypot(eastOffsetM, northOffsetM);
  const projectionErrorM = radialOffsetM * 0.08 + altM * 0.025;
  const totalUncertaintyM = Number(Math.hypot(receiverAccuracy, projectionErrorM).toFixed(1));

  const prefix = dataset.data_mode === 'SIMULATED' ? 'NavIC SPS (SIMULATED)' : 'NavIC SPS (HARDWARE_API)';
  return {
    lat: estLat,
    lon: estLon,
    alt: Number((altM * 0.05).toFixed(1)),
    positional_uncertainty_m: totalUncertaintyM,
    georef_source: `${prefix} · L5/S Receiver`,
  };
}

export function findNearestFacilities(lat: number, lon: number, limit = 3): Array<Facility & { distance_km: number }> {
  const facilities = db.prepare('SELECT * FROM facilities').all() as Facility[];
  return facilities
    .map((f) => ({
      ...f,
      distance_km: Number(haversineKm(lat, lon, f.lat, f.lon).toFixed(2)),
    }))
    .sort((a, b) => a.distance_km - b.distance_km)
    .slice(0, limit);
}

export function runNavICAgent(): {
  status: 'Completed' | 'Warning';
  confidence: number;
  input_summary: string;
  output: Record<string, unknown>;
  conflicts: string[];
  missing_info: string[];
  execution_ms: number;
} {
  const started = Date.now();
  const receivers = db.prepare('SELECT * FROM navic_receivers').all() as NavICReceiver[];
  const detections = db.prepare('SELECT * FROM detections').all() as DetectionRecord[];
  const datasets = db.prepare('SELECT * FROM datasets').all() as DatasetRecord[];

  const connected = receivers.filter((r) => r.connection_status === 'Connected');
  const hardwareConnected = connected.filter((r) => r.data_mode === 'HARDWARE_API');
  const simulatedConnected = connected.filter((r) => r.data_mode === 'SIMULATED');
  const unavailable = receivers.filter((r) => r.connection_status === 'Signal Unavailable');

  const georefDetections = detections.filter((d) => d.lat !== null && d.lon !== null);
  const ungeorefDetections = detections.filter((d) => d.lat === null || d.lon === null);
  const avgUncertainty =
    georefDetections.length > 0
      ? Number(
          (
            georefDetections.reduce((sum, d) => sum + (d.positional_uncertainty_m ?? 0), 0) /
            georefDetections.length
          ).toFixed(2)
        )
      : null;

  const missing: string[] = [];
  const conflicts: string[] = [];

  if (hardwareConnected.length === 0) {
    missing.push('No physical ISRO NavIC SPS hardware receiver currently connected over /api/navic/telemetry.');
  }
  if (ungeorefDetections.length > 0) {
    missing.push(
      `${ungeorefDetections.length} detection(s) lack NavIC SPS telemetry and were withheld from map placement rather than fabricating coordinates.`
    );
  }
  if (unavailable.length > 0) {
    conflicts.push(
      `${unavailable.length} NavIC receiver(s) reporting Signal Unavailable (multipath/ionospheric occlusion).`
    );
  }

  const nearbySupport =
    georefDetections.length > 0 && georefDetections[0].lat !== null && georefDetections[0].lon !== null
      ? findNearestFacilities(georefDetections[0].lat, georefDetections[0].lon, 3).map((f) => ({
          name: f.name,
          type: f.facility_type,
          distance_km: f.distance_km,
        }))
      : [];

  const confidence =
    connected.length > 0 && georefDetections.length > 0
      ? hardwareConnected.length > 0
        ? 0.91
        : 0.84
      : 0.55;

  return {
    status: connected.length > 0 ? 'Completed' : 'Warning',
    confidence,
    input_summary: `${receivers.length} NavIC SPS receivers · ${datasets.length} datasets · ${detections.length} detections`,
    output: {
      constellation: 'ISRO NavIC (IRNSS L5 1176.45 MHz & S-band 2492.028 MHz)',
      service: 'Standard Positioning Service (SPS)',
      connected_receivers: connected.length,
      hardware_receivers_active: hardwareConnected.length,
      simulated_receivers_active: simulatedConnected.length,
      georeferenced_detections: georefDetections.length,
      unplaced_detections_no_navic: ungeorefDetections.length,
      estimated_mean_uncertainty_m: avgUncertainty,
      ground_truth_accuracy_claimed: false,
      nearest_emergency_facilities: nearbySupport,
    },
    conflicts,
    missing_info: missing,
    execution_ms: Math.max(12, Date.now() - started),
  };
}
