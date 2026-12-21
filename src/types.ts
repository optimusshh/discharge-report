export const SPECIALTIES = [
  'General Medicine',
  'Surgery',
  'Orthopedics',
  'OBGYN',
  'Pediatrics',
  'ICU/Emergency',
] as const;

export type Specialty = (typeof SPECIALTIES)[number];

export const DISCHARGE_TYPES = [
  'Normal / Routine Discharge',
  'DAMA / LAMA',
  'Referred',
  'Transfer Out',
  'Absconded',
  'Death',
] as const;

export const PATIENT_CATEGORIES = [
  'General',
  'Private / Cash',
  'Ayushman Bharat (PM-JAY)',
  'CGHS',
  'ECHS',
  'TPA / Insurance',
  'Other',
] as const;

export const COMMON_INDIAN_HOSPITALS = [
  'All India Institute of Medical Sciences (AIIMS)',
  'Safdarjung Hospital, New Delhi',
  'PGIMER, Chandigarh',
  'CMC Vellore',
  'Apollo Hospitals',
  'Fortis Hospital',
  'Max Super Speciality Hospital',
  'Medanta — The Medicity',
  'Manipal Hospital',
  'Narayana Health',
  'Kokilaben Dhirubhai Ambani Hospital',
  'Lilavati Hospital & Research Centre',
  'Sir Ganga Ram Hospital',
  'KIMS Hospitals',
  'Aster DM Healthcare',
] as const;

export interface HospitalDetails {
  name: string;
  subtitle: string;
  address: string;
  contact: string;
  logoDataUrl: string;
  consultantName: string;
  qualificationRegNo: string;
  departmentUnit: string;
  preparedBy: string;
  approvedBy: string;
}

export interface PatientDetails {
  name: string;
  ageGender: string;
  crNo: string;
  admissionNo: string;
  ward: string;
  roomBed: string;
  patientCategory: string;
  fatherSpouseName: string;
  occupation: string;
  contactNo: string;
  address: string;
  stateCountry: string;
  admissionDate: string;
  dischargeDate: string;
  dischargeType: string;
  opdDays: string;
  followUpDate: string;
}

export const EMPTY_HOSPITAL_DETAILS: HospitalDetails = {
  name: '',
  subtitle: '',
  address: '',
  contact: '',
  logoDataUrl: '',
  consultantName: '',
  qualificationRegNo: '',
  departmentUnit: '',
  preparedBy: '',
  approvedBy: '',
};

export const EMPTY_PATIENT_DETAILS: PatientDetails = {
  name: '',
  ageGender: '',
  crNo: '',
  admissionNo: '',
  ward: '',
  roomBed: '',
  patientCategory: 'General',
  fatherSpouseName: '',
  occupation: '',
  contactNo: '',
  address: '',
  stateCountry: 'India',
  admissionDate: '',
  dischargeDate: '',
  dischargeType: 'Normal / Routine Discharge',
  opdDays: '',
  followUpDate: '',
};

export interface DischargeResult {
  corrected_transcript: string;
  english_discharge_summary: string;
  hindi_patient_guide: string;
}

export interface HistoryItem extends DischargeResult {
  id: string;
  title: string;
  specialty: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  hospitalDetails?: Partial<HospitalDetails>;
  patientDetails?: Partial<PatientDetails>;
}

export interface AuthStatus {
  username: string;
  configured: boolean;
  needsSetup: boolean;
  authenticated: boolean;
  authSource: 'env' | 'claimed' | 'none';
}

export interface AudioAttachment {
  blob: Blob;
  name: string;
  mimeType: string;
  durationSec?: number;
  url: string;
  source: 'recorded' | 'uploaded';
}

export type OutputTab = 'english' | 'hindi';
