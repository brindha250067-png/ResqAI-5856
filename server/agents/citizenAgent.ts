import { db } from '../db.ts';
import { runGeminiCitizenParse } from '../gemini.ts';
import type { CitizenSOS, PriorityLevel } from '../../src/types.ts';

const TAMIL_AND_ENGLISH_LOCATIONS: Array<{ keywords: string[]; label: string; lat: number; lon: number }> = [
  { keywords: ['velachery', 'வேளச்சேரி'], label: 'Velachery 100ft Bypass / Lake Belt', lat: 12.9815, lon: 80.2185 },
  { keywords: ['adyar', 'அடையாறு', 'kotturpuram', 'கோட்டூர்புரம்'], label: 'Adyar Riverbank / Kotturpuram', lat: 13.0145, lon: 80.2412 },
  { keywords: ['mudichur', 'முடிச்சூர்', 'tambaram', 'தாம்பரம்'], label: 'Mudichur / West Tambaram', lat: 12.9185, lon: 80.0885 },
  { keywords: ['t. nagar', 't nagar', 'தியாகராய நகர்', 'saidapet', 'சைதாப்பேட்டை'], label: 'T. Nagar / Saidapet', lat: 13.0315, lon: 80.2285 },
  { keywords: ['guindy', 'கிண்டி'], label: 'Guindy Industrial Sector', lat: 13.0108, lon: 80.2205 },
  { keywords: ['ennore', 'எண்ணூர்', 'north chennai'], label: 'North Chennai / Ennore', lat: 13.2145, lon: 80.3201 },
];

export async function parseCitizenReport(
  rawText: string,
  language: 'English' | 'Tamil',
  providedCategory?: string,
  providedLocation?: string
): Promise<{
  parsed_incident_type: string;
  parsed_location: string;
  parsed_urgency: PriorityLevel;
  parsed_assistance: string;
  estLat: number | null;
  estLon: number | null;
}> {
  const lower = rawText.toLowerCase();

  // Attempt Gemini structured extraction first if configured
  const geminiResult = await runGeminiCitizenParse(rawText, language);

  let parsedLocation = providedLocation?.trim() || geminiResult?.location || 'Chennai Sector (Unpinned)';
  let estLat: number | null = null;
  let estLon: number | null = null;

  for (const loc of TAMIL_AND_ENGLISH_LOCATIONS) {
    if (loc.keywords.some((kw) => lower.includes(kw) || (providedLocation && providedLocation.toLowerCase().includes(kw)))) {
      if (!providedLocation?.trim()) parsedLocation = loc.label;
      estLat = loc.lat;
      estLon = loc.lon;
      break;
    }
  }

  // Deterministic Tamil + English keyword rules as fallback / validation
  let incidentType = geminiResult?.incident_type || providedCategory || 'Flood Distress';
  if (lower.includes('மாட்டிக்') || lower.includes('trapped') || lower.includes('rooftop') || lower.includes('மொட்டை மாடி')) {
    incidentType = 'Stranded / Trapped Persons';
  } else if (lower.includes('பாலம்') || lower.includes('bridge') || lower.includes('road') || lower.includes('சாலை')) {
    incidentType = 'Road / Bridge Blockage';
  } else if (lower.includes('மருத்துவ') || lower.includes('medical') || lower.includes('insulin') || lower.includes('injured')) {
    incidentType = 'Medical Emergency';
  }

  let urgency: PriorityLevel = geminiResult?.urgency || 'High';
  if (
    lower.includes('urgent') ||
    lower.includes('critical') ||
    lower.includes('அவசரம்') ||
    lower.includes('உடனடி') ||
    lower.includes('rising') ||
    lower.includes('children') ||
    lower.includes('குழந்தைகள்') ||
    lower.includes('elderly') ||
    lower.includes('முதியோர்')
  ) {
    urgency = 'Critical';
  }

  let assistance = geminiResult?.assistance || 'Rescue boat evacuation & emergency supplies';
  if (lower.includes('படகு') || lower.includes('boat')) {
    assistance = 'Motorized Rescue Boat Evacuation';
  } else if (lower.includes('மருந்து') || lower.includes('ambulance') || lower.includes('ஆம்புலன்ஸ்')) {
    assistance = 'Ambulance & Medical Trauma Kit';
  } else if (lower.includes('உணவு') || lower.includes('தண்ணீர்') || lower.includes('water') || lower.includes('food')) {
    assistance = 'Drinking Water & Emergency Food Packs';
  }

  return {
    parsed_incident_type: incidentType,
    parsed_location: parsedLocation,
    parsed_urgency: urgency,
    parsed_assistance: assistance,
    estLat,
    estLon,
  };
}

export function findDuplicateSos(rawText: string, parsedLocation: string): string | null {
  const existing = db
    .prepare("SELECT id, raw_text, parsed_location FROM citizen_sos WHERE verification_status != 'Dismissed'")
    .all() as Array<{ id: string; raw_text: string; parsed_location: string }>;

  const tokens = new Set(
    rawText
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 3)
  );

  for (const row of existing) {
    if (row.parsed_location.toLowerCase() === parsedLocation.toLowerCase() && tokens.size > 0) {
      const otherTokens = row.raw_text
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length > 3);
      const overlap = otherTokens.filter((t) => tokens.has(t)).length;
      if (overlap >= 3) {
        return row.id;
      }
    }
  }
  return null;
}

export function maskName(name?: string): string {
  if (!name || !name.trim()) return 'Anonymous Citizen';
  const trimmed = name.trim();
  if (trimmed.length <= 2) return `${trimmed[0]}***`;
  return `${trimmed.slice(0, 2)}*** (${trimmed.length} chars)`;
}

export function maskContact(contact?: string): string {
  if (!contact || !contact.trim()) return 'Withheld';
  const trimmed = contact.trim();
  if (trimmed.length <= 4) return '****';
  return `******${trimmed.slice(-4)}`;
}

export function runCitizenCommunicationAgent(): {
  status: 'Completed' | 'Warning';
  confidence: number;
  input_summary: string;
  output: Record<string, unknown>;
  conflicts: string[];
  missing_info: string[];
  execution_ms: number;
} {
  const started = Date.now();
  const reports = db.prepare('SELECT * FROM citizen_sos').all() as CitizenSOS[];

  const pending = reports.filter((r) => r.verification_status === 'Pending');
  const verified = reports.filter((r) => r.verification_status === 'Verified');
  const duplicates = reports.filter((r) => r.duplicate_of_id !== null || r.verification_status === 'Duplicate');
  const tamilCount = reports.filter((r) => r.language === 'Tamil').length;
  const englishCount = reports.filter((r) => r.language === 'English').length;

  const missing: string[] = [];
  if (pending.length > 0) {
    missing.push(`${pending.length} citizen SOS report(s) await operator human verification before confirmation.`);
  }

  return {
    status: pending.length > 0 ? 'Warning' : 'Completed',
    confidence: reports.length > 0 ? 0.87 : 0.6,
    input_summary: `${reports.length} SOS reports (${englishCount} English · ${tamilCount} Tamil)`,
    output: {
      total_reports: reports.length,
      verified_reports: verified.length,
      pending_human_verification: pending.length,
      flagged_duplicates: duplicates.length,
      languages_processed: { English: englishCount, Tamil: tamilCount },
      pii_protection: 'Reporter names and phone numbers masked in operational feeds.',
    },
    conflicts: duplicates.length > 0 ? [`${duplicates.length} potential duplicate SOS report(s) clustered for review.`] : [],
    missing_info: missing,
    execution_ms: Math.max(11, Date.now() - started),
  };
}
