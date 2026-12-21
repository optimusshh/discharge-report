import React, { useRef, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  RotateCcw,
  Trash2,
  UserRound,
} from 'lucide-react';
import {
  COMMON_INDIAN_HOSPITALS,
  DISCHARGE_TYPES,
  EMPTY_PATIENT_DETAILS,
  PATIENT_CATEGORIES,
  type HospitalDetails,
  type PatientDetails,
  type Specialty,
} from '../types';

interface ProformaFormProps {
  specialty: Specialty;
  hospital: HospitalDetails;
  onHospitalChange: (next: HospitalDetails) => void;
  patient: PatientDetails;
  onPatientChange: (next: PatientDetails) => void;
  disabled?: boolean;
}

const INPUT_CLASS =
  'mt-1 min-h-[42px] w-full rounded-xl border border-[#DCE5E5] bg-[#F6F9F9] px-3 py-2 text-sm text-[#0F2A2E] placeholder:text-[#7D9396] focus:border-[#0D7A75] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D7A75]/20 disabled:opacity-60';

const LABEL_CLASS = 'block text-xs font-semibold text-[#334E52]';

function resizeLogoToPngDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read logo image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxDim = 220;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process logo image.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/png', 0.9);
        if (dataUrl.length > 160_000) {
          reject(new Error('Logo image is too large. Please pick a simpler PNG or JPG logo.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const ProformaForm: React.FC<ProformaFormProps> = ({
  specialty,
  hospital,
  onHospitalChange,
  patient,
  onPatientChange,
  disabled = false,
}) => {
  const [hospitalOpen, setHospitalOpen] = useState(!hospital.name.trim());
  const [patientOpen, setPatientOpen] = useState(true);
  const [morePatientOpen, setMorePatientOpen] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const updateHospital = <K extends keyof HospitalDetails>(
    key: K,
    value: HospitalDetails[K]
  ) => {
    onHospitalChange({ ...hospital, [key]: value });
  };

  const updatePatient = <K extends keyof PatientDetails>(
    key: K,
    value: PatientDetails[K]
  ) => {
    onPatientChange({ ...patient, [key]: value });
  };

  const hasPatientData = Boolean(
    patient.name.trim() ||
      patient.ageGender.trim() ||
      patient.crNo.trim() ||
      patient.admissionNo.trim() ||
      patient.ward.trim() ||
      patient.roomBed.trim() ||
      patient.contactNo.trim() ||
      patient.address.trim() ||
      patient.fatherSpouseName.trim() ||
      patient.admissionDate ||
      patient.dischargeDate ||
      patient.followUpDate
  );

  const handleLogoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setLogoError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setLogoError('Please upload a PNG, JPG, or WebP logo image.');
      return;
    }

    if (file.size > 3 * 1024 * 1024) {
      setLogoError('Logo image must be under 3 MB.');
      return;
    }

    try {
      const dataUrl = await resizeLogoToPngDataUrl(file);
      updateHospital('logoDataUrl', dataUrl);
    } catch (err: unknown) {
      setLogoError(
        err instanceof Error ? err.message : 'Could not load logo image.'
      );
    }
  };

  const hospitalSummary = [
    hospital.name.trim(),
    hospital.consultantName.trim(),
  ]
    .filter(Boolean)
    .join(' · ');

  const patientSummary = [
    patient.name.trim(),
    patient.ageGender.trim(),
    patient.crNo.trim() || patient.admissionNo.trim(),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="space-y-4">
      {/* Hospital & Consultant Details */}
      <section
        aria-label="Hospital and consultant details"
        className="rounded-2xl border border-[#DCE5E5] bg-white shadow-[0_1px_2px_rgba(15,42,46,0.03)] overflow-hidden"
      >
        <button
          type="button"
          onClick={() => setHospitalOpen((v) => !v)}
          aria-expanded={hospitalOpen}
          className="flex min-h-[54px] w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-[#F6F9F9] cursor-pointer"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#E8F4F3] text-[#0D7A75]">
              <Building2 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#0F2A2E]">
                Hospital &amp; Consultant Details
              </h2>
              <p className="truncate text-xs text-[#667E82]">
                {hospitalSummary || 'Printed as PDF letterhead (saved locally)'}
              </p>
            </div>
          </div>
          {hospitalOpen ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-[#4B6367]" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-[#4B6367]" aria-hidden="true" />
          )}
        </button>

        {hospitalOpen && (
          <div className="border-t border-[#E7EEEE] px-5 py-4 space-y-3.5">
            {/* Hospital Logo Upload + Name Bar */}
            <div className="flex items-start gap-3">
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleLogoFile}
                className="hidden"
                aria-label="Upload hospital logo"
              />
              {hospital.logoDataUrl ? (
                <div className="relative shrink-0">
                  <img
                    src={hospital.logoDataUrl}
                    alt="Hospital logo preview"
                    className="h-14 w-14 rounded-xl border border-[#DCE5E5] bg-white object-contain p-1"
                  />
                  <button
                    type="button"
                    onClick={() => updateHospital('logoDataUrl', '')}
                    aria-label="Remove hospital logo"
                    className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-[#DCE5E5] bg-white text-[#667E82] shadow-xs hover:text-[#C93A3A] cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  disabled={disabled}
                  className="flex h-14 w-14 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed border-[#B7CCCC] bg-[#F6F9F9] text-[10px] font-semibold text-[#4B6367] transition-colors hover:border-[#0D7A75] hover:bg-[#E8F4F3]/60 hover:text-[#0D7A75] cursor-pointer"
                  title="Upload hospital logo (PNG, JPG, WebP)"
                >
                  <ImagePlus className="h-4 w-4" aria-hidden="true" />
                  <span>Logo</span>
                </button>
              )}

              <div className="min-w-0 flex-1">
                <label htmlFor="hospital-name" className={LABEL_CLASS}>
                  Hospital / Nursing Home Name
                </label>
                <input
                  id="hospital-name"
                  type="text"
                  list="indian-hospitals-list"
                  value={hospital.name}
                  onChange={(e) => updateHospital('name', e.target.value)}
                  disabled={disabled}
                  placeholder="Type or select any hospital name"
                  className={INPUT_CLASS}
                />
                <datalist id="indian-hospitals-list">
                  {COMMON_INDIAN_HOSPITALS.map((h) => (
                    <option key={h} value={h} />
                  ))}
                </datalist>
              </div>
            </div>

            {logoError && (
              <p className="text-xs text-[#9A2525]" role="alert">
                {logoError}
              </p>
            )}

            <div>
              <label htmlFor="hospital-subtitle" className={LABEL_CLASS}>
                Hindi Name / Subtitle <span className="font-normal text-[#7D9396]">(optional)</span>
              </label>
              <input
                id="hospital-subtitle"
                type="text"
                value={hospital.subtitle}
                onChange={(e) => updateHospital('subtitle', e.target.value)}
                disabled={disabled}
                placeholder="e.g., अखिल भारतीय आयुर्विज्ञान संस्थान"
                className={`${INPUT_CLASS} font-hindi`}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="hospital-address" className={LABEL_CLASS}>
                  Hospital Address
                </label>
                <input
                  id="hospital-address"
                  type="text"
                  value={hospital.address}
                  onChange={(e) => updateHospital('address', e.target.value)}
                  disabled={disabled}
                  placeholder="City, PIN, State, India"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label htmlFor="hospital-contact" className={LABEL_CLASS}>
                  Hospital Contact No.
                </label>
                <input
                  id="hospital-contact"
                  type="text"
                  value={hospital.contact}
                  onChange={(e) => updateHospital('contact', e.target.value)}
                  disabled={disabled}
                  placeholder="e.g., 0261-2458900"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label htmlFor="department-unit" className={LABEL_CLASS}>
                  Department / Unit
                </label>
                <input
                  id="department-unit"
                  type="text"
                  value={hospital.departmentUnit}
                  onChange={(e) => updateHospital('departmentUnit', e.target.value)}
                  disabled={disabled}
                  placeholder={`e.g., ${specialty} (Unit 2)`}
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label htmlFor="consultant-name" className={LABEL_CLASS}>
                  Treating Consultant / Faculty
                </label>
                <input
                  id="consultant-name"
                  type="text"
                  value={hospital.consultantName}
                  onChange={(e) => updateHospital('consultantName', e.target.value)}
                  disabled={disabled}
                  placeholder="e.g., Dr. Rajesh V. Sharma"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label htmlFor="consultant-reg" className={LABEL_CLASS}>
                  Qualification &amp; Reg. No.
                </label>
                <input
                  id="consultant-reg"
                  type="text"
                  value={hospital.qualificationRegNo}
                  onChange={(e) =>
                    updateHospital('qualificationRegNo', e.target.value)
                  }
                  disabled={disabled}
                  placeholder="e.g., MBBS, MS | G-34821"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label htmlFor="prepared-by" className={LABEL_CLASS}>
                  Summary Prepared By
                </label>
                <input
                  id="prepared-by"
                  type="text"
                  value={hospital.preparedBy}
                  onChange={(e) => updateHospital('preparedBy', e.target.value)}
                  disabled={disabled}
                  placeholder="Resident / Doctor name"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label htmlFor="approved-by" className={LABEL_CLASS}>
                  Summary Approved By
                </label>
                <input
                  id="approved-by"
                  type="text"
                  value={hospital.approvedBy}
                  onChange={(e) => updateHospital('approvedBy', e.target.value)}
                  disabled={disabled}
                  placeholder="Defaults to Consultant"
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Patient & Admission Details (Proforma) */}
      <section
        aria-label="Patient and admission proforma"
        className="rounded-2xl border border-[#DCE5E5] bg-white shadow-[0_1px_2px_rgba(15,42,46,0.03)] overflow-hidden"
      >
        <div className="flex items-center justify-between gap-2 px-5 py-3.5">
          <button
            type="button"
            onClick={() => setPatientOpen((v) => !v)}
            aria-expanded={patientOpen}
            className="flex min-h-[36px] min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#E8F4F3] text-[#0D7A75]">
              <UserRound className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#0F2A2E]">
                Patient &amp; Admission Proforma
              </h2>
              <p className="truncate text-xs text-[#667E82]">
                {patientSummary || 'Optional — prints in top 3-column grid'}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            {hasPatientData && (
              <button
                type="button"
                onClick={() => onPatientChange(EMPTY_PATIENT_DETAILS)}
                title="Clear patient fields for next case"
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-[#667E82] hover:bg-[#F6F9F9] hover:text-[#C93A3A] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Clear</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setPatientOpen((v) => !v)}
              aria-label={patientOpen ? 'Collapse patient details' : 'Expand patient details'}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#4B6367] hover:bg-[#F6F9F9] cursor-pointer"
            >
              {patientOpen ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {patientOpen && (
          <div className="border-t border-[#E7EEEE] px-5 py-4 space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="patient-name" className={LABEL_CLASS}>
                  Patient Full Name
                </label>
                <input
                  id="patient-name"
                  type="text"
                  value={patient.name}
                  onChange={(e) => updatePatient('name', e.target.value)}
                  disabled={disabled}
                  placeholder="Full name"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label htmlFor="patient-age-gender" className={LABEL_CLASS}>
                  Age &amp; Gender
                </label>
                <input
                  id="patient-age-gender"
                  type="text"
                  value={patient.ageGender}
                  onChange={(e) => updatePatient('ageGender', e.target.value)}
                  disabled={disabled}
                  placeholder="e.g., 47 Yr / F"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label htmlFor="patient-cr" className={LABEL_CLASS}>
                  CR No. / UHID
                </label>
                <input
                  id="patient-cr"
                  type="text"
                  value={patient.crNo}
                  onChange={(e) => updatePatient('crNo', e.target.value)}
                  disabled={disabled}
                  placeholder="e.g., 379132402072542"
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                />
              </div>

              <div>
                <label htmlFor="patient-ipd" className={LABEL_CLASS}>
                  Admission / IPD No.
                </label>
                <input
                  id="patient-ipd"
                  type="text"
                  value={patient.admissionNo}
                  onChange={(e) => updatePatient('admissionNo', e.target.value)}
                  disabled={disabled}
                  placeholder="e.g., IPD-2026-0842"
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                />
              </div>

              <div>
                <label htmlFor="patient-ward" className={LABEL_CLASS}>
                  Ward
                </label>
                <input
                  id="patient-ward"
                  type="text"
                  value={patient.ward}
                  onChange={(e) => updatePatient('ward', e.target.value)}
                  disabled={disabled}
                  placeholder="e.g., D4 Ward"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label htmlFor="patient-bed" className={LABEL_CLASS}>
                  Room / Bed No.
                </label>
                <input
                  id="patient-bed"
                  type="text"
                  value={patient.roomBed}
                  onChange={(e) => updatePatient('roomBed', e.target.value)}
                  disabled={disabled}
                  placeholder="e.g., Cubicle 4083 / Bed 21"
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label htmlFor="patient-doa" className={LABEL_CLASS}>
                  Date of Admission (D.O.A.)
                </label>
                <input
                  id="patient-doa"
                  type="date"
                  value={patient.admissionDate}
                  onChange={(e) => updatePatient('admissionDate', e.target.value)}
                  disabled={disabled}
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label htmlFor="patient-dod" className={LABEL_CLASS}>
                  Date of Discharge (D.O.D.)
                </label>
                <input
                  id="patient-dod"
                  type="date"
                  value={patient.dischargeDate}
                  onChange={(e) => updatePatient('dischargeDate', e.target.value)}
                  disabled={disabled}
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label htmlFor="patient-discharge-type" className={LABEL_CLASS}>
                  Type of Discharge
                </label>
                <select
                  id="patient-discharge-type"
                  value={patient.dischargeType}
                  onChange={(e) => updatePatient('dischargeType', e.target.value)}
                  disabled={disabled}
                  className={INPUT_CLASS}
                >
                  {DISCHARGE_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="patient-category" className={LABEL_CLASS}>
                  Patient Category
                </label>
                <select
                  id="patient-category"
                  value={patient.patientCategory}
                  onChange={(e) =>
                    updatePatient('patientCategory', e.target.value)
                  }
                  disabled={disabled}
                  className={INPUT_CLASS}
                >
                  {PATIENT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Secondary proforma fields toggle */}
            <button
              type="button"
              onClick={() => setMorePatientOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0D7A75] hover:underline cursor-pointer"
            >
              <span>
                {morePatientOpen
                  ? 'Hide contact, address & follow-up fields'
                  : 'More proforma fields (father/spouse, phone, address, follow-up)'}
              </span>
              {morePatientOpen ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>

            {morePatientOpen && (
              <div className="grid grid-cols-1 gap-3 border-t border-[#E7EEEE] pt-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="patient-relative" className={LABEL_CLASS}>
                    Father / Spouse Name
                  </label>
                  <input
                    id="patient-relative"
                    type="text"
                    value={patient.fatherSpouseName}
                    onChange={(e) =>
                      updatePatient('fatherSpouseName', e.target.value)
                    }
                    disabled={disabled}
                    placeholder="Relative name"
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label htmlFor="patient-contact" className={LABEL_CLASS}>
                    Contact No.
                  </label>
                  <input
                    id="patient-contact"
                    type="tel"
                    value={patient.contactNo}
                    onChange={(e) => updatePatient('contactNo', e.target.value)}
                    disabled={disabled}
                    placeholder="Mobile number"
                    className={`${INPUT_CLASS} font-mono tabular-nums`}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="patient-address" className={LABEL_CLASS}>
                    Address
                  </label>
                  <input
                    id="patient-address"
                    type="text"
                    value={patient.address}
                    onChange={(e) => updatePatient('address', e.target.value)}
                    disabled={disabled}
                    placeholder="Village / Street, City, District"
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label htmlFor="patient-state" className={LABEL_CLASS}>
                    State / Country
                  </label>
                  <input
                    id="patient-state"
                    type="text"
                    value={patient.stateCountry}
                    onChange={(e) =>
                      updatePatient('stateCountry', e.target.value)
                    }
                    disabled={disabled}
                    placeholder="e.g., Telangana / India"
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label htmlFor="patient-occupation" className={LABEL_CLASS}>
                    Occupation
                  </label>
                  <input
                    id="patient-occupation"
                    type="text"
                    value={patient.occupation}
                    onChange={(e) => updatePatient('occupation', e.target.value)}
                    disabled={disabled}
                    placeholder="Optional"
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label htmlFor="patient-opd-days" className={LABEL_CLASS}>
                    OPD Days
                  </label>
                  <input
                    id="patient-opd-days"
                    type="text"
                    value={patient.opdDays}
                    onChange={(e) => updatePatient('opdDays', e.target.value)}
                    disabled={disabled}
                    placeholder="e.g., Tue, Thu, Sat"
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label htmlFor="patient-followup" className={LABEL_CLASS}>
                    Follow-up Date
                  </label>
                  <input
                    id="patient-followup"
                    type="date"
                    value={patient.followUpDate}
                    onChange={(e) =>
                      updatePatient('followUpDate', e.target.value)
                    }
                    disabled={disabled}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
