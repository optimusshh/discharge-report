import firebaseConfig from '../../firebase-applet-config.json';

export interface Env {
  GEMINI_API_KEY?: string;
  FIREBASE_PROJECT_ID?: string;
  ADMIN_USERNAME?: string;
  ADMIN_PASSWORD?: string;
  SESSION_SECRET?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
  params: { path?: string | string[] };
}

interface AuthContext {
  authProvider: 'firebase' | 'admin';
  username: string;
  uid?: string;
  email?: string;
}

interface SummaryResult {
  corrected_transcript: string;
  english_discharge_summary: string;
  hindi_patient_guide: string;
}

interface JwkKey extends JsonWebKey {
  kid?: string;
  alg?: string;
}

interface JwksCache {
  keys: JwkKey[];
  expiresAt: number;
}

const GOOGLE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const GEMINI_INTERACTIONS_URL =
  'https://generativelanguage.googleapis.com/v1beta/interactions';
const DEFAULT_JWKS_TTL_MS = 60 * 60 * 1000;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // Safe ceiling for Cloudflare Workers memory
const MAX_TEXT_LENGTH = 30000;

const ALLOWED_SPECIALTIES = new Set([
  'General Medicine',
  'Surgery',
  'Orthopedics',
  'OBGYN',
  'Pediatrics',
  'ICU/Emergency',
]);

const EXACT_SYSTEM_INSTRUCTION =
  "You are an expert Indian hospital clinical documentation assistant and senior medical scribe. Listen carefully to the doctor's audio (which may contain Indian English, Hindi/Hinglish code-switching, medical shorthand, and Indian pharma brands). Accurately decode all medical terms, surgical procedures, lab values, and drug names. Normalize Indian brand names by adding the generic salt in parentheses (e.g., 'Inj. Piptaz 4.5g' -> 'Inj. Piperacillin + Tazobactam (Piptaz) 4.5 g'). Expand clinical abbreviations (k/c/o -> Known case of, c/o -> Complaints of, O/E -> On Examination). Never hallucinate vitals, labs, or drugs not mentioned; write 'Not specified' if missing. Output valid JSON with three keys: `corrected_transcript`, `english_discharge_summary` (well-structured Markdown), and `hindi_patient_guide` (well-structured Markdown in simple Devanagari Hindi).";

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    corrected_transcript: {
      type: 'string',
      description:
        'Clean, accurate clinical transcript with Indian brand names normalized as Generic Salt (Brand Name) and abbreviations expanded. Preserve all spoken facts without hallucinating.',
    },
    english_discharge_summary: {
      type: 'string',
      description:
        'Formal Hospital Discharge Summary body in well-structured Markdown with sections: Final Diagnosis, Chief Complaints, History of Present Illness & Examination, Hospital Course & Procedures, Condition at Discharge, Discharge Medications (Markdown table: Drug & Generic Salt | Dose | Route | Frequency | Duration), and Follow-up & Red Flags. Do NOT repeat the hospital letterhead or patient proforma grid since those are rendered above the summary.',
    },
    hindi_patient_guide: {
      type: 'string',
      description:
        'Simple, empathetic patient-friendly guide in Devanagari Hindi Markdown explaining: दवाइयों की जानकारी (morning/afternoon/night, before/after food in a clean table or bullets), आहार और आराम की सावधानियां (diet & rest precautions), फॉलो-अप की तारीख (follow-up), and खतरे के संकेत / तुरंत अस्पताल कब आएं (emergency warning signs).',
    },
  },
  required: [
    'corrected_transcript',
    'english_discharge_summary',
    'hindi_patient_guide',
  ],
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();
let jwksCache: JwksCache | null = null;

function securityHeaders(extra?: Record<string, string>): Headers {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  });
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      headers.set(k, v);
    }
  }
  return headers;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: securityHeaders(),
  });
}

function base64UrlToUint8Array(segment: string): Uint8Array {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> | null {
  try {
    const text = decoder.decode(base64UrlToUint8Array(segment));
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

async function fetchGoogleJwks(forceRefresh = false): Promise<JwkKey[]> {
  const now = Date.now();
  if (!forceRefresh && jwksCache && jwksCache.expiresAt > now) {
    return jwksCache.keys;
  }
  const response = await fetch(GOOGLE_JWKS_URL, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch Google JWKS (${response.status})`);
  }
  const data = (await response.json()) as { keys?: JwkKey[] };
  const keys = Array.isArray(data.keys) ? data.keys : [];
  const cc = response.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch
    ? Math.max(60, Number(maxAgeMatch[1])) * 1000
    : DEFAULT_JWKS_TTL_MS;
  jwksCache = { keys, expiresAt: now + ttlMs };
  return keys;
}

async function verifyFirebaseIdToken(
  token: string,
  projectId: string
): Promise<AuthContext | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  const header = decodeBase64UrlJson(headerB64);
  if (
    !header ||
    header.alg !== 'RS256' ||
    typeof header.kid !== 'string' ||
    !header.kid.trim()
  ) {
    return null;
  }

  let keys = await fetchGoogleJwks(false);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    keys = await fetchGoogleJwks(true);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) return null;

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );

  const signature = base64UrlToUint8Array(sigB64);
  const signingInput = encoder.encode(`${headerB64}.${payloadB64}`);
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signature as BufferSource,
    signingInput
  );
  if (!valid) return null;

  const payload = decodeBase64UrlJson(payloadB64);
  if (!payload) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIss = `https://securetoken.google.com/${projectId}`;

  if (
    payload.aud !== projectId ||
    payload.iss !== expectedIss ||
    typeof payload.sub !== 'string' ||
    payload.sub.length === 0 ||
    payload.sub.length > 128 ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 300 ||
    typeof payload.auth_time !== 'number' ||
    payload.auth_time > nowSec + 300 ||
    payload.email_verified !== true
  ) {
    return null;
  }

  const email = typeof payload.email === 'string' ? payload.email : '';
  const displayName =
    typeof payload.name === 'string' && payload.name.trim()
      ? payload.name.trim()
      : email || payload.sub;

  return {
    authProvider: 'firebase',
    uid: payload.sub,
    email,
    username: displayName,
  };
}

async function getHmacKey(env: Env): Promise<CryptoKey | null> {
  const secret = env.SESSION_SECRET?.trim() || env.ADMIN_PASSWORD?.trim();
  if (!secret || secret.length < 6) return null;
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode(secret));
  return crypto.subtle.importKey(
    'raw',
    hash,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

async function safeEqual(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(a)),
    crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ]);
  const ba = new Uint8Array(ha);
  const bb = new Uint8Array(hb);
  if (ba.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ba.length; i++) {
    diff |= ba[i] ^ bb[i];
  }
  return diff === 0;
}

async function createAdminToken(
  username: string,
  env: Env
): Promise<string | null> {
  const key = await getHmacKey(env);
  if (!key) return null;
  const nonce = uint8ArrayToBase64Url(crypto.getRandomValues(new Uint8Array(8)));
  const payload = uint8ArrayToBase64Url(
    encoder.encode(
      JSON.stringify({ sub: username, exp: Date.now() + SESSION_TTL_MS, nonce })
    )
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, encoder.encode(payload))
  );
  return `${payload}.${uint8ArrayToBase64Url(sig)}`;
}

async function verifyAdminToken(
  token: string,
  env: Env
): Promise<AuthContext | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;
  const key = await getHmacKey(env);
  if (!key) return null;

  const valid = await crypto.subtle.verify(
    'HMAC',
    key,
    base64UrlToUint8Array(sigB64) as BufferSource,
    encoder.encode(payloadB64)
  );
  if (!valid) return null;

  const parsed = decodeBase64UrlJson(payloadB64);
  if (
    !parsed ||
    typeof parsed.sub !== 'string' ||
    typeof parsed.exp !== 'number' ||
    Date.now() > parsed.exp
  ) {
    return null;
  }
  return { authProvider: 'admin', username: parsed.sub };
}

function extractBearer(request: Request): string | null {
  const authHeader = request.headers.get('authorization');
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

async function authenticateRequest(
  request: Request,
  env: Env
): Promise<AuthContext | null> {
  const token = extractBearer(request);
  if (!token) return null;

  if (token.split('.').length === 2) {
    return verifyAdminToken(token, env);
  }

  const projectId =
    env.FIREBASE_PROJECT_ID?.trim() || firebaseConfig.projectId || '';
  if (!projectId) return null;

  try {
    return await verifyFirebaseIdToken(token, projectId);
  } catch (err) {
    console.warn('Cloudflare Firebase token verification failed:', err);
    return null;
  }
}

function normalizeAudioMimeType(
  rawMime: string,
  filename: string
): string | null {
  const base = (rawMime || '').split(';')[0].trim().toLowerCase();
  const mimeMap: Record<string, string> = {
    'audio/mpeg': 'audio/mp3',
    'audio/mp3': 'audio/mp3',
    'audio/wav': 'audio/wav',
    'audio/x-wav': 'audio/wav',
    'audio/wave': 'audio/wav',
    'audio/mp4': 'audio/mp4',
    'audio/x-m4a': 'audio/mp4',
    'audio/m4a': 'audio/mp4',
    'audio/aac': 'audio/aac',
    'audio/x-aac': 'audio/aac',
    'audio/webm': 'audio/webm',
    'audio/ogg': 'audio/ogg',
    'audio/opus': 'audio/ogg',
    'audio/flac': 'audio/flac',
    'audio/x-flac': 'audio/flac',
  };
  if (mimeMap[base]) return mimeMap[base];

  const lowerName = (filename || '').toLowerCase();
  const extIndex = lowerName.lastIndexOf('.');
  const ext = extIndex >= 0 ? lowerName.slice(extIndex) : '';
  const extMap: Record<string, string> = {
    '.mp3': 'audio/mp3',
    '.wav': 'audio/wav',
    '.m4a': 'audio/mp4',
    '.mp4': 'audio/mp4',
    '.aac': 'audio/aac',
    '.webm': 'audio/webm',
    '.ogg': 'audio/ogg',
    '.flac': 'audio/flac',
  };
  return extMap[ext] ?? null;
}

function cleanStr(val: unknown, maxLen = 200): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

function parseMaybeJsonObject(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object'
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
}

function extractGeminiOutputText(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const obj = data as {
    output_text?: unknown;
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; text?: string }>;
    }>;
  };
  if (typeof obj.output_text === 'string' && obj.output_text.trim()) {
    return obj.output_text;
  }
  if (Array.isArray(obj.steps)) {
    for (let i = obj.steps.length - 1; i >= 0; i--) {
      const step = obj.steps[i];
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        const text = step.content
          .filter((c) => c?.type === 'text' && typeof c.text === 'string')
          .map((c) => c.text)
          .join('')
          .trim();
        if (text) return text;
      }
    }
  }
  return '';
}

function parseSummaryJson(rawText: string): SummaryResult {
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      parsed = JSON.parse(cleaned.slice(start, end + 1));
    } else {
      throw new Error('INVALID_MODEL_JSON');
    }
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    typeof (parsed as Record<string, unknown>).corrected_transcript !== 'string' ||
    typeof (parsed as Record<string, unknown>).english_discharge_summary !== 'string' ||
    typeof (parsed as Record<string, unknown>).hindi_patient_guide !== 'string'
  ) {
    throw new Error('INVALID_MODEL_SHAPE');
  }

  const obj = parsed as Record<string, string>;
  return {
    corrected_transcript: obj.corrected_transcript.trim(),
    english_discharge_summary: obj.english_discharge_summary.trim(),
    hindi_patient_guide: obj.hindi_patient_guide.trim(),
  };
}

async function handleGenerateSummary(
  request: Request,
  env: Env
): Promise<Response> {
  const session = await authenticateRequest(request, env);
  if (!session) {
    return jsonResponse({ error: 'Please sign in to continue.' }, 401);
  }

  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return jsonResponse(
      {
        error:
          'API key is not configured yet. Set GEMINI_API_KEY in your Cloudflare Pages environment variables.',
      },
      503
    );
  }

  let rawSpecialty: unknown = 'General Medicine';
  let rawNotes: unknown = '';
  let rawMode: unknown = 'initial';
  let hospitalObj: Record<string, unknown> = {};
  let patientObj: Record<string, unknown> = {};
  let audioFile: File | null = null;

  const contentType = request.headers.get('content-type') || '';
  try {
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      rawSpecialty = formData.get('specialty');
      rawNotes = formData.get('notes');
      rawMode = formData.get('mode');
      hospitalObj = parseMaybeJsonObject(formData.get('hospitalDetails'));
      patientObj = parseMaybeJsonObject(formData.get('patientDetails'));
      const maybeAudio = formData.get('audio');
      if (maybeAudio instanceof File && maybeAudio.size > 0) {
        if (maybeAudio.size > MAX_AUDIO_BYTES) {
          return jsonResponse(
            {
              error:
                'Audio file is too large for free serverless hosting. Please upload a clip under 10 MB.',
            },
            413
          );
        }
        audioFile = maybeAudio;
      }
    } else {
      const body = (await request.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      rawSpecialty = body.specialty;
      rawNotes = body.notes;
      rawMode = body.mode;
      hospitalObj = parseMaybeJsonObject(body.hospitalDetails);
      patientObj = parseMaybeJsonObject(body.patientDetails);
    }
  } catch {
    return jsonResponse({ error: 'Invalid upload request.' }, 400);
  }

  const specialtyStr =
    typeof rawSpecialty === 'string' ? rawSpecialty.trim() : 'General Medicine';
  const specialty = ALLOWED_SPECIALTIES.has(specialtyStr)
    ? specialtyStr
    : 'General Medicine';
  const notes = typeof rawNotes === 'string' ? rawNotes.trim() : '';
  const mode = typeof rawMode === 'string' ? rawMode.trim() : 'initial';

  if (notes.length > MAX_TEXT_LENGTH) {
    return jsonResponse(
      {
        error:
          'Clinical notes exceed the maximum allowed length (30,000 characters).',
      },
      400
    );
  }
  if (!audioFile && !notes) {
    return jsonResponse(
      {
        error:
          'Please record audio, upload an audio file, or enter clinical notes first.',
      },
      400
    );
  }

  const contextLines: string[] = [];
  const hospitalName = cleanStr(hospitalObj.name, 160);
  const consultantName = cleanStr(hospitalObj.consultantName, 120);
  const patientName = cleanStr(patientObj.name, 120);
  const ageGender = cleanStr(patientObj.ageGender, 40);
  const dischargeType = cleanStr(patientObj.dischargeType, 60);
  const followUpDate = cleanStr(patientObj.followUpDate, 30);

  if (hospitalName) contextLines.push(`Hospital: ${hospitalName}`);
  if (consultantName) contextLines.push(`Consultant: ${consultantName}`);
  if (patientName) contextLines.push(`Patient Name: ${patientName}`);
  if (ageGender) contextLines.push(`Age / Gender: ${ageGender}`);
  if (dischargeType) contextLines.push(`Discharge Type: ${dischargeType}`);
  if (followUpDate) contextLines.push(`Follow-up Date: ${followUpDate}`);

  const formattingPrompt = [
    `Specialty Department: ${specialty}`,
    contextLines.length > 0
      ? `Provided Proforma Context (already printed in the PDF header — do NOT repeat as a Patient Details section or contradict it):\n${contextLines.join(' | ')}`
      : 'No pre-filled proforma header provided; include any spoken demographics cleanly where relevant.',
    '',
    mode === 'regenerate'
      ? 'The doctor has reviewed and edited the verified clinical transcript below. Keep corrected_transcript closely aligned with this verified transcript and regenerate both the English Discharge Summary and the Patient Guide (Hindi) accurately from it.'
      : 'Process the provided clinical input (audio and/or written notes) into the required structured JSON.',
    '',
    'Required Markdown structure for `english_discharge_summary`:',
    'The official Hospital Letterhead, 3-column Patient Proforma Grid, and Signature Block are already rendered automatically around this body. Start directly with these level-2 headings (##) in order:',
    '1. ## Final Diagnosis',
    '2. ## Chief Complaints',
    '3. ## History of Present Illness & Examination (include Past/Personal/Medical/Family history and O/E findings only if mentioned; write "Not specified" if absent)',
    '4. ## Hospital Course & Procedures (include investigations, procedures, and expanded abbreviations only if mentioned)',
    '5. ## Condition at Discharge',
    '6. ## Discharge Medications (MUST be a Markdown table with columns: | Drug & Generic Salt | Dose | Route | Frequency | Duration | — normalize Indian pharma brands with generic salt in parentheses; write "Not specified" if none mentioned)',
    '7. ## Follow-up & Red Flags (include provided follow-up date if any, OPD days if mentioned, and warning signs)',
    '',
    'Required Markdown structure for `hindi_patient_guide`:',
    'Write in simple, warm, empathetic Devanagari Hindi so the patient and family can easily follow discharge instructions:',
    '1. ## बीमारी की संक्षिप्त जानकारी (Simple explanation of the diagnosis)',
    '2. ## दवाइयों की समय-सारिणी (Markdown table or clear list explaining morning/afternoon/night — सुबह/दोपहर/रात — and before/after food — खाने से पहले/खाने के बाद)',
    '3. ## आहार, आराम और देखभाल (Diet, rest, wound/home care precautions)',
    '4. ## दोबारा दिखाने का समय (Follow-up instructions)',
    '5. ## खतरे के संकेत (तुरंत अस्पताल कब आएं) (Clear emergency warning signs)',
    '',
    notes
      ? mode === 'regenerate'
        ? `Verified Clinical Transcript:\n${notes}`
        : `Additional Written / Typed Clinical Notes:\n${notes}`
      : 'No additional written notes provided. Extract everything from the audio recording.',
  ].join('\n');

  const inputBlocks: Array<
    | { type: 'audio'; mime_type: string; data: string }
    | { type: 'text'; text: string }
  > = [];

  if (audioFile) {
    const mimeType = normalizeAudioMimeType(audioFile.type, audioFile.name);
    if (!mimeType) {
      return jsonResponse(
        {
          error:
            'Unsupported audio format. Please record in the browser or upload .mp3, .wav, .m4a, .webm, or .ogg audio.',
        },
        400
      );
    }
    const audioBuf = await audioFile.arrayBuffer();
    inputBlocks.push({
      type: 'audio',
      mime_type: mimeType,
      data: arrayBufferToBase64(audioBuf),
    });
  }

  inputBlocks.push({ type: 'text', text: formattingPrompt });

  try {
    const geminiResponse = await fetch(GEMINI_INTERACTIONS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        model: 'gemini-3.5-flash-lite',
        system_instruction: EXACT_SYSTEM_INSTRUCTION,
        input: inputBlocks,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: OUTPUT_SCHEMA,
        },
      }),
    });

    if (!geminiResponse.ok) {
      const errText = await geminiResponse.text().catch(() => '');
      const status = geminiResponse.status;
      if (status === 400 && /api[_ ]?key/i.test(errText)) {
        return jsonResponse(
          { error: 'Invalid API key. Please verify your GEMINI_API_KEY value.' },
          400
        );
      }
      if (status === 403) {
        return jsonResponse(
          {
            error:
              'Permission denied for the AI service. Please verify your GEMINI_API_KEY.',
          },
          403
        );
      }
      if (status === 429) {
        return jsonResponse(
          { error: 'Rate limit reached. Please wait a moment and try again.' },
          429
        );
      }
      if (status === 503) {
        return jsonResponse(
          {
            error:
              'The AI model is temporarily busy. Please wait a few seconds and try again.',
          },
          503
        );
      }
      if (status === 404) {
        return jsonResponse(
          {
            error:
              'The configured AI model is unavailable right now. Please try again later.',
          },
          502
        );
      }
      console.error('Gemini REST error:', status, errText.slice(0, 300));
      return jsonResponse(
        {
          error:
            'Failed to generate discharge summary. Please verify your audio/notes and retry.',
        },
        502
      );
    }

    const data = await geminiResponse.json();
    const outputText = extractGeminiOutputText(data);
    if (!outputText) {
      return jsonResponse(
        {
          error:
            'The clinical summary could not be generated from this input. Please try again.',
        },
        502
      );
    }

    const result = parseSummaryJson(outputText);
    return jsonResponse(result, 200);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'INVALID_MODEL_JSON' || msg === 'INVALID_MODEL_SHAPE') {
      return jsonResponse(
        {
          error:
            'Received an unexpected response format. Please click Generate again.',
        },
        502
      );
    }
    console.error('Cloudflare generation error:', msg.slice(0, 300));
    return jsonResponse(
      {
        error:
          'Failed to generate discharge summary. Please verify your audio/notes and retry.',
      },
      502
    );
  }
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const { request, env, params } = context;
  const method = request.method.toUpperCase();
  const segments = Array.isArray(params.path)
    ? params.path
    : typeof params.path === 'string' && params.path.length > 0
      ? [params.path]
      : [];
  const subPath = '/' + segments.join('/');

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: securityHeaders() });
  }

  if (subPath === '/health' && method === 'GET') {
    return jsonResponse({ status: 'ok', runtime: 'cloudflare-pages' });
  }

  if (subPath === '/auth/status' && method === 'GET') {
    const username = env.ADMIN_USERNAME?.trim() || 'admin';
    const hasEnvPassword = Boolean(env.ADMIN_PASSWORD?.trim());
    const session = await authenticateRequest(request, env);
    return jsonResponse({
      username,
      configured: hasEnvPassword,
      needsSetup: false,
      authenticated: Boolean(session),
      authSource: hasEnvPassword ? 'env' : 'none',
    });
  }

  if (subPath === '/auth/setup' && method === 'POST') {
    return jsonResponse(
      {
        error:
          'Please sign in with Google, or configure ADMIN_PASSWORD in Cloudflare Pages environment variables.',
      },
      409
    );
  }

  if (subPath === '/auth/login' && method === 'POST') {
    const expectedUser = env.ADMIN_USERNAME?.trim() || 'admin';
    const expectedPass = env.ADMIN_PASSWORD;
    if (!expectedPass) {
      return jsonResponse(
        {
          error:
            'Shared admin password is not configured on this host. Please sign in with Google.',
        },
        409
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      username?: unknown;
      password?: unknown;
    };
    if (typeof body.username !== 'string' || typeof body.password !== 'string') {
      return jsonResponse(
        { error: 'Please enter both username and password.' },
        400
      );
    }

    const [userOk, passOk] = await Promise.all([
      safeEqual(body.username.trim().toLowerCase(), expectedUser.toLowerCase()),
      safeEqual(body.password, expectedPass),
    ]);
    if (!userOk || !passOk) {
      return jsonResponse({ error: 'Invalid username or password.' }, 401);
    }

    const token = await createAdminToken(expectedUser, env);
    if (!token) {
      return jsonResponse({ error: 'Unable to create session token.' }, 500);
    }
    return jsonResponse({ token, username: expectedUser }, 200);
  }

  if (subPath === '/history' && method === 'GET') {
    const session = await authenticateRequest(request, env);
    if (!session) {
      return jsonResponse({ error: 'Please sign in to continue.' }, 401);
    }
    return jsonResponse(
      { error: 'Cloud history is accessed directly from your Google account.' },
      403
    );
  }

  if (subPath.startsWith('/history/') && method === 'DELETE') {
    const session = await authenticateRequest(request, env);
    if (!session) {
      return jsonResponse({ error: 'Please sign in to continue.' }, 401);
    }
    return jsonResponse(
      { error: 'Cloud history is managed directly from your Google account.' },
      403
    );
  }

  if (subPath === '/generate-summary' && method === 'POST') {
    return handleGenerateSummary(request, env);
  }

  return jsonResponse({ error: 'API route not found.' }, 404);
}
