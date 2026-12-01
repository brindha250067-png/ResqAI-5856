import { Download, FileJson, FileSpreadsheet, FileText } from 'lucide-react';
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  exportAgentSummaryJSON,
  exportDamageAssessmentCSV,
  exportDetectionsCSV,
  exportDetectionsGeoJSON,
  exportDisasterAssessmentPDF,
  exportIncidentTimelineCSV,
  exportNavicLocationsCSV,
  exportResourceAllocationCSV,
} from '../../utils/exportReports.ts';
import type { PlatformState } from '../../types.ts';

interface ReportsAnalyticsViewProps {
  state: PlatformState;
  onNotify: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

export function ReportsAnalyticsView({ state, onNotify }: ReportsAnalyticsViewProps) {
  const classMap: Record<string, number> = {};
  for (const d of state.detections) {
    classMap[d.object_class] = (classMap[d.object_class] || 0) + 1;
  }
  const classChartData = Object.entries(classMap).map(([name, count]) => ({ name, count }));

  const damageData = Object.entries(state.evaluation.damage_breakdown)
    .filter(([, value]) => value > 0)
    .map(([name, value]) => ({ name, value }));

  const DAMAGE_COLORS: Record<string, string> = {
    Severe: '#DC2626',
    Moderate: '#EA580C',
    Low: '#F59E0B',
    None: '#16A34A',
    Unknown: '#64748B',
  };

  const exports = [
    {
      title: 'Disaster Assessment PDF',
      desc: 'Executive situation brief, prioritized incidents, verified detections, and NavIC accuracy notes.',
      icon: FileText,
      action: () => {
        exportDisasterAssessmentPDF(state);
        onNotify('Downloaded Disaster Assessment PDF.', 'success');
      },
    },
    {
      title: 'Detection Records CSV',
      desc: 'Object ID, class, bounding box, confidence, NavIC lat/lon, timestamp, source, verification status.',
      icon: FileSpreadsheet,
      action: () => {
        exportDetectionsCSV(state);
        onNotify('Downloaded Detection CSV.', 'success');
      },
    },
    {
      title: 'NavIC Detections GeoJSON',
      desc: 'GIS-ready GeoJSON FeatureCollection with ISRO NavIC SPS coordinates and uncertainty.',
      icon: FileJson,
      action: () => {
        exportDetectionsGeoJSON(state);
        onNotify('Downloaded NavIC GeoJSON file.', 'success');
      },
    },
    {
      title: 'NavIC Location Records CSV',
      desc: 'Receiver telemetry fixes and georeferenced feature coordinates.',
      icon: FileSpreadsheet,
      action: () => {
        exportNavicLocationsCSV(state);
        onNotify('Downloaded NavIC Location CSV.', 'success');
      },
    },
    {
      title: 'Resource Allocation Report CSV',
      desc: 'Team & supply deployments, rationale, approval status, and task lifecycle.',
      icon: FileSpreadsheet,
      action: () => {
        exportResourceAllocationCSV(state);
        onNotify('Downloaded Resource Allocation CSV.', 'success');
      },
    },
    {
      title: 'Agent Analysis Summary JSON',
      desc: 'Full Supervisor Council report and structured outputs from all 8 specialist agents.',
      icon: FileJson,
      action: () => {
        exportAgentSummaryJSON(state);
        onNotify('Downloaded Agent Analysis Summary JSON.', 'success');
      },
    },
    {
      title: 'Incident Timeline CSV',
      desc: 'Chronological disaster intelligence and operational audit events.',
      icon: FileSpreadsheet,
      action: () => {
        exportIncidentTimelineCSV(state);
        onNotify('Downloaded Incident Timeline CSV.', 'success');
      },
    },
    {
      title: 'Damage Assessment Report CSV',
      desc: 'Structural damage classifications with visual evidence explanations.',
      icon: FileSpreadsheet,
      action: () => {
        exportDamageAssessmentCSV(state);
        onNotify('Downloaded Damage Assessment CSV.', 'success');
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded-lg bg-white border border-slate-200 p-5">
        <h1 className="text-lg font-bold text-slate-900">Reports &amp; Analytics Export Centre</h1>
        <p className="text-xs text-slate-500 mb-4">
          Generate downloadable operational reports directly from the live SQLite disaster intelligence database.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {exports.map((exp) => {
            const Icon = exp.icon;
            return (
              <div
                key={exp.title}
                className="rounded-lg border border-slate-200 p-4 flex flex-col justify-between gap-3 bg-slate-50/50"
              >
                <div>
                  <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
                    <Icon className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>{exp.title}</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{exp.desc}</p>
                </div>
                <button
                  type="button"
                  onClick={exp.action}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Download
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-lg bg-white border border-slate-200 p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Detected Object Classes</h2>
          {classChartData.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500">No detections recorded yet.</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={classChartData}>
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#0F172A' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#0F172A" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-lg bg-white border border-slate-200 p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Damage Severity Distribution</h2>
          {damageData.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500">No damage assessments recorded yet.</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={damageData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={85} label>
                    {damageData.map((entry) => (
                      <Cell key={entry.name} fill={DAMAGE_COLORS[entry.name] || '#64748B'} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
