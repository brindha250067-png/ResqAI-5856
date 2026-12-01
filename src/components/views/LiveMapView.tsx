import { Navigation, Hospital, Home, Package } from 'lucide-react';
import { LeafletCommandMap } from '../LeafletCommandMap.tsx';
import type { PlatformState } from '../../types.ts';

interface LiveMapViewProps {
  state: PlatformState;
}

export function LiveMapView({ state }: LiveMapViewProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Live Geospatial Command Map (ISRO NavIC SPS)</h1>
          <p className="text-xs text-slate-500">
            Interactive OpenStreetMap overlay displaying NavIC-georeferenced detections, flood zones, road status, and emergency facilities.
          </p>
        </div>
      </div>

      <LeafletCommandMap state={state} heightClass="h-[580px]" />

      {/* NavIC Receiver Telemetry Strip & Emergency Facilities */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-lg bg-white border border-slate-200 p-5">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <Navigation className="w-4 h-4 text-amber-600" />
            <h2 className="text-sm font-bold text-slate-900">ISRO NavIC Receiver Network Status</h2>
          </div>
          <div className="mt-3 divide-y divide-slate-100 text-xs">
            {state.navic_receivers.map((rx) => (
              <div key={rx.id} className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-900">{rx.receiver_name}</p>
                  <p className="text-[11px] font-mono text-slate-500">
                    {rx.service_type} · Mode: {rx.data_mode}
                  </p>
                  {rx.lat !== null && rx.lon !== null && (
                    <p className="text-[11px] font-mono text-slate-700 mt-0.5">
                      {rx.lat.toFixed(5)}, {rx.lon.toFixed(5)} · Alt {rx.alt_m ?? 0}m · ±{rx.accuracy_m ?? '?'}m ({rx.satellites_tracked} sats)
                    </p>
                  )}
                </div>
                <span
                  className={`font-mono font-semibold shrink-0 ${
                    rx.connection_status === 'Connected'
                      ? 'text-emerald-700'
                      : rx.connection_status === 'Signal Unavailable'
                        ? 'text-amber-700'
                        : 'text-slate-500'
                  }`}
                >
                  {rx.connection_status}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg bg-white border border-slate-200 p-5">
          <h2 className="text-sm font-bold text-slate-900 pb-3 border-b border-slate-100">
            Nearby Hospitals, Shelters &amp; Emergency Centres
          </h2>
          <div className="mt-3 divide-y divide-slate-100 text-xs">
            {state.facilities.map((f) => (
              <div key={f.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {f.facility_type === 'Hospital' ? (
                    <Hospital className="w-4 h-4 text-sky-600 shrink-0" />
                  ) : f.facility_type === 'Shelter' ? (
                    <Home className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <Package className="w-4 h-4 text-slate-600 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{f.name}</p>
                    <p className="text-[11px] font-mono text-slate-500">
                      {f.facility_type} · {f.lat.toFixed(4)}, {f.lon.toFixed(4)}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0 font-mono tabular-nums">
                  <span className="font-semibold text-slate-900">
                    {f.occupied}/{f.capacity}
                  </span>
                  <p className="text-[11px] text-slate-500">{f.status}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
