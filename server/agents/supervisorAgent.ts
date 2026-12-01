import { db, seedBaselineInfrastructure, clearDemoAndReset } from '../db.ts';
import { isGeminiConfigured, runGeminiCouncilSynthesis } from '../gemini.ts';
import { runVisionAgentSummary, processDatasetWithVisionAgent } from './visionAgent.ts';
import { runDamageAssessmentAgent } from './damageAgent.ts';
import { runNavICAgent } from './navicAgent.ts';
import { runTemporalChangeAgent } from './temporalAgent.ts';
import { runRiskAndPriorityAgent } from './riskAgent.ts';
import { runRouteIntelligenceAgent } from './routeAgent.ts';
import { runResourceAllocationAgent } from './resourceAgent.ts';
import { runCitizenCommunicationAgent } from './citizenAgent.ts';
import type { CouncilSummary, DatasetRecord, DetectionRecord, Incident, NavICReceiver } from '../../src/types.ts';

function saveAgentRun(
  agentId: string,
  agentName: string,
  role: string,
  res: {
    status: string;
    confidence: number;
    input_summary: string;
    output: Record<string, unknown>;
    conflicts: string[];
    missing_info: string[];
    execution_ms: number;
  }
) {
  db.prepare(`
    INSERT INTO agent_runs (id, agent_id, agent_name, role, status, confidence, input_summary, output_json, conflicts_json, missing_info_json, execution_ms, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    `run-${agentId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    agentId,
    agentName,
    role,
    res.status,
    res.confidence,
    res.input_summary,
    JSON.stringify(res.output),
    JSON.stringify(res.conflicts),
    JSON.stringify(res.missing_info),
    res.execution_ms,
    new Date().toISOString()
  );
}

export async function runSupervisorOrchestrator(): Promise<CouncilSummary> {
  const started = Date.now();
  // Clear prior run snapshots so Council shows current synchronized run per agent (keep timeline/audit persistent)
  db.prepare('DELETE FROM agent_runs').run();

  const visionRes = runVisionAgentSummary();
  saveAgentRun('agent-1-vision', 'Vision Detection Agent', 'Multisource Object & Survivor Candidate Detection', visionRes);

  const damageRes = runDamageAssessmentAgent();
  saveAgentRun('agent-2-damage', 'Damage Assessment Agent', 'Structural & Infrastructure Damage Classification', damageRes);

  const navicRes = runNavICAgent();
  saveAgentRun('agent-3-navic', 'ISRO NavIC Geospatial Agent', 'NavIC SPS Georeferencing & Uncertainty Engine', navicRes);

  const temporalRes = runTemporalChangeAgent();
  saveAgentRun('agent-4-temporal', 'Temporal Change Detection Agent', 'Pre/Post Disaster Inundation & Damage Delta', temporalRes);

  const riskRes = runRiskAndPriorityAgent();
  saveAgentRun('agent-5-risk', 'Risk & Priority Agent', 'Multi-Factor Emergency Sector Prioritization', riskRes);

  const routeRes = runRouteIntelligenceAgent();
  saveAgentRun('agent-6-route', 'Route Intelligence Agent', 'Verified Corridor & Blockage Routing', routeRes);

  const resourceRes = runResourceAllocationAgent();
  saveAgentRun('agent-7-resource', 'Resource Allocation Agent', 'Non-Conflicting Dispatch Proposals & Shortage Detection', resourceRes);

  const citizenRes = runCitizenCommunicationAgent();
  saveAgentRun('agent-8-citizen', 'Citizen Communication Agent', 'Tamil & English SOS Structuring & Deduplication', citizenRes);

  // Cross-agent conflict & missing information synthesis
  const allConflicts = [
    ...visionRes.conflicts,
    ...damageRes.conflicts,
    ...navicRes.conflicts,
    ...temporalRes.conflicts,
    ...riskRes.conflicts,
    ...routeRes.conflicts,
    ...resourceRes.conflicts,
    ...citizenRes.conflicts,
  ];

  const allMissing = [
    ...visionRes.missing_info,
    ...damageRes.missing_info,
    ...navicRes.missing_info,
    ...temporalRes.missing_info,
    ...riskRes.missing_info,
    ...routeRes.missing_info,
    ...resourceRes.missing_info,
    ...citizenRes.missing_info,
  ];

  // Check explicit cross-agent contradiction: people detected vs blocked access
  const detections = db.prepare('SELECT * FROM detections').all() as DetectionRecord[];
  const personCandidates = detections.filter((d) => d.object_class === 'person' && d.verification_status !== 'Rejected').length;
  if (personCandidates > 0 && routeRes.recommendations.some((r) => r.status === 'Blocked' || r.status === 'Flooded')) {
    allConflicts.push(
      `Cross-Agent Tension: Vision Agent flagged ${personCandidates} potential person detection(s), while Route Agent reports blocked surface corridors requiring boat or aerial relay.`
    );
  }

  const topIncident = riskRes.rankings[0];
  const deterministicReasons: string[] = [
    topIncident
      ? `Prioritize ${topIncident.title} (${topIncident.priority} · score ${topIncident.score}/100) driven by: ${topIncident.factors.slice(0, 2).join('; ')}.`
      : 'No active disaster incidents currently prioritized; awaiting imagery or SOS inputs.',
    `ISRO NavIC Geospatial Agent locked ${navicRes.output.georeferenced_detections} detection(s) with estimated uncertainty ${navicRes.output.estimated_mean_uncertainty_m ?? 'N/A'} m (without claiming <10m ground-truth accuracy until verified).`,
    `Route Intelligence Agent excluded ${(routeRes.output.unverified_corridors as number) || 0} unverified road(s) and flagged ${(routeRes.output.blocked_or_flooded_corridors as number) || 0} blocked/flooded segment(s) from dispatch routing.`,
    `Resource Allocation Agent queued ${(resourceRes.output.new_proposals_queued_for_approval as number) || 0} conflict-free deployment proposal(s) awaiting mandatory human approval.`,
  ];

  let overview = topIncident
    ? `RESQAI Supervisor coordinated 8 specialist agents across ${riskRes.rankings.length} active sector(s). Top priority is ${topIncident.title} (${topIncident.priority}), while ${allConflicts.length} cross-agent conflict(s) and ${allMissing.length} verification gap(s) remain flagged for operator review.`
    : 'RESQAI Supervisor initialized all 8 specialist agents on standby. Load the Chennai Flood Demo Mission or upload multisource imagery to initiate coordinated analysis.';

  let mode: 'GEMINI_AI' | 'DETERMINISTIC_SYNTHESIS' = 'DETERMINISTIC_SYNTHESIS';
  let reasons = deterministicReasons;

  if (isGeminiConfigured() && riskRes.rankings.length > 0) {
    const promptSummary = JSON.stringify({
      top_rankings: riskRes.rankings.slice(0, 3),
      navic: navicRes.output,
      temporal: temporalRes.output,
      routes: routeRes.recommendations.slice(0, 3),
      shortages: resourceRes.shortages,
      conflicts: allConflicts,
      missing: allMissing,
    });
    const geminiSynth = await runGeminiCouncilSynthesis(promptSummary);
    if (geminiSynth) {
      overview = geminiSynth.situation_overview;
      reasons = geminiSynth.why_resqai_recommends;
      mode = 'GEMINI_AI';
    }
  }

  const supervisorOutput = {
    generated_at: new Date().toISOString(),
    mode,
    situation_overview: overview,
    why_resqai_recommends: reasons,
    priority_rankings: riskRes.rankings,
    conflicts: Array.from(new Set(allConflicts)),
    missing_information: Array.from(new Set(allMissing)),
    temporal_summary: {
      water_coverage_change_pct: (temporalRes.output.water_coverage_change_pct as number | null) ?? null,
      newly_damaged_structures: (temporalRes.output.newly_damaged_structures as number) ?? 0,
      newly_blocked_roads: (temporalRes.output.newly_blocked_roads as number) ?? 0,
      comparison_mode: (temporalRes.output.comparison_mode as 'SIMULATED' | 'PAIR_ANALYZED' | 'NOT_EVALUATED') ?? 'NOT_EVALUATED',
      summary: String(temporalRes.output.summary || ''),
    },
    route_recommendations: routeRes.recommendations,
    resource_shortages: resourceRes.shortages,
  } satisfies CouncilSummary;

  saveAgentRun('agent-0-supervisor', 'Supervisor Agent Orchestrator', 'Multi-Agent Council Coordination & Human Brief', {
    status: allConflicts.length > 0 ? 'Warning' : 'Completed',
    confidence: 0.89,
    input_summary: '8 specialist agent reports synthesized',
    output: supervisorOutput as unknown as Record<string, unknown>,
    conflicts: supervisorOutput.conflicts,
    missing_info: supervisorOutput.missing_information,
    execution_ms: Math.max(25, Date.now() - started),
  });

  db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(
    'council_summary',
    JSON.stringify(supervisorOutput)
  );

  return supervisorOutput;
}

export async function startChennaiDemoMission(): Promise<CouncilSummary> {
  clearDemoAndReset();
  seedBaselineInfrastructure();

  const now = new Date();
  const iso = (minsAgo: number) => new Date(now.getTime() - minsAgo * 60000).toISOString();

  // 1. Activate Simulated NavIC SPS Receivers (clearly marked data_mode = 'SIMULATED')
  db.prepare(`
    UPDATE navic_receivers
    SET connection_status = 'Connected', data_mode = 'SIMULATED', lat = ?, lon = ?, alt_m = ?, accuracy_m = ?, hdop = ?, satellites_tracked = ?, last_fix_at = ?
    WHERE id = 'nav-uav-1'
  `).run(12.9815, 80.2185, 88.4, 4.6, 1.1, 7, iso(2));

  db.prepare(`
    UPDATE navic_receivers
    SET connection_status = 'Connected', data_mode = 'SIMULATED', lat = ?, lon = ?, alt_m = ?, accuracy_m = ?, hdop = ?, satellites_tracked = ?, last_fix_at = ?
    WHERE id = 'nav-veh-1'
  `).run(13.0218, 80.2054, 14.2, 5.1, 1.2, 7, iso(1));

  db.prepare(`
    UPDATE navic_receivers
    SET connection_status = 'Connected', data_mode = 'SIMULATED', lat = ?, lon = ?, alt_m = ?, accuracy_m = ?, hdop = ?, satellites_tracked = ?, last_fix_at = ?
    WHERE id = 'nav-veh-2'
  `).run(13.0108, 80.2354, 18.0, 4.9, 1.2, 6, iso(1));

  db.prepare(`
    UPDATE navic_receivers
    SET connection_status = 'Signal Unavailable', data_mode = 'HARDWARE_API', lat = NULL, lon = NULL, alt_m = NULL, accuracy_m = NULL, hdop = NULL, satellites_tracked = 0, last_fix_at = ?
    WHERE id = 'nav-base-1'
  `).run(iso(0));

  // 2. Load Hypothetical Chennai Flood Incidents (SIMULATED)
  const insertInc = db.prepare(`
    INSERT INTO incidents (id, title, sector, lat, lon, severity, priority, status, data_mode, navic_verified, affected_area_sq_km, estimated_population_exposed, description, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'Active', 'SIMULATED', 1, ?, ?, ?, ?)
  `);

  insertInc.run(
    'inc-velachery-01',
    'Velachery Lake Overflow & Rooftop Stranding (Simulated)',
    'Velachery',
    12.9815,
    80.2185,
    84,
    'Critical',
    3.4,
    1850,
    'Simulated monsoon overflow submerging ground floors along Velachery 100ft Bypass; UAV NavIC pass detected candidate rooftop clusters.',
    iso(18)
  );
  insertInc.run(
    'inc-adyar-02',
    'Adyar River Bridge Embankment Scour (Simulated)',
    'Adyar',
    13.0155,
    80.225,
    72,
    'High',
    1.8,
    620,
    'Simulated structural deck cracking and abutment washout severing direct southern ambulance transit across Maraimalai Adigal Bridge.',
    iso(14)
  );
  insertInc.run(
    'inc-mudichur-03',
    'Mudichur–Tambaram Lowland Inundation (Simulated)',
    'Mudichur',
    12.9185,
    80.0885,
    64,
    'High',
    2.9,
    1120,
    'Simulated waterlogging reported via Tamil & English citizen SOS channels; outer feeder corridor remains unverified.',
    iso(9)
  );

  // Update road conditions for simulated Chennai flood scenario
  db.prepare("UPDATE road_segments SET status = 'Blocked', verified = 1, hazard_note = 'SIMULATED: Bridge deck scour & debris obstruction confirmed by UAV pass.', est_minutes = NULL WHERE id = 'road-adyar-bridge'").run();
  db.prepare("UPDATE road_segments SET status = 'Flooded', verified = 1, hazard_note = 'SIMULATED: 1.1m standing floodwater on 100ft Bypass; boat access only.', est_minutes = NULL WHERE id = 'road-velachery-bypass'").run();

  // 3. Register Pre & Post Chennai Datasets referencing our generated high-fidelity images
  const datasets: DatasetRecord[] = [
    {
      id: 'ds-chennai-pre',
      name: 'Chennai_Velachery_PreFlood_Satellite.jpg (Simulated)',
      source_type: 'before_disaster',
      capture_phase: 'pre_disaster',
      file_url: '/src/assets/images/chennai_pre_flood_satellite_1796150006285.jpg',
      mime_type: 'image/jpeg',
      file_size: 482000,
      data_mode: 'SIMULATED',
      navic_lat: 12.9815,
      navic_lon: 80.2185,
      navic_alt: 120.0,
      navic_accuracy_m: 4.4,
      navic_timestamp: iso(1440),
      georef_status: 'SIMULATED_NAVIC',
      status: 'Uploaded',
      created_at: iso(25),
    },
    {
      id: 'ds-chennai-post',
      name: 'Chennai_Velachery_PostFlood_UAV.jpg (Simulated)',
      source_type: 'after_disaster',
      capture_phase: 'post_disaster',
      file_url: '/src/assets/images/chennai_post_flood_uav_1796150006095.jpg',
      mime_type: 'image/jpeg',
      file_size: 514000,
      data_mode: 'SIMULATED',
      navic_lat: 12.9815,
      navic_lon: 80.2185,
      navic_alt: 88.4,
      navic_accuracy_m: 4.6,
      navic_timestamp: iso(12),
      georef_status: 'SIMULATED_NAVIC',
      status: 'Uploaded',
      created_at: iso(12),
    },
    {
      id: 'ds-adyar-bridge',
      name: 'Adyar_Bridge_Damage_UAV.jpg (Simulated)',
      source_type: 'drone_image',
      capture_phase: 'post_disaster',
      file_url: '/src/assets/images/adyar_bridge_damage_uav_1796150006712.jpg',
      mime_type: 'image/jpeg',
      file_size: 495000,
      data_mode: 'SIMULATED',
      navic_lat: 13.0155,
      navic_lon: 80.225,
      navic_alt: 64.0,
      navic_accuracy_m: 4.8,
      navic_timestamp: iso(10),
      georef_status: 'SIMULATED_NAVIC',
      status: 'Uploaded',
      created_at: iso(10),
    },
    {
      id: 'ds-tnagar-camp',
      name: 'TNagar_Relief_Staging_Camp.jpg (Simulated)',
      source_type: 'drone_image',
      capture_phase: 'post_disaster',
      file_url: '/src/assets/images/t_nagar_shelter_aerial_1796150007384.jpg',
      mime_type: 'image/jpeg',
      file_size: 508000,
      data_mode: 'SIMULATED',
      navic_lat: 13.0418,
      navic_lon: 80.2341,
      navic_alt: 92.0,
      navic_accuracy_m: 4.5,
      navic_timestamp: iso(8),
      georef_status: 'SIMULATED_NAVIC',
      status: 'Uploaded',
      created_at: iso(8),
    },
  ];

  const insertDs = db.prepare(`
    INSERT INTO datasets (id, name, source_type, capture_phase, file_url, mime_type, file_size, data_mode, navic_lat, navic_lon, navic_alt, navic_accuracy_m, navic_timestamp, georef_status, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const ds of datasets) {
    insertDs.run(
      ds.id,
      ds.name,
      ds.source_type,
      ds.capture_phase,
      ds.file_url,
      ds.mime_type,
      ds.file_size,
      ds.data_mode,
      ds.navic_lat,
      ds.navic_lon,
      ds.navic_alt,
      ds.navic_accuracy_m,
      ds.navic_timestamp,
      ds.georef_status,
      ds.status,
      ds.created_at
    );
  }

  // Run Vision + NavIC Georeferencing on each demo dataset
  await processDatasetWithVisionAgent(datasets[0], 'inc-velachery-01');
  await processDatasetWithVisionAgent(datasets[1], 'inc-velachery-01');
  await processDatasetWithVisionAgent(datasets[2], 'inc-adyar-02');
  await processDatasetWithVisionAgent(datasets[3], null);

  // 4. Insert Simulated Citizen SOS Reports (Tamil + English + Duplicate example)
  const insertSos = db.prepare(`
    INSERT INTO citizen_sos (id, tracking_code, category, language, raw_text, parsed_incident_type, parsed_location, parsed_urgency, parsed_assistance, people_count, lat, lon, image_url, duplicate_of_id, verification_status, data_mode, reporter_name_masked, reporter_contact_masked, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SIMULATED', ?, ?, ?)
  `);

  insertSos.run(
    'sos-demo-1',
    'SOS-CHN-4018',
    'Stranded Residents',
    'Tamil',
    'வேளச்சேரி 100 அடி சாலையில் தரைத்தளத்தில் வெள்ளம் புகுந்துவிட்டது. 6 பேர், குழந்தைகள் மற்றும் முதியோர் மொட்டை மாடியில் மாட்டிக்கொண்டோம். உடனடி படகு உதவி தேவை.',
    'Stranded / Trapped Persons',
    'Velachery 100ft Bypass / Lake Belt',
    'Critical',
    'Motorized Rescue Boat Evacuation',
    6,
    12.9818,
    80.2189,
    '/src/assets/images/chennai_post_flood_uav_1796150006095.jpg',
    null,
    'Pending',
    'Ka*** (7 chars)',
    '******8812',
    iso(11)
  );

  insertSos.run(
    'sos-demo-2',
    'SOS-CHN-4019',
    'Infrastructure Hazard',
    'English',
    'Adyar river bridge approach edge collapsed near Kotturpuram side. Ambulances cannot cross. Please divert rescue vehicles immediately.',
    'Road / Bridge Blockage',
    'Adyar Riverbank / Kotturpuram',
    'High',
    'Route diversion & barrier warning',
    2,
    13.0149,
    80.2255,
    '/src/assets/images/adyar_bridge_damage_uav_1796150006712.jpg',
    null,
    'Verified',
    'Ar*** (6 chars)',
    '******3094',
    iso(10)
  );

  insertSos.run(
    'sos-demo-3',
    'SOS-CHN-4020',
    'Medical & Water',
    'English',
    'Mudichur West Tambaram street water rising fast; elderly diabetic patient needs insulin and clean drinking water for 14 residents.',
    'Medical Emergency',
    'Mudichur / West Tambaram',
    'Critical',
    'Ambulance & Medical Trauma Kit',
    14,
    12.9185,
    80.0885,
    null,
    null,
    'Pending',
    'Pr*** (5 chars)',
    '******5521',
    iso(7)
  );

  // 5. Log Timeline Events
  const insertEvent = db.prepare(`
    INSERT INTO timeline_events (id, event_time, title, category, severity, detail, data_mode)
    VALUES (?, ?, ?, ?, ?, ?, 'SIMULATED')
  `);
  insertEvent.run('evt-1', iso(20), 'Chennai Monsoon Flood Demo Initialized', 'Supervisor', 'Info', 'Simulated disaster scenario loaded with baseline pre-flood satellite capture.', );
  insertEvent.run('evt-2', iso(12), 'NavIC SPS UAV Recon Lock Established', 'NavIC', 'Info', 'Simulated Garuda-UAV-01 NavIC L5 receiver locked (uncertainty ~4.6m).');
  insertEvent.run('evt-3', iso(11), 'Tamil SOS Report Received (SOS-CHN-4018)', 'SOS', 'Critical', 'Citizen Communication Agent parsed Tamil rooftop stranding request in Velachery.');
  insertEvent.run('evt-4', iso(10), 'Severe Bridge Scour Flagged at Adyar', 'Damage', 'High', 'Damage Assessment Agent classified Adyar Maraimalai Bridge approach as Severe.');
  insertEvent.run('evt-5', iso(6), 'Supervisor Agent Council Completed', 'Supervisor', 'High', 'All 8 agents synthesized priority rankings and conflict-free deployment proposals for human approval.');

  db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run('demo_loaded', 'true');

  // 6. Execute Supervisor Orchestrator across all 8 agents
  return runSupervisorOrchestrator();
}
