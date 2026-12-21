import React, { useCallback, useEffect, useRef, useState } from 'react';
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

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  // Session bearer token held strictly in JS/React memory (never localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<string>('admin');

  const [specialty, setSpecialty] = useState<Specialty>('General Medicine');
  // Only hospital letterhead preferences are saved in localStorage (no patient PII)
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
    setAuthError(null);
    try {
      const response = await fetch('/api/auth/status', { cache: 'no-store' });
      const data = (await response.json()) as AuthStatus;
      if (!response.ok) {
        throw new Error('Could not check sign-in status.');
      }
      setAuthStatus(data);
    } catch {
      setAuthError('Unable to reach the server. Please refresh and try again.');
    }
  }, []);

  useEffect(() => {
    loadAuthStatus();
  }, [loadAuthStatus]);

  const handleUnauthorized = useCallback(() => {
    setAuthToken(null);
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

  const fetchHistory = useCallback(
    async (token: string) => {
      setHistoryLoading(true);
      try {
        const response = await fetch('/api/history', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (response.status === 401) {
          handleUnauthorized();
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
    [handleUnauthorized]
  );

  const handleAuthenticated = (token: string, username: string) => {
    setAuthToken(token);
    setCurrentUser(username);
    setError(null);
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
    fetchHistory(token);
  };

  const handleSignOut = () => {
    setAuthToken(null);
    setHistoryOpen(false);
    setHistoryItems([]);
    setResult(null);
    setActiveHistoryId(null);
    setEditedTranscript('');
    setNotes('');
    setAudio(null);
    setPatient(EMPTY_PATIENT_DETAILS);
    setError(null);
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
    if (!authToken) return;
    try {
      const response = await fetch(`/api/history/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (response.status === 401) {
        handleUnauthorized();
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
    if (!canGenerate || isGenerating || !authToken) return;
    setError(null);
    setIsGenerating(true);

    try {
      let response: Response;
      if (audio) {
        const formData = new FormData();
        formData.append('specialty', specialty);
        formData.append('notes', notes.trim());
        formData.append('mode', 'initial');
        formData.append('hospitalDetails', JSON.stringify(hospital));
        formData.append('patientDetails', JSON.stringify(patient));
        formData.append('audio', audio.blob, audio.name);
        response = await fetch('/api/generate-summary', {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
          body: formData,
        });
      } else {
        response = await fetch('/api/generate-summary', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            specialty,
            notes: notes.trim(),
            mode: 'initial',
            hospitalDetails: hospital,
            patientDetails: patient,
          }),
        });
      }

      if (response.status === 401) {
        handleUnauthorized();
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
        throw new Error(
          payload.error || 'Could not generate discharge summary. Please try again.'
        );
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

      setResult({
        corrected_transcript: payload.corrected_transcript,
        english_discharge_summary: payload.english_discharge_summary,
        hindi_patient_guide: payload.hindi_patient_guide,
      });
      setEditedTranscript(payload.corrected_transcript);
      setActiveTab('english');

      if (payload.historyItem) {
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
    if (!editedTranscript.trim() || isRegenerating || !authToken) return;
    setError(null);
    setIsRegenerating(true);

    try {
      const response = await fetch('/api/generate-summary', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          specialty,
          notes: editedTranscript.trim(),
          mode: 'regenerate',
          historyId: activeHistoryId || undefined,
          hospitalDetails: hospital,
          patientDetails: patient,
        }),
      });

      if (response.status === 401) {
        handleUnauthorized();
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
        throw new Error(
          payload.error || 'Failed to regenerate summaries. Please try again.'
        );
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

      setResult({
        corrected_transcript: payload.corrected_transcript,
        english_discharge_summary: payload.english_discharge_summary,
        hindi_patient_guide: payload.hindi_patient_guide,
      });
      setEditedTranscript(payload.corrected_transcript);

      if (payload.historyItem) {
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

  if (!authStatus && !authError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F9F9] text-[#0D7A75]">
        <Loader2 className="h-6 w-6 animate-spin" aria-label="Loading DischAI" />
      </div>
    );
  }

  if (authError && !authStatus) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F6F9F9] px-4 text-center">
        <p className="text-sm font-semibold text-[#0F2A2E]">{authError}</p>
        <button
          type="button"
          onClick={loadAuthStatus}
          className="mt-4 min-h-[44px] rounded-xl bg-[#0D7A75] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0A615D] cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!authToken && authStatus) {
    return (
      <>
        <AuthGate
          authStatus={authStatus}
          onAuthenticated={handleAuthenticated}
          onSwitchToLogin={() =>
            setAuthStatus((prev) =>
              prev
                ? { ...prev, configured: true, needsSetup: false }
                : prev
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
                if (authToken) fetchHistory(authToken);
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

            <button
              type="button"
              onClick={handleSignOut}
              title={`Sign out (${currentUser})`}
              aria-label={`Sign out (${currentUser})`}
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
            <span className="text-xs text-[#667E82] hidden sm:inline">
              Signed in as {currentUser} · Shared team history active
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
      <footer className="no-print mt-8 border-t border-[#DCE5E5] bg-white">
        <div className="mx-auto flex max-w-7xl flex-col sm:flex-row items-center justify-center gap-2 px-4 py-4 text-center text-xs text-[#4B6367] sm:px-6 lg:px-8">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#0D7A75]" aria-hidden="true" />
          <p>
            Audio is processed securely and never stored on our servers.
            Generated summaries appear in shared team history. Always review
            clinical outputs before signing.
          </p>
        </div>
      </footer>

      <HistoryDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        items={historyItems}
        activeId={activeHistoryId}
        loading={historyLoading}
        onRefresh={() => authToken && fetchHistory(authToken)}
        onSelect={handleSelectHistory}
        onDelete={handleDeleteHistory}
      />

      <OfflineIndicator />
    </div>
  );
}
