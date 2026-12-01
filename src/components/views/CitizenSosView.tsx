import { useState } from 'react';
import { Check, Search, Send, Shield, X } from 'lucide-react';
import type { CitizenSOS, PlatformState } from '../../types.ts';

interface CitizenSosViewProps {
  state: PlatformState;
  onStateUpdate: (next: PlatformState) => void;
  onNotify: (msg: string, tone?: 'info' | 'error' | 'success') => void;
}

export function CitizenSosView({ state, onStateUpdate, onNotify }: CitizenSosViewProps) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Stranded Residents');
  const [language, setLanguage] = useState<'English' | 'Tamil'>('English');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [peopleCount, setPeopleCount] = useState('1');
  const [contact, setContact] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    tracking_code: string;
    verification_status: string;
    parsed_urgency: string;
  } | null>(null);

  const [lookupCode, setLookupCode] = useState('');
  const [lookupResult, setLookupResult] = useState<{
    tracking_code: string;
    parsed_incident_type: string;
    parsed_location: string;
    parsed_urgency: string;
    verification_status: string;
    created_at: string;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('category', category);
      fd.append('language', language);
      fd.append('description', description);
      fd.append('location', location);
      fd.append('people_count', peopleCount);
      if (name.trim()) fd.append('name', name.trim());
      if (contact.trim()) fd.append('contact', contact.trim());
      if (photo) fd.append('photo', photo);

      const res = await fetch('/api/sos', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) {
        onNotify(data.error || 'Could not submit SOS report.', 'error');
        return;
      }
      setConfirmation({
        tracking_code: data.tracking_code,
        verification_status: data.verification_status,
        parsed_urgency: data.parsed.parsed_urgency,
      });
      onStateUpdate(data.state);
      setDescription('');
      setLocation('');
      setName('');
      setContact('');
      setPhoto(null);
      onNotify(`SOS submitted with tracking ID ${data.tracking_code}.`, 'success');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookupCode.trim()) return;
    const res = await fetch(`/api/sos/track/${encodeURIComponent(lookupCode.trim())}`);
    const data = await res.json();
    if (!res.ok) {
      setLookupResult(null);
      onNotify(data.error || 'Tracking code not found.', 'error');
      return;
    }
    setLookupResult(data);
  };

  const handleVerifySos = async (sos: CitizenSOS, status: 'Verified' | 'Dismissed') => {
    const res = await fetch(`/api/sos/${sos.id}/verify`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ verification_status: status }),
    });
    const data = await res.json();
    if (res.ok) {
      onStateUpdate(data.state);
      onNotify(`SOS ${sos.tracking_code} marked ${status}.`, 'success');
    }
  };

  const fillTamilSample = () => {
    setLanguage('Tamil');
    setCategory('Stranded Residents');
    setLocation('Velachery 100ft Bypass');
    setPeopleCount('4');
    setDescription(
      'வேளச்சேரி 100 அடி சாலையில் வீட்டுக்குள் தண்ணீர் புகுந்துவிட்டது. 4 பேர் மாடியில் இருக்கிறோம். படகு உதவி தேவை.'
    );
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Public SOS Intake Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-6 rounded-lg bg-white border border-slate-200 p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h1 className="text-lg font-bold text-slate-900">Citizen SOS Emergency Portal</h1>
              <p className="text-xs text-slate-500">
                Supports English &amp; Tamil reports · Private contact details never displayed publicly
              </p>
            </div>
            <button
              type="button"
              onClick={fillTamilSample}
              className="text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
            >
              Load Tamil SOS Sample
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as 'English' | 'Tamil')}
                className="w-full rounded border border-slate-300 px-3 py-2 bg-white"
              >
                <option value="English">English</option>
                <option value="Tamil">Tamil (தமிழ்)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Emergency Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded border border-slate-300 px-3 py-2 bg-white"
              >
                <option value="Stranded Residents">Stranded Residents</option>
                <option value="Medical & Water">Medical &amp; Water</option>
                <option value="Infrastructure Hazard">Infrastructure / Road Hazard</option>
                <option value="Flood Rescue">Flood Boat Evacuation</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Location / Landmark</label>
              <input
                type="text"
                placeholder="e.g., Velachery 100ft Bypass, Adyar"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full rounded border border-slate-300 px-3 py-2"
                required
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">People Needing Aid</label>
              <input
                type="number"
                min={1}
                max={500}
                value={peopleCount}
                onChange={(e) => setPeopleCount(e.target.value)}
                className="w-full rounded border border-slate-300 px-3 py-2 font-mono"
                required
              />
            </div>
          </div>

          <div className="text-xs">
            <label className="block font-semibold text-slate-700 mb-1">
              Emergency Description (English or தமிழ்)
            </label>
            <textarea
              rows={3}
              placeholder="Describe situation, floor level, medical urgency, or road blockage..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded border border-slate-300 px-3 py-2"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Name (Optional, Kept Private)</label>
              <input
                type="text"
                placeholder="Optional"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Contact (Optional, Masked)</label>
              <input
                type="text"
                placeholder="Optional phone"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                className="w-full rounded border border-slate-300 px-3 py-2"
              />
            </div>
          </div>

          <div className="text-xs">
            <label className="block font-semibold text-slate-700 mb-1">Upload Photograph (Optional)</label>
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.webp"
              onChange={(e) => setPhoto(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:bg-slate-100 file:text-slate-900 file:font-semibold"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {submitting ? 'Parsing & Submitting SOS...' : 'Submit Emergency SOS Report'}
          </button>

          {confirmation && (
            <div className="rounded-md bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900">
              <p className="font-bold">SOS Report Logged · Tracking ID: {confirmation.tracking_code}</p>
              <p className="mt-0.5">
                Parsed Urgency: {confirmation.parsed_urgency} · Status: {confirmation.verification_status}
              </p>
            </div>
          )}
        </form>

        {/* Tracking Lookup + Privacy Notice */}
        <div className="lg:col-span-6 space-y-5">
          <div className="rounded-lg bg-white border border-slate-200 p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-900">Track Submitted Incident Status</h2>
            <form onSubmit={handleLookup} className="flex gap-2">
              <input
                type="text"
                placeholder="Enter Tracking ID (e.g., SOS-CHN-4018)"
                value={lookupCode}
                onChange={(e) => setLookupCode(e.target.value)}
                className="flex-1 rounded border border-slate-300 px-3 py-2 text-xs font-mono"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" /> Track
              </button>
            </form>
            {lookupResult && (
              <div className="rounded bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
                <p className="font-mono font-bold text-slate-900">{lookupResult.tracking_code}</p>
                <p className="text-slate-700">
                  {lookupResult.parsed_incident_type} · {lookupResult.parsed_location}
                </p>
                <p className="font-mono text-amber-700">
                  Urgency: {lookupResult.parsed_urgency} · Verification: {lookupResult.verification_status}
                </p>
              </div>
            )}
          </div>

          <div className="rounded-lg bg-[#0F172A] text-white border border-slate-800 p-5 text-xs space-y-2">
            <div className="flex items-center gap-2 font-bold text-amber-300">
              <Shield className="w-4 h-4" /> Privacy &amp; Human Verification Safeguards
            </div>
            <p className="text-slate-300 leading-relaxed">
              Citizen Communication Agent automatically parses English and Tamil reports into structured incident
              metadata, clusters likely duplicate calls, masks all personal names and phone numbers from operational
              dashboards, and holds reports for operator verification before dispatch.
            </p>
          </div>
        </div>
      </div>

      {/* Operator SOS Verification Queue */}
      <div className="rounded-lg bg-white border border-slate-200 p-5">
        <h2 className="text-base font-bold text-slate-900 mb-3">
          Structured SOS Triage Queue ({state.citizen_sos.length} reports · PII Redacted)
        </h2>
        {state.citizen_sos.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">No citizen SOS reports submitted yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Tracking ID</th>
                  <th className="py-2 pr-3">Structured Parse</th>
                  <th className="py-2 pr-3">Original Message</th>
                  <th className="py-2 pr-3">Urgency</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Verify</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.citizen_sos.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {s.tracking_code}
                      <div className="text-[11px] text-slate-500">
                        {s.language} · {s.data_mode}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-slate-900">{s.parsed_incident_type}</p>
                      <p className="text-slate-600">
                        {s.parsed_location} ({s.people_count} ppl) · Aid: {s.parsed_assistance}
                      </p>
                    </td>
                    <td className="py-2.5 pr-3 max-w-sm text-slate-700">{s.raw_text}</td>
                    <td className="py-2.5 pr-3 font-semibold text-red-600">{s.parsed_urgency}</td>
                    <td className="py-2.5 pr-3 font-mono">{s.verification_status}</td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleVerifySos(s, 'Verified')}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white mr-1 cursor-pointer"
                      >
                        <Check className="w-3 h-3" /> Verify
                      </button>
                      <button
                        type="button"
                        onClick={() => handleVerifySos(s, 'Dismissed')}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-200 hover:bg-slate-300 text-slate-800 cursor-pointer"
                      >
                        <X className="w-3 h-3" /> Dismiss
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
