export const SPECIALTIES = [
  'General Medicine',
  'Surgery',
  'Orthopedics',
  'OBGYN',
  'Pediatrics',
  'ICU/Emergency',
] as const;

export type Specialty = (typeof SPECIALTIES)[number];

export interface DischargeResult {
  corrected_transcript: string;
  english_discharge_summary: string;
  hindi_patient_guide: string;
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
