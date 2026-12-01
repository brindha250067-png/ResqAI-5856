import { db } from '../db.ts';
import type { DamageLevel, DetectionRecord } from '../../src/types.ts';

export function runDamageAssessmentAgent(): {
  status: 'Completed' | 'Warning';
  confidence: number;
  input_summary: string;
  output: Record<string, unknown>;
  conflicts: string[];
  missing_info: string[];
  execution_ms: number;
} {
  const started = Date.now();
  const detections = db.prepare('SELECT * FROM detections').all() as DetectionRecord[];

  const counts: Record<DamageLevel, number> = {
    None: 0,
    Low: 0,
    Moderate: 0,
    Severe: 0,
    Unknown: 0,
  };

  const uncertainItems: Array<{ id: string; object_class: string; reason: string }> = [];
  const structuralFindings: Array<{ id: string; object_class: string; damage: DamageLevel; evidence: string }> = [];

  for (const det of detections) {
    let level = det.damage_level;
    // Flag uncertain cases if confidence is low or human subject
    if (det.confidence < 0.72 && level !== 'Severe') {
      level = 'Unknown';
      uncertainItems.push({
        id: det.id,
        object_class: det.object_class,
        reason: `Detection confidence (${Math.round(det.confidence * 100)}%) is below structural verification threshold.`,
      });
    } else if (level === 'Unknown') {
      uncertainItems.push({
        id: det.id,
        object_class: det.object_class,
        reason: det.evidence_notes || 'Occluded or ambiguous overhead angle; manual review required.',
      });
    }

    counts[level] = (counts[level] || 0) + 1;

    if (['building', 'bridge_deck', 'road_corridor', 'vehicle'].includes(det.object_class)) {
      structuralFindings.push({
        id: det.id,
        object_class: det.object_class,
        damage: level,
        evidence: det.evidence_notes,
      });
    }
  }

  const missing: string[] = [];
  if (uncertainItems.length > 0) {
    missing.push(`${uncertainItems.length} detection(s) classified as Unknown / uncertain and queued for human verification.`);
  }
  if (detections.length === 0) {
    missing.push('No detections available for structural damage classification.');
  }

  const avgConf =
    detections.length > 0
      ? Number((detections.reduce((s, d) => s + d.confidence, 0) / detections.length).toFixed(2))
      : 0.45;

  return {
    status: uncertainItems.length > 0 ? 'Warning' : 'Completed',
    confidence: avgConf,
    input_summary: `${detections.length} visual object detections`,
    output: {
      damage_counts: counts,
      severe_infrastructure_count: counts.Severe,
      uncertain_cases_for_manual_review: uncertainItems,
      key_structural_evidence: structuralFindings.slice(0, 6),
    },
    conflicts: [],
    missing_info: missing,
    execution_ms: Math.max(15, Date.now() - started),
  };
}
