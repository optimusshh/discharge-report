import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  SPECIALTIES,
  type DischargeResult,
  type HistoryItem,
  type HospitalDetails,
  type PatientDetails,
} from '../types';

const ALLOWED_SPECIALTIES = new Set<string>(SPECIALTIES);

function clamp(val: string | undefined, max: number): string {
  return (val ?? '').trim().slice(0, max);
}

function cleanHospitalMap(h: HospitalDetails): Record<string, string> {
  return {
    name: clamp(h.name, 160),
    subtitle: clamp(h.subtitle, 160),
    address: clamp(h.address, 260),
    contact: clamp(h.contact, 80),
    consultantName: clamp(h.consultantName, 120),
    qualificationRegNo: clamp(h.qualificationRegNo, 120),
    departmentUnit: clamp(h.departmentUnit, 120),
    preparedBy: clamp(h.preparedBy, 120),
    approvedBy: clamp(h.approvedBy, 120),
  };
}

function cleanPatientMap(p: PatientDetails): Record<string, string> {
  return {
    name: clamp(p.name, 120),
    ageGender: clamp(p.ageGender, 40),
    crNo: clamp(p.crNo, 60),
    admissionNo: clamp(p.admissionNo, 60),
    ward: clamp(p.ward, 60),
    roomBed: clamp(p.roomBed, 60),
    patientCategory: clamp(p.patientCategory, 60),
    fatherSpouseName: clamp(p.fatherSpouseName, 120),
    occupation: clamp(p.occupation, 80),
    contactNo: clamp(p.contactNo, 40),
    address: clamp(p.address, 240),
    stateCountry: clamp(p.stateCountry, 80),
    admissionDate: clamp(p.admissionDate, 30),
    dischargeDate: clamp(p.dischargeDate, 30),
    dischargeType: clamp(p.dischargeType, 60),
    opdDays: clamp(p.opdDays, 80),
    followUpDate: clamp(p.followUpDate, 30),
  };
}

function deriveSummaryTitle(
  englishSummary: string,
  transcript: string,
  specialty: string,
  patient: PatientDetails
): string {
  const patientName = patient.name.trim();
  const diagMatch = englishSummary.match(
    /##\s*Final Diagnosis\s*\n+([\s\S]*?)(?:\n+##|\s*$)/i
  );
  const diagLine = diagMatch?.[1]
    ?.split('\n')
    .map((line) => line.replace(/^[-*•\d.)\s]+/, '').replace(/\*\*/g, '').trim())
    .find((line) => line.length > 0 && !/^not specified$/i.test(line));

  if (patientName && diagLine) return `${patientName} — ${diagLine}`.slice(0, 120);
  if (patientName) return `${patientName} (${specialty})`.slice(0, 120);
  if (diagLine) return diagLine.slice(0, 120);

  const clean = transcript.replace(/\s+/g, ' ').trim();
  if (clean) return (clean.length > 72 ? `${clean.slice(0, 72).trim()}...` : clean).slice(0, 120);
  return `${specialty} Discharge Summary`.slice(0, 120);
}

function toIsoString(val: unknown): string {
  if (val && typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export async function upsertUserProfile(user: User): Promise<void> {
  const uid = user.uid;
  const email = (user.email || '').trim().slice(0, 254);
  if (!uid || !email) return;

  const ref = doc(db, 'users', uid);
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(ref);
    const displayName = clamp(user.displayName || email.split('@')[0], 120);
    const photoURL = clamp(user.photoURL || '', 500);

    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        email,
        displayName,
        photoURL,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        photoURL,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadCloudHospitalProfile(
  uid: string
): Promise<Partial<HospitalDetails> | null> {
  const path = `users/${uid}/hospitalProfile/default`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'hospitalProfile', 'default'));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    return {
      name: typeof data.name === 'string' ? data.name : '',
      subtitle: typeof data.subtitle === 'string' ? data.subtitle : '',
      address: typeof data.address === 'string' ? data.address : '',
      contact: typeof data.contact === 'string' ? data.contact : '',
      consultantName: typeof data.consultantName === 'string' ? data.consultantName : '',
      qualificationRegNo:
        typeof data.qualificationRegNo === 'string' ? data.qualificationRegNo : '',
      departmentUnit: typeof data.departmentUnit === 'string' ? data.departmentUnit : '',
      preparedBy: typeof data.preparedBy === 'string' ? data.preparedBy : '',
      approvedBy: typeof data.approvedBy === 'string' ? data.approvedBy : '',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCloudHospitalProfile(
  uid: string,
  hospital: HospitalDetails
): Promise<void> {
  const path = `users/${uid}/hospitalProfile/default`;
  try {
    const ref = doc(db, 'users', uid, 'hospitalProfile', 'default');
    const snap = await getDoc(ref);
    const cleaned = cleanHospitalMap(hospital);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        ...cleaned,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...cleaned,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listCloudSummaries(uid: string): Promise<HistoryItem[]> {
  const path = `users/${uid}/summaries`;
  try {
    const q = query(
      collection(db, 'users', uid, 'summaries'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          title: String(data.title || 'Discharge Summary'),
          specialty: String(data.specialty || 'General Medicine'),
          createdBy: String(data.createdBy || ''),
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
          corrected_transcript: String(data.corrected_transcript || ''),
          english_discharge_summary: String(data.english_discharge_summary || ''),
          hindi_patient_guide: String(data.hindi_patient_guide || ''),
          hospitalDetails:
            data.hospitalDetails && typeof data.hospitalDetails === 'object'
              ? (data.hospitalDetails as Partial<HospitalDetails>)
              : undefined,
          patientDetails:
            data.patientDetails && typeof data.patientDetails === 'object'
              ? (data.patientDetails as Partial<PatientDetails>)
              : undefined,
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 50);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudSummary(params: {
  uid: string;
  createdBy: string;
  specialty: string;
  result: DischargeResult;
  hospital: HospitalDetails;
  patient: PatientDetails;
  existingId?: string | null;
}): Promise<HistoryItem> {
  const { result, hospital, patient, existingId } = params;
  const uid = auth.currentUser?.uid || params.uid;
  const specialty = ALLOWED_SPECIALTIES.has(params.specialty)
    ? params.specialty
    : 'General Medicine';
  const title = deriveSummaryTitle(
    result.english_discharge_summary,
    result.corrected_transcript,
    specialty,
    patient
  );
  const createdBy =
    clamp(params.createdBy, 120) ||
    clamp(auth.currentUser?.email || '', 120) ||
    'doctor';
  const corrected_transcript = clamp(result.corrected_transcript, 35000);
  const english_discharge_summary = clamp(result.english_discharge_summary, 45000);
  const hindi_patient_guide = clamp(result.hindi_patient_guide, 45000);
  const hospitalDetails = cleanHospitalMap(hospital);
  const patientDetails = cleanPatientMap(patient);

  const summaryId =
    existingId && /^[a-zA-Z0-9_-]{1,128}$/.test(existingId)
      ? existingId
      : crypto.randomUUID();
  const path = `users/${uid}/summaries/${summaryId}`;
  const ref = doc(db, 'users', uid, 'summaries', summaryId);
  const nowIso = new Date().toISOString();

  try {
    if (existingId && existingId === summaryId) {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          title,
          specialty,
          corrected_transcript,
          english_discharge_summary,
          hindi_patient_guide,
          hospitalDetails,
          patientDetails,
          updatedAt: serverTimestamp(),
        });
        const prev = snap.data() as Record<string, unknown>;
        return {
          id: summaryId,
          title,
          specialty,
          createdBy: String(prev.createdBy || createdBy),
          createdAt: toIsoString(prev.createdAt),
          updatedAt: nowIso,
          corrected_transcript,
          english_discharge_summary,
          hindi_patient_guide,
          hospitalDetails,
          patientDetails,
        };
      }
    }

    await setDoc(ref, {
      ownerId: uid,
      title,
      specialty,
      createdBy,
      corrected_transcript,
      english_discharge_summary,
      hindi_patient_guide,
      hospitalDetails,
      patientDetails,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      id: summaryId,
      title,
      specialty,
      createdBy,
      createdAt: nowIso,
      updatedAt: nowIso,
      corrected_transcript,
      english_discharge_summary,
      hindi_patient_guide,
      hospitalDetails,
      patientDetails,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudSummary(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/summaries/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'summaries', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
