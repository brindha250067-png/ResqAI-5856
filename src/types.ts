export type DataMode = 'SIMULATED' | 'REAL';
export type PriorityLevel = 'Critical' | 'High' | 'Medium' | 'Low';
export type DamageLevel = 'None' | 'Low' | 'Moderate' | 'Severe' | 'Unknown';
export type VerificationStatus = 'Pending' | 'Confirmed' | 'Rejected';
export type InferenceMode = 'GEMINI_VISION' | 'SIMULATED_CV' | 'UPLOADED_CSV' | 'MANUAL';
export type NavICConnectionState = 'Connected' | 'Disconnected' | 'Signal Unavailable';
export type NavICDataMode = 'SIMULATED' | 'HARDWARE_API';
export type AllocationStatus =
  | 'Pending'
  | 'Assigned'
  | 'En Route'
  | 'Arrived'
  | 'Completed'
  | 'Cancelled';

export type NavSection =
  | 'command-centre'
  | 'disaster-intelligence'
  | 'agent-council'
  | 'live-map'
  | 'damage-assessment'
  | 'risk-intelligence'
  | 'rescue-operations'
  | 'what-if-simulator'
  | 'citizen-sos'
  | 'reports-analytics'
  | 'settings';

export interface Incident {
  id: string;
  title: string;
  sector: string;
  lat: number | null;
  lon: number | null;
  severity: number; // 0-100 composite index
  priority: PriorityLevel;
  status: 'Active' | 'Monitoring' | 'Contained' | 'Resolved';
  data_mode: DataMode;
  navic_verified: number; // 0 or 1
  affected_area_sq_km: number;
  estimated_population_exposed: number;
  description: string;
  created_at: string;
}

export interface DatasetRecord {
  id: string;
  name: string;
  source_type:
    | 'satellite_image'
    | 'drone_image'
    | 'drone_video_frame'
    | 'before_disaster'
    | 'after_disaster'
    | 'emergency_report'
    | 'csv_data'
    | 'geojson_data';
  capture_phase: 'pre_disaster' | 'post_disaster' | 'emergency_report' | 'geospatial';
  file_url: string;
  mime_type: string;
  file_size: number;
  data_mode: DataMode;
  navic_lat: number | null;
  navic_lon: number | null;
  navic_alt: number | null;
  navic_accuracy_m: number | null;
  navic_timestamp: string | null;
  georef_status: 'NAVIC_LOCKED' | 'INSUFFICIENT_NAVIC_METADATA' | 'SIMULATED_NAVIC';
  status: 'Uploaded' | 'Processed' | 'Error';
  created_at: string;
}

export interface DetectionRecord {
  id: string;
  dataset_id: string;
  incident_id: string | null;
  object_class: string;
  confidence: number;
  bbox_x: number; // percentage 0..100
  bbox_y: number;
  bbox_w: number;
  bbox_h: number;
  lat: number | null;
  lon: number | null;
  alt: number | null;
  positional_uncertainty_m: number | null;
  georef_source: string;
  inference_mode: InferenceMode;
  verification_status: VerificationStatus;
  damage_level: DamageLevel;
  evidence_notes: string;
  timestamp: string;
}

export interface NavICReceiver {
  id: string;
  receiver_name: string;
  receiver_type: 'UAV_DRONE' | 'RESCUE_VEHICLE' | 'FIELD_UNIT' | 'BASE_STATION';
  service_type: string; // e.g. 'NavIC SPS (L5 1176.45 MHz / S-band 2492.028 MHz)'
  connection_status: NavICConnectionState;
  data_mode: NavICDataMode;
  lat: number | null;
  lon: number | null;
  alt_m: number | null;
  accuracy_m: number | null;
  hdop: number | null;
  satellites_tracked: number;
  last_fix_at: string;
  team_id: string | null;
}

export interface RescueTeam {
  id: string;
  name: string;
  team_type: 'NDRF Swift-Water' | 'Medical Trauma' | 'UAV Recon' | 'Urban Search & Rescue' | 'Relief Logistics';
  personnel_count: number;
  availability: 'Available' | 'Assigned' | 'En Route' | 'Arrived' | 'Off Duty';
  vehicle_type: string;
  navic_receiver_id: string | null;
  lat: number;
  lon: number;
  assigned_incident_id: string | null;
}

export interface ResourceItem {
  id: string;
  name: string;
  category: 'Ambulance' | 'Rescue Boat' | 'Medical Kit' | 'Food Pack' | 'Water Supply' | 'Shelter Capacity';
  total_qty: number;
  available_qty: number;
  unit: string;
  location_name: string;
  lat: number;
  lon: number;
}

export interface AllocationRecord {
  id: string;
  incident_id: string;
  team_id: string | null;
  resource_id: string | null;
  quantity: number;
  status: AllocationStatus;
  recommended_by: string;
  rationale: string;
  human_approved: number; // 0 = awaiting approval, 1 = approved, -1 = rejected
  data_mode: DataMode;
  created_at: string;
}

export interface RoadSegment {
  id: string;
  name: string;
  start_lat: number;
  start_lon: number;
  end_lat: number;
  end_lon: number;
  coordinates: [number, number][];
  status: 'Accessible' | 'Blocked' | 'Flooded' | 'Unverified';
  verified: number;
  hazard_note: string;
  distance_km: number | null;
  est_minutes: number | null;
}

export interface Facility {
  id: string;
  name: string;
  facility_type: 'Hospital' | 'Shelter' | 'Resource Centre';
  lat: number;
  lon: number;
  capacity: number;
  occupied: number;
  status: 'Operational' | 'Near Capacity' | 'Full' | 'Restricted';
  contact_channel: string;
}

export interface CitizenSOS {
  id: string;
  tracking_code: string;
  category: string;
  language: 'English' | 'Tamil';
  raw_text: string;
  parsed_incident_type: string;
  parsed_location: string;
  parsed_urgency: PriorityLevel;
  parsed_assistance: string;
  people_count: number;
  lat: number | null;
  lon: number | null;
  image_url: string | null;
  duplicate_of_id: string | null;
  verification_status: 'Pending' | 'Verified' | 'Duplicate' | 'Dismissed';
  data_mode: DataMode;
  created_at: string;
}

export interface AgentRun {
  id: string;
  agent_id: string;
  agent_name: string;
  role: string;
  status: 'Idle' | 'Running' | 'Completed' | 'Warning' | 'Error';
  confidence: number;
  input_summary: string;
  output: Record<string, unknown>;
  conflicts: string[];
  missing_info: string[];
  execution_ms: number;
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor: string;
  action_type: string;
  target_type: string;
  target_id: string;
  previous_value: string;
  new_value: string;
  note: string;
  created_at: string;
}

export interface TimelineEvent {
  id: string;
  event_time: string;
  title: string;
  category: 'Detection' | 'NavIC' | 'Damage' | 'SOS' | 'Dispatch' | 'Verification' | 'Supervisor';
  severity: PriorityLevel | 'Info';
  detail: string;
  data_mode: DataMode;
}

export interface CouncilSummary {
  generated_at: string;
  mode: 'GEMINI_AI' | 'DETERMINISTIC_SYNTHESIS';
  situation_overview: string;
  why_resqai_recommends: string[];
  priority_rankings: Array<{
    incident_id: string;
    title: string;
    priority: PriorityLevel;
    score: number;
    factors: string[];
    caution_note: string;
  }>;
  conflicts: string[];
  missing_information: string[];
  temporal_summary: {
    water_coverage_change_pct: number | null;
    newly_damaged_structures: number;
    newly_blocked_roads: number;
    comparison_mode: 'SIMULATED' | 'PAIR_ANALYZED' | 'NOT_EVALUATED';
    summary: string;
  };
  route_recommendations: Array<{
    target_incident: string;
    corridor_name: string;
    status: string;
    distance_km: number | null;
    est_minutes: number | null;
    warning: string;
  }>;
  resource_shortages: Array<{
    category: string;
    needed: number;
    available: number;
    deficit: number;
  }>;
}

export interface EvaluationMetrics {
  ground_truth_count: number;
  evaluated: boolean;
  precision: number | null;
  recall: number | null;
  f1_score: number | null;
  mean_positional_error_m: number | null;
  target_10m_achieved: boolean | null;
  verified_detections: number;
  rejected_detections: number;
  uncertain_detections: number;
  avg_processing_ms: number;
  damage_breakdown: Record<DamageLevel, number>;
  note: string;
}

export interface PlatformState {
  incidents: Incident[];
  datasets: DatasetRecord[];
  detections: DetectionRecord[];
  navic_receivers: NavICReceiver[];
  rescue_teams: RescueTeam[];
  resources: ResourceItem[];
  allocations: AllocationRecord[];
  road_segments: RoadSegment[];
  facilities: Facility[];
  citizen_sos: CitizenSOS[];
  agent_runs: AgentRun[];
  audit_logs: AuditLog[];
  timeline_events: TimelineEvent[];
  council_summary: CouncilSummary | null;
  evaluation: EvaluationMetrics;
  gemini_configured: boolean;
  demo_loaded: boolean;
}
