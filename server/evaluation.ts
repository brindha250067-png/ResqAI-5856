import { db } from './db.ts';
import { haversineKm } from './agents/navicAgent.ts';
import type { AgentRun, DamageLevel, DetectionRecord, EvaluationMetrics } from '../src/types.ts';

export interface GroundTruthPoint {
  object_class: string;
  lat: number;
  lon: number;
}

export function computeEvaluationMetrics(groundTruth?: GroundTruthPoint[]): EvaluationMetrics {
  const detections = db.prepare('SELECT * FROM detections').all() as DetectionRecord[];
  const runs = db.prepare('SELECT * FROM agent_runs').all() as AgentRun[];

  const damage_breakdown: Record<DamageLevel, number> = {
    None: 0,
    Low: 0,
    Moderate: 0,
    Severe: 0,
    Unknown: 0,
  };

  let verified_detections = 0;
  let rejected_detections = 0;
  let uncertain_detections = 0;

  for (const d of detections) {
    damage_breakdown[d.damage_level] = (damage_breakdown[d.damage_level] || 0) + 1;
    if (d.verification_status === 'Confirmed') verified_detections++;
    else if (d.verification_status === 'Rejected') rejected_detections++;
    if (d.damage_level === 'Unknown' || d.confidence < 0.72) uncertain_detections++;
  }

  const avg_processing_ms =
    runs.length > 0 ? Math.round(runs.reduce((s, r) => s + r.execution_ms, 0) / runs.length) : 0;

  // Check if ground truth was supplied either in-request or saved in app_meta
  let gtList = groundTruth;
  if (!gtList) {
    const saved = db.prepare("SELECT value FROM app_meta WHERE key = 'ground_truth_eval'").get() as
      | { value: string }
      | undefined;
    if (saved) {
      try {
        gtList = JSON.parse(saved.value) as GroundTruthPoint[];
      } catch {
        gtList = undefined;
      }
    }
  }

  if (!gtList || gtList.length === 0) {
    return {
      ground_truth_count: 0,
      evaluated: false,
      precision: null,
      recall: null,
      f1_score: null,
      mean_positional_error_m: null,
      target_10m_achieved: null,
      verified_detections,
      rejected_detections,
      uncertain_detections,
      avg_processing_ms,
      damage_breakdown,
      note: 'Not Evaluated — Upload or submit verified ground-truth NavIC survey coordinates to evaluate precision, recall, and the <=10m positional error target.',
    };
  }

  const georefDetections = detections.filter(
    (d) => d.lat !== null && d.lon !== null && d.verification_status !== 'Rejected'
  );

  let matched = 0;
  const errorsMeters: number[] = [];
  const usedDetections = new Set<string>();

  for (const gt of gtList) {
    let bestDistM = Infinity;
    let bestDetId: string | null = null;
    for (const d of georefDetections) {
      if (usedDetections.has(d.id)) continue;
      const distM = haversineKm(gt.lat, gt.lon, d.lat!, d.lon!) * 1000;
      if (distM < bestDistM) {
        bestDistM = distM;
        bestDetId = d.id;
      }
    }
    if (bestDetId && bestDistM <= 50) {
      matched++;
      usedDetections.add(bestDetId);
      errorsMeters.push(bestDistM);
    }
  }

  const precision = georefDetections.length > 0 ? Number((matched / georefDetections.length).toFixed(3)) : 0;
  const recall = gtList.length > 0 ? Number((matched / gtList.length).toFixed(3)) : 0;
  const f1_score =
    precision + recall > 0 ? Number(((2 * precision * recall) / (precision + recall)).toFixed(3)) : 0;
  const mean_positional_error_m =
    errorsMeters.length > 0
      ? Number((errorsMeters.reduce((a, b) => a + b, 0) / errorsMeters.length).toFixed(2))
      : null;

  return {
    ground_truth_count: gtList.length,
    evaluated: true,
    precision,
    recall,
    f1_score,
    mean_positional_error_m,
    target_10m_achieved: mean_positional_error_m !== null ? mean_positional_error_m <= 10.0 : null,
    verified_detections,
    rejected_detections,
    uncertain_detections,
    avg_processing_ms,
    damage_breakdown,
    note:
      mean_positional_error_m !== null
        ? `Evaluated against ${gtList.length} ground-truth reference point(s). Mean positional error: ${mean_positional_error_m}m.`
        : 'Ground-truth points supplied, but no georeferenced detections matched within 50m.',
  };
}
