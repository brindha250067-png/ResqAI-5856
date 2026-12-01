import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { PlatformState } from '../types.ts';

function triggerDownload(filename: string, content: string | Blob, mimeType: string) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function csvEscape(val: unknown): string {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportDetectionsCSV(state: PlatformState): void {
  const header = [
    'Object ID',
    'Object Class',
    'Bounding Box (x,y,w,h %)',
    'Confidence',
    'Latitude',
    'Longitude',
    'Altitude (m)',
    'Positional Uncertainty (m)',
    'Georef Source',
    'Inference Mode',
    'Damage Level',
    'Timestamp',
    'Source Dataset ID',
    'Verification Status',
  ];
  const rows = state.detections.map((d) => [
    d.id,
    d.object_class,
    `[${d.bbox_x},${d.bbox_y},${d.bbox_w},${d.bbox_h}]`,
    d.confidence.toFixed(2),
    d.lat ?? 'UNAVAILABLE',
    d.lon ?? 'UNAVAILABLE',
    d.alt ?? 'N/A',
    d.positional_uncertainty_m ?? 'N/A',
    d.georef_source,
    d.inference_mode,
    d.damage_level,
    d.timestamp,
    d.dataset_id,
    d.verification_status,
  ]);
  const csv = [header, ...rows].map((r) => r.map(csvEscape).join(',')).join('\n');
  triggerDownload(`resqai-detections-${Date.now()}.csv`, csv, 'text/csv;charset=utf-8;');
}

export function exportDetectionsGeoJSON(state: PlatformState): void {
  const features = state.detections
    .filter((d) => d.lat !== null && d.lon !== null)
    .map((d) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [d.lon, d.lat, d.alt ?? 0],
      },
      properties: {
        object_id: d.id,
        object_class: d.object_class,
        confidence: d.confidence,
        bbox_pct: [d.bbox_x, d.bbox_y, d.bbox_w, d.bbox_h],
        positional_uncertainty_m: d.positional_uncertainty_m,
        georef_source: d.georef_source,
        inference_mode: d.inference_mode,
        damage_level: d.damage_level,
        verification_status: d.verification_status,
        timestamp: d.timestamp,
        dataset_id: d.dataset_id,
      },
    }));

  const fc = {
    type: 'FeatureCollection',
    metadata: {
      generator: 'RESQAI ISRO NavIC Geospatial Intelligence Agent',
      generated_at: new Date().toISOString(),
      coordinate_reference: 'ISRO NavIC SPS / WGS-84',
    },
    features,
  };
  triggerDownload(`resqai-detections-navic-${Date.now()}.geojson`, JSON.stringify(fc, null, 2), 'application/geo+json');
}

export function exportNavicLocationsCSV(state: PlatformState): void {
  const header = [
    'Record Type',
    'ID',
    'Name / Class',
    'Data Mode',
    'Connection / Georef Status',
    'Latitude',
    'Longitude',
    'Altitude (m)',
    'Uncertainty / Accuracy (m)',
    'Timestamp',
  ];
  const receiverRows = state.navic_receivers.map((r) => [
    'NavIC Receiver',
    r.id,
    r.receiver_name,
    r.data_mode,
    r.connection_status,
    r.lat ?? 'UNAVAILABLE',
    r.lon ?? 'UNAVAILABLE',
    r.alt_m ?? 'N/A',
    r.accuracy_m ?? 'N/A',
    r.last_fix_at,
  ]);
  const detRows = state.detections
    .filter((d) => d.lat !== null && d.lon !== null)
    .map((d) => [
      'Georeferenced Detection',
      d.id,
      d.object_class,
      d.inference_mode,
      d.georef_source,
      d.lat,
      d.lon,
      d.alt ?? 'N/A',
      d.positional_uncertainty_m ?? 'N/A',
      d.timestamp,
    ]);
  const csv = [header, ...receiverRows, ...detRows].map((r) => r.map(csvEscape).join(',')).join('\n');
  triggerDownload(`resqai-navic-locations-${Date.now()}.csv`, csv, 'text/csv;charset=utf-8;');
}

export function exportResourceAllocationCSV(state: PlatformState): void {
  const header = ['Allocation ID', 'Incident ID', 'Team ID', 'Resource ID', 'Quantity', 'Status', 'Human Approved', 'Data Mode', 'Rationale', 'Timestamp'];
  const rows = state.allocations.map((a) => [
    a.id,
    a.incident_id,
    a.team_id ?? 'None',
    a.resource_id ?? 'None',
    a.quantity,
    a.status,
    a.human_approved === 1 ? 'Approved' : a.human_approved === -1 ? 'Rejected' : 'Awaiting Approval',
    a.data_mode,
    a.rationale,
    a.created_at,
  ]);
  const csv = [header, ...rows].map((r) => r.map(csvEscape).join(',')).join('\n');
  triggerDownload(`resqai-resource-allocations-${Date.now()}.csv`, csv, 'text/csv;charset=utf-8;');
}

export function exportIncidentTimelineCSV(state: PlatformState): void {
  const header = ['Event ID', 'Timestamp', 'Category', 'Severity', 'Title', 'Detail', 'Data Mode'];
  const rows = state.timeline_events.map((e) => [e.id, e.event_time, e.category, e.severity, e.title, e.detail, e.data_mode]);
  const csv = [header, ...rows].map((r) => r.map(csvEscape).join(',')).join('\n');
  triggerDownload(`resqai-incident-timeline-${Date.now()}.csv`, csv, 'text/csv;charset=utf-8;');
}

export function exportAgentSummaryJSON(state: PlatformState): void {
  const payload = {
    platform: 'RESQAI — Agentic Disaster Intelligence & Autonomous Rescue Coordination Platform',
    generated_at: new Date().toISOString(),
    council_summary: state.council_summary,
    agent_runs: state.agent_runs,
    evaluation: state.evaluation,
  };
  triggerDownload(`resqai-agent-analysis-${Date.now()}.json`, JSON.stringify(payload, null, 2), 'application/json');
}

export function exportDamageAssessmentCSV(state: PlatformState): void {
  const header = ['Detection ID', 'Object Class', 'Damage Level', 'Confidence', 'Verification Status', 'Visual Evidence Notes', 'Georef Source'];
  const rows = state.detections.map((d) => [
    d.id,
    d.object_class,
    d.damage_level,
    d.confidence.toFixed(2),
    d.verification_status,
    d.evidence_notes,
    d.georef_source,
  ]);
  const csv = [header, ...rows].map((r) => r.map(csvEscape).join(',')).join('\n');
  triggerDownload(`resqai-damage-assessment-${Date.now()}.csv`, csv, 'text/csv;charset=utf-8;');
}

export function exportDisasterAssessmentPDF(state: PlatformState, titlePrefix = 'Disaster Situation & Assessment Report'): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFillColor(10, 17, 32);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(251, 191, 36);
  doc.setFontSize(18);
  doc.text('RESQAI', 14, 14);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11);
  doc.text(titlePrefix, 14, 21);
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Generated: ${new Date().toLocaleString()} · Positioning: ISRO NavIC SPS · Human-Verified Dispatch Required`, 14, 27);

  let y = 40;
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.text('1. Executive Situation Brief', 14, y);
  y += 6;
  doc.setFontSize(9.5);
  const overviewText =
    state.council_summary?.situation_overview ||
    'Operational snapshot exported from RESQAI. Review verified incidents and detections below.';
  const splitOverview = doc.splitTextToSize(overviewText, 182);
  doc.text(splitOverview, 14, y);
  y += splitOverview.length * 4.5 + 4;

  // Priority Incidents Table
  doc.setFontSize(11);
  doc.text('2. Prioritized Disaster Incidents', 14, y);
  y += 3;
  autoTable(doc, {
    startY: y,
    head: [['Incident', 'Sector', 'Priority', 'Score', 'Mode', 'NavIC Lat/Lon']],
    body: state.incidents.map((i) => [
      i.title,
      i.sector,
      i.priority,
      `${i.severity}/100`,
      i.data_mode,
      i.lat !== null && i.lon !== null ? `${i.lat.toFixed(4)}, ${i.lon.toFixed(4)}` : 'Unpinned',
    ]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [15, 23, 42] },
  });

  // Detections Table
  const afterIncY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  doc.setFontSize(11);
  doc.text('3. Verified & Candidate Object Detections', 14, afterIncY);
  autoTable(doc, {
    startY: afterIncY + 3,
    head: [['ID', 'Class', 'Conf', 'Damage', 'Mode', 'Status', 'NavIC Coords']],
    body: state.detections.slice(0, 20).map((d) => [
      d.id.slice(0, 14),
      d.object_class,
      `${Math.round(d.confidence * 100)}%`,
      d.damage_level,
      d.inference_mode,
      d.verification_status,
      d.lat !== null && d.lon !== null ? `${d.lat.toFixed(4)}, ${d.lon.toFixed(4)}` : 'No NavIC',
    ]),
    styles: { fontSize: 7.5 },
    headStyles: { fillColor: [15, 23, 42] },
  });

  const afterDetY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  if (afterDetY < 250) {
    doc.setFontSize(10);
    doc.text('4. Evaluation & Verification Guardrail', 14, afterDetY);
    doc.setFontSize(8.5);
    const evalNote = state.evaluation.evaluated
      ? `Ground Truth Evaluated: Precision=${state.evaluation.precision}, Recall=${state.evaluation.recall}, Mean Positional Error=${state.evaluation.mean_positional_error_m}m`
      : 'Positional Accuracy Status: Not Evaluated (Ground-truth coordinates not supplied). Imagery alone never confirms survivor medical condition.';
    doc.text(doc.splitTextToSize(evalNote, 182), 14, afterDetY + 5);
  }

  doc.save(`resqai-disaster-report-${Date.now()}.pdf`);
}
