import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

const DB_PATH = path.resolve(process.cwd(), 'resqai.db');
export const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS incidents (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      sector TEXT NOT NULL,
      lat REAL,
      lon REAL,
      severity INTEGER NOT NULL DEFAULT 50,
      priority TEXT NOT NULL DEFAULT 'Medium',
      status TEXT NOT NULL DEFAULT 'Active',
      data_mode TEXT NOT NULL DEFAULT 'REAL',
      navic_verified INTEGER NOT NULL DEFAULT 0,
      affected_area_sq_km REAL NOT NULL DEFAULT 0,
      estimated_population_exposed INTEGER NOT NULL DEFAULT 0,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS datasets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      source_type TEXT NOT NULL,
      capture_phase TEXT NOT NULL,
      file_url TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL DEFAULT 0,
      data_mode TEXT NOT NULL DEFAULT 'REAL',
      navic_lat REAL,
      navic_lon REAL,
      navic_alt REAL,
      navic_accuracy_m REAL,
      navic_timestamp TEXT,
      georef_status TEXT NOT NULL DEFAULT 'INSUFFICIENT_NAVIC_METADATA',
      status TEXT NOT NULL DEFAULT 'Uploaded',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS detections (
      id TEXT PRIMARY KEY,
      dataset_id TEXT NOT NULL,
      incident_id TEXT,
      object_class TEXT NOT NULL,
      confidence REAL NOT NULL,
      bbox_x REAL NOT NULL,
      bbox_y REAL NOT NULL,
      bbox_w REAL NOT NULL,
      bbox_h REAL NOT NULL,
      lat REAL,
      lon REAL,
      alt REAL,
      positional_uncertainty_m REAL,
      georef_source TEXT NOT NULL,
      inference_mode TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'Pending',
      damage_level TEXT NOT NULL DEFAULT 'Unknown',
      evidence_notes TEXT NOT NULL DEFAULT '',
      timestamp TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS navic_receivers (
      id TEXT PRIMARY KEY,
      receiver_name TEXT NOT NULL,
      receiver_type TEXT NOT NULL,
      service_type TEXT NOT NULL,
      connection_status TEXT NOT NULL DEFAULT 'Disconnected',
      data_mode TEXT NOT NULL DEFAULT 'SIMULATED',
      lat REAL,
      lon REAL,
      alt_m REAL,
      accuracy_m REAL,
      hdop REAL,
      satellites_tracked INTEGER NOT NULL DEFAULT 0,
      last_fix_at TEXT NOT NULL,
      team_id TEXT
    );

    CREATE TABLE IF NOT EXISTS rescue_teams (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      team_type TEXT NOT NULL,
      personnel_count INTEGER NOT NULL DEFAULT 6,
      availability TEXT NOT NULL DEFAULT 'Available',
      vehicle_type TEXT NOT NULL,
      navic_receiver_id TEXT,
      lat REAL NOT NULL,
      lon REAL NOT NULL,
      assigned_incident_id TEXT
    );

    CREATE TABLE IF NOT EXISTS resources (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      total_qty INTEGER NOT NULL,
      available_qty INTEGER NOT NULL,
      unit TEXT NOT NULL,
      location_name TEXT NOT NULL,
      lat REAL NOT NULL,
      lon REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS allocations (
      id TEXT PRIMARY KEY,
      incident_id TEXT NOT NULL,
      team_id TEXT,
      resource_id TEXT,
      quantity INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'Pending',
      recommended_by TEXT NOT NULL,
      rationale TEXT NOT NULL,
      human_approved INTEGER NOT NULL DEFAULT 0,
      data_mode TEXT NOT NULL DEFAULT 'REAL',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS road_segments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      start_lat REAL NOT NULL,
      start_lon REAL NOT NULL,
      end_lat REAL NOT NULL,
      end_lon REAL NOT NULL,
      coordinates_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Unverified',
      verified INTEGER NOT NULL DEFAULT 0,
      hazard_note TEXT NOT NULL DEFAULT '',
      distance_km REAL,
      est_minutes REAL
    );

    CREATE TABLE IF NOT EXISTS facilities (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      facility_type TEXT NOT NULL,
      lat REAL NOT NULL,
      lon REAL NOT NULL,
      capacity INTEGER NOT NULL,
      occupied INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Operational',
      contact_channel TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS citizen_sos (
      id TEXT PRIMARY KEY,
      tracking_code TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'English',
      raw_text TEXT NOT NULL,
      parsed_incident_type TEXT NOT NULL,
      parsed_location TEXT NOT NULL,
      parsed_urgency TEXT NOT NULL,
      parsed_assistance TEXT NOT NULL,
      people_count INTEGER NOT NULL DEFAULT 1,
      lat REAL,
      lon REAL,
      image_url TEXT,
      duplicate_of_id TEXT,
      verification_status TEXT NOT NULL DEFAULT 'Pending',
      data_mode TEXT NOT NULL DEFAULT 'REAL',
      reporter_name_masked TEXT NOT NULL DEFAULT 'Anonymous',
      reporter_contact_masked TEXT NOT NULL DEFAULT 'Withheld',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agent_runs (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      role TEXT NOT NULL,
      status TEXT NOT NULL,
      confidence REAL NOT NULL,
      input_summary TEXT NOT NULL,
      output_json TEXT NOT NULL,
      conflicts_json TEXT NOT NULL DEFAULT '[]',
      missing_info_json TEXT NOT NULL DEFAULT '[]',
      execution_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor TEXT NOT NULL,
      action_type TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      previous_value TEXT NOT NULL DEFAULT '',
      new_value TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS timeline_events (
      id TEXT PRIMARY KEY,
      event_time TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      severity TEXT NOT NULL,
      detail TEXT NOT NULL,
      data_mode TEXT NOT NULL DEFAULT 'REAL'
    );

    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
}

export function seedBaselineInfrastructure(): void {
  const existingFacilities = db.prepare('SELECT COUNT(*) AS cnt FROM facilities').get() as { cnt: number };
  if (existingFacilities.cnt > 0) return;

  const insertFacility = db.prepare(`
    INSERT INTO facilities (id, name, facility_type, lat, lon, capacity, occupied, status, contact_channel)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertTeam = db.prepare(`
    INSERT INTO rescue_teams (id, name, team_type, personnel_count, availability, vehicle_type, navic_receiver_id, lat, lon, assigned_incident_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertResource = db.prepare(`
    INSERT INTO resources (id, name, category, total_qty, available_qty, unit, location_name, lat, lon)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertNavic = db.prepare(`
    INSERT INTO navic_receivers (id, receiver_name, receiver_type, service_type, connection_status, data_mode, lat, lon, alt_m, accuracy_m, hdop, satellites_tracked, last_fix_at, team_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertRoad = db.prepare(`
    INSERT INTO road_segments (id, name, start_lat, start_lon, end_lat, end_lon, coordinates_json, status, verified, hazard_note, distance_km, est_minutes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    insertFacility.run('fac-hosp-1', 'Rajiv Gandhi Govt General Hospital', 'Hospital', 13.0818, 80.2775, 420, 290, 'Operational', 'SDMA-CH-01');
    insertFacility.run('fac-hosp-2', 'Adyar Trauma & Emergency Centre', 'Hospital', 13.0065, 80.2562, 180, 142, 'Near Capacity', 'SDMA-CH-04');
    insertFacility.run('fac-shel-1', 'T. Nagar Govt High School Relief Camp', 'Shelter', 13.0418, 80.2341, 600, 310, 'Operational', 'ZONE-C-12');
    insertFacility.run('fac-shel-2', 'Guindy Anna University Elevated Shelter', 'Shelter', 13.0108, 80.2354, 850, 405, 'Operational', 'ZONE-S-08');
    insertFacility.run('fac-res-1', 'Ekkaduthangal NDRF Staging Hub', 'Resource Centre', 13.0218, 80.2054, 100, 28, 'Operational', 'NDRF-04-BASE');

    insertNavic.run('nav-base-1', 'Chennai Command Base SPS Receiver', 'BASE_STATION', 'NavIC SPS (L5 1176.45 MHz / S-band 2492.028 MHz)', 'Disconnected', 'HARDWARE_API', null, null, null, null, null, 0, now, null);
    insertNavic.run('nav-uav-1', 'Garuda-UAV-01 NavIC Payload', 'UAV_DRONE', 'NavIC SPS (L5 1176.45 MHz)', 'Disconnected', 'SIMULATED', null, null, null, null, null, 0, now, 'team-uav-1');
    insertNavic.run('nav-veh-1', 'NDRF-Boat-Alpha NavIC Beacon', 'RESCUE_VEHICLE', 'NavIC SPS (L5/S Dual-Band)', 'Disconnected', 'SIMULATED', null, null, null, null, null, 0, now, 'team-sw-1');
    insertNavic.run('nav-veh-2', 'Trauma-Amb-04 NavIC Tracker', 'RESCUE_VEHICLE', 'NavIC SPS (L5 1176.45 MHz)', 'Disconnected', 'SIMULATED', null, null, null, null, null, 0, now, 'team-med-1');

    insertTeam.run('team-sw-1', 'NDRF 4th Bn Swift-Water Alpha', 'NDRF Swift-Water', 12, 'Available', '4x4 Truck + 2 Inflatable Boats', 'nav-veh-1', 13.0218, 80.2054, null);
    insertTeam.run('team-sw-2', 'TN Fire & Rescue Water Unit B', 'NDRF Swift-Water', 8, 'Available', 'Rescue Tender + Motorized Dinghy', null, 13.0418, 80.2341, null);
    insertTeam.run('team-med-1', '108 Rapid Trauma Response Unit 04', 'Medical Trauma', 5, 'Available', 'ALS Flood-Capable Ambulance', 'nav-veh-2', 13.0108, 80.2354, null);
    insertTeam.run('team-uav-1', 'RESQAI Aerial Recon Flight 01', 'UAV Recon', 3, 'Available', 'VTOL Mapping Drone (NavIC SPS)', 'nav-uav-1', 13.0218, 80.2054, null);
    insertTeam.run('team-usar-1', 'Chennai Urban Search & Rescue 02', 'Urban Search & Rescue', 10, 'Available', 'Heavy Rescue Vehicle', null, 13.0818, 80.2775, null);

    insertResource.run('res-amb-1', 'ALS Emergency Ambulances', 'Ambulance', 6, 6, 'vehicles', 'Guindy Staging Hub', 13.0108, 80.2354);
    insertResource.run('res-boat-1', 'Motorized Inflatable Rescue Boats', 'Rescue Boat', 8, 8, 'boats', 'Ekkaduthangal NDRF Hub', 13.0218, 80.2054);
    insertResource.run('res-med-1', 'Trauma & Waterborne Medical Kits', 'Medical Kit', 120, 120, 'kits', 'Adyar Emergency Store', 13.0065, 80.2562);
    insertResource.run('res-food-1', 'Ready-to-Eat Emergency Ration Packs', 'Food Pack', 1500, 1500, 'packs', 'T. Nagar Relief Camp', 13.0418, 80.2341);
    insertResource.run('res-water-1', 'Potable Drinking Water Jerrycans (20L)', 'Water Supply', 600, 600, 'cans', 'T. Nagar Relief Camp', 13.0418, 80.2341);

    insertRoad.run(
      'road-velachery-bypass',
      'Velachery 100ft Bypass Road',
      12.9905,
      80.2165,
      12.9765,
      80.2215,
      JSON.stringify([
        [12.9905, 80.2165],
        [12.984, 80.219],
        [12.9765, 80.2215],
      ]),
      'Unverified',
      0,
      'Awaiting visual or NavIC field verification.',
      2.1,
      null
    );
    insertRoad.run(
      'road-guindy-mount',
      'Guindy–Mount Road Elevated Corridor',
      13.0218,
      80.2054,
      13.0108,
      80.2354,
      JSON.stringify([
        [13.0218, 80.2054],
        [13.016, 80.22],
        [13.0108, 80.2354],
      ]),
      'Accessible',
      1,
      'Elevated carriageway verified clear for heavy rescue vehicles.',
      3.8,
      9
    );
    insertRoad.run(
      'road-sardar-patel',
      'Sardar Patel Road (Guindy to Adyar)',
      13.0108,
      80.2354,
      13.0065,
      80.2562,
      JSON.stringify([
        [13.0108, 80.2354],
        [13.0085, 80.246],
        [13.0065, 80.2562],
      ]),
      'Accessible',
      1,
      'Passable with caution; minor surface pooling near IIT Gate.',
      2.5,
      7
    );
    insertRoad.run(
      'road-adyar-bridge',
      'Adyar River Maraimalai Adigal Bridge',
      13.0185,
      80.224,
      13.013,
      80.226,
      JSON.stringify([
        [13.0185, 80.224],
        [13.0155, 80.225],
        [13.013, 80.226],
      ]),
      'Unverified',
      0,
      'Bridge structural inspection pending.',
      0.8,
      null
    );
    insertRoad.run(
      'road-mudichur-outer',
      'Mudichur–Tambaram Feeder Road',
      12.924,
      80.102,
      12.912,
      80.072,
      JSON.stringify([
        [12.924, 80.102],
        [12.918, 80.088],
        [12.912, 80.072],
      ]),
      'Unverified',
      0,
      'Low-lying corridor; field confirmation required before dispatch.',
      3.9,
      null
    );
    insertRoad.run(
      'road-tnagar-pondicherry',
      'T. Nagar–Saidapet Elevated Link',
      13.0418,
      80.2341,
      13.0218,
      80.226,
      JSON.stringify([
        [13.0418, 80.2341],
        [13.031, 80.23],
        [13.0218, 80.226],
      ]),
      'Accessible',
      1,
      'Clear staging corridor from relief camp to Saidapet.',
      2.6,
      8
    );
  });

  tx();
}

export function clearDemoAndReset(): void {
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM incidents').run();
    db.prepare('DELETE FROM datasets').run();
    db.prepare('DELETE FROM detections').run();
    db.prepare('DELETE FROM allocations').run();
    db.prepare('DELETE FROM citizen_sos').run();
    db.prepare('DELETE FROM agent_runs').run();
    db.prepare('DELETE FROM audit_logs').run();
    db.prepare('DELETE FROM timeline_events').run();
    db.prepare('DELETE FROM app_meta').run();
    db.prepare('DELETE FROM facilities').run();
    db.prepare('DELETE FROM rescue_teams').run();
    db.prepare('DELETE FROM resources').run();
    db.prepare('DELETE FROM navic_receivers').run();
    db.prepare('DELETE FROM road_segments').run();
  });
  tx();
  seedBaselineInfrastructure();
}
