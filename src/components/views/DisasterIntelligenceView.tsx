import { useState, type DragEvent } from 'react';
import { Check, RefreshCw, Trash2, UploadCloud, X, AlertCircle } from 'lucide-react';
import { BBoxViewer } from '../BBoxViewer.tsx';
import type { DamageLevel, DatasetRecord, DetectionRecord, PlatformState } from '../../types.ts';

interface DisasterIntelligenceViewProps {
  state: PlatformState;
  onStateUpdate: (next: PlatformState) => void;
  onNotify: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

const PIPELINE_STEPS = [
  'DATA UPLOAD',
  'IMAGE PROCESSING',
  'OBJECT DETECTION',
  'DAMAGE ANALYSIS',
  'GEOREFERENCING (NavIC)',
  'RISK ASSESSMENT',
  'RESOURCE PLANNING',
  'HUMAN APPROVAL',
];

export function DisasterIntelligenceView({
  state,
  onStateUpdate,
  onNotify,
}: DisasterIntelligenceViewProps) {
  const [selectedDatasetId, setSelectedDatasetId] = useState<string>(state.datasets[0]?.id || '');
  const [selectedDetection, setSelectedDetection] = useState<DetectionRecord | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // Upload form state
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [sourceType, setSourceType] = useState<DatasetRecord['source_type']>('drone_image');
  const [capturePhase, setCapturePhase] = useState<DatasetRecord['capture_phase']>('post_disaster');
  const [navicLat, setNavicLat] = useState('');
  const [navicLon, setNavicLon] = useState('');
  const [navicAlt, setNavicAlt] = useState('');
  const [navicAcc, setNavicAcc] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);

  const activeDataset =
    state.datasets.find((d) => d.id === selectedDatasetId) || state.datasets[0] || null;
  const datasetDetections = activeDataset
    ? state.detections.filter((det) => det.dataset_id === activeDataset.id)
    : [];

  const stageCompleteIndex =
    state.allocations.some((a) => a.human_approved === 1)
      ? 7
      : state.allocations.length > 0
        ? 6
        : state.incidents.length > 0
          ? 5
          : state.detections.length > 0
            ? 4
            : state.datasets.length > 0
              ? 1
              : -1;

  const handleFileSelect = (chosen: File | null) => {
    if (!chosen) return;
    if (chosen.size > 10 * 1024 * 1024) {
      onNotify('File exceeds 10 MB safety limit.', 'error');
      return;
    }
    setFile(chosen);
    if (chosen.type.startsWith('image/')) {
      const url = URL.createObjectURL(chosen);
      setPreviewUrl(url);
    } else {
      setPreviewUrl(null);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      onNotify('Please select an image, CSV, or GeoJSON file first.', 'error');
      return;
    }

    setUploading(true);
    setProgress(25);
    const timer = setInterval(() => setProgress((p) => (p < 85 ? p + 15 : p)), 250);

    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('source_type', sourceType);
      fd.append('capture_phase', capturePhase);
      if (navicLat.trim()) fd.append('navic_lat', navicLat.trim());
      if (navicLon.trim()) fd.append('navic_lon', navicLon.trim());
      if (navicAlt.trim()) fd.append('navic_alt', navicAlt.trim());
      if (navicAcc.trim()) fd.append('navic_accuracy_m', navicAcc.trim());

      const res = await fetch('/api/datasets/upload', { method: 'POST', body: fd });
      const data = await res.json();
      clearInterval(timer);
      setProgress(100);

      if (!res.ok) {
        onNotify(data.error || 'Upload failed.', 'error');
        return;
      }
      onStateUpdate(data.state);
      setSelectedDatasetId(data.dataset_id);
      setFile(null);
      setPreviewUrl(null);
      onNotify('Dataset uploaded and processed through Vision + NavIC + Supervisor pipeline.', 'success');
    } catch {
      clearInterval(timer);
      onNotify('Network error uploading dataset.', 'error');
    } finally {
      setUploading(false);
      setTimeout(() => setProgress(0), 600);
    }
  };

  const handleReprocess = async (id: string) => {
    const res = await fetch(`/api/datasets/${id}/reprocess`, { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
      onStateUpdate(data.state);
      onNotify('Dataset reprocessed by Vision & NavIC Agents.', 'success');
    } else {
      onNotify(data.error || 'Reprocess failed.', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/datasets/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) {
      onStateUpdate(data.state);
      if (selectedDatasetId === id) setSelectedDatasetId('');
      onNotify('Dataset deleted.', 'info');
    }
  };

  const handleVerifyDetection = async (
    det: DetectionRecord,
    verification_status: 'Confirmed' | 'Rejected',
    damage_level?: DamageLevel
  ) => {
    const res = await fetch(`/api/detections/${det.id}/verify`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        verification_status,
        damage_level: damage_level || det.damage_level,
        note: `Operator marked detection ${verification_status}`,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      onStateUpdate(data.state);
      onNotify(`Detection ${verification_status.toLowerCase()}. Audit log recorded.`, 'success');
    }
  };

  return (
    <div className="space-y-6">
      {/* 8-Stage Visual Processing Pipeline */}
      <div className="rounded-lg bg-white border border-slate-200 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h1 className="text-lg font-bold text-slate-900">Disaster Intelligence Pipeline</h1>
            <p className="text-xs text-slate-500">
              End-to-end multisource ingestion, object detection, NavIC georeferencing, and human verification
            </p>
          </div>
          <span className="text-xs font-mono text-slate-600">
            {state.gemini_configured ? 'Gemini Vision API Active (Real Uploads)' : 'Deterministic CV Mode'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
          {PIPELINE_STEPS.map((step, idx) => {
            const done = idx <= stageCompleteIndex;
            return (
              <div
                key={step}
                className={`rounded-md border px-2.5 py-2 text-center transition-colors ${
                  done
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-slate-50 border-slate-200 text-slate-500'
                }`}
              >
                <p className="text-[10px] font-mono font-bold">0{idx + 1}</p>
                <p className="text-[11px] font-semibold leading-tight mt-0.5">{step}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Multisource Upload Centre + Dataset History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleUploadSubmit}
          className="lg:col-span-5 rounded-lg bg-white border border-slate-200 p-5 space-y-4"
        >
          <div>
            <h2 className="text-base font-bold text-slate-900">Multisource Data Upload Centre</h2>
            <p className="text-xs text-slate-500">
              Supports Satellite/Drone Imagery (JPG, PNG, WEBP), CSV, GeoJSON up to 10 MB
            </p>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            className={`rounded-lg border-2 border-dashed p-5 text-center transition-colors ${
              dragOver ? 'border-amber-500 bg-amber-50' : 'border-slate-300 bg-slate-50'
            }`}
          >
            <UploadCloud className="w-7 h-7 text-slate-500 mx-auto mb-2" />
            <p className="text-xs text-slate-700 font-medium">
              Drag and drop imagery or geospatial files here, or browse
            </p>
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.csv,.geojson,.json"
              onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
              className="mt-3 block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:bg-slate-900 file:text-white file:text-xs file:font-semibold hover:file:bg-slate-800 cursor-pointer"
            />
            {file && (
              <p className="mt-2 text-xs font-mono text-slate-800">
                Selected: {file.name} ({Math.round(file.size / 1024)} KB)
              </p>
            )}
          </div>

          {previewUrl && (
            <img
              src={previewUrl}
              alt="Upload preview"
              className="w-full h-36 object-cover rounded-md border border-slate-200"
            />
          )}

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Source Category</label>
              <select
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value as DatasetRecord['source_type'])}
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 bg-white text-slate-900"
              >
                <option value="drone_image">Drone Image</option>
                <option value="satellite_image">Satellite Image</option>
                <option value="drone_video_frame">Drone Video Frame</option>
                <option value="before_disaster">Before-Disaster Image</option>
                <option value="after_disaster">After-Disaster Image</option>
                <option value="emergency_report">Emergency Report Image</option>
                <option value="csv_data">CSV Coordinate Data</option>
                <option value="geojson_data">GeoJSON Layer</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Capture Phase</label>
              <select
                value={capturePhase}
                onChange={(e) => setCapturePhase(e.target.value as DatasetRecord['capture_phase'])}
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 bg-white text-slate-900"
              >
                <option value="post_disaster">Post-Disaster</option>
                <option value="pre_disaster">Pre-Disaster Baseline</option>
                <option value="emergency_report">Emergency Report</option>
                <option value="geospatial">Geospatial Overlay</option>
              </select>
            </div>
          </div>

          <div className="rounded-md bg-slate-50 border border-slate-200 p-3 space-y-2">
            <p className="text-[11px] font-semibold text-slate-700">
              Optional ISRO NavIC Receiver Metadata (leave blank if unavailable — RESQAI never fabricates coordinates)
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <input
                type="number"
                step="any"
                placeholder="NavIC Lat"
                value={navicLat}
                onChange={(e) => setNavicLat(e.target.value)}
                className="rounded border border-slate-300 px-2 py-1 bg-white font-mono"
              />
              <input
                type="number"
                step="any"
                placeholder="NavIC Lon"
                value={navicLon}
                onChange={(e) => setNavicLon(e.target.value)}
                className="rounded border border-slate-300 px-2 py-1 bg-white font-mono"
              />
              <input
                type="number"
                step="any"
                placeholder="Alt (m)"
                value={navicAlt}
                onChange={(e) => setNavicAlt(e.target.value)}
                className="rounded border border-slate-300 px-2 py-1 bg-white font-mono"
              />
              <input
                type="number"
                step="any"
                placeholder="Acc (±m)"
                value={navicAcc}
                onChange={(e) => setNavicAcc(e.target.value)}
                className="rounded border border-slate-300 px-2 py-1 bg-white font-mono"
              />
            </div>
          </div>

          {uploading && (
            <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
              <div className="bg-amber-500 h-2 transition-all" style={{ width: `${progress}%` }} />
            </div>
          )}

          <button
            type="submit"
            disabled={uploading}
            className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            {uploading ? 'Processing Upload & Running Agents...' : 'Upload & Run Disaster Intelligence'}
          </button>
        </form>

        {/* Dataset History + Bounding-Box Viewer */}
        <div className="lg:col-span-7 space-y-5">
          <div className="rounded-lg bg-white border border-slate-200 p-5">
            <h2 className="text-base font-bold text-slate-900 mb-3">Dataset History</h2>
            {state.datasets.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                No datasets uploaded yet. Upload imagery or run the Demo Mission from the Command Centre.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Dataset</th>
                      <th className="py-2 pr-3">Source / Phase</th>
                      <th className="py-2 pr-3">NavIC Georef</th>
                      <th className="py-2 text-right">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {state.datasets.map((ds) => (
                      <tr
                        key={ds.id}
                        onClick={() => {
                          setSelectedDatasetId(ds.id);
                          setSelectedDetection(null);
                        }}
                        className={`cursor-pointer transition-colors ${
                          activeDataset?.id === ds.id ? 'bg-amber-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2.5 pr-3 font-medium text-slate-900">
                          {ds.name}
                          <div className="text-[11px] font-mono text-slate-500">
                            {ds.data_mode} · {ds.status}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-600">
                          {ds.source_type}
                          <div className="text-[11px] text-slate-500">{ds.capture_phase}</div>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px]">
                          {ds.navic_lat !== null ? (
                            <span className="text-emerald-700">
                              {ds.navic_lat.toFixed(4)}, {ds.navic_lon?.toFixed(4)}
                            </span>
                          ) : (
                            <span className="text-amber-700">Insufficient NavIC Metadata</span>
                          )}
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => handleReprocess(ds.id)}
                            title="Reprocess dataset"
                            className="p-1.5 text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(ds.id)}
                            title="Delete dataset"
                            className="p-1.5 text-red-600 hover:text-red-800 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {activeDataset && (
            <div className="rounded-lg bg-white border border-slate-200 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{activeDataset.name}</h3>
                  <p className="text-[11px] font-mono text-slate-500">
                    {activeDataset.georef_status} · {datasetDetections.length} detection(s) ·{' '}
                    {new Date(activeDataset.created_at).toLocaleString()}
                  </p>
                </div>
                {activeDataset.data_mode === 'SIMULATED' && (
                  <span className="text-xs font-mono font-semibold text-amber-700 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" /> SIMULATED DEMO IMAGERY
                  </span>
                )}
              </div>

              {activeDataset.mime_type.startsWith('image/') ||
              activeDataset.file_url.endsWith('.jpg') ||
              activeDataset.file_url.endsWith('.png') ? (
                <BBoxViewer
                  imageUrl={activeDataset.file_url}
                  imageAlt={activeDataset.name}
                  detections={datasetDetections}
                  selectedDetectionId={selectedDetection?.id}
                  onSelectDetection={(d) => setSelectedDetection(d)}
                />
              ) : (
                <div className="p-4 rounded bg-slate-50 border border-slate-200 text-xs font-mono text-slate-700">
                  Tabular / GeoJSON geospatial dataset imported ({datasetDetections.length} point records).
                </div>
              )}

              {/* Detection Inspection Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 pr-2">Class</th>
                      <th className="py-2 pr-2">Conf</th>
                      <th className="py-2 pr-2">Inference</th>
                      <th className="py-2 pr-2">Damage</th>
                      <th className="py-2 pr-2">NavIC Coords</th>
                      <th className="py-2 pr-2">Status</th>
                      <th className="py-2 text-right">Human Verify</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {datasetDetections.map((det) => (
                      <tr
                        key={det.id}
                        onClick={() => setSelectedDetection(det)}
                        className={`cursor-pointer ${
                          selectedDetection?.id === det.id ? 'bg-amber-50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2 pr-2 font-semibold text-slate-900">{det.object_class}</td>
                        <td className="py-2 pr-2 font-mono tabular-nums">{Math.round(det.confidence * 100)}%</td>
                        <td className="py-2 pr-2 font-mono text-[11px] text-slate-600">{det.inference_mode}</td>
                        <td className="py-2 pr-2 font-semibold text-slate-800">{det.damage_level}</td>
                        <td className="py-2 pr-2 font-mono text-[11px]">
                          {det.lat !== null && det.lon !== null
                            ? `${det.lat.toFixed(4)}, ${det.lon.toFixed(4)} (±${det.positional_uncertainty_m}m)`
                            : 'No NavIC Fix'}
                        </td>
                        <td className="py-2 pr-2 font-mono text-[11px]">{det.verification_status}</td>
                        <td className="py-2 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => handleVerifyDetection(det, 'Confirmed')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium mr-1 cursor-pointer"
                          >
                            <Check className="w-3 h-3" /> Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => handleVerifyDetection(det, 'Rejected')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-medium cursor-pointer"
                          >
                            <X className="w-3 h-3" /> Reject
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
