import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  HospitalDetailsPayload,
  PatientDetailsPayload,
  SummaryResult,
} from './_clinical.js';

export interface HistoryItem extends SummaryResult {
  id: string;
  title: string;
  specialty: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  hospitalDetails?: HospitalDetailsPayload;
  patientDetails?: PatientDetailsPayload;
}

export interface ClaimedAdminHash {
  username: string;
  salt: string;
  hash: string;
  claimedAt: string;
}

interface PersistedState {
  adminHash: ClaimedAdminHash | null;
  history: HistoryItem[];
}

const MAX_HISTORY_ITEMS = 200;
const STORE_DIR = path.resolve(process.cwd(), '.dischai-data');
const STORE_FILE = path.join(STORE_DIR, 'store.json');

const GLOBAL_STORE_KEY = '__dischai_shared_store_v1__';

function getGlobalState(): PersistedState {
  const g = globalThis as unknown as Record<string, PersistedState | undefined>;
  if (g[GLOBAL_STORE_KEY]) {
    return g[GLOBAL_STORE_KEY]!;
  }

  let initial: PersistedState = {
    adminHash: null,
    history: [],
  };

  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (parsed && typeof parsed === 'object') {
        initial = {
          adminHash:
            parsed.adminHash &&
            typeof parsed.adminHash.salt === 'string' &&
            typeof parsed.adminHash.hash === 'string'
              ? {
                  username:
                    typeof parsed.adminHash.username === 'string'
                      ? parsed.adminHash.username
                      : 'admin',
                  salt: parsed.adminHash.salt,
                  hash: parsed.adminHash.hash,
                  claimedAt:
                    typeof parsed.adminHash.claimedAt === 'string'
                      ? parsed.adminHash.claimedAt
                      : new Date().toISOString(),
                }
              : null,
          history: Array.isArray(parsed.history)
            ? parsed.history
                .filter(
                  (item): item is HistoryItem =>
                    Boolean(item) &&
                    typeof item.id === 'string' &&
                    typeof item.corrected_transcript === 'string' &&
                    typeof item.english_discharge_summary === 'string' &&
                    typeof item.hindi_patient_guide === 'string'
                )
                .slice(0, MAX_HISTORY_ITEMS)
            : [],
        };
      }
    }
  } catch {
    // Ephemeral / read-only filesystem: continue with in-memory store
  }

  g[GLOBAL_STORE_KEY] = initial;
  return initial;
}

function persistState(state: PersistedState): void {
  try {
    if (!fs.existsSync(STORE_DIR)) {
      fs.mkdirSync(STORE_DIR, { recursive: true, mode: 0o700 });
    }
    const tmpFile = `${STORE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(state), {
      encoding: 'utf8',
      mode: 0o600,
    });
    fs.renameSync(tmpFile, STORE_FILE);
  } catch {
    // Read-only filesystem (e.g. serverless)
  }
}

export function deriveCaseTitle(
  englishSummary: string,
  transcript: string,
  specialty: string,
  patientDetails?: PatientDetailsPayload
): string {
  const patientName = patientDetails?.name?.trim();
  const diagMatch = englishSummary.match(
    /##\s*Final Diagnosis\s*\n+([\s\S]*?)(?:\n+##|\s*$)/i
  );
  const diagLine = diagMatch?.[1]
    ?.split('\n')
    .map((line) => line.replace(/^[-*•\d.)\s]+/, '').replace(/\*\*/g, '').trim())
    .find((line) => line.length > 0 && !/^not specified$/i.test(line));

  if (patientName && diagLine) {
    return `${patientName} — ${diagLine}`.slice(0, 80);
  }
  if (patientName) {
    return `${patientName} (${specialty})`.slice(0, 80);
  }
  if (diagLine) {
    return diagLine.slice(0, 72);
  }

  const cleanTranscript = transcript.replace(/\s+/g, ' ').trim();
  if (cleanTranscript) {
    return cleanTranscript.length > 68
      ? `${cleanTranscript.slice(0, 68).trim()}...`
      : cleanTranscript;
  }

  return `${specialty} Discharge Summary`;
}

export function getClaimedAdminHash(): ClaimedAdminHash | null {
  return getGlobalState().adminHash;
}

export function setClaimedAdminHash(record: ClaimedAdminHash): boolean {
  const state = getGlobalState();
  if (state.adminHash) {
    return false;
  }
  state.adminHash = record;
  persistState(state);
  return true;
}

export function listHistory(): HistoryItem[] {
  return [...getGlobalState().history];
}

export function addHistoryItem(params: {
  specialty: string;
  createdBy: string;
  result: SummaryResult;
  hospitalDetails?: HospitalDetailsPayload;
  patientDetails?: PatientDetailsPayload;
}): HistoryItem {
  const state = getGlobalState();
  const now = new Date().toISOString();
  const item: HistoryItem = {
    id: crypto.randomUUID(),
    title: deriveCaseTitle(
      params.result.english_discharge_summary,
      params.result.corrected_transcript,
      params.specialty,
      params.patientDetails
    ),
    specialty: params.specialty,
    createdBy: params.createdBy,
    createdAt: now,
    updatedAt: now,
    hospitalDetails: params.hospitalDetails,
    patientDetails: params.patientDetails,
    corrected_transcript: params.result.corrected_transcript,
    english_discharge_summary: params.result.english_discharge_summary,
    hindi_patient_guide: params.result.hindi_patient_guide,
  };

  state.history = [item, ...state.history].slice(0, MAX_HISTORY_ITEMS);
  persistState(state);
  return item;
}

export function updateHistoryItem(
  id: string,
  params: {
    specialty: string;
    result: SummaryResult;
    hospitalDetails?: HospitalDetailsPayload;
    patientDetails?: PatientDetailsPayload;
  }
): HistoryItem | null {
  const state = getGlobalState();
  const idx = state.history.findIndex((entry) => entry.id === id);
  if (idx === -1) return null;

  const hospitalDetails =
    params.hospitalDetails ?? state.history[idx].hospitalDetails;
  const patientDetails =
    params.patientDetails ?? state.history[idx].patientDetails;

  const updated: HistoryItem = {
    ...state.history[idx],
    specialty: params.specialty,
    hospitalDetails,
    patientDetails,
    title: deriveCaseTitle(
      params.result.english_discharge_summary,
      params.result.corrected_transcript,
      params.specialty,
      patientDetails
    ),
    updatedAt: new Date().toISOString(),
    corrected_transcript: params.result.corrected_transcript,
    english_discharge_summary: params.result.english_discharge_summary,
    hindi_patient_guide: params.result.hindi_patient_guide,
  };

  state.history[idx] = updated;
  persistState(state);
  return updated;
}

export function deleteHistoryItem(id: string): boolean {
  const state = getGlobalState();
  const prevLen = state.history.length;
  state.history = state.history.filter((entry) => entry.id !== id);
  if (state.history.length !== prevLen) {
    persistState(state);
    return true;
  }
  return false;
}
