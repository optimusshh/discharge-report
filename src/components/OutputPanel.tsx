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
import type {
  DischargeResult,
  HospitalDetails,
  OutputTab,
  PatientDetails,
  Specialty,
} from '../types';
import { MarkdownDocument } from './MarkdownDocument';

interface OutputPanelProps {
  specialty: Specialty;
  hospital: HospitalDetails;
  patient: PatientDetails;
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

function formatDisplayDate(isoDate?: string): string {
  if (!isoDate) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  return isoDate;
}

function isSafeLogoDataUrl(url?: string): boolean {
  if (!url) return false;
  return (
    url.length <= 170_000 &&
    /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(url)
  );
}

const ProformaField: React.FC<{ label: string; value?: string; mono?: boolean }> = ({
  label,
  value,
  mono = false,
}) => (
  <div className="min-w-0 leading-snug">
    <span className="font-semibold text-[#0F2A2E]">{label}: </span>
    <span className={`text-[#1D393D] ${mono ? 'font-mono tabular-nums text-[12px] print:text-[8.8pt]' : ''}`}>
      {value && value.trim() ? value.trim() : '—'}
    </span>
  </div>
);

export const OutputPanel: React.FC<OutputPanelProps> = ({
  specialty,
  hospital,
  patient,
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

  const printTimestamp = useMemo(
    () =>
      new Date().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }),
    [result]
  );

  const formattedDate = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const shareText = useMemo(() => {
    if (!activeContent) return '';
    const lines: string[] = [];

    if (hospital.name.trim()) lines.push(hospital.name.trim());
    if (hospital.subtitle.trim()) lines.push(hospital.subtitle.trim());
    if (hospital.address.trim() || hospital.contact.trim()) {
      lines.push(
        [hospital.address.trim(), hospital.contact.trim() ? `Ph: ${hospital.contact.trim()}` : '']
          .filter(Boolean)
          .join(' | ')
      );
    }

    lines.push(
      activeTab === 'english'
        ? `Department of ${specialty} — Discharge Summary`
        : `विभाग: ${specialty} — रोगी मार्गदर्शिका (छुट्टी के बाद देखभाल)`
    );

    const pMeta: string[] = [];
    if (patient.name.trim()) pMeta.push(`Patient: ${patient.name.trim()}`);
    if (patient.ageGender.trim()) pMeta.push(`Age/Sex: ${patient.ageGender.trim()}`);
    if (patient.crNo.trim()) pMeta.push(`CR/UHID: ${patient.crNo.trim()}`);
    if (patient.admissionNo.trim()) pMeta.push(`IPD: ${patient.admissionNo.trim()}`);
    if (patient.admissionDate) pMeta.push(`D.O.A.: ${formatDisplayDate(patient.admissionDate)}`);
    if (patient.dischargeDate) pMeta.push(`D.O.D.: ${formatDisplayDate(patient.dischargeDate)}`);
    if (hospital.consultantName.trim()) pMeta.push(`Consultant: ${hospital.consultantName.trim()}`);
    if (pMeta.length > 0) lines.push(pMeta.join(' | '));

    const header = `${lines.join('\n')}\n\n`;
    const body = stripMarkdownForShare(activeContent);
    const footer =
      activeTab === 'english'
        ? '\n\n— Generated with DischAI (Verify before clinical signing)'
        : '\n\n— DischAI द्वारा तैयार (कृपया डॉक्टर से सलाह लेकर ही दवाइयाँ लें)';
    return `${header}${body}${footer}`;
  }, [activeContent, activeTab, hospital, patient, specialty]);

  const whatsappHref = useMemo(() => {
    if (!shareText) return '#';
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

  const hasValidLogo = isSafeLogoDataUrl(hospital.logoDataUrl);
  const runningHeader = [
    patient.name.trim(),
    patient.crNo.trim() ? `CR: ${patient.crNo.trim()}` : '',
    patient.admissionNo.trim() ? `AdmNo.: ${patient.admissionNo.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' / ');

  const wardDisplay = patient.ward.trim();
  const bedDisplay = patient.roomBed.trim();
  const deptUnitDisplay = hospital.departmentUnit.trim() || specialty;
  const approvedByDisplay =
    hospital.approvedBy.trim() || hospital.consultantName.trim();
  const preparedByDisplay = hospital.preparedBy.trim();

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
            Hospital-Ready Discharge Proforma
          </p>
          <h2 className="mt-2 text-xl font-bold tracking-tight text-[#0F2A2E]">
            Ready when you finish dictating
          </h2>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-[#4B6367]">
            Enter your hospital letterhead &amp; patient proforma on the left,
            then dictate, upload audio, or paste notes. DischAI places all
            hospital and patient details right at the top of your A4 PDF.
          </p>

          <ol className="mt-8 space-y-5 border-t border-[#E7EEEE] pt-6">
            <li className="flex items-start gap-3.5">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E8F4F3] font-mono text-xs font-semibold text-[#0D7A75]">
                1
              </span>
              <div>
                <h3 className="text-sm font-semibold text-[#0F2A2E]">
                  Hospital Letterhead &amp; 3-Column Patient Proforma
                </h3>
                <p className="mt-0.5 text-sm text-[#4B6367]">
                  Logo, hospital name, Hindi subtitle, CR/IPD No., ward/bed,
                  D.O.A./D.O.D., consultant, and discharge type print cleanly on
                  top.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3.5">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E8F4F3] font-mono text-xs font-semibold text-[#0D7A75]">
                2
              </span>
              <div>
                <h3 className="text-sm font-semibold text-[#0F2A2E]">
                  Verified Clinical Transcript &amp; Formal Summary
                </h3>
                <p className="mt-0.5 text-sm text-[#4B6367]">
                  Edit any drug name or dose first, then print with generic-salt
                  medication tables and dual doctor signature lines.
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
                  dosing, diet precautions, and emergency warning signs.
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
          rows={4}
          disabled={isRegenerating || isGenerating}
          className="mt-3 w-full resize-y rounded-xl border border-[#DCE5E5] bg-[#F6F9F9] px-3.5 py-3 text-sm leading-relaxed text-[#0F2A2E] focus:border-[#0D7A75] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D7A75]/20 disabled:opacity-60"
        />
        <p className="mt-2 text-xs text-[#667E82]">
          {isTranscriptModified
            ? 'Edits detected. Tap "Apply Edits & Regenerate" to refresh both documents below.'
            : 'Verify any drug name, salt, lab value, or dose above. Proforma edits on the left update the letterhead live.'}
        </p>
      </section>

      {/* Step 2: Dual Output Tabs + Printable A4 Hospital Document */}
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
            {hospital.name.trim() || `Department of ${specialty}`}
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

        {/* Rendered A4 Clinical Document */}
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
          {/* Thin top running identifier (print & subtle screen) */}
          {runningHeader && (
            <div className="mb-2 text-right font-mono text-[11px] text-[#4B6367] print:text-[7.5pt] print:text-[#374151]">
              {runningHeader}
            </div>
          )}

          {/* Official Hospital Letterhead */}
          <div className="border-b border-[#0F2A2E] pb-3.5">
            <div className="flex items-center justify-center gap-4">
              {hasValidLogo && (
                <img
                  src={hospital.logoDataUrl}
                  alt={hospital.name ? `${hospital.name} logo` : 'Hospital logo'}
                  className="h-16 w-16 sm:h-[72px] sm:w-[72px] shrink-0 object-contain print:h-16 print:w-16"
                />
              )}
              <div className={hasValidLogo ? 'text-center' : 'text-center w-full'}>
                <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-[#0F2A2E] print:text-[16pt]">
                  {hospital.name.trim() || 'Hospital Discharge Summary'}
                </h1>
                {hospital.subtitle.trim() && (
                  <p className="font-hindi mt-0.5 text-sm sm:text-base font-semibold text-[#1D393D] print:text-[11.5pt]">
                    {hospital.subtitle.trim()}
                  </p>
                )}
                {(hospital.address.trim() || hospital.contact.trim()) && (
                  <p className="mt-1 text-xs font-medium text-[#334E52] print:text-[9pt]">
                    {[
                      hospital.address.trim(),
                      hospital.contact.trim()
                        ? `Ph: ${hospital.contact.trim()}`
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Department + Document Title */}
          <div className="mt-3 mb-3.5 text-center">
            <p className="text-xs sm:text-sm font-semibold text-[#0F2A2E] print:text-[10.5pt]">
              Department of {specialty}
            </p>
            <p className="mt-0.5 inline-block border-b border-[#0F2A2E] text-sm font-bold text-[#0F2A2E] print:text-[10.5pt]">
              {activeTab === 'english'
                ? 'Discharge Summary'
                : 'रोगी मार्गदर्शिका (छुट्टी के बाद देखभाल)'}
            </p>
          </div>

          {/* AIIMS-style 3-column Patient Proforma Grid (English) or Compact Patient Bar (Hindi) */}
          {activeTab === 'english' ? (
            <div className="proforma-grid mb-5 grid grid-cols-1 gap-x-5 gap-y-2 border-y border-[#9FB1B3] bg-[#F8FBFB] px-3.5 py-3 text-[12.5px] sm:grid-cols-2 lg:grid-cols-3 print:bg-white print:px-0 print:py-2.5 print:text-[8.8pt] print:gap-y-1.5">
              {/* Column 1 */}
              <div className="space-y-1.5">
                <ProformaField label="CR No. / UHID" value={patient.crNo} mono />
                <ProformaField label="Admission No." value={patient.admissionNo} mono />
                <ProformaField label="Ward" value={wardDisplay} />
                <ProformaField label="Discharge Type" value={patient.dischargeType} />
                <ProformaField label="Contact No." value={patient.contactNo} mono />
                <ProformaField
                  label="D.O.A."
                  value={formatDisplayDate(patient.admissionDate)}
                  mono
                />
                {patient.opdDays.trim() && (
                  <ProformaField label="OPD Days" value={patient.opdDays} />
                )}
              </div>

              {/* Column 2 */}
              <div className="space-y-1.5">
                <ProformaField label="Name" value={patient.name} />
                <ProformaField label="Department Unit" value={deptUnitDisplay} />
                <ProformaField label="Room / Bed" value={bedDisplay} />
                <ProformaField
                  label="Father / Spouse Name"
                  value={patient.fatherSpouseName}
                />
                <ProformaField label="Address" value={patient.address} />
                <ProformaField
                  label="D.O.D."
                  value={formatDisplayDate(patient.dischargeDate)}
                  mono
                />
              </div>

              {/* Column 3 */}
              <div className="space-y-1.5">
                <ProformaField label="Age / Gender" value={patient.ageGender} />
                <ProformaField
                  label="Consultant / Faculty"
                  value={hospital.consultantName}
                />
                <ProformaField
                  label="Patient Category"
                  value={patient.patientCategory}
                />
                <ProformaField label="Occupation" value={patient.occupation} />
                <ProformaField label="State / Country" value={patient.stateCountry} />
                <ProformaField label="D.O. Print Report" value={printTimestamp} mono />
              </div>
            </div>
          ) : (
            <div className="mb-5 grid grid-cols-1 gap-x-5 gap-y-1.5 border-y border-[#9FB1B3] bg-[#F8FBFB] px-3.5 py-2.5 text-[13px] sm:grid-cols-2 print:bg-white print:px-0 print:text-[9.2pt]">
              <ProformaField label="रोगी का नाम (Name)" value={patient.name} />
              <ProformaField label="उम्र / लिंग (Age / Sex)" value={patient.ageGender} />
              <ProformaField
                label="परामर्श चिकित्सक (Doctor)"
                value={hospital.consultantName}
              />
              <ProformaField
                label="छुट्टी की तारीख (D.O.D.)"
                value={formatDisplayDate(patient.dischargeDate) || formattedDate}
                mono
              />
              {patient.followUpDate && (
                <ProformaField
                  label="दोबारा दिखाने की तारीख (Follow-up)"
                  value={formatDisplayDate(patient.followUpDate)}
                  mono
                />
              )}
              {patient.crNo.trim() && (
                <ProformaField label="CR / UHID No." value={patient.crNo} mono />
              )}
            </div>
          )}

          {/* Clinical Summary / Hindi Guide Markdown Body */}
          <MarkdownDocument
            content={activeContent}
            isHindi={activeTab === 'hindi'}
          />

          {/* Follow-up Meta Line (if Follow-up Date or OPD Days given) */}
          {activeTab === 'english' &&
            (patient.followUpDate || patient.opdDays.trim() || hospital.consultantName.trim()) && (
              <div className="mt-5 grid grid-cols-1 gap-1 border-t border-[#DCE5E5] pt-3 text-[12.5px] sm:grid-cols-2 print:text-[9pt]">
                {patient.followUpDate && (
                  <ProformaField
                    label="Follow Up On"
                    value={formatDisplayDate(patient.followUpDate)}
                    mono
                  />
                )}
                {hospital.consultantName.trim() && (
                  <ProformaField
                    label="Discharge / Follow-up By"
                    value={hospital.consultantName}
                  />
                )}
                {patient.opdDays.trim() && (
                  <ProformaField label="OPD Days" value={patient.opdDays} />
                )}
              </div>
            )}

          {/* Dual Signature Block (Matches AIIMS Page 2 layout) */}
          <div className="signature-row mt-8 pt-4 border-t border-[#9FB1B3] grid grid-cols-2 gap-6 text-xs text-[#1D393D] print:mt-10 print:text-[9.2pt]">
            <div>
              <p className="font-semibold text-[#0F2A2E]">
                {activeTab === 'english'
                  ? 'Summary Prepared By'
                  : 'मरीज / परिजन के हस्ताक्षर'}
              </p>
              <div className="mt-8 border-t border-[#9FB1B3] pt-1.5 max-w-[220px]">
                <p className="font-medium text-[#0F2A2E]">
                  {activeTab === 'english'
                    ? preparedByDisplay || 'Signature & Name'
                    : 'Name & Date'}
                </p>
              </div>
            </div>

            <div className="text-right flex flex-col items-end">
              <p className="font-semibold text-[#0F2A2E]">
                {activeTab === 'english'
                  ? 'Summary Approved By'
                  : 'चिकित्सक के हस्ताक्षर'}
              </p>
              <div className="mt-8 border-t border-[#9FB1B3] pt-1.5 w-full max-w-[240px]">
                <p className="font-semibold text-[#0F2A2E]">
                  {approvedByDisplay || 'Treating Consultant / Doctor'}
                </p>
                {hospital.qualificationRegNo.trim() && (
                  <p className="mt-0.5 text-[11px] text-[#4B6367] print:text-[8.2pt]">
                    {hospital.qualificationRegNo.trim()}
                  </p>
                )}
              </div>
            </div>
          </div>

          <p className="hidden print:block mt-6 text-[7.5pt] text-[#64748B]">
            Generated with DischAI · Clinical draft — verify all details before signing.
          </p>
        </article>
      </section>
    </div>
  );
};
