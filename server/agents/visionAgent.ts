import fs from 'fs';
import path from 'path';
import { db, UPLOAD_DIR } from '../db.ts';
import { runGeminiVisionAnalysis } from '../gemini.ts';
import { georeferenceDetectionWithNavIC } from './navicAgent.ts';
import type { DatasetRecord, DetectionRecord } from '../../src/types.ts';

function getSimulatedDetectionsForDataset(dataset: DatasetRecord): Array<{
  object_class: string;
  confidence: number;
  bbox_x: number;
  bbox_y: number;
  bbox_w: number;
  bbox_h: number;
  damage_level: 'None' | 'Low' | 'Moderate' | 'Severe' | 'Unknown';
  evidence_notes: string;
}> {
  const lower = dataset.name.toLowerCase();
  if (lower.includes('bridge') || lower.includes('adyar')) {
    return [
      {
        object_class: 'bridge_deck',
        confidence: 0.92,
        bbox_x: 18,
        bbox_y: 26,
        bbox_w: 68,
        bbox_h: 34,
        damage_level: 'Severe',
        evidence_notes: 'Approach embankment scour and fractured concrete road deck blocking carriageway.',
      },
      {
        object_class: 'floodwater',
        confidence: 0.95,
        bbox_x: 2,
        bbox_y: 42,
        bbox_w: 94,
        bbox_h: 55,
        damage_level: 'Severe',
        evidence_notes: 'High-velocity turbid flood discharge surrounding bridge piers.',
      },
      {
        object_class: 'vehicle',
        confidence: 0.78,
        bbox_x: 78,
        bbox_y: 16,
        bbox_w: 16,
        bbox_h: 12,
        damage_level: 'None',
        evidence_notes: 'Emergency & civilian vehicles halted on intact northern bridge span.',
      },
    ];
  }

  if (lower.includes('shelter') || lower.includes('camp') || lower.includes('t_nagar')) {
    return [
      {
        object_class: 'building',
        confidence: 0.91,
        bbox_x: 21,
        bbox_y: 15,
        bbox_w: 54,
        bbox_h: 24,
        damage_level: 'Low',
        evidence_notes: 'Elevated multi-wing school building dry above surrounding street inundation.',
      },
      {
        object_class: 'vehicle',
        confidence: 0.89,
        bbox_x: 58,
        bbox_y: 46,
        bbox_w: 18,
        bbox_h: 24,
        damage_level: 'None',
        evidence_notes: 'Staged ambulance fleet parked on dry paved courtyard.',
      },
      {
        object_class: 'rescue_boat',
        confidence: 0.86,
        bbox_x: 46,
        bbox_y: 63,
        bbox_w: 16,
        bbox_h: 19,
        damage_level: 'None',
        evidence_notes: 'Three inflatable rescue boats ready for launch along perimeter flood line.',
      },
    ];
  }

  if (dataset.capture_phase === 'pre_disaster' || lower.includes('pre')) {
    return [
      {
        object_class: 'building',
        confidence: 0.94,
        bbox_x: 38,
        bbox_y: 22,
        bbox_w: 22,
        bbox_h: 28,
        damage_level: 'None',
        evidence_notes: 'Baseline pre-flood residential block with clear courtyard access.',
      },
      {
        object_class: 'road_corridor',
        confidence: 0.93,
        bbox_x: 6,
        bbox_y: 44,
        bbox_w: 88,
        bbox_h: 11,
        damage_level: 'None',
        evidence_notes: 'Dry asphalt arterial street unobstructed prior to monsoon surge.',
      },
    ];
  }

  return [
    {
      object_class: 'person',
      confidence: 0.83,
      bbox_x: 24,
      bbox_y: 55,
      bbox_w: 13,
      bbox_h: 16,
      damage_level: 'Unknown',
      evidence_notes: 'Cluster of individuals visible on rooftop terrace; requires operator verification.',
    },
    {
      object_class: 'person',
      confidence: 0.79,
      bbox_x: 67,
      bbox_y: 60,
      bbox_w: 14,
      bbox_h: 15,
      damage_level: 'Unknown',
      evidence_notes: 'Second group on adjacent east rooftop; visual framing cannot confirm medical status.',
    },
    {
      object_class: 'vehicle',
      confidence: 0.88,
      bbox_x: 40,
      bbox_y: 66,
      bbox_w: 8,
      bbox_h: 12,
      damage_level: 'Severe',
      evidence_notes: 'Sedan partially submerged in inundated street corridor.',
    },
    {
      object_class: 'rescue_boat',
      confidence: 0.85,
      bbox_x: 85,
      bbox_y: 38,
      bbox_w: 7,
      bbox_h: 7,
      damage_level: 'None',
      evidence_notes: 'Active motorized rescue dinghy navigating eastern flood channel.',
    },
    {
      object_class: 'building',
      confidence: 0.87,
      bbox_x: 6,
      bbox_y: 44,
      bbox_w: 32,
      bbox_h: 40,
      damage_level: 'Moderate',
      evidence_notes: 'Ground-floor inundation and partial roof sheeting displacement.',
    },
  ];
}

export async function processDatasetWithVisionAgent(
  dataset: DatasetRecord,
  incidentId: string | null
): Promise<{ detections: DetectionRecord[]; inferenceModeUsed: string }> {
  let boxes: Array<{
    object_class: string;
    confidence: number;
    bbox_x: number;
    bbox_y: number;
    bbox_w: number;
    bbox_h: number;
    damage_level: 'None' | 'Low' | 'Moderate' | 'Severe' | 'Unknown';
    evidence_notes: string;
  }> | null = null;

  let inferenceMode: 'GEMINI_VISION' | 'SIMULATED_CV' = 'SIMULATED_CV';

  // Only attempt real Gemini Vision on REAL uploaded images stored in uploads/
  if (dataset.data_mode === 'REAL' && dataset.file_url.startsWith('/uploads/')) {
    const filename = path.basename(dataset.file_url);
    const resolved = path.resolve(UPLOAD_DIR, filename);
    if (resolved.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(resolved)) {
      const ext = path.extname(filename).toLowerCase();
      if (['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
        const bytes = fs.readFileSync(resolved);
        const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
        const geminiBoxes = await runGeminiVisionAnalysis(
          bytes.toString('base64'),
          mime,
          `${dataset.source_type} (${dataset.capture_phase}) named ${dataset.name}`
        );
        if (geminiBoxes && geminiBoxes.length > 0) {
          boxes = geminiBoxes;
          inferenceMode = 'GEMINI_VISION';
        }
      }
    }
  }

  if (!boxes) {
    boxes = getSimulatedDetectionsForDataset(dataset);
    inferenceMode = 'SIMULATED_CV';
  }

  // Clear previous detections for this dataset on reprocess
  db.prepare('DELETE FROM detections WHERE dataset_id = ?').run(dataset.id);

  const insertDet = db.prepare(`
    INSERT INTO detections (
      id, dataset_id, incident_id, object_class, confidence,
      bbox_x, bbox_y, bbox_w, bbox_h, lat, lon, alt,
      positional_uncertainty_m, georef_source, inference_mode,
      verification_status, damage_level, evidence_notes, timestamp
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const now = dataset.navic_timestamp || new Date().toISOString();
  const created: DetectionRecord[] = [];

  const tx = db.transaction(() => {
    boxes!.forEach((b, idx) => {
      const detId = `det-${dataset.id}-${idx + 1}-${Date.now().toString().slice(-4)}`;
      const geo = georeferenceDetectionWithNavIC(dataset, b.bbox_x, b.bbox_y, b.bbox_w, b.bbox_h);
      const verification = 'Pending';
      insertDet.run(
        detId,
        dataset.id,
        incidentId,
        b.object_class,
        Number(b.confidence.toFixed(2)),
        Number(b.bbox_x.toFixed(1)),
        Number(b.bbox_y.toFixed(1)),
        Number(b.bbox_w.toFixed(1)),
        Number(b.bbox_h.toFixed(1)),
        geo.lat,
        geo.lon,
        geo.alt,
        geo.positional_uncertainty_m,
        geo.georef_source,
        inferenceMode,
        verification,
        b.damage_level,
        b.evidence_notes,
        now
      );
      created.push({
        id: detId,
        dataset_id: dataset.id,
        incident_id: incidentId,
        object_class: b.object_class,
        confidence: Number(b.confidence.toFixed(2)),
        bbox_x: Number(b.bbox_x.toFixed(1)),
        bbox_y: Number(b.bbox_y.toFixed(1)),
        bbox_w: Number(b.bbox_w.toFixed(1)),
        bbox_h: Number(b.bbox_h.toFixed(1)),
        lat: geo.lat,
        lon: geo.lon,
        alt: geo.alt,
        positional_uncertainty_m: geo.positional_uncertainty_m,
        georef_source: geo.georef_source,
        inference_mode: inferenceMode,
        verification_status: verification,
        damage_level: b.damage_level,
        evidence_notes: b.evidence_notes,
        timestamp: now,
      });
    });

    db.prepare('UPDATE datasets SET status = ? WHERE id = ?').run('Processed', dataset.id);
  });

  tx();
  return { detections: created, inferenceModeUsed: inferenceMode };
}

export function runVisionAgentSummary(): {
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
  const datasets = db.prepare('SELECT * FROM datasets').all() as DatasetRecord[];

  const classCounts: Record<string, number> = {};
  let geminiCount = 0;
  let simulatedCount = 0;
  let lowConfCount = 0;

  for (const d of detections) {
    classCounts[d.object_class] = (classCounts[d.object_class] || 0) + 1;
    if (d.inference_mode === 'GEMINI_VISION') geminiCount++;
    else simulatedCount++;
    if (d.confidence < 0.75) lowConfCount++;
  }

  const avgConf =
    detections.length > 0
      ? Number((detections.reduce((s, d) => s + d.confidence, 0) / detections.length).toFixed(2))
      : 0;

  const missing: string[] = [];
  if (datasets.length === 0) missing.push('No aerial or satellite imagery datasets uploaded yet.');
  if (lowConfCount > 0) missing.push(`${lowConfCount} detection(s) below 0.75 confidence require human review.`);

  return {
    status: detections.length > 0 ? 'Completed' : 'Warning',
    confidence: avgConf || 0.5,
    input_summary: `${datasets.length} imagery/data files`,
    output: {
      total_detections: detections.length,
      class_breakdown: classCounts,
      gemini_vision_detections: geminiCount,
      simulated_cv_detections: simulatedCount,
      pending_human_verification: detections.filter((d) => d.verification_status === 'Pending').length,
    },
    conflicts: [],
    missing_info: missing,
    execution_ms: Math.max(18, Date.now() - started),
  };
}
