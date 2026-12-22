import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  History,
  Loader2,
  LogOut,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import {
  EMPTY_HOSPITAL_DETAILS,
  EMPTY_PATIENT_DETAILS,
  SPECIALTIES,
  type AudioAttachment,
  type AuthStatus,
  type DischargeResult,
  type HistoryItem,
  type HospitalDetails,
  type OutputTab,
  type PatientDetails,
  type Specialty,
} from './types';
import { auth } from './lib/firebase';
import {
  deleteCloudSummary,
  listCloudSummaries,
  loadCloudHospitalProfile,
  saveCloudHospitalProfile,
  saveCloudSummary,
  upsertUserProfile,
} from './lib/firestoreStore';
import { AuthGate } from './components/AuthGate';
import { HistoryDrawer } from './components/HistoryDrawer';
import { ProformaForm } from './components/ProformaForm';
import { VoiceRecorderCard } from './components/VoiceRecorderCard';
import { OutputPanel } from './components/OutputPanel';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

const HOSPITAL_PREF_KEY = 'dischai_hospital_letterhead_v1';

function loadSavedHospitalDetails(): HospitalDetails {
  try {
    const raw = localStorage.getItem(HOSPITAL_PREF_KEY);
    if (!raw) return EMPTY_HOSPITAL_DETAILS;
    const parsed = JSON.parse(raw) as Partial<HospitalDetails>;
    const rawLogo =
      typeof parsed.logoDataUrl === 'string' ? parsed.logoDataUrl : '';
    const safeLogo =
      rawLogo.length <= 170_000 &&
      /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(rawLogo)
        ? rawLogo
        : '';
    return {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      subtitle: typeof parsed.subtitle === 'string' ? parsed.subtitle : '',
      address: typeof parsed.address === 'string' ? parsed.address : '',
      contact: typeof parsed.contact === 'string' ? parsed.contact : '',
      logoDataUrl: safeLogo,
      consultantName:
        typeof parsed.consultantName === 'string' ? parsed.consultantName : '',
      qualificationRegNo:
        typeof parsed.qualificationRegNo === 'string'
          ? parsed.qualificationRegNo
          : '',
      departmentUnit:
        typeof parsed.departmentUnit === 'string' ? parsed.departmentUnit : '',
      preparedBy:
        typeof parsed.preparedBy === 'string' ? parsed.preparedBy : '',
      approvedBy:
        typeof parsed.approvedBy === 'string' ? parsed.approvedBy : '',
    };
  } catch {
    return EMPTY_HOSPITAL_DETAILS;
  }
}

function hospitalTextSignature(h: HospitalDetails): string {
  return JSON.stringify({
    name: h.name.trim(),
    subtitle: h.subtitle.trim(),
    address: h.address.trim(),
    contact: h.contact.trim(),
    consultantName: h.consultantName.trim(),
    qualificationRegNo: h.qualificationRegNo.trim(),
    departmentUnit: h.departmentUnit.trim(),
    preparedBy: h.preparedBy.trim(),
    approvedBy: h.approvedBy.trim(),
  });
}

function extractReadableError(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    try {
      const parsed = JSON.parse(err.message) as {
        error?: unknown;
        operationType?: unknown;
        path?: unknown;
      };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        if (parsed.error.toLowerCase().includes('permission')) {
          const op =
            typeof parsed.operationType === 'string'
              ? parsed.operationType
              : 'access';
          const target =
            typeof parsed.path === 'string'
              ? parsed.path.split('/').filter(Boolean).filter((_, i) => i % 2 === 0).join('/')
              : 'cloud storage';
          return `Cloud storage permission denied (${op} on ${target}). Please sign out and sign in again.`;
        }
        return parsed.error;
      }
    } catch {
      if (err.message.trim()) return err.message;
    }
  }
  return fallback;
}

function getInitials(label: string): string {
  const parts = label.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authGateError, setAuthGateError] = useState<string | null>(null);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  // Legacy shared admin session token held strictly in React memory
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminUsername, setAdminUsername] = useState<string>('admin');
  const [avatarFailed, setAvatarFailed] = useState(false);

  const [specialty, setSpecialty] = useState<Specialty>('General Medicine');
  // Hospital letterhead preferences (including logoDataUrl) are cached locally;
  // text-only fields sync to Firestore for signed-in Google accounts.
  const [hospital, setHospital] = useState<HospitalDetails>(() =>
    loadSavedHospitalDetails()
  );
  const [patient, setPatient] = useState<PatientDetails>(EMPTY_PATIENT_DETAILS);

  const [audio, setAudio] = useState<AudioAttachment | null>(null);
  const [notes, setNotes] = useState('');
  const [result, setResult] = useState<DischargeResult | null>(null);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);
  const [editedTranscript, setEditedTranscript] = useState('');
  const [activeTab, setActiveTab] = useState<OutputTab>('english');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const outputRef = useRef<HTMLDivElement | null>(null);
  const cloudHospitalReadyRef = useRef(false);
  const lastSavedHospitalSigRef = useRef('');

  const isFirebaseSignedIn = Boolean(firebaseUser);
  const isAuthenticated = isFirebaseSignedIn || Boolean(adminToken);
  const authMode: 'cloud' | 'shared' = isFirebaseSignedIn ? 'cloud' : 'shared';

  const currentUserLabel = isFirebaseSignedIn
    ? firebaseUser?.displayName || firebaseUser?.email || 'Doctor'
    : adminUsername;
  const currentUserPhoto = isFirebaseSignedIn ? firebaseUser?.photoURL || '' : '';

  useEffect(() => {
    setAvatarFailed(false);
  }, [currentUserPhoto]);

  useEffect(() => {
    try {
      localStorage.setItem(HOSPITAL_PREF_KEY, JSON.stringify(hospital));
    } catch {
      // Ignore storage quota errors
    }
  }, [hospital]);

  useEffect(() => {
    return () => {
      if (audio?.url) {
        URL.revokeObjectURL(audio.url);
      }
    };
  }, [audio]);

  const loadAuthStatus = useCallback(async () => {
    try {
      const response = await fetch('/api/auth/status', { cache: 'no-store' });
      if (!response.ok) return;
      const data = (await response.json()) as AuthStatus;
      setAuthStatus(data);
    } catch {
      // Non-fatal: Google Sign-In still works without legacy admin endpoint status
    }
  }, []);

  useEffect(() => {
    loadAuthStatus();
  }, [loadAuthStatus]);

  const fetchCloudData = useCallback(async (user: User) => {
    setHistoryLoading(true);
    try {
      await upsertUserProfile(user);
      const [cloudHospital, summaries] = await Promise.all([
        loadCloudHospitalProfile(user.uid),
        listCloudSummaries(user.uid),
      ]);
      setHistoryItems(summaries);

      if (cloudHospital) {
        const hasCloudText = Object.values(cloudHospital).some(
          (val) => typeof val === 'string' && val.trim().length > 0
        );
        if (hasCloudText) {
          setHospital((prev) => {
            const merged: HospitalDetails = {
              ...EMPTY_HOSPITAL_DETAILS,
              ...prev,
              ...cloudHospital,
              logoDataUrl: prev.logoDataUrl, // Keep logo strictly local
            };
            lastSavedHospitalSigRef.current = hospitalTextSignature(merged);
            return merged;
          });
        } else {
          lastSavedHospitalSigRef.current = '';
        }
      } else {
        lastSavedHospitalSigRef.current = '';
      }
      cloudHospitalReadyRef.current = true;
    } catch (err: unknown) {
      setError(
        extractReadableError(
          err,
          'Could not load your saved summaries from cloud storage.'
        )
      );
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  // Firebase auth state listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        if (!user.emailVerified) {
          setAuthGateError(
            'Please verify your Google account email address before signing in.'
          );
          await signOut(auth).catch(() => {});
          setFirebaseUser(null);
          setAuthReady(true);
          return;
        }
        setAuthGateError(null);
        setAdminToken(null);
        setFirebaseUser(user);
        setAuthReady(true);
        await fetchCloudData(user);
      } else {
        cloudHospitalReadyRef.current = false;
        lastSavedHospitalSigRef.current = '';
        setFirebaseUser(null);
        setAuthReady(true);
      }
    });
    return () => unsubscribe();
  }, [fetchCloudData]);

  // Debounced cloud sync of hospital letterhead text fields (no logo blobs)
  useEffect(() => {
    if (!firebaseUser || !cloudHospitalReadyRef.current) return;
    const sig = hospitalTextSignature(hospital);
    if (sig === lastSavedHospitalSigRef.current) return;

    const timer = window.setTimeout(() => {
      const uid = firebaseUser.uid;
      saveCloudHospitalProfile(uid, hospital)
        .then(() => {
          lastSavedHospitalSigRef.current = sig;
        })
        .catch((err: unknown) => {
          console.warn('Could not sync hospital letterhead:', err);
        });
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [firebaseUser, hospital]);

  const handleAdminUnauthorized = useCallback(() => {
    setAdminToken(null);
    setHistoryOpen(false);
    setHistoryItems([]);
    setAuthStatus((prev) =>
      prev
        ? { ...prev, configured: true, needsSetup: false, authenticated: false }
        : {
            username: 'admin',
            configured: true,
            needsSetup: false,
            authenticated: false,
            authSource: 'claimed',
          }
    );
  }, []);

  const fetchAdminHistory = useCallback(
    async (token: string) => {
      setHistoryLoading(true);
      try {
        const response = await fetch('/api/history', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (response.status === 401) {
          handleAdminUnauthorized();
          return;
        }
        const data = (await response.json().catch(() => ({}))) as {
          items?: HistoryItem[];
        };
        if (response.ok && Array.isArray(data.items)) {
          setHistoryItems(data.items);
        }
      } catch {
        // Keep current list on transient network error
      } finally {
        setHistoryLoading(false);
      }
    },
    [handleAdminUnauthorized]
  );

  const refreshHistory = useCallback(async () => {
    if (firebaseUser) {
      setHistoryLoading(true);
      try {
        const items = await listCloudSummaries(firebaseUser.uid);
        setHistoryItems(items);
      } catch (err: unknown) {
        setError(
          extractReadableError(err, 'Could not refresh saved cloud history.')
        );
      } finally {
        setHistoryLoading(false);
      }
      return;
    }
    if (adminToken) {
      await fetchAdminHistory(adminToken);
    }
  }, [firebaseUser, adminToken, fetchAdminHistory]);

  const getActiveBearerToken = useCallback(async (): Promise<string | null> => {
    if (firebaseUser) {
      try {
        return await firebaseUser.getIdToken();
      } catch {
        return null;
      }
    }
    return adminToken;
  }, [firebaseUser, adminToken]);

  const handleAdminAuthenticated = (token: string, username: string) => {
    setAdminToken(token);
    setAdminUsername(username);
    setError(null);
    setAuthGateError(null);
    setAuthStatus((prev) =>
      prev
        ? { ...prev, configured: true, needsSetup: false, authenticated: true }
        : {
            username,
            configured: true,
            needsSetup: false,
            authenticated: true,
            authSource: 'claimed',
          }
    );
    fetchAdminHistory(token);
  };

  const handleSignOut = async () => {
    const wasFirebase = Boolean(firebaseUser);
    cloudHospitalReadyRef.current = false;
    lastSavedHospitalSigRef.current = '';
    setAdminToken(null);
    setHistoryOpen(false);
    setHistoryItems([]);
    setResult(null);
    setActiveHistoryId(null);
    setEditedTranscript('');
    setNotes('');
    setAudio(null);
    setPatient(EMPTY_PATIENT_DETAILS);
    setError(null);
    setAuthGateError(null);

    if (wasFirebase) {
      try {
        await signOut(auth);
      } catch {
        // Ignore transient sign-out error
      }
    }
    loadAuthStatus();
  };

  const handleSelectHistory = (item: HistoryItem) => {
    setActiveHistoryId(item.id);
    if (SPECIALTIES.includes(item.specialty as Specialty)) {
      setSpecialty(item.specialty as Specialty);
    }
    if (item.hospitalDetails) {
      setHospital((prev) => ({
        ...EMPTY_HOSPITAL_DETAILS,
        ...prev,
        ...item.hospitalDetails,
        logoDataUrl: item.hospitalDetails?.logoDataUrl || prev.logoDataUrl,
      }));
    }
    if (item.patientDetails) {
      setPatient({
        ...EMPTY_PATIENT_DETAILS,
        ...item.patientDetails,
      });
    } else {
      setPatient(EMPTY_PATIENT_DETAILS);
    }
    setResult({
      corrected_transcript: item.corrected_transcript,
      english_discharge_summary: item.english_discharge_summary,
      hindi_patient_guide: item.hindi_patient_guide,
    });
    setEditedTranscript(item.corrected_transcript);
    setActiveTab('english');
    setError(null);

    if (window.innerWidth < 1024) {
      window.setTimeout(() => {
        outputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    }
  };

  const handleDeleteHistory = async (id: string) => {
    if (firebaseUser) {
      try {
        await deleteCloudSummary(firebaseUser.uid, id);
        setHistoryItems((prev) => prev.filter((item) => item.id !== id));
        if (activeHistoryId === id) {
          setActiveHistoryId(null);
        }
      } catch (err: unknown) {
        setError(
          extractReadableError(err, 'Could not delete cloud history entry.')
        );
      }
      return;
    }

    if (!adminToken) return;
    try {
      const response = await fetch(`/api/history/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (response.status === 401) {
        handleAdminUnauthorized();
        return;
      }
      if (response.ok) {
        setHistoryItems((prev) => prev.filter((item) => item.id !== id));
        if (activeHistoryId === id) {
          setActiveHistoryId(null);
        }
      }
    } catch {
      setError('Could not delete history entry. Please try again.');
    }
  };

  const canGenerate = Boolean(audio || notes.trim().length > 0);

  const handleGenerate = async () => {
    if (!canGenerate || isGenerating || !isAuthenticated) return;
    setError(null);
    setIsGenerating(true);

    try {
      const token = await getActiveBearerToken();
      if (!token) {
        setError('Your session has expired. Please sign in again.');
        return;
      }

      // Keep logo strictly client-side so we never waste upload payload on /api/generate-summary
      const { logoDataUrl: _logo, ...hospitalMeta } = hospital;
      void _logo;

      let response: Response;
      if (audio) {
        const formData = new FormData();
        formData.append('specialty', specialty);
        formData.append('notes', notes.trim());
        formData.append('mode', 'initial');
        formData.append('hospitalDetails', JSON.stringify(hospitalMeta));
        formData.append('patientDetails', JSON.stringify(patient));
        formData.append('audio', audio.blob, audio.name);
        response = await fetch('/api/generate-summary', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        });
      } else {
        response = await fetch('/api/generate-summary', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            specialty,
            notes: notes.trim(),
            mode: 'initial',
            hospitalDetails: hospitalMeta,
            patientDetails: patient,
          }),
        });
      }

      if (response.status === 401) {
        if (!firebaseUser) {
          handleAdminUnauthorized();
        } else {
          setError('Session expired. Please sign out and sign in with Google again.');
        }
        return;
      }

      const contentType = response.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const payload = isJson
        ? ((await response.json().catch(() => ({}))) as Partial<DischargeResult> & {
            error?: string;
            historyItem?: HistoryItem;
          })
        : {};

      if (!response.ok) {
        const fallbackMsg =
          response.status === 413
            ? 'Audio file is too large for the hosting upload limit (~4 MB). Please upload a smaller clip.'
            : response.status === 504
              ? 'Request timed out while generating the summary. Please try a shorter recording or typed notes.'
              : `Could not generate discharge summary (HTTP ${response.status}). Please try again.`;
        throw new Error(payload.error || fallbackMsg);
      }

      if (
        !isJson ||
        typeof payload.corrected_transcript !== 'string' ||
        typeof payload.english_discharge_summary !== 'string' ||
        typeof payload.hindi_patient_guide !== 'string'
      ) {
        throw new Error(
          'Server returned an unexpected response. Please refresh the page and try again.'
        );
      }

      const generated: DischargeResult = {
        corrected_transcript: payload.corrected_transcript,
        english_discharge_summary: payload.english_discharge_summary,
        hindi_patient_guide: payload.hindi_patient_guide,
      };

      setResult(generated);
      setEditedTranscript(generated.corrected_transcript);
      setActiveTab('english');

      if (firebaseUser) {
        try {
          const saved = await saveCloudSummary({
            uid: firebaseUser.uid,
            createdBy: currentUserLabel,
            specialty,
            result: generated,
            hospital,
            patient,
          });
          setActiveHistoryId(saved.id);
          setHistoryItems((prev) => [
            saved,
            ...prev.filter((item) => item.id !== saved.id),
          ]);
        } catch (saveErr: unknown) {
          setError(
            extractReadableError(
              saveErr,
              'Summary generated, but could not save to cloud history.'
            )
          );
        }
      } else if (payload.historyItem) {
        setActiveHistoryId(payload.historyItem.id);
        setHistoryItems((prev) => [
          payload.historyItem!,
          ...prev.filter((item) => item.id !== payload.historyItem!.id),
        ]);
      }

      if (window.innerWidth < 1024) {
        window.setTimeout(() => {
          outputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Network error. Please check your connection and retry.';
      setError(msg);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRegenerateFromTranscript = async () => {
    if (!editedTranscript.trim() || isRegenerating || !isAuthenticated) return;
    setError(null);
    setIsRegenerating(true);

    try {
      const token = await getActiveBearerToken();
      if (!token) {
        setError('Your session has expired. Please sign in again.');
        return;
      }

      const { logoDataUrl: _logo, ...hospitalMeta } = hospital;
      void _logo;

      const response = await fetch('/api/generate-summary', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          specialty,
          notes: editedTranscript.trim(),
          mode: 'regenerate',
          historyId: !firebaseUser ? activeHistoryId || undefined : undefined,
          hospitalDetails: hospitalMeta,
          patientDetails: patient,
        }),
      });

      if (response.status === 401) {
        if (!firebaseUser) {
          handleAdminUnauthorized();
        } else {
          setError('Session expired. Please sign out and sign in with Google again.');
        }
        return;
      }

      const contentType = response.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const payload = isJson
        ? ((await response.json().catch(() => ({}))) as Partial<DischargeResult> & {
            error?: string;
            historyItem?: HistoryItem;
          })
        : {};

      if (!response.ok) {
        const fallbackMsg =
          response.status === 504
            ? 'Request timed out while regenerating. Please try again.'
            : `Failed to regenerate summaries (HTTP ${response.status}). Please try again.`;
        throw new Error(payload.error || fallbackMsg);
      }

      if (
        !isJson ||
        typeof payload.corrected_transcript !== 'string' ||
        typeof payload.english_discharge_summary !== 'string' ||
        typeof payload.hindi_patient_guide !== 'string'
      ) {
        throw new Error(
          'Server returned an unexpected response. Please refresh the page and try again.'
        );
      }

      const generated: DischargeResult = {
        corrected_transcript: payload.corrected_transcript,
        english_discharge_summary: payload.english_discharge_summary,
        hindi_patient_guide: payload.hindi_patient_guide,
      };

      setResult(generated);
      setEditedTranscript(generated.corrected_transcript);

      if (firebaseUser) {
        try {
          const saved = await saveCloudSummary({
            uid: firebaseUser.uid,
            createdBy: currentUserLabel,
            specialty,
            result: generated,
            hospital,
            patient,
            existingId: activeHistoryId,
          });
          setActiveHistoryId(saved.id);
          setHistoryItems((prev) => {
            const exists = prev.some((i) => i.id === saved.id);
            if (exists) {
              return [saved, ...prev.filter((i) => i.id !== saved.id)];
            }
            return [saved, ...prev];
          });
        } catch (saveErr: unknown) {
          setError(
            extractReadableError(
              saveErr,
              'Summary updated, but could not sync changes to cloud history.'
            )
          );
        }
      } else if (payload.historyItem) {
        setActiveHistoryId(payload.historyItem.id);
        setHistoryItems((prev) => {
          const exists = prev.some((i) => i.id === payload.historyItem!.id);
          if (exists) {
            return prev.map((i) =>
              i.id === payload.historyItem!.id ? payload.historyItem! : i
            );
          }
          return [payload.historyItem!, ...prev];
        });
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Network error while regenerating. Please try again.';
      setError(msg);
    } finally {
      setIsRegenerating(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F9F9] text-[#0D7A75]">
        <Loader2 className="h-6 w-6 animate-spin" aria-label="Loading DischAI" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        <AuthGate
          authStatus={authStatus}
          onAdminAuthenticated={handleAdminAuthenticated}
          externalError={authGateError}
          onSwitchToLogin={() =>
            setAuthStatus((prev) =>
              prev ? { ...prev, configured: true, needsSetup: false } : prev
            )
          }
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F9F9] text-[#0F2A2E]">
      {/* Top Header */}
      <header className="no-print sticky top-0 z-30 border-b border-[#DCE5E5] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src="/icon.svg"
              alt="DischAI mark"
              className="h-8 w-8 shrink-0 rounded-lg"
            />
            <span className="text-lg font-bold tracking-tight text-[#0F2A2E] whitespace-nowrap shrink-0">
              DischAI
            </span>
            <span className="hidden sm:inline-flex items-center rounded-md border border-[#C4E0DE] bg-[#E8F4F3] px-2 py-0.5 text-[11px] font-semibold text-[#0D7A75] whitespace-nowrap shrink-0">
              AI Clinical Scribe
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setHistoryOpen(true);
                refreshHistory();
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#DCE5E5] bg-white px-3 py-2 text-xs font-semibold text-[#0F2A2E] transition-colors hover:border-[#C4E0DE] hover:bg-[#E8F4F3]/60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <History className="h-4 w-4 text-[#0D7A75]" aria-hidden="true" />
              <span>History</span>
              <span className="font-mono tabular-nums text-[#667E82]">
                ({historyItems.length})
              </span>
            </button>

            <PWAInstallButton />

            {isFirebaseSignedIn && (
              <div
                title={currentUserLabel}
                className="hidden sm:flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#DCE5E5] bg-[#E8F4F3] text-[11px] font-bold text-[#0D7A75]"
              >
                {currentUserPhoto && !avatarFailed ? (
                  <img
                    src={currentUserPhoto}
                    alt={currentUserLabel}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span>{getInitials(currentUserLabel)}</span>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleSignOut}
              title={`Sign out (${currentUserLabel})`}
              aria-label={`Sign out (${currentUserLabel})`}
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#DCE5E5] bg-white px-2.5 py-2 text-xs font-semibold text-[#4B6367] transition-colors hover:border-[#F2C6C6] hover:bg-[#FDF0F0] hover:text-[#9A2525] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden md:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Clinical Workbench */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-8 print:p-0 print:m-0 print:max-w-none">
        {/* Specialty Selector Row */}
        <section aria-label="Hospital specialty selector" className="no-print mb-5 sm:mb-6">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <h1 className="text-sm font-semibold text-[#0F2A2E]">
              Select Specialty
            </h1>
            <span className="text-xs text-[#667E82] hidden sm:inline truncate max-w-sm">
              Signed in as {currentUserLabel}
              {isFirebaseSignedIn ? ' · Cloud sync active' : ' · Shared team history active'}
            </span>
          </div>
          <div
            role="radiogroup"
            aria-label="Clinical specialty"
            className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap"
          >
            {SPECIALTIES.map((item) => {
              const isSelected = specialty === item;
              return (
                <button
                  key={item}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => setSpecialty(item)}
                  className={`min-h-[40px] rounded-full px-4 py-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    isSelected
                      ? 'border-[#0D7A75] bg-[#0D7A75] text-white shadow-xs'
                      : 'border-[#DCE5E5] bg-white text-[#4B6367] hover:border-[#0D7A75]/40 hover:text-[#0F2A2E]'
                  }`}
                >
                  {item}
                </button>
              );
            })}
          </div>
        </section>

        {/* Two-column desktop layout / Single-column mobile flow */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start print:block">
          {/* Left Column: Hospital/Patient Proforma + Dictation + Generate CTA */}
          <div className="no-print space-y-4 lg:col-span-5">
            <ProformaForm
              specialty={specialty}
              hospital={hospital}
              onHospitalChange={setHospital}
              patient={patient}
              onPatientChange={setPatient}
              disabled={isGenerating || isRegenerating}
            />

            <VoiceRecorderCard
              audio={audio}
              onAudioChange={setAudio}
              notes={notes}
              onNotesChange={setNotes}
              disabled={isGenerating || isRegenerating}
            />

            <button
              type="button"
              onClick={handleGenerate}
              disabled={!canGenerate || isGenerating || isRegenerating}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#0D7A75] px-5 py-3.5 text-sm sm:text-base font-semibold text-white shadow-md shadow-[#0D7A75]/15 transition-all hover:bg-[#0A615D] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  <span>Generating Discharge Summary...</span>
                </>
              ) : (
                <>
                  <Stethoscope className="h-5 w-5" aria-hidden="true" />
                  <span>Generate Discharge Summary</span>
                </>
              )}
            </button>
          </div>

          {/* Right Column: Two-Step Review + Dual Outputs */}
          <div ref={outputRef} className="lg:col-span-7 lg:sticky lg:top-20 print:static print:w-full">
            <OutputPanel
              specialty={specialty}
              hospital={hospital}
              patient={patient}
              result={result}
              editedTranscript={editedTranscript}
              onTranscriptChange={setEditedTranscript}
              onRegenerate={handleRegenerateFromTranscript}
              isGenerating={isGenerating}
              isRegenerating={isRegenerating}
              error={error}
              activeTab={activeTab}
              onTabChange={setActiveTab}
            />
          </div>
        </div>
      </main>

      {/* Privacy Banner Footer */}
      <footer className="no-print mt-8 border-t border-[#DCE5E5] bg-white pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-center gap-2 px-4 pt-4 pb-2 text-center text-xs text-[#4B6367] sm:px-6 lg:px-8">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#0D7A75]" aria-hidden="true" />
          <p>
            Audio is processed securely and never stored on our servers.{' '}
            {isFirebaseSignedIn
              ? 'Your summaries are saved securely to your Google account.'
              : 'Generated summaries appear in shared team history.'}{' '}
            Always review clinical outputs before signing.
          </p>
        </div>
      </footer>

      <HistoryDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        items={historyItems}
        activeId={activeHistoryId}
        loading={historyLoading}
        onRefresh={refreshHistory}
        onSelect={handleSelectHistory}
        onDelete={handleDeleteHistory}
        mode={authMode}
      />

      <OfflineIndicator />
    </div>
  );
}
