import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  FileText,
  Languages,
  Loader2,
  Printer,
  RefreshCw,
  Share2,
} from 'lucide-react';
import type { DischargeResult, OutputTab, Specialty } from '../types';
import { MarkdownDocument } from './MarkdownDocument';

interface OutputPanelProps {
  specialty: Specialty;
  result: DischargeResult | null;
  editedTranscript: string;
  onTranscriptChange: (value: string) => void;
  onRegenerate: () => void;
  isGenerating: boolean;
  isRegenerating: boolean;
  error: string | null;
  activeTab: OutputTab;
  onTabChange: (tab: OutputTab) => void;
}

function stripMarkdownForShare(markdown: string): string {
  return markdown
    .replace(/^#{1,3}\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const OutputPanel: React.FC<OutputPanelProps> = ({
  specialty,
  result,
  editedTranscript,
  onTranscriptChange,
  onRegenerate,
  isGenerating,
  isRegenerating,
  error,
  activeTab,
  onTabChange,
}) => {
  const [copiedTab, setCopiedTab] = useState<OutputTab | null>(null);

  const isTranscriptModified = useMemo(() => {
    if (!result) return false;
    return editedTranscript.trim() !== result.corrected_transcript.trim();
  }, [editedTranscript, result]);

  const activeContent = result
    ? activeTab === 'english'
      ? result.english_discharge_summary
      : result.hindi_patient_guide
    : '';

  const shareText = useMemo(() => {
    if (!activeContent) return '';
    const header =
      activeTab === 'english'
        ? `Hospital Discharge Summary (${specialty})\n\n`
        : `रोगी मार्गदर्शिका - छुट्टी के बाद देखभाल (${specialty})\n\n`;
    const body = stripMarkdownForShare(activeContent);
    const footer =
      activeTab === 'english'
        ? '\n\n— Generated with DischAI (Verify before clinical signing)'
        : '\n\n— DischAI द्वारा तैयार (कृपया डॉक्टर से सलाह लेकर ही दवाइयाँ लें)';
    return `${header}${body}${footer}`;
  }, [activeContent, activeTab, specialty]);

  const whatsappHref = useMemo(() => {
    if (!shareText) return '#';
    // Keep URL safe for WhatsApp mobile deep links while preserving full summary where possible
    const maxChars = 3500;
    const trimmed =
      shareText.length > maxChars
        ? `${shareText.slice(0, maxChars)}\n\n[Truncated for WhatsApp — use Copy or Print PDF for full document]`
        : shareText;
    return `https://wa.me/?text=${encodeURIComponent(trimmed)}`;
  }, [shareText]);

  const handleCopy = async () => {
    if (!activeContent) return;
    try {
      await navigator.clipboard.writeText(shareText);
    } catch {
      // Fallback for restricted clipboard contexts
      const textarea = document.createElement('textarea');
      textarea.value = shareText;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedTab(activeTab);
    window.setTimeout(() => setCopiedTab(null), 2200);
  };

  const handlePrint = () => {
    window.print();
  };

  const formattedDate = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  if (isGenerating && !result) {
    return (
      <section
        aria-live="polite"
        className="no-print flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-[#DCE5E5] bg-white p-8 text-center"
      >
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E8F4F3] text-[#0D7A75]">
          <Loader2 className="h-7 w-7 animate-spin" aria-hidden="true" />
        </div>
        <h2 className="mt-5 text-base font-semibold text-[#0F2A2E]">
          Structuring Discharge Summary
        </h2>
        <p className="mt-2 max-w-sm text-sm leading-relaxed text-[#4B6367]">
          Normalizing Indian pharma brands with generic salts, expanding clinical
          shorthand, and preparing your Hindi patient guide.
        </p>
      </section>
    );
  }

  if (!result) {
    return (
      <section className="no-print flex min-h-[420px] flex-col justify-between rounded-2xl border border-[#DCE5E5] bg-white p-6 sm:p-8">
        <div>
          <p className="text-xs font-semibold text-[#0D7A75]">
            Two-Step Clinical Review
          </p>
          <h2 className="mt-2 text-xl font-bold tracking-tight text-[#0F2A2E]">
            Ready when you finish dictating
          </h2>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-[#4B6367]">
            Record a ward-round voice note, upload an audio file, or paste rough
            shorthand notes. DischAI formats the case for rapid sign-off.
          </p>

          <ol className="mt-8 space-y-5 border-t border-[#E7EEEE] pt-6">
            <li className="flex items-start gap-3.5">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E8F4F3] font-mono text-xs font-semibold text-[#0D7A75]">
                1
              </span>
              <div>
                <h3 className="text-sm font-semibold text-[#0F2A2E]">
                  Verified Clinical Transcript
                </h3>
                <p className="mt-0.5 text-sm text-[#4B6367]">
                  Inspect and edit drug names, dosages, or expanded abbreviations
                  before finalizing.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3.5">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E8F4F3] font-mono text-xs font-semibold text-[#0D7A75]">
                2
              </span>
              <div>
                <h3 className="text-sm font-semibold text-[#0F2A2E]">
                  Hospital Discharge Summary (English)
                </h3>
                <p className="mt-0.5 text-sm text-[#4B6367]">
                  Structured sections with a clean medication table adding
                  generic salts alongside Indian brands.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3.5">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E8F4F3] font-mono text-xs font-semibold text-[#0D7A75]">
                3
              </span>
              <div>
                <h3 className="text-sm font-semibold text-[#0F2A2E]">
                  Patient Guide (Hindi)
                </h3>
                <p className="mt-0.5 text-sm text-[#4B6367]">
                  Empathetic Devanagari Hindi covering morning/afternoon/night
                  dosing, food timing, diet, and warning signs.
                </p>
              </div>
            </li>
          </ol>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-6 rounded-xl border border-[#F2C6C6] bg-[#FDF0F0] px-4 py-3 text-sm text-[#9A2525]"
          >
            {error}
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="space-y-5">
      {error && (
        <div
          role="alert"
          className="no-print rounded-xl border border-[#F2C6C6] bg-[#FDF0F0] px-4 py-3 text-sm text-[#9A2525]"
        >
          {error}
        </div>
      )}

      {/* Step 1: Editable Verified Clinical Transcript */}
      <section
        aria-label="Verified Clinical Transcript"
        className="no-print rounded-2xl border border-[#DCE5E5] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,42,46,0.03)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#0D7A75]">
              Step 1 · Review Before Sign-Off
            </p>
            <h2 className="mt-0.5 text-base font-semibold text-[#0F2A2E]">
              Verified Clinical Transcript
            </h2>
          </div>
          <button
            type="button"
            onClick={onRegenerate}
            disabled={isRegenerating || isGenerating || !editedTranscript.trim()}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              isTranscriptModified
                ? 'bg-[#0D7A75] text-white hover:bg-[#0A615D]'
                : 'border border-[#DCE5E5] bg-[#F6F9F9] text-[#0F2A2E] hover:bg-[#E8F4F3] hover:border-[#C4E0DE]'
            }`}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRegenerating ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>
              {isRegenerating
                ? 'Updating...'
                : isTranscriptModified
                ? 'Apply Edits & Regenerate'
                : 'Regenerate'}
            </span>
          </button>
        </div>

        <label htmlFor="verified-transcript" className="sr-only">
          Editable Verified Clinical Transcript
        </label>
        <textarea
          id="verified-transcript"
          value={editedTranscript}
          onChange={(e) => onTranscriptChange(e.target.value)}
          rows={5}
          disabled={isRegenerating || isGenerating}
          className="mt-3 w-full resize-y rounded-xl border border-[#DCE5E5] bg-[#F6F9F9] px-3.5 py-3 text-sm leading-relaxed text-[#0F2A2E] focus:border-[#0D7A75] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D7A75]/20 disabled:opacity-60"
        />
        <p className="mt-2 text-xs text-[#667E82]">
          {isTranscriptModified
            ? 'Edits detected. Tap "Apply Edits & Regenerate" to refresh both documents below.'
            : 'Quickly verify any drug name, salt, lab value, or dose above.'}
        </p>
      </section>

      {/* Step 2: Dual Output Tabs + Printable A4 Document */}
      <section className="print-only-root rounded-2xl border border-[#DCE5E5] bg-white shadow-[0_1px_2px_rgba(15,42,46,0.03)] overflow-hidden">
        {/* Tab Bar */}
        <div className="no-print border-b border-[#DCE5E5] bg-[#F6F9F9] p-2 sm:p-2.5">
          <div
            role="tablist"
            aria-label="Generated discharge document views"
            className="grid grid-cols-2 gap-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'english'}
              onClick={() => onTabChange('english')}
              className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                activeTab === 'english'
                  ? 'bg-white text-[#0D7A75] shadow-sm border border-[#DCE5E5]'
                  : 'text-[#4B6367] hover:text-[#0F2A2E] hover:bg-white/60 border border-transparent'
              }`}
            >
              <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">
                <span className="hidden sm:inline">Hospital Discharge Summary (English)</span>
                <span className="sm:hidden">Discharge Summary</span>
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'hindi'}
              onClick={() => onTabChange('hindi')}
              className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                activeTab === 'hindi'
                  ? 'bg-white text-[#0D7A75] shadow-sm border border-[#DCE5E5]'
                  : 'text-[#4B6367] hover:text-[#0F2A2E] hover:bg-white/60 border border-transparent'
              }`}
            >
              <Languages className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">
                <span className="hidden sm:inline">Patient Guide (Hindi)</span>
                <span className="sm:hidden">Hindi Guide</span>
              </span>
            </button>
          </div>
        </div>

        {/* One-Tap Action Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-[#E7EEEE] bg-white px-4 py-3 sm:px-6">
          <div className="text-xs text-[#667E82] hidden md:block">
            {specialty}
            <span aria-hidden="true"> · </span>
            {formattedDate}
          </div>
          <div className="flex w-full md:w-auto flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className={`inline-flex min-h-[44px] flex-1 md:flex-initial items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                copiedTab === activeTab
                  ? 'border-[#0D7A75] bg-[#E8F4F3] text-[#0D7A75]'
                  : 'border-[#DCE5E5] bg-white text-[#0F2A2E] hover:bg-[#F6F9F9]'
              }`}
            >
              {copiedTab === activeTab ? (
                <>
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Copy Text</span>
                </>
              )}
            </button>

            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] flex-1 md:flex-initial items-center justify-center gap-1.5 rounded-xl border border-[#C4E0DE] bg-[#E8F4F3] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#0D7A75] transition-colors hover:bg-[#D7ECEA] whitespace-nowrap shrink-0"
            >
              <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Share on WhatsApp</span>
            </a>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex min-h-[44px] w-full sm:w-auto flex-initial items-center justify-center gap-1.5 rounded-xl bg-[#0F2A2E] px-4 py-2 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-[#193F45] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Print / Save PDF</span>
            </button>
          </div>
        </div>

        {/* Rendered Clinical Document (Prints cleanly on A4) */}
        <article
          role="tabpanel"
          aria-label={
            activeTab === 'english'
              ? 'Hospital Discharge Summary (English)'
              : 'Patient Guide (Hindi)'
          }
          className={`print-sheet p-5 sm:p-7 ${
            isRegenerating ? 'opacity-60 transition-opacity' : ''
          }`}
        >
          {/* Formal A4 Header (Visible on Print and subtly on screen) */}
          <div className="mb-5 border-b-2 border-[#0D7A75] pb-3.5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#0F2A2E]">
                  {activeTab === 'english'
                    ? 'Hospital Discharge Summary'
                    : 'रोगी मार्गदर्शिका (छुट्टी के बाद देखभाल)'}
                </h1>
                <p className="mt-0.5 text-xs font-medium text-[#4B6367]">
                  Department of {specialty}
                  <span aria-hidden="true"> · </span>
                  {formattedDate}
                </p>
              </div>
              <span className="hidden print:inline text-xs font-semibold text-[#0D7A75]">
                DischAI Clinical Draft
              </span>
            </div>
          </div>

          <MarkdownDocument
            content={activeContent}
            isHindi={activeTab === 'hindi'}
          />

          {/* Print-only Signature Block */}
          <div className="hidden print:flex mt-12 pt-6 border-t border-[#C4D0D2] items-end justify-between text-[9.5pt] text-[#334155]">
            <div>
              <p className="font-semibold">Patient / Attendant Signature</p>
              <p className="mt-6 border-t border-[#64748B] w-48 pt-1 text-[8.5pt]">
                Name &amp; Date
              </p>
            </div>
            <div className="text-right">
              <p className="font-semibold">Treating Consultant / Doctor</p>
              <p className="mt-6 border-t border-[#64748B] w-52 pt-1 text-[8.5pt]">
                Signature, Name &amp; Reg. No.
              </p>
            </div>
          </div>
        </article>
      </section>
    </div>
  );
};
