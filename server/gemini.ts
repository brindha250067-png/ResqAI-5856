import { GoogleGenAI, Type } from '@google/genai';

let cachedClient: GoogleGenAI | null = null;

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key.trim().length > 0 && key !== 'MY_GEMINI_API_KEY');
}

export function getGeminiClient(): GoogleGenAI | null {
  if (!isGeminiConfigured()) return null;
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

export interface GeminiVisionBox {
  object_class: string;
  confidence: number;
  bbox_x: number;
  bbox_y: number;
  bbox_w: number;
  bbox_h: number;
  damage_level: 'None' | 'Low' | 'Moderate' | 'Severe' | 'Unknown';
  evidence_notes: string;
}

export async function runGeminiVisionAnalysis(
  base64Data: string,
  mimeType: string,
  contextNote: string
): Promise<GeminiVisionBox[] | null> {
  const ai = getGeminiClient();
  if (!ai) return null;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
          {
            text:
              `Analyze this disaster/emergency scene image (${contextNote}). ` +
              `Detect visible objects (person, vehicle, building, bridge, rescue_boat, floodwater, debris). ` +
              `Return normalized bounding boxes (0-100 percentage coordinates: bbox_x, bbox_y, bbox_w, bbox_h), ` +
              `confidence (0.0-1.0), damage_level (None, Low, Moderate, Severe, Unknown), and concise visual evidence_notes. ` +
              `Do not claim a detected person's medical condition or survival from imagery alone; flag uncertain cases as Unknown.`,
          },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              object_class: { type: Type.STRING },
              confidence: { type: Type.NUMBER },
              bbox_x: { type: Type.NUMBER },
              bbox_y: { type: Type.NUMBER },
              bbox_w: { type: Type.NUMBER },
              bbox_h: { type: Type.NUMBER },
              damage_level: { type: Type.STRING },
              evidence_notes: { type: Type.STRING },
            },
            required: [
              'object_class',
              'confidence',
              'bbox_x',
              'bbox_y',
              'bbox_w',
              'bbox_h',
              'damage_level',
              'evidence_notes',
            ],
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '[]').trim());
    if (!Array.isArray(parsed)) return null;
    return parsed.slice(0, 20).map((item) => ({
      object_class: String(item.object_class || 'object'),
      confidence: Math.min(0.99, Math.max(0.1, Number(item.confidence) || 0.65)),
      bbox_x: Math.min(95, Math.max(0, Number(item.bbox_x) || 10)),
      bbox_y: Math.min(95, Math.max(0, Number(item.bbox_y) || 10)),
      bbox_w: Math.min(95, Math.max(4, Number(item.bbox_w) || 15)),
      bbox_h: Math.min(95, Math.max(4, Number(item.bbox_h) || 15)),
      damage_level: ['None', 'Low', 'Moderate', 'Severe', 'Unknown'].includes(item.damage_level)
        ? item.damage_level
        : 'Unknown',
      evidence_notes: String(item.evidence_notes || 'Visual signature inspected by Gemini Vision.'),
    }));
  } catch (err) {
    console.error('[GeminiVision] Fallback triggered due to API error:', err instanceof Error ? err.message : err);
    return null;
  }
}

export async function runGeminiCitizenParse(
  rawText: string,
  language: string
): Promise<{
  incident_type: string;
  location: string;
  urgency: 'Critical' | 'High' | 'Medium' | 'Low';
  assistance: string;
} | null> {
  const ai = getGeminiClient();
  if (!ai) return null;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents:
        `Extract structured disaster SOS dispatch fields from this ${language} citizen report:\n"${rawText}"\n` +
        `Identify incident_type, location, urgency (Critical, High, Medium, Low), and requested assistance.`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            incident_type: { type: Type.STRING },
            location: { type: Type.STRING },
            urgency: { type: Type.STRING },
            assistance: { type: Type.STRING },
          },
          required: ['incident_type', 'location', 'urgency', 'assistance'],
        },
      },
    });
    const parsed = JSON.parse((response.text ?? '{}').trim());
    const urgency = ['Critical', 'High', 'Medium', 'Low'].includes(parsed.urgency)
      ? (parsed.urgency as 'Critical' | 'High' | 'Medium' | 'Low')
      : 'High';
    return {
      incident_type: String(parsed.incident_type || 'Flood Emergency'),
      location: String(parsed.location || 'Unspecified Sector'),
      urgency,
      assistance: String(parsed.assistance || 'Rescue & Medical Assessment'),
    };
  } catch {
    return null;
  }
}

export async function runGeminiCouncilSynthesis(promptSummary: string): Promise<{
  situation_overview: string;
  why_resqai_recommends: string[];
} | null> {
  const ai = getGeminiClient();
  if (!ai) return null;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents:
        `You are the RESQAI Supervisor Agent synthesizing verified outputs from 8 specialist disaster agents and the ISRO NavIC Geospatial Agent.\n` +
        `Based strictly on the structured facts below (never invent unseen facts, never claim imagery confirms survivor medical status, never mark unverified roads safe), ` +
        `produce a concise operational situation_overview (2-3 sentences) and 4 concise bullet reasons for "why_resqai_recommends".\n\n` +
        promptSummary,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            situation_overview: { type: Type.STRING },
            why_resqai_recommends: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['situation_overview', 'why_resqai_recommends'],
        },
      },
    });
    const parsed = JSON.parse((response.text ?? '{}').trim());
    if (!parsed.situation_overview || !Array.isArray(parsed.why_resqai_recommends)) return null;
    return {
      situation_overview: String(parsed.situation_overview),
      why_resqai_recommends: parsed.why_resqai_recommends.map((s: unknown) => String(s)).slice(0, 6),
    };
  } catch {
    return null;
  }
}
