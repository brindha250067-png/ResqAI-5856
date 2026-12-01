import { useState } from 'react';
import { Navigation, Radio, RotateCcw, ShieldCheck } from 'lucide-react';
import type { NavICConnectionState, PlatformState } from '../../types.ts';

interface SettingsViewProps {
  state: PlatformState;
  onStateUpdate: (next: PlatformState) => void;
  onNotify: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

export function SettingsView({ state, onStateUpdate, onNotify }: SettingsViewProps) {
  const [receiverId, setReceiverId] = useState(state.navic_receivers[0]?.id || 'nav-base-1');
  const [connStatus, setConnStatus] = useState<NavICConnectionState>('Connected');
  const [lat, setLat] = useState('13.0065');
  const [lon, setLon] = useState('80.2562');
  const [altM, setAltM] = useState('18.5');
  const [accM, setAccM] = useState('4.5');
  const [sats, setSats] = useState('7');
  const [submitting, setSubmitting] = useState(false);

  const handleSimulatedNavicPush = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/navic/telemetry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          receiver_id: receiverId,
          connection_status: connStatus,
          data_mode: 'SIMULATED',
          lat: Number(lat),
          lon: Number(lon),
          alt_m: Number(altM),
          accuracy_m: Number(accM),
          hdop: 1.1,
          satellites_tracked: Number(sats),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify(data.error || 'NavIC telemetry update failed.', 'error');
        return;
      }
      onStateUpdate(data.state);
      onNotify(`Updated NavIC receiver (${connStatus} · SIMULATED mode).`, 'success');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetWorkspace = async () => {
    const res = await fetch('/api/workspace/reset', { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
      onStateUpdate(data.state);
      onNotify('Workspace reset to clean baseline staging state.', 'info');
    }
  };

  return (
    <div className="space-y-6">
      {/* ISRO NavIC Receiver Connection Status Panel */}
      <div className="rounded-lg bg-white border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              ISRO NavIC SPS Hardware Receiver &amp; System Settings
            </h1>
            <p className="text-xs text-slate-500">
              Strict NavIC Standard Positioning Service (L5/S-band) architecture — browsers cannot directly decode NavIC satellite signals; telemetry arrives from compatible hardware via /api/navic/telemetry.
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetWorkspace}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset Workspace
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {state.navic_receivers.map((rx) => (
            <div key={rx.id} className="rounded-lg border border-slate-200 p-4 bg-slate-50/70 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-slate-900">{rx.receiver_name}</p>
                  <p className="text-[11px] font-mono text-slate-500">
                    ID: {rx.id} · {rx.receiver_type}
                  </p>
                </div>
                <span
                  className={`text-xs font-mono font-bold ${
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
              <p className="text-[11px] font-mono text-slate-600">
                Service: {rx.service_type} · Source Mode: {rx.data_mode}
              </p>
              {rx.connection_status === 'Connected' && rx.lat !== null && rx.lon !== null ? (
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 text-xs font-mono tabular-nums">
                  <div>
                    <span className="text-[10px] text-slate-500 block">Lat / Lon</span>
                    <span className="font-semibold text-slate-900">
                      {rx.lat.toFixed(4)}, {rx.lon.toFixed(4)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">Alt / Acc</span>
                    <span className="font-semibold text-slate-900">
                      {rx.alt_m ?? 0}m · ±{rx.accuracy_m ?? '?'}m
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">IRNSS Sats</span>
                    <span className="font-semibold text-slate-900">{rx.satellites_tracked}</span>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500 pt-1">
                  No active NavIC SPS coordinate lock. Simulated coordinates are never substituted silently for GPS.
                </p>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Simulated NavIC Packet Injector + Hardware API Documentation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleSimulatedNavicPush} className="rounded-lg bg-white border border-slate-200 p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
            <Radio className="w-4 h-4 text-amber-600" />
            <h2 className="text-sm font-bold text-slate-900">
              Simulated NavIC Telemetry Test Console (Demo Mode)
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Target Receiver</label>
              <select
                value={receiverId}
                onChange={(e) => setReceiverId(e.target.value)}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 bg-white"
              >
                {state.navic_receivers.map((rx) => (
                  <option key={rx.id} value={rx.id}>
                    {rx.receiver_name} ({rx.id})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Connection State</label>
              <select
                value={connStatus}
                onChange={(e) => setConnStatus(e.target.value as NavICConnectionState)}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 bg-white"
              >
                <option value="Connected">Connected</option>
                <option value="Disconnected">Disconnected</option>
                <option value="Signal Unavailable">Signal Unavailable</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Lat</label>
              <input value={lat} onChange={(e) => setLat(e.target.value)} className="w-full rounded border border-slate-300 px-2 py-1 font-mono" />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Lon</label>
              <input value={lon} onChange={(e) => setLon(e.target.value)} className="w-full rounded border border-slate-300 px-2 py-1 font-mono" />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Alt (m)</label>
              <input value={altM} onChange={(e) => setAltM(e.target.value)} className="w-full rounded border border-slate-300 px-2 py-1 font-mono" />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Acc (±m)</label>
              <input value={accM} onChange={(e) => setAccM(e.target.value)} className="w-full rounded border border-slate-300 px-2 py-1 font-mono" />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">IRNSS Sats</label>
              <input value={sats} onChange={(e) => setSats(e.target.value)} className="w-full rounded border border-slate-300 px-2 py-1 font-mono" />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            <Navigation className="w-3.5 h-3.5 text-amber-400" />
            Push Simulated NavIC Packet
          </button>
        </form>

        <div className="rounded-lg bg-[#0F172A] text-white border border-slate-800 p-5 space-y-3 text-xs">
          <div className="flex items-center gap-2 font-bold text-amber-300">
            <ShieldCheck className="w-4 h-4" /> Hardware Receiver API &amp; AI Backend Configuration
          </div>
          <p className="text-slate-300 leading-relaxed">
            Compatible ISRO NavIC SPS hardware bridges (UAV flight controllers, NMEA-0183 / UBX serial forwarders, or
            field rescue beacons) post authenticated JSON fixes to <code className="text-amber-300">POST /api/navic/telemetry</code> using the server-side{' '}
            <code className="text-amber-300">NAVIC_HARDWARE_API_KEY</code> secret.
          </p>
          <pre className="p-3 rounded bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto">
{`POST /api/navic/telemetry
Authorization: Bearer <NAVIC_HARDWARE_API_KEY>
{
  "receiver_id": "nav-base-1",
  "connection_status": "Connected",
  "data_mode": "HARDWARE_API",
  "lat": 13.0065, "lon": 80.2562,
  "alt_m": 18.5, "accuracy_m": 4.2,
  "satellites_tracked": 7
}`}
          </pre>
          <p className="text-slate-400">
            Server-side Gemini Vision &amp; Council synthesis:{' '}
            <span className="font-mono text-white font-semibold">
              {state.gemini_configured ? 'Configured via server environment' : 'Deterministic demo fallback active'}
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}
