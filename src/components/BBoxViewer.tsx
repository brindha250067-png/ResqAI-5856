import type { DetectionRecord } from '../types.ts';

interface BBoxViewerProps {
  imageUrl: string;
  imageAlt: string;
  detections: DetectionRecord[];
  selectedDetectionId?: string | null;
  onSelectDetection?: (det: DetectionRecord) => void;
}

const CLASS_COLORS: Record<string, { border: string; bg: string; label: string }> = {
  person: { border: '#DC2626', bg: 'rgba(220, 38, 38, 0.16)', label: '#DC2626' },
  bridge_deck: { border: '#EA580C', bg: 'rgba(234, 88, 12, 0.15)', label: '#EA580C' },
  vehicle: { border: '#D97706', bg: 'rgba(217, 119, 6, 0.15)', label: '#D97706' },
  building: { border: '#2563EB', bg: 'rgba(37, 99, 235, 0.12)', label: '#2563EB' },
  rescue_boat: { border: '#16A34A', bg: 'rgba(22, 163, 74, 0.15)', label: '#16A34A' },
  floodwater: { border: '#0284C7', bg: 'rgba(2, 132, 199, 0.12)', label: '#0284C7' },
};

export function BBoxViewer({
  imageUrl,
  imageAlt,
  detections,
  selectedDetectionId,
  onSelectDetection,
}: BBoxViewerProps) {
  return (
    <div className="relative w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-900">
      <img
        src={imageUrl}
        alt={imageAlt}
        referrerPolicy="no-referrer"
        className="block w-full h-auto max-h-[420px] object-cover select-none"
      />
      <div className="absolute inset-0">
        {detections
          .filter((d) => d.bbox_w > 0 && d.bbox_h > 0 && d.verification_status !== 'Rejected')
          .map((det) => {
            const palette = CLASS_COLORS[det.object_class] || {
              border: '#F59E0B',
              bg: 'rgba(245, 158, 11, 0.14)',
              label: '#D97706',
            };
            const isSelected = selectedDetectionId === det.id;
            return (
              <button
                key={det.id}
                type="button"
                onClick={() => onSelectDetection?.(det)}
                style={{
                  left: `${det.bbox_x}%`,
                  top: `${det.bbox_y}%`,
                  width: `${det.bbox_w}%`,
                  height: `${det.bbox_h}%`,
                  borderColor: palette.border,
                  backgroundColor: isSelected ? 'rgba(251, 191, 36, 0.28)' : palette.bg,
                }}
                className={`absolute border-2 transition-transform cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  isSelected ? 'ring-2 ring-amber-300 z-20' : 'z-10 hover:z-20'
                }`}
                title={`${det.object_class} (${Math.round(det.confidence * 100)}%)`}
              >
                <span
                  style={{ backgroundColor: palette.label }}
                  className="absolute -top-5 left-0 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-white whitespace-nowrap rounded-t shadow-sm"
                >
                  {det.object_class} · {Math.round(det.confidence * 100)}%
                </span>
              </button>
            );
          })}
      </div>
    </div>
  );
}
