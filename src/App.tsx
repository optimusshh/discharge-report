import React, { useEffect, useRef, useState } from 'react';
import { Loader2, ShieldCheck, Stethoscope } from 'lucide-react';
import {
  SPECIALTIES,
  type AudioAttachment,
  type DischargeResult,
  type OutputTab,
  type Specialty,
} from './types';
import { VoiceRecorderCard } from './components/VoiceRecorderCard';
import { OutputPanel } from './components/OutputPanel';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

export default function App() {
  const [specialty, setSpecialty] = useState<Specialty>('General Medicine');
  const [audio, setAudio] = useState<AudioAttachment | null>(null);
  const [notes, setNotes] = useState('');
  const [result, setResult] = useState<DischargeResult | null>(null);
  const [editedTranscript, setEditedTranscript] = useState('');
  const [activeTab, setActiveTab] = useState<OutputTab>('english');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const outputRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (audio?.url) {
        URL.revokeObjectURL(audio.url);
      }
    };
  }, [audio]);

  const canGenerate = Boolean(audio || notes.trim().length > 0);

  const handleGenerate = async () => {
    if (!canGenerate || isGenerating) return;
    setError(null);
    setIsGenerating(true);

    try {
      let response: Response;
      if (audio) {
        const formData = new FormData();
        formData.append('specialty', specialty);
        formData.append('notes', notes.trim());
        formData.append('mode', 'initial');
        formData.append('audio', audio.blob, audio.name);
        response = await fetch('/api/generate-summary', {
          method: 'POST',
          body: formData,
        });
      } else {
        response = await fetch('/api/generate-summary', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            specialty,
            notes: notes.trim(),
            mode: 'initial',
          }),
        });
      }

      const contentType = response.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const payload = isJson
        ? ((await response.json().catch(() => ({}))) as Partial<DischargeResult> & {
            error?: string;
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

      // On mobile viewports, smoothly scroll to the newly generated clinical review panel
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
    if (!editedTranscript.trim() || isRegenerating) return;
    setError(null);
    setIsRegenerating(true);

    try {
      const response = await fetch('/api/generate-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          specialty,
          notes: editedTranscript.trim(),
          mode: 'regenerate',
        }),
      });

      const contentType = response.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const payload = isJson
        ? ((await response.json().catch(() => ({}))) as Partial<DischargeResult> & {
            error?: string;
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

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F9F9] text-[#0F2A2E]">
      {/* Top Header */}
      <header className="no-print sticky top-0 z-30 border-b border-[#DCE5E5] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src="/icon.svg"
              alt="DischAI mark"
              className="h-8 w-8 shrink-0 rounded-lg"
            />
            <span className="text-lg font-bold tracking-tight text-[#0F2A2E] whitespace-nowrap shrink-0">
              DischAI
            </span>
            <span className="inline-flex items-center rounded-md border border-[#C4E0DE] bg-[#E8F4F3] px-2 py-0.5 text-[11px] font-semibold text-[#0D7A75] whitespace-nowrap shrink-0">
              AI Clinical Scribe
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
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
              Tailors clinical terminology &amp; discharge formatting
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
          {/* Left Column: Dictation, Upload, Notes & Primary Generate CTA */}
          <div className="no-print space-y-4 lg:col-span-5 lg:sticky lg:top-20">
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
          <div ref={outputRef} className="lg:col-span-7 print:w-full">
            <OutputPanel
              specialty={specialty}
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
            Audio is processed securely and never stored on our servers. Always
            review clinical outputs before signing.
          </p>
        </div>
      </footer>

      <OfflineIndicator />
    </div>
  );
}
