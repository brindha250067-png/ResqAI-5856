import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Layers, Search, X, Navigation, AlertTriangle, ShieldCheck } from 'lucide-react';
import type {
  CitizenSOS,
  DetectionRecord,
  Facility,
  Incident,
  NavICReceiver,
  PlatformState,
  RescueTeam,
  RoadSegment,
} from '../types.ts';

export type MapLayerKey =
  | 'floodZones'
  | 'criticalBuildings'
  | 'survivorCandidates'
  | 'rescueVehicles'
  | 'hospitals'
  | 'shelters'
  | 'blockedRoads'
  | 'rescueRoutes'
  | 'resourceCentres';

export interface SelectedMapItem {
  kind: 'incident' | 'detection' | 'facility' | 'team' | 'road' | 'sos';
  title: string;
  subtitle: string;
  dataMode: string;
  lat?: number | null;
  lon?: number | null;
  details: Array<{ label: string; value: string }>;
  linkedIncidentId?: string;
}

interface LeafletCommandMapProps {
  state: PlatformState;
  compact?: boolean;
  heightClass?: string;
  onSelectItem?: (item: SelectedMapItem) => void;
}

export function LeafletCommandMap({
  state,
  compact = false,
  heightClass = 'h-[560px]',
  onSelectItem,
}: LeafletCommandMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<L.LayerGroup | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | 'Critical' | 'High' | 'Medium'>('ALL');
  const [clusteringEnabled, setClusteringEnabled] = useState(true);
  const [heatmapEnabled, setHeatmapEnabled] = useState(true);
  const [zoomLevel, setZoomLevel] = useState(12);
  const [selectedItem, setSelectedItem] = useState<SelectedMapItem | null>(null);
  const [showLayerMenu, setShowLayerMenu] = useState(!compact);

  const [visibleLayers, setVisibleLayers] = useState<Record<MapLayerKey, boolean>>({
    floodZones: true,
    criticalBuildings: true,
    survivorCandidates: true,
    rescueVehicles: true,
    hospitals: true,
    shelters: true,
    blockedRoads: true,
    rescueRoutes: true,
    resourceCentres: true,
  });

  const toggleLayer = (key: MapLayerKey) => {
    setVisibleLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [13.01, 80.22],
      zoom: compact ? 11 : 12,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors · RESQAI NavIC Overlay',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    map.on('zoomend', () => {
      setZoomLevel(map.getZoom());
    });

    mapRef.current = map;
    layersRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
    };
  }, [compact]);

  const handleSelect = (item: SelectedMapItem) => {
    setSelectedItem(item);
    onSelectItem?.(item);
  };

  const filteredIncidents = useMemo(() => {
    return state.incidents.filter((inc) => {
      if (priorityFilter !== 'ALL' && inc.priority !== priorityFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return inc.title.toLowerCase().includes(q) || inc.sector.toLowerCase().includes(q);
      }
      return true;
    });
  }, [state.incidents, priorityFilter, searchQuery]);

  // Render map layers whenever state or filters change
  useEffect(() => {
    const map = mapRef.current;
    const group = layersRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // 1. Risk Heatmap Overlay (concentric thermal-style circles around high-severity incidents & detections)
    if (heatmapEnabled) {
      for (const inc of filteredIncidents) {
        if (inc.lat === null || inc.lon === null) continue;
        const radiusOuter = inc.priority === 'Critical' ? 1600 : inc.priority === 'High' ? 1100 : 700;
        const color = inc.priority === 'Critical' ? '#DC2626' : '#F59E0B';
        L.circle([inc.lat, inc.lon], {
          radius: radiusOuter,
          color: 'transparent',
          fillColor: color,
          fillOpacity: 0.14,
          interactive: false,
        }).addTo(group);
        L.circle([inc.lat, inc.lon], {
          radius: radiusOuter * 0.52,
          color: 'transparent',
          fillColor: color,
          fillOpacity: 0.22,
          interactive: false,
        }).addTo(group);
      }
    }

    // 2. Flood-affected zones (incidents)
    if (visibleLayers.floodZones) {
      for (const inc of filteredIncidents) {
        if (inc.lat === null || inc.lon === null) continue;
        const zoneColor = inc.priority === 'Critical' ? '#DC2626' : inc.priority === 'High' ? '#EA580C' : '#D97706';
        const marker = L.circle([inc.lat, inc.lon], {
          radius: Math.max(450, inc.affected_area_sq_km * 320),
          color: zoneColor,
          weight: 2,
          dashArray: inc.data_mode === 'SIMULATED' ? '6 4' : undefined,
          fillColor: zoneColor,
          fillOpacity: 0.12,
        }).addTo(group);

        marker.on('click', () => {
          handleSelect({
            kind: 'incident',
            title: inc.title,
            subtitle: `${inc.priority} Priority · Sector: ${inc.sector}`,
            dataMode: inc.data_mode,
            lat: inc.lat,
            lon: inc.lon,
            linkedIncidentId: inc.id,
            details: [
              { label: 'Composite Severity', value: `${inc.severity} / 100` },
              { label: 'NavIC Verified', value: inc.navic_verified ? 'Yes (NavIC SPS)' : 'Pending' },
              { label: 'Est. Population Exposed', value: inc.estimated_population_exposed.toLocaleString() },
              { label: 'Summary', value: inc.description },
            ],
          });
        });
      }
    }

    // 3. Road networks: Blocked vs Rescue Routes
    for (const road of state.road_segments) {
      const isBlocked = road.status === 'Blocked' || road.status === 'Flooded';
      const isAccessible = road.status === 'Accessible' && road.verified === 1;
      if (isBlocked && !visibleLayers.blockedRoads) continue;
      if (isAccessible && !visibleLayers.rescueRoutes) continue;
      if (!isBlocked && !isAccessible && !visibleLayers.blockedRoads) continue;

      const color = isBlocked ? '#DC2626' : isAccessible ? '#16A34A' : '#F59E0B';
      const poly = L.polyline(road.coordinates, {
        color,
        weight: isBlocked ? 5 : 4,
        dashArray: road.verified === 0 || isBlocked ? '8 6' : undefined,
        opacity: 0.9,
      }).addTo(group);

      poly.on('click', () => {
        handleSelect({
          kind: 'road',
          title: road.name,
          subtitle: `Corridor Status: ${road.status}`,
          dataMode: road.verified ? 'VERIFIED' : 'UNVERIFIED',
          lat: road.start_lat,
          lon: road.start_lon,
          details: [
            { label: 'Verification', value: road.verified ? 'Verified Corridor' : 'Unverified — DO NOT ASSUME SAFE' },
            { label: 'Distance', value: road.distance_km !== null ? `${road.distance_km} km` : 'Not computed' },
            { label: 'Est. Travel Time', value: road.est_minutes !== null ? `${road.est_minutes} min` : 'Blocked / Unverified' },
            { label: 'Hazard Note', value: road.hazard_note },
          ],
        });
      });
    }

    // 4. Facilities (Hospitals, Shelters, Resource Centres)
    for (const fac of state.facilities) {
      if (fac.facility_type === 'Hospital' && !visibleLayers.hospitals) continue;
      if (fac.facility_type === 'Shelter' && !visibleLayers.shelters) continue;
      if (fac.facility_type === 'Resource Centre' && !visibleLayers.resourceCentres) continue;
      if (searchQuery.trim() && !fac.name.toLowerCase().includes(searchQuery.toLowerCase())) continue;

      const color =
        fac.facility_type === 'Hospital'
          ? '#0284C7'
          : fac.facility_type === 'Shelter'
            ? '#16A34A'
            : '#475569';
      const code = fac.facility_type === 'Hospital' ? 'H' : fac.facility_type === 'Shelter' ? 'S' : 'R';

      const icon = L.divIcon({
        className: '',
        html: `<div style="width:24px;height:24px;border-radius:6px;background:${color};color:#fff;border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px;font-family:monospace;box-shadow:0 2px 6px rgba(0,0,0,0.35);">${code}</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });

      const marker = L.marker([fac.lat, fac.lon], { icon }).addTo(group);
      marker.on('click', () => {
        handleSelect({
          kind: 'facility',
          title: fac.name,
          subtitle: `${fac.facility_type} · ${fac.status}`,
          dataMode: 'INFRASTRUCTURE',
          lat: fac.lat,
          lon: fac.lon,
          details: [
            { label: 'Capacity', value: `${fac.occupied} / ${fac.capacity} occupied` },
            { label: 'Channel', value: fac.contact_channel },
            { label: 'NavIC Coordinates', value: `${fac.lat.toFixed(5)}, ${fac.lon.toFixed(5)}` },
          ],
        });
      });
    }

    // 5. Georeferenced Detections (Potential Survivors & Critical Buildings) with zoom-based clustering
    const detsToShow = state.detections.filter((d) => {
      if (d.lat === null || d.lon === null || d.verification_status === 'Rejected') return false;
      const isPerson = d.object_class === 'person';
      const isStruct = ['building', 'bridge_deck', 'vehicle'].includes(d.object_class);
      if (isPerson && !visibleLayers.survivorCandidates) return false;
      if (isStruct && !visibleLayers.criticalBuildings) return false;
      if (!isPerson && !isStruct && !visibleLayers.criticalBuildings) return false;
      if (searchQuery.trim() && !d.object_class.toLowerCase().includes(searchQuery.toLowerCase())) return false;
      return true;
    });

    if (clusteringEnabled && zoomLevel <= 12 && detsToShow.length > 3) {
      // Spatial grid clustering
      const cellSize = 0.015;
      const buckets = new Map<string, DetectionRecord[]>();
      for (const d of detsToShow) {
        const key = `${Math.round(d.lat! / cellSize)}_${Math.round(d.lon! / cellSize)}`;
        const arr = buckets.get(key) || [];
        arr.push(d);
        buckets.set(key, arr);
      }
      for (const cluster of buckets.values()) {
        if (cluster.length === 1) {
          addDetectionMarker(cluster[0], group, handleSelect);
        } else {
          const avgLat = cluster.reduce((s, d) => s + d.lat!, 0) / cluster.length;
          const avgLon = cluster.reduce((s, d) => s + d.lon!, 0) / cluster.length;
          const icon = L.divIcon({
            className: 'resq-cluster-icon',
            html: `<span>${cluster.length}</span>`,
            iconSize: [30, 30],
            iconAnchor: [15, 15],
          });
          const m = L.marker([avgLat, avgLon], { icon }).addTo(group);
          m.on('click', () => {
            map.setView([avgLat, avgLon], Math.min(16, zoomLevel + 2));
          });
        }
      }
    } else {
      for (const d of detsToShow) {
        addDetectionMarker(d, group, handleSelect);
      }
    }

    // 6. Rescue Vehicles & NavIC Field Receivers
    if (visibleLayers.rescueVehicles) {
      for (const team of state.rescue_teams) {
        const nav = state.navic_receivers.find((r) => r.id === team.navic_receiver_id);
        const lat = nav?.connection_status === 'Connected' && nav.lat !== null ? nav.lat : team.lat;
        const lon = nav?.connection_status === 'Connected' && nav.lon !== null ? nav.lon : team.lon;
        const icon = L.divIcon({
          className: '',
          html: `<div style="width:24px;height:24px;border-radius:9999px;background:#0F172A;color:#FBBF24;border:2px solid #FBBF24;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:10px;font-family:monospace;box-shadow:0 2px 6px rgba(0,0,0,0.4);">RT</div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        });
        const m = L.marker([lat, lon], { icon }).addTo(group);
        m.on('click', () => {
          handleSelect({
            kind: 'team',
            title: team.name,
            subtitle: `${team.team_type} · ${team.availability}`,
            dataMode: nav?.data_mode || 'STAGING',
            lat,
            lon,
            details: [
              { label: 'Personnel', value: `${team.personnel_count} responders` },
              { label: 'Vehicle', value: team.vehicle_type },
              {
                label: 'NavIC Receiver',
                value: nav ? `${nav.receiver_name} (${nav.connection_status})` : 'No NavIC receiver attached',
              },
              {
                label: 'Position Uncertainty',
                value: nav?.accuracy_m ? `±${nav.accuracy_m}m (NavIC SPS)` : 'Staging coordinates',
              },
            ],
          });
        });
      }
    }

    // 7. Citizen SOS pins
    for (const sos of state.citizen_sos) {
      if (sos.lat === null || sos.lon === null || sos.verification_status === 'Dismissed') continue;
      const m = L.circleMarker([sos.lat, sos.lon], {
        radius: 7,
        color: '#FFFFFF',
        weight: 2,
        fillColor: sos.verification_status === 'Verified' ? '#DC2626' : '#F59E0B',
        fillOpacity: 0.95,
      }).addTo(group);
      m.on('click', () => {
        handleSelect({
          kind: 'sos',
          title: `Citizen SOS ${sos.tracking_code}`,
          subtitle: `${sos.parsed_incident_type} · ${sos.verification_status}`,
          dataMode: sos.data_mode,
          lat: sos.lat,
          lon: sos.lon,
          details: [
            { label: 'Language', value: sos.language },
            { label: 'Urgency', value: sos.parsed_urgency },
            { label: 'People Affected', value: String(sos.people_count) },
            { label: 'Requested Aid', value: sos.parsed_assistance },
          ],
        });
      });
    }
  }, [
    state,
    filteredIncidents,
    visibleLayers,
    clusteringEnabled,
    heatmapEnabled,
    zoomLevel,
    searchQuery,
  ]);

  const handleSearchJump = () => {
    if (!searchQuery.trim() || !mapRef.current) return;
    const q = searchQuery.toLowerCase();
    const matchInc = state.incidents.find(
      (i) => (i.title.toLowerCase().includes(q) || i.sector.toLowerCase().includes(q)) && i.lat !== null && i.lon !== null
    );
    if (matchInc && matchInc.lat && matchInc.lon) {
      mapRef.current.setView([matchInc.lat, matchInc.lon], 14);
      return;
    }
    const matchFac = state.facilities.find((f) => f.name.toLowerCase().includes(q));
    if (matchFac) {
      mapRef.current.setView([matchFac.lat, matchFac.lon], 15);
    }
  };

  return (
    <div className="relative w-full rounded-lg border border-slate-200 bg-white overflow-hidden">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-slate-900 text-white border-b border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <Navigation className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="text-xs font-semibold tracking-wide text-slate-100 whitespace-nowrap">
            ISRO NavIC SPS Command Layer
          </span>
          <span className="text-xs text-slate-400 hidden sm:inline">·</span>
          <span className="text-[11px] font-mono text-amber-300 hidden sm:inline">
            {state.navic_receivers.filter((r) => r.connection_status === 'Connected').length}/{state.navic_receivers.length} Receivers Active
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!compact && (
            <>
              <div className="flex items-center bg-slate-800 border border-slate-700 rounded-md px-2 py-1">
                <Search className="w-3.5 h-3.5 text-slate-400 mr-1.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSearchJump()}
                  placeholder="Search Velachery, Adyar, hospital..."
                  className="bg-transparent text-xs text-white placeholder-slate-400 focus:outline-none w-44"
                />
              </div>

              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value as typeof priorityFilter)}
                className="bg-slate-800 border border-slate-700 text-xs text-slate-200 rounded-md px-2 py-1"
              >
                <option value="ALL">All Priorities</option>
                <option value="Critical">Critical Only</option>
                <option value="High">High Only</option>
                <option value="Medium">Medium Only</option>
              </select>

              <button
                type="button"
                onClick={() => setClusteringEnabled((v) => !v)}
                className={`px-2.5 py-1 text-xs rounded-md border transition-colors whitespace-nowrap ${
                  clusteringEnabled
                    ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                Clustering: {clusteringEnabled ? 'On' : 'Off'}
              </button>

              <button
                type="button"
                onClick={() => setHeatmapEnabled((v) => !v)}
                className={`px-2.5 py-1 text-xs rounded-md border transition-colors whitespace-nowrap ${
                  heatmapEnabled
                    ? 'bg-red-600 text-white border-red-500 font-semibold'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                Risk Heatmap: {heatmapEnabled ? 'On' : 'Off'}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setShowLayerMenu((v) => !v)}
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md text-slate-100 whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5 text-amber-400" />
            Layers
          </button>
        </div>
      </div>

      {/* Main Map Canvas + Floating Layer Controls & Inspector */}
      <div className="relative">
        <div ref={containerRef} className={`w-full ${heightClass} z-0`} />

        {/* Layer Visibility Control Panel */}
        {showLayerMenu && (
          <div className="absolute top-3 left-3 z-[400] w-60 rounded-lg bg-white/95 backdrop-blur border border-slate-200 shadow-lg p-3">
            <div className="flex items-center justify-between mb-2 pb-1.5 border-b border-slate-100">
              <span className="text-xs font-bold text-slate-900">Geospatial Map Layers</span>
              <button
                type="button"
                onClick={() => setShowLayerMenu(false)}
                className="text-slate-400 hover:text-slate-700"
                aria-label="Close layer menu"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="space-y-1.5 text-xs text-slate-700">
              {(
                [
                  ['floodZones', 'Flood-Affected Zones', '#DC2626'],
                  ['survivorCandidates', 'Potential Survivor Detections', '#DC2626'],
                  ['criticalBuildings', 'Critical Buildings & Bridges', '#EA580C'],
                  ['rescueVehicles', 'Rescue Vehicles (NavIC)', '#F59E0B'],
                  ['hospitals', 'Hospitals (H)', '#0284C7'],
                  ['shelters', 'Relief Shelters (S)', '#16A34A'],
                  ['resourceCentres', 'Resource Staging Hubs (R)', '#475569'],
                  ['blockedRoads', 'Blocked / Flooded Roads', '#DC2626'],
                  ['rescueRoutes', 'Verified Rescue Corridors', '#16A34A'],
                ] as Array<[MapLayerKey, string, string]>
              ).map(([key, label, dotColor]) => (
                <label key={key} className="flex items-center gap-2 cursor-pointer select-none py-0.5">
                  <input
                    type="checkbox"
                    checked={visibleLayers[key]}
                    onChange={() => toggleLayer(key)}
                    className="rounded border-slate-300 text-slate-900 focus:ring-amber-500"
                  />
                  <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: dotColor }} />
                  <span className="truncate">{label}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Selected Marker Inspection Drawer */}
        {selectedItem && (
          <div className="absolute top-3 right-3 z-[400] w-80 max-w-[calc(100%-1.5rem)] rounded-lg bg-white border border-slate-200 shadow-xl p-4">
            <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
              <div>
                <p className="text-[11px] font-mono text-amber-700 font-semibold">
                  {selectedItem.kind.toUpperCase()} · {selectedItem.dataMode}
                </p>
                <h4 className="text-sm font-bold text-slate-900 mt-0.5">{selectedItem.title}</h4>
                <p className="text-xs text-slate-600">{selectedItem.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="text-slate-400 hover:text-slate-700 p-1"
                aria-label="Close detail panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-3 space-y-2 text-xs">
              {selectedItem.lat !== null && selectedItem.lat !== undefined && (
                <div className="flex justify-between font-mono text-[11px] bg-slate-50 px-2.5 py-1.5 rounded border border-slate-200">
                  <span className="text-slate-500">NavIC Fix</span>
                  <span className="text-slate-900 font-semibold">
                    {selectedItem.lat.toFixed(5)}, {selectedItem.lon?.toFixed(5)}
                  </span>
                </div>
              )}
              {selectedItem.details.map((d) => (
                <div key={d.label} className="flex flex-col border-b border-slate-100 pb-1.5 last:border-b-0">
                  <span className="text-[11px] text-slate-500">{d.label}</span>
                  <span className="text-slate-800 font-medium">{d.value}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Map Legend Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-600">
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-red-600 inline-block" /> Critical / Blocked / Survivor Candidate
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" /> Moderate / Unverified / NavIC Team
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" /> Verified Safe / Shelter
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-600 inline-block" /> Hospital
            </span>
          </div>
          <div className="flex items-center gap-1.5 font-mono text-slate-500">
            {state.demo_loaded ? (
              <>
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                <span>Includes clearly labelled SIMULATED demo coordinates</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Real NavIC SPS mode only</span>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function addDetectionMarker(
  d: DetectionRecord,
  group: L.LayerGroup,
  onSelect: (item: SelectedMapItem) => void
) {
  const isPerson = d.object_class === 'person';
  const color = isPerson ? '#DC2626' : d.damage_level === 'Severe' ? '#EA580C' : '#2563EB';
  const m = L.circleMarker([d.lat!, d.lon!], {
    radius: isPerson ? 7 : 6,
    color: '#FFFFFF',
    weight: 1.5,
    fillColor: color,
    fillOpacity: 0.9,
  }).addTo(group);

  m.on('click', () => {
    onSelect({
      kind: 'detection',
      title: `${d.object_class.toUpperCase()} Detection`,
      subtitle: `Damage: ${d.damage_level} · Verification: ${d.verification_status}`,
      dataMode: d.inference_mode,
      lat: d.lat,
      lon: d.lon,
      details: [
        { label: 'Confidence', value: `${Math.round(d.confidence * 100)}%` },
        { label: 'Positional Uncertainty', value: d.positional_uncertainty_m ? `±${d.positional_uncertainty_m}m` : 'N/A' },
        { label: 'Georef Source', value: d.georef_source },
        { label: 'Evidence', value: d.evidence_notes },
      ],
    });
  });
}
