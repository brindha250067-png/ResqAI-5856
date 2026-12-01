import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { db, UPLOAD_DIR, clearDemoAndReset } from './db.ts';
import { isGeminiConfigured } from './gemini.ts';
import { processDatasetWithVisionAgent } from './agents/visionAgent.ts';
import { parseCitizenReport, findDuplicateSos, maskName, maskContact } from './agents/citizenAgent.ts';
import { runSupervisorOrchestrator, startChennaiDemoMission } from './agents/supervisorAgent.ts';
import { computeEvaluationMetrics, type GroundTruthPoint } from './evaluation.ts';
import type {
  AgentRun,
  AllocationRecord,
  AuditLog,
  CitizenSOS,
  CouncilSummary,
  DatasetRecord,
  DetectionRecord,
  Facility,
  Incident,
  NavICReceiver,
  PlatformState,
  RescueTeam,
  ResourceItem,
  RoadSegment,
  TimelineEvent,
} from '../src/types.ts';

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.csv', '.geojson', '.json']);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB cap

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeBase = path
      .basename(file.originalname, ext)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 40);
    cb(null, `${Date.now()}-${safeBase}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      cb(new Error('Unsupported file type. Allowed: JPG, PNG, WEBP, CSV, GeoJSON.'));
      return;
    }
    cb(null, true);
  },
});

function logAudit(
  actor: string,
  actionType: string,
  targetType: string,
  targetId: string,
  prevVal: string,
  newVal: string,
  note: string
) {
  db.prepare(`
    INSERT INTO audit_logs (id, actor, action_type, target_type, target_id, previous_value, new_value, note, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    actor,
    actionType,
    targetType,
    targetId,
    prevVal,
    newVal,
    note,
    new Date().toISOString()
  );
}

function logTimeline(title: string, category: TimelineEvent['category'], severity: TimelineEvent['severity'], detail: string, dataMode: 'REAL' | 'SIMULATED' = 'REAL') {
  db.prepare(`
    INSERT INTO timeline_events (id, event_time, title, category, severity, detail, data_mode)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    new Date().toISOString(),
    title,
    category,
    severity,
    detail,
    dataMode
  );
}

export function buildPlatformState(): PlatformState {
  const incidents = db.prepare('SELECT * FROM incidents ORDER BY severity DESC, created_at DESC').all() as Incident[];
  const datasets = db.prepare('SELECT * FROM datasets ORDER BY created_at DESC').all() as DatasetRecord[];
  const detections = db.prepare('SELECT * FROM detections ORDER BY timestamp DESC').all() as DetectionRecord[];
  const navic_receivers = db.prepare('SELECT * FROM navic_receivers').all() as NavICReceiver[];
  const rescue_teams = db.prepare('SELECT * FROM rescue_teams').all() as RescueTeam[];
  const resources = db.prepare('SELECT * FROM resources').all() as ResourceItem[];
  const allocations = db.prepare('SELECT * FROM allocations ORDER BY created_at DESC').all() as AllocationRecord[];
  const rawRoads = db.prepare('SELECT * FROM road_segments').all() as Array<
    Omit<RoadSegment, 'coordinates'> & { coordinates_json: string }
  >;
  const road_segments: RoadSegment[] = rawRoads.map((r) => ({
    id: r.id,
    name: r.name,
    start_lat: r.start_lat,
    start_lon: r.start_lon,
    end_lat: r.end_lat,
    end_lon: r.end_lon,
    coordinates: JSON.parse(r.coordinates_json) as [number, number][],
    status: r.status,
    verified: r.verified,
    hazard_note: r.hazard_note,
    distance_km: r.distance_km,
    est_minutes: r.est_minutes,
  }));
  const facilities = db.prepare('SELECT * FROM facilities').all() as Facility[];
  const citizen_sos = db
    .prepare(
      'SELECT id, tracking_code, category, language, raw_text, parsed_incident_type, parsed_location, parsed_urgency, parsed_assistance, people_count, lat, lon, image_url, duplicate_of_id, verification_status, data_mode, created_at FROM citizen_sos ORDER BY created_at DESC'
    )
    .all() as CitizenSOS[];

  const rawRuns = db.prepare('SELECT * FROM agent_runs ORDER BY created_at DESC').all() as Array<{
    id: string;
    agent_id: string;
    agent_name: string;
    role: string;
    status: AgentRun['status'];
    confidence: number;
    input_summary: string;
    output_json: string;
    conflicts_json: string;
    missing_info_json: string;
    execution_ms: number;
    created_at: string;
  }>;
  const agent_runs: AgentRun[] = rawRuns.map((r) => ({
    id: r.id,
    agent_id: r.agent_id,
    agent_name: r.agent_name,
    role: r.role,
    status: r.status,
    confidence: r.confidence,
    input_summary: r.input_summary,
    output: JSON.parse(r.output_json),
    conflicts: JSON.parse(r.conflicts_json),
    missing_info: JSON.parse(r.missing_info_json),
    execution_ms: r.execution_ms,
    created_at: r.created_at,
  }));

  const audit_logs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 80').all() as AuditLog[];
  const timeline_events = db
    .prepare('SELECT * FROM timeline_events ORDER BY event_time DESC LIMIT 50')
    .all() as TimelineEvent[];

  const councilMeta = db.prepare("SELECT value FROM app_meta WHERE key = 'council_summary'").get() as
    | { value: string }
    | undefined;
  let council_summary: CouncilSummary | null = null;
  if (councilMeta) {
    try {
      council_summary = JSON.parse(councilMeta.value) as CouncilSummary;
    } catch {
      council_summary = null;
    }
  }

  const demoMeta = db.prepare("SELECT value FROM app_meta WHERE key = 'demo_loaded'").get() as
    | { value: string }
    | undefined;

  return {
    incidents,
    datasets,
    detections,
    navic_receivers,
    rescue_teams,
    resources,
    allocations,
    road_segments,
    facilities,
    citizen_sos,
    agent_runs,
    audit_logs,
    timeline_events,
    council_summary,
    evaluation: computeEvaluationMetrics(),
    gemini_configured: isGeminiConfigured(),
    demo_loaded: demoMeta?.value === 'true',
  };
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  router.get('/state', (_req, res) => {
    res.json(buildPlatformState());
  });

  router.post('/demo/start', async (_req, res) => {
    try {
      const summary = await startChennaiDemoMission();
      res.json({ ok: true, council_summary: summary, state: buildPlatformState() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Demo start failed' });
    }
  });

  router.post('/workspace/reset', (_req, res) => {
    clearDemoAndReset();
    res.json({ ok: true, state: buildPlatformState() });
  });

  router.post('/agents/run-all', async (_req, res) => {
    try {
      const summary = await runSupervisorOrchestrator();
      logTimeline('Supervisor Agent Council Executed', 'Supervisor', 'Info', 'All 8 specialist agents re-evaluated shared incident database.', 'REAL');
      res.json({ ok: true, council_summary: summary, state: buildPlatformState() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Agent council error' });
    }
  });

  // Multisource Data Upload (with file validation, size cap, optional NavIC metadata)
  router.post('/datasets/upload', (req, res) => {
    upload.single('file')(req, res, async (uploadErr) => {
      if (uploadErr) {
        res.status(400).json({ error: uploadErr.message || 'Upload validation failed' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'Please select a valid image, CSV, or GeoJSON file (max 10 MB).' });
        return;
      }

      try {
        const sourceType = String(req.body.source_type || 'drone_image');
        const capturePhase = String(req.body.capture_phase || 'post_disaster');
        const incidentId = req.body.incident_id ? String(req.body.incident_id) : null;

        const rawLat = req.body.navic_lat !== undefined && req.body.navic_lat !== '' ? Number(req.body.navic_lat) : null;
        const rawLon = req.body.navic_lon !== undefined && req.body.navic_lon !== '' ? Number(req.body.navic_lon) : null;
        const rawAlt = req.body.navic_alt !== undefined && req.body.navic_alt !== '' ? Number(req.body.navic_alt) : null;
        const rawAcc = req.body.navic_accuracy_m !== undefined && req.body.navic_accuracy_m !== '' ? Number(req.body.navic_accuracy_m) : null;

        const hasValidNavic =
          rawLat !== null &&
          rawLon !== null &&
          Number.isFinite(rawLat) &&
          Number.isFinite(rawLon) &&
          rawLat >= -90 &&
          rawLat <= 90 &&
          rawLon >= -180 &&
          rawLon <= 180;

        const dsId = `ds-${Date.now()}`;
        const fileUrl = `/uploads/${req.file.filename}`;
        const now = new Date().toISOString();

        const dataset: DatasetRecord = {
          id: dsId,
          name: req.file.originalname,
          source_type: sourceType as DatasetRecord['source_type'],
          capture_phase: capturePhase as DatasetRecord['capture_phase'],
          file_url: fileUrl,
          mime_type: req.file.mimetype || 'application/octet-stream',
          file_size: req.file.size,
          data_mode: 'REAL',
          navic_lat: hasValidNavic ? rawLat : null,
          navic_lon: hasValidNavic ? rawLon : null,
          navic_alt: hasValidNavic ? rawAlt : null,
          navic_accuracy_m: hasValidNavic ? rawAcc ?? 5.0 : null,
          navic_timestamp: hasValidNavic ? now : null,
          georef_status: hasValidNavic ? 'NAVIC_LOCKED' : 'INSUFFICIENT_NAVIC_METADATA',
          status: 'Uploaded',
          created_at: now,
        };

        db.prepare(`
          INSERT INTO datasets (id, name, source_type, capture_phase, file_url, mime_type, file_size, data_mode, navic_lat, navic_lon, navic_alt, navic_accuracy_m, navic_timestamp, georef_status, status, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          dataset.id,
          dataset.name,
          dataset.source_type,
          dataset.capture_phase,
          dataset.file_url,
          dataset.mime_type,
          dataset.file_size,
          dataset.data_mode,
          dataset.navic_lat,
          dataset.navic_lon,
          dataset.navic_alt,
          dataset.navic_accuracy_m,
          dataset.navic_timestamp,
          dataset.georef_status,
          dataset.status,
          dataset.created_at
        );

        const ext = path.extname(req.file.originalname).toLowerCase();
        if (['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
          await processDatasetWithVisionAgent(dataset, incidentId);
        } else if (ext === '.csv' || ext === '.geojson' || ext === '.json') {
          // Parse CSV or GeoJSON point detections
          const resolved = path.resolve(UPLOAD_DIR, req.file.filename);
          if (resolved.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(resolved)) {
            const rawContent = fs.readFileSync(resolved, 'utf8');
            const parsedPoints: Array<{ object_class: string; lat: number; lon: number; confidence: number }> = [];
            if (ext === '.csv') {
              const lines = rawContent.split(/\r?\n/).filter((l) => l.trim().length > 0);
              for (let i = 1; i < lines.length && i < 100; i++) {
                const cols = lines[i].split(',').map((c) => c.trim());
                const lat = Number(cols[1]);
                const lon = Number(cols[2]);
                if (Number.isFinite(lat) && Number.isFinite(lon)) {
                  parsedPoints.push({
                    object_class: cols[0] || 'geopoint',
                    lat,
                    lon,
                    confidence: Number(cols[3]) || 0.85,
                  });
                }
              }
            } else {
              try {
                const geo = JSON.parse(rawContent) as {
                  features?: Array<{ geometry?: { coordinates?: number[] }; properties?: Record<string, unknown> }>;
                };
                for (const f of (geo.features || []).slice(0, 100)) {
                  const coords = f.geometry?.coordinates;
                  if (Array.isArray(coords) && coords.length >= 2 && Number.isFinite(coords[1]) && Number.isFinite(coords[0])) {
                    parsedPoints.push({
                      object_class: String(f.properties?.object_class || f.properties?.name || 'geojson_feature'),
                      lat: Number(coords[1]),
                      lon: Number(coords[0]),
                      confidence: Number(f.properties?.confidence) || 0.9,
                    });
                  }
                }
              } catch {
                // Invalid geojson ignored gracefully
              }
            }
            const ins = db.prepare(`
              INSERT INTO detections (id, dataset_id, incident_id, object_class, confidence, bbox_x, bbox_y, bbox_w, bbox_h, lat, lon, alt, positional_uncertainty_m, georef_source, inference_mode, verification_status, damage_level, evidence_notes, timestamp)
              VALUES (?, ?, ?, ?, ?, 0, 0, 0, 0, ?, ?, NULL, 6.0, 'Uploaded CSV/GeoJSON', 'UPLOADED_CSV', 'Pending', 'Unknown', 'Imported from structured geospatial file.', ?)
            `);
            for (let i = 0; i < parsedPoints.length; i++) {
              const p = parsedPoints[i];
              ins.run(`det-${dsId}-${i + 1}`, dsId, incidentId, p.object_class, p.confidence, p.lat, p.lon, now);
            }
            db.prepare('UPDATE datasets SET status = ? WHERE id = ?').run('Processed', dsId);
          }
        }

        logTimeline(`Uploaded ${dataset.name}`, 'Detection', 'Info', `Source: ${dataset.source_type} · Georef: ${dataset.georef_status}`, 'REAL');
        await runSupervisorOrchestrator();
        res.json({ ok: true, dataset_id: dsId, state: buildPlatformState() });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Processing failed' });
      }
    });
  });

  router.post('/datasets/:id/reprocess', async (req, res) => {
    const ds = db.prepare('SELECT * FROM datasets WHERE id = ?').get(req.params.id) as DatasetRecord | undefined;
    if (!ds) {
      res.status(404).json({ error: 'Dataset not found' });
      return;
    }
    await processDatasetWithVisionAgent(ds, null);
    await runSupervisorOrchestrator();
    logAudit('Operator', 'REPROCESS_DATASET', 'dataset', ds.id, ds.status, 'Processed', `Reprocessed ${ds.name}`);
    res.json({ ok: true, state: buildPlatformState() });
  });

  router.delete('/datasets/:id', async (req, res) => {
    const ds = db.prepare('SELECT * FROM datasets WHERE id = ?').get(req.params.id) as DatasetRecord | undefined;
    if (!ds) {
      res.status(404).json({ error: 'Dataset not found' });
      return;
    }
    if (ds.file_url.startsWith('/uploads/')) {
      const resolved = path.resolve(UPLOAD_DIR, path.basename(ds.file_url));
      if (resolved.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(resolved)) {
        fs.unlinkSync(resolved);
      }
    }
    db.prepare('DELETE FROM detections WHERE dataset_id = ?').run(ds.id);
    db.prepare('DELETE FROM datasets WHERE id = ?').run(ds.id);
    await runSupervisorOrchestrator();
    logAudit('Operator', 'DELETE_DATASET', 'dataset', ds.id, ds.name, 'Deleted', 'Dataset and linked detections removed.');
    res.json({ ok: true, state: buildPlatformState() });
  });

  // Human Verification Loop: Confirm/Reject/Correct Detection & Damage Classification
  router.patch('/detections/:id/verify', async (req, res) => {
    const det = db.prepare('SELECT * FROM detections WHERE id = ?').get(req.params.id) as DetectionRecord | undefined;
    if (!det) {
      res.status(404).json({ error: 'Detection not found' });
      return;
    }
    const verificationStatus = ['Pending', 'Confirmed', 'Rejected'].includes(req.body.verification_status)
      ? req.body.verification_status
      : det.verification_status;
    const damageLevel = ['None', 'Low', 'Moderate', 'Severe', 'Unknown'].includes(req.body.damage_level)
      ? req.body.damage_level
      : det.damage_level;
    const newLat = req.body.lat !== undefined && req.body.lat !== null && Number.isFinite(Number(req.body.lat)) ? Number(req.body.lat) : det.lat;
    const newLon = req.body.lon !== undefined && req.body.lon !== null && Number.isFinite(Number(req.body.lon)) ? Number(req.body.lon) : det.lon;
    const note = String(req.body.note || 'Human operator verification updated.');

    db.prepare(`
      UPDATE detections SET verification_status = ?, damage_level = ?, lat = ?, lon = ? WHERE id = ?
    `).run(verificationStatus, damageLevel, newLat, newLon, det.id);

    logAudit(
      'Operator',
      'VERIFY_DETECTION',
      'detection',
      det.id,
      `${det.verification_status}/${det.damage_level}`,
      `${verificationStatus}/${damageLevel}`,
      note
    );
    await runSupervisorOrchestrator();
    res.json({ ok: true, state: buildPlatformState() });
  });

  // ISRO NavIC Hardware Receiver Telemetry Ingestion API
  router.post('/navic/telemetry', async (req, res) => {
    const configuredToken = process.env.NAVIC_HARDWARE_API_KEY;
    const isSimulatedRequest = req.body.data_mode === 'SIMULATED';

    // Enforce Bearer token when NAVIC_HARDWARE_API_KEY is configured and packet claims HARDWARE_API
    if (!isSimulatedRequest && configuredToken && configuredToken.trim().length > 0) {
      const authHeader = req.headers.authorization || '';
      if (authHeader !== `Bearer ${configuredToken.trim()}`) {
        res.status(401).json({ error: 'Invalid or missing NavIC hardware receiver Bearer token.' });
        return;
      }
    }

    const receiverId = String(req.body.receiver_id || 'nav-base-1');
    const receiver = db.prepare('SELECT * FROM navic_receivers WHERE id = ?').get(receiverId) as NavICReceiver | undefined;
    if (!receiver) {
      res.status(404).json({ error: 'NavIC receiver ID not registered.' });
      return;
    }

    const status = ['Connected', 'Disconnected', 'Signal Unavailable'].includes(req.body.connection_status)
      ? req.body.connection_status
      : 'Connected';
    const dataMode = isSimulatedRequest ? 'SIMULATED' : 'HARDWARE_API';
    const lat = status === 'Connected' && Number.isFinite(Number(req.body.lat)) ? Number(req.body.lat) : null;
    const lon = status === 'Connected' && Number.isFinite(Number(req.body.lon)) ? Number(req.body.lon) : null;
    const alt = status === 'Connected' && Number.isFinite(Number(req.body.alt_m)) ? Number(req.body.alt_m) : null;
    const acc = status === 'Connected' && Number.isFinite(Number(req.body.accuracy_m)) ? Number(req.body.accuracy_m) : null;
    const hdop = status === 'Connected' && Number.isFinite(Number(req.body.hdop)) ? Number(req.body.hdop) : null;
    const sats = status === 'Connected' ? Math.max(0, Math.min(14, Number(req.body.satellites_tracked) || 6)) : 0;
    const fixAt = new Date().toISOString();

    db.prepare(`
      UPDATE navic_receivers
      SET connection_status = ?, data_mode = ?, lat = ?, lon = ?, alt_m = ?, accuracy_m = ?, hdop = ?, satellites_tracked = ?, last_fix_at = ?
      WHERE id = ?
    `).run(status, dataMode, lat, lon, alt, acc, hdop, sats, fixAt, receiverId);

    // Sync attached team position if connected
    if (status === 'Connected' && receiver.team_id && lat !== null && lon !== null) {
      db.prepare('UPDATE rescue_teams SET lat = ?, lon = ? WHERE id = ?').run(lat, lon, receiver.team_id);
    }

    logTimeline(
      `NavIC Receiver ${receiver.receiver_name}: ${status}`,
      'NavIC',
      status === 'Signal Unavailable' ? 'Medium' : 'Info',
      status === 'Connected'
        ? `${dataMode} NavIC SPS fix (${lat?.toFixed(5)}, ${lon?.toFixed(5)}), accuracy ±${acc ?? '?'}m, ${sats} IRNSS satellites.`
        : `Receiver transitioned to ${status}.`,
      dataMode === 'SIMULATED' ? 'SIMULATED' : 'REAL'
    );

    res.json({ ok: true, state: buildPlatformState() });
  });

  // Rescue Teams & Resources & Allocations (Human-in-the-loop)
  router.post('/teams', (req, res) => {
    const name = String(req.body.name || '').trim();
    const teamType = String(req.body.team_type || 'NDRF Swift-Water');
    const personnel = Math.max(1, Number(req.body.personnel_count) || 6);
    const vehicleType = String(req.body.vehicle_type || 'Rescue Vehicle');
    const lat = Number.isFinite(Number(req.body.lat)) ? Number(req.body.lat) : 13.0218;
    const lon = Number.isFinite(Number(req.body.lon)) ? Number(req.body.lon) : 80.2054;
    if (!name) {
      res.status(400).json({ error: 'Team name is required.' });
      return;
    }
    const id = `team-${Date.now()}`;
    db.prepare(`
      INSERT INTO rescue_teams (id, name, team_type, personnel_count, availability, vehicle_type, navic_receiver_id, lat, lon, assigned_incident_id)
      VALUES (?, ?, ?, ?, 'Available', ?, NULL, ?, ?, NULL)
    `).run(id, name, teamType, personnel, vehicleType, lat, lon);
    logAudit('Operator', 'REGISTER_TEAM', 'team', id, '', name, `${teamType} · ${personnel} personnel`);
    res.json({ ok: true, state: buildPlatformState() });
  });

  router.post('/resources', (req, res) => {
    const name = String(req.body.name || '').trim();
    const category = String(req.body.category || 'Medical Kit');
    const qty = Math.max(1, Number(req.body.total_qty) || 10);
    const unit = String(req.body.unit || 'units');
    const locationName = String(req.body.location_name || 'Chennai Central Hub');
    if (!name) {
      res.status(400).json({ error: 'Resource name is required.' });
      return;
    }
    const id = `res-${Date.now()}`;
    db.prepare(`
      INSERT INTO resources (id, name, category, total_qty, available_qty, unit, location_name, lat, lon)
      VALUES (?, ?, ?, ?, ?, ?, ?, 13.0218, 80.2054)
    `).run(id, name, category, qty, qty, unit, locationName);
    logAudit('Operator', 'REGISTER_RESOURCE', 'resource', id, '', `${qty} ${unit}`, name);
    res.json({ ok: true, state: buildPlatformState() });
  });

  router.patch('/allocations/:id/approve', async (req, res) => {
    const alloc = db.prepare('SELECT * FROM allocations WHERE id = ?').get(req.params.id) as AllocationRecord | undefined;
    if (!alloc) {
      res.status(404).json({ error: 'Allocation record not found' });
      return;
    }
    const decision = req.body.approve === true ? 1 : -1;
    const newStatus = decision === 1 ? 'Assigned' : 'Cancelled';

    const tx = db.transaction(() => {
      db.prepare('UPDATE allocations SET human_approved = ?, status = ? WHERE id = ?').run(decision, newStatus, alloc.id);
      if (decision === 1) {
        if (alloc.team_id) {
          db.prepare("UPDATE rescue_teams SET availability = 'Assigned', assigned_incident_id = ? WHERE id = ?").run(
            alloc.incident_id,
            alloc.team_id
          );
        }
        if (alloc.resource_id) {
          db.prepare('UPDATE resources SET available_qty = MAX(0, available_qty - ?) WHERE id = ?').run(
            alloc.quantity,
            alloc.resource_id
          );
        }
      }
    });
    tx();

    logAudit(
      'Operator',
      decision === 1 ? 'APPROVE_ALLOCATION' : 'REJECT_ALLOCATION',
      'allocation',
      alloc.id,
      alloc.status,
      newStatus,
      req.body.note ? String(req.body.note) : 'Human operator dispatch decision.'
    );
    logTimeline(
      decision === 1 ? 'Rescue Deployment Approved by Operator' : 'Deployment Proposal Rejected',
      'Dispatch',
      decision === 1 ? 'High' : 'Info',
      alloc.rationale,
      alloc.data_mode
    );
    res.json({ ok: true, state: buildPlatformState() });
  });

  router.patch('/allocations/:id/status', (req, res) => {
    const alloc = db.prepare('SELECT * FROM allocations WHERE id = ?').get(req.params.id) as AllocationRecord | undefined;
    if (!alloc) {
      res.status(404).json({ error: 'Allocation not found' });
      return;
    }
    const allowed = ['Pending', 'Assigned', 'En Route', 'Arrived', 'Completed', 'Cancelled'];
    const nextStatus = allowed.includes(req.body.status) ? req.body.status : alloc.status;
    db.prepare('UPDATE allocations SET status = ? WHERE id = ?').run(nextStatus, alloc.id);

    if (alloc.team_id) {
      if (nextStatus === 'Completed' || nextStatus === 'Cancelled') {
        db.prepare("UPDATE rescue_teams SET availability = 'Available', assigned_incident_id = NULL WHERE id = ?").run(
          alloc.team_id
        );
        if (alloc.resource_id && alloc.human_approved === 1) {
          db.prepare('UPDATE resources SET available_qty = MIN(total_qty, available_qty + ?) WHERE id = ?').run(
            alloc.quantity,
            alloc.resource_id
          );
        }
      } else if (nextStatus === 'En Route' || nextStatus === 'Arrived') {
        db.prepare('UPDATE rescue_teams SET availability = ? WHERE id = ?').run(nextStatus, alloc.team_id);
      }
    }
    logAudit('Operator', 'UPDATE_TASK_STATUS', 'allocation', alloc.id, alloc.status, nextStatus, 'Field task status updated');
    res.json({ ok: true, state: buildPlatformState() });
  });

  router.patch('/roads/:id/status', async (req, res) => {
    const road = db.prepare('SELECT * FROM road_segments WHERE id = ?').get(req.params.id);
    if (!road) {
      res.status(404).json({ error: 'Road segment not found' });
      return;
    }
    const nextStatus = ['Accessible', 'Blocked', 'Flooded', 'Unverified'].includes(req.body.status)
      ? req.body.status
      : 'Unverified';
    const verified = nextStatus === 'Unverified' ? 0 : 1;
    db.prepare('UPDATE road_segments SET status = ?, verified = ? WHERE id = ?').run(nextStatus, verified, req.params.id);
    logAudit('Operator', 'VERIFY_ROAD', 'road', req.params.id, '', nextStatus, 'Road corridor status updated');
    await runSupervisorOrchestrator();
    res.json({ ok: true, state: buildPlatformState() });
  });

  // Citizen SOS Portal (Public submission + Private PII masking + Operator verification)
  router.post('/sos', (req, res) => {
    upload.single('photo')(req, res, async (uploadErr) => {
      if (uploadErr) {
        res.status(400).json({ error: uploadErr.message || 'Invalid photo upload' });
        return;
      }

      const rawText = String(req.body.description || '').trim();
      if (rawText.length < 6) {
        res.status(400).json({ error: 'Please provide a brief description of the emergency (at least 6 characters).' });
        return;
      }

      const language = req.body.language === 'Tamil' ? 'Tamil' : 'English';
      const category = String(req.body.category || 'Flood Distress');
      const locationText = String(req.body.location || '');
      const peopleCount = Math.max(1, Math.min(500, Number(req.body.people_count) || 1));

      const parsed = await parseCitizenReport(rawText, language, category, locationText);
      const duplicateOf = findDuplicateSos(rawText, parsed.parsed_location);
      const id = `sos-${Date.now()}`;
      const trackingCode = `SOS-CHN-${Math.floor(1000 + Math.random() * 9000)}`;
      const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO citizen_sos (
          id, tracking_code, category, language, raw_text, parsed_incident_type,
          parsed_location, parsed_urgency, parsed_assistance, people_count,
          lat, lon, image_url, duplicate_of_id, verification_status, data_mode,
          reporter_name_masked, reporter_contact_masked, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'REAL', ?, ?, ?)
      `).run(
        id,
        trackingCode,
        category,
        language,
        rawText,
        parsed.parsed_incident_type,
        parsed.parsed_location,
        parsed.parsed_urgency,
        parsed.parsed_assistance,
        peopleCount,
        parsed.estLat,
        parsed.estLon,
        imageUrl,
        duplicateOf,
        duplicateOf ? 'Duplicate' : 'Pending',
        maskName(req.body.name ? String(req.body.name) : undefined),
        maskContact(req.body.contact ? String(req.body.contact) : undefined),
        now
      );

      logTimeline(
        `Citizen SOS Submitted (${trackingCode})`,
        'SOS',
        parsed.parsed_urgency,
        `${language} report parsed for ${parsed.parsed_location} (${peopleCount} person(s)).`,
        'REAL'
      );

      await runSupervisorOrchestrator();
      res.json({
        ok: true,
        tracking_code: trackingCode,
        verification_status: duplicateOf ? 'Duplicate' : 'Pending',
        parsed,
        state: buildPlatformState(),
      });
    });
  });

  router.get('/sos/track/:code', (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const row = db
      .prepare(
        'SELECT tracking_code, category, parsed_incident_type, parsed_location, parsed_urgency, parsed_assistance, verification_status, created_at FROM citizen_sos WHERE UPPER(tracking_code) = ?'
      )
      .get(code);
    if (!row) {
      res.status(404).json({ error: 'Incident tracking code not found.' });
      return;
    }
    res.json(row);
  });

  router.patch('/sos/:id/verify', async (req, res) => {
    const sos = db.prepare('SELECT * FROM citizen_sos WHERE id = ?').get(req.params.id) as CitizenSOS | undefined;
    if (!sos) {
      res.status(404).json({ error: 'SOS report not found' });
      return;
    }
    const status = ['Pending', 'Verified', 'Duplicate', 'Dismissed'].includes(req.body.verification_status)
      ? req.body.verification_status
      : 'Verified';
    db.prepare('UPDATE citizen_sos SET verification_status = ? WHERE id = ?').run(status, sos.id);
    logAudit('Operator', 'VERIFY_SOS', 'citizen_sos', sos.id, sos.verification_status, status, `SOS ${sos.tracking_code}`);
    await runSupervisorOrchestrator();
    res.json({ ok: true, state: buildPlatformState() });
  });

  // Ground-Truth Evaluation Endpoint
  router.post('/evaluation/ground-truth', (req, res) => {
    const points = req.body.points as GroundTruthPoint[] | undefined;
    if (!Array.isArray(points) || points.length === 0) {
      res.status(400).json({ error: 'Provide an array of ground-truth reference points with lat, lon, and object_class.' });
      return;
    }
    const valid = points.filter((p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lon)));
    if (valid.length === 0) {
      res.status(400).json({ error: 'No valid lat/lon coordinates in ground-truth payload.' });
      return;
    }
    db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
      'ground_truth_eval',
      JSON.stringify(valid)
    );
    const evaluation = computeEvaluationMetrics(valid);
    res.json({ ok: true, evaluation, state: buildPlatformState() });
  });

  router.delete('/evaluation/ground-truth', (_req, res) => {
    db.prepare("DELETE FROM app_meta WHERE key = 'ground_truth_eval'").run();
    res.json({ ok: true, state: buildPlatformState() });
  });

  return router;
}
