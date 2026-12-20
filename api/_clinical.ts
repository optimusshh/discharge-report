import path from 'node:path';
import type { IncomingMessage } from 'node:http';
import { GoogleGenAI } from '@google/genai';

export const MAX_AUDIO_BYTES = 20 * 1024 * 1024; // 20 MB server limit (Vercel Hobby serverless body limit is ~4.5 MB)
export const MAX_TEXT_LENGTH = 30000;

export const ALLOWED_SPECIALTIES = new Set([
  'General Medicine',
  'Surgery',
  'Orthopedics',
  'OBGYN',
  'Pediatrics',
  'ICU/Emergency',
]);

export const EXACT_SYSTEM_INSTRUCTION =
  "You are an expert Indian hospital clinical documentation assistant and senior medical scribe. Listen carefully to the doctor's audio (which may contain Indian English, Hindi/Hinglish code-switching, medical shorthand, and Indian pharma brands). Accurately decode all medical terms, surgical procedures, lab values, and drug names. Normalize Indian brand names by adding the generic salt in parentheses (e.g., 'Inj. Piptaz 4.5g' -> 'Inj. Piperacillin + Tazobactam (Piptaz) 4.5 g'). Expand clinical abbreviations (k/c/o -> Known case of, c/o -> Complaints of, O/E -> On Examination). Never hallucinate vitals, labs, or drugs not mentioned; write 'Not specified' if missing. Output valid JSON with three keys: `corrected_transcript`, `english_discharge_summary` (well-structured Markdown), and `hindi_patient_guide` (well-structured Markdown in simple Devanagari Hindi).";

export const OUTPUT_SCHEMA = {
  type: 'object' as const,
  properties: {
    corrected_transcript: {
      type: 'string' as const,
      description:
        'Clean, accurate clinical transcript with Indian brand names normalized as Generic Salt (Brand Name) and abbreviations expanded. Preserve all spoken facts without hallucinating.',
    },
    english_discharge_summary: {
      type: 'string' as const,
      description:
        'Formal Hospital Discharge Summary in well-structured Markdown with exact sections: Patient Details, Final Diagnosis, Presenting Complaints, Hospital Course & Procedures, Condition at Discharge, Discharge Medications (clean Markdown table with columns: Drug & Generic Salt | Dose | Route | Frequency | Duration), and Follow-up & Red Flags. Use "Not specified" for missing fields.',
    },
    hindi_patient_guide: {
      type: 'string' as const,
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

export interface SummaryResult {
  corrected_transcript: string;
  english_discharge_summary: string;
  hindi_patient_guide: string;
}

export interface AudioInput {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function normalizeAudioMimeType(
  rawMime: string,
  filename: string
): string | null {
  const base = rawMime.split(';')[0].trim().toLowerCase();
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

  if (mimeMap[base]) {
    return mimeMap[base];
  }

  const ext = path.extname(filename || '').toLowerCase();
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

export function parseSummaryJson(rawText: string): SummaryResult {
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

export async function readJsonBody(
  req: IncomingMessage,
  maxBytes = 2 * 1024 * 1024
): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  const parsed = JSON.parse(text);
  return parsed && typeof parsed === 'object'
    ? (parsed as Record<string, unknown>)
    : {};
}

export async function generateClinicalSummary(params: {
  rawSpecialty: unknown;
  rawNotes: unknown;
  rawMode: unknown;
  audioFile?: AudioInput;
}): Promise<{ status: number; body: SummaryResult | { error: string } }> {
  try {
    const rawSpecialty =
      typeof params.rawSpecialty === 'string'
        ? params.rawSpecialty.trim()
        : 'General Medicine';
    const specialty = ALLOWED_SPECIALTIES.has(rawSpecialty)
      ? rawSpecialty
      : 'General Medicine';

    const notes =
      typeof params.rawNotes === 'string' ? params.rawNotes.trim() : '';
    const mode =
      typeof params.rawMode === 'string' ? params.rawMode.trim() : 'initial';
    const audioFile = params.audioFile;

    if (notes.length > MAX_TEXT_LENGTH) {
      return {
        status: 400,
        body: {
          error:
            'Clinical notes exceed the maximum allowed length (30,000 characters).',
        },
      };
    }

    if (!audioFile && !notes) {
      return {
        status: 400,
        body: {
          error:
            'Please record audio, upload an audio file, or enter clinical notes first.',
        },
      };
    }

    const ai = getGeminiClient();

    const formattingPrompt = [
      `Specialty Department: ${specialty}`,
      mode === 'regenerate'
        ? 'The doctor has reviewed and edited the verified clinical transcript below. Keep corrected_transcript closely aligned with this verified transcript and regenerate both the English Discharge Summary and the Patient Guide (Hindi) accurately from it.'
        : 'Process the provided clinical input (audio and/or written notes) into the required structured JSON.',
      '',
      'Required Markdown structure for `english_discharge_summary`:',
      'Use clean level-2 headings (##) in this order:',
      '1. ## Patient Details (include Name, Age / Sex, UHID / IP No., Admission Date, Discharge Date, Attending Consultant — write "Not specified" for any field not mentioned)',
      '2. ## Final Diagnosis',
      '3. ## Presenting Complaints',
      '4. ## Hospital Course & Procedures (include expanded abbreviations and relevant examination/lab values only if mentioned)',
      '5. ## Condition at Discharge',
      '6. ## Discharge Medications (MUST be a Markdown table with columns: | Drug & Generic Salt | Dose | Route | Frequency | Duration | — normalize Indian pharma brands with generic salt in parentheses; write "Not specified" if none mentioned)',
      '7. ## Follow-up & Red Flags',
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
      const mimeType = normalizeAudioMimeType(
        audioFile.mimetype,
        audioFile.originalname
      );
      if (!mimeType) {
        return {
          status: 400,
          body: {
            error:
              'Unsupported audio format. Please record in the browser or upload .mp3, .wav, .m4a, .webm, or .ogg audio.',
          },
        };
      }
      inputBlocks.push({
        type: 'audio',
        mime_type: mimeType,
        data: audioFile.buffer.toString('base64'),
      });
    }

    inputBlocks.push({
      type: 'text',
      text: formattingPrompt,
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction: EXACT_SYSTEM_INSTRUCTION,
      input: inputBlocks,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: OUTPUT_SCHEMA,
      },
    });

    const outputText = interaction.output_text;
    if (!outputText) {
      return {
        status: 502,
        body: {
          error:
            'The clinical summary could not be generated from this input. Please try again.',
        },
      };
    }

    const result = parseSummaryJson(outputText);
    return { status: 200, body: result };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '';
    const status =
      typeof (err as { status?: number })?.status === 'number'
        ? (err as { status: number }).status
        : 500;

    if (message === 'MISSING_API_KEY') {
      return {
        status: 503,
        body: {
          error:
            'API key is not configured yet. Set GEMINI_API_KEY in your environment variables.',
        },
      };
    }

    if (message === 'INVALID_MODEL_JSON' || message === 'INVALID_MODEL_SHAPE') {
      return {
        status: 502,
        body: {
          error:
            'Received an unexpected response format. Please click Generate again.',
        },
      };
    }

    if (status === 400 && /api[_ ]?key/i.test(message)) {
      return {
        status: 400,
        body: {
          error: 'Invalid API key. Please verify your GEMINI_API_KEY value.',
        },
      };
    }

    if (status === 403) {
      return {
        status: 403,
        body: {
          error:
            'Permission denied for the AI service. Please verify your GEMINI_API_KEY.',
        },
      };
    }

    if (status === 429) {
      return {
        status: 429,
        body: {
          error: 'Rate limit reached. Please wait a moment and try again.',
        },
      };
    }

    if (status === 404) {
      return {
        status: 502,
        body: {
          error:
            'The configured AI model is unavailable right now. Please try again later.',
        },
      };
    }

    console.error('DischAI generation error:', status, message.slice(0, 300));
    return {
      status: 502,
      body: {
        error:
          'Failed to generate discharge summary. Please verify your audio/notes and retry.',
      },
    };
  }
}
