import { User } from 'firebase/auth';
import {
  Unsubscribe,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { ADMIN_BOOTSTRAP_EMAIL, OperationType, db, handleFirestoreError } from '../firebase';
import {
  AttendanceRecord,
  EmployeeProfile,
  LiveMeetingSession,
  VALIDATION_LIMITS,
} from '../types/attendance';
import { sanitizeField } from './attendance';

const EMPLOYEES_COLLECTION = 'employees';
const MEETING_SESSIONS_COLLECTION = 'meeting_sessions';
const CURRENT_SESSION_ID = 'current';
const ATTENDANCE_COLLECTION = 'attendance';
const ADMINS_COLLECTION = 'admins';

export async function checkIsAdminUser(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email === ADMIN_BOOTSTRAP_EMAIL) return true;

  const adminDocPath = `${ADMINS_COLLECTION}/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, ADMINS_COLLECTION, user.uid));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, adminDocPath);
  }
}

export function subscribeMeetingSession(
  onData: (session: LiveMeetingSession | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = `${MEETING_SESSIONS_COLLECTION}/${CURRENT_SESSION_ID}`;
  const ref = doc(db, MEETING_SESSIONS_COLLECTION, CURRENT_SESSION_ID);

  return onSnapshot(
    ref,
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      const data = snapshot.data() as Partial<LiveMeetingSession>;
      onData({
        sessionDate: data.sessionDate ?? '',
        status: data.status ?? 'SIAP',
        activeQrToken: data.activeQrToken ?? '',
        previousQrToken: data.previousQrToken ?? '',
        qrUpdatedAtMs: typeof data.qrUpdatedAtMs === 'number' ? data.qrUpdatedAtMs : 0,
        startedAt: data.startedAt ?? '',
        endedAt: data.endedAt ?? '',
        clockOverrideActive: Boolean(data.clockOverrideActive),
        clockOverrideHours:
          typeof data.clockOverrideHours === 'number' ? data.clockOverrideHours : 6,
        clockOverrideMinutes:
          typeof data.clockOverrideMinutes === 'number' ? data.clockOverrideMinutes : 0,
        clockOverrideSeconds:
          typeof data.clockOverrideSeconds === 'number' ? data.clockOverrideSeconds : 0,
        clockOverrideSetAtMs:
          typeof data.clockOverrideSetAtMs === 'number' ? data.clockOverrideSetAtMs : 0,
        clockOverrideLabel: data.clockOverrideLabel ?? '',
        wifiMode: data.wifiMode ?? 'AUTO',
        updatedBy: data.updatedBy ?? '',
      });
    },
    (error) => {
      if (onError) {
        onError(error);
        return;
      }
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function createMeetingSession(
  session: LiveMeetingSession
): Promise<void> {
  const path = `${MEETING_SESSIONS_COLLECTION}/${CURRENT_SESSION_ID}`;
  try {
    await setDoc(doc(db, MEETING_SESSIONS_COLLECTION, CURRENT_SESSION_ID), {
      ...session,
      clockOverrideLabel: sanitizeField(
        session.clockOverrideLabel,
        VALIDATION_LIMITS.MAX_LABEL_LENGTH
      ),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMeetingSession(
  uid: string,
  partial: Partial<Omit<LiveMeetingSession, 'updatedBy'>>
): Promise<void> {
  const path = `${MEETING_SESSIONS_COLLECTION}/${CURRENT_SESSION_ID}`;
  try {
    const sanitized: Record<string, unknown> = {
      ...partial,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    };
    if (typeof partial.clockOverrideLabel === 'string') {
      sanitized.clockOverrideLabel = sanitizeField(
        partial.clockOverrideLabel,
        VALIDATION_LIMITS.MAX_LABEL_LENGTH
      );
    }
    await updateDoc(doc(db, MEETING_SESSIONS_COLLECTION, CURRENT_SESSION_ID), sanitized);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchEmployeeProfileFromFirestore(
  uid: string
): Promise<EmployeeProfile | null> {
  const path = `${EMPLOYEES_COLLECTION}/${uid}`;
  try {
    const snap = await getDoc(doc(db, EMPLOYEES_COLLECTION, uid));
    if (!snap.exists()) return null;
    const data = snap.data() as {
      uid?: string;
      nama?: string;
      departemen?: string;
      jabatan?: string;
    };
    if (!data.nama || !data.departemen || !data.jabatan) return null;
    return {
      uid: data.uid ?? uid,
      nama: data.nama,
      departemen: data.departemen,
      jabatan: data.jabatan,
      savedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveEmployeeProfileToFirestore(
  uid: string,
  input: { nama: string; departemen: string; jabatan: string }
): Promise<EmployeeProfile> {
  const path = `${EMPLOYEES_COLLECTION}/${uid}`;
  const docRef = doc(db, EMPLOYEES_COLLECTION, uid);
  const nama = sanitizeField(input.nama, VALIDATION_LIMITS.MAX_NAME_LENGTH);
  const departemen = sanitizeField(input.departemen, VALIDATION_LIMITS.MAX_DEPT_LENGTH);
  const jabatan = sanitizeField(input.jabatan, VALIDATION_LIMITS.MAX_ROLE_LENGTH);

  try {
    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        nama,
        departemen,
        jabatan,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        uid,
        nama,
        departemen,
        jabatan,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      uid,
      nama,
      departemen,
      jabatan,
      savedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function mapAttendanceDoc(id: string, raw: Record<string, unknown>): AttendanceRecord {
  return {
    id,
    uid: typeof raw.uid === 'string' ? raw.uid : '',
    tanggal: typeof raw.tanggal === 'string' ? raw.tanggal : '',
    jam: typeof raw.jam === 'string' ? raw.jam : '',
    nama: typeof raw.nama === 'string' ? raw.nama : '',
    departemen: typeof raw.departemen === 'string' ? raw.departemen : '',
    jabatan: typeof raw.jabatan === 'string' ? raw.jabatan : '',
    status: raw.status === 'TERLAMBAT' ? 'TERLAMBAT' : 'HADIR',
    qrCode: typeof raw.qrCode === 'string' ? raw.qrCode : '',
    timestampMs: typeof raw.timestampMs === 'number' ? raw.timestampMs : 0,
  };
}

export function subscribeEmployeeAttendance(
  uid: string,
  onData: (records: AttendanceRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, ATTENDANCE_COLLECTION),
    where('uid', '==', uid),
    limit(60)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((docSnap) => mapAttendanceDoc(docSnap.id, docSnap.data()))
        .sort((a, b) => b.timestampMs - a.timestampMs);
      onData(list);
    },
    (error) => {
      if (onError) {
        onError(error);
        return;
      }
      handleFirestoreError(error, OperationType.LIST, ATTENDANCE_COLLECTION);
    }
  );
}

export function subscribeDailyAttendanceAdmin(
  dateKey: string,
  onData: (records: AttendanceRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, ATTENDANCE_COLLECTION),
    where('tanggal', '==', dateKey),
    limit(300)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((docSnap) => mapAttendanceDoc(docSnap.id, docSnap.data()))
        .sort((a, b) => b.timestampMs - a.timestampMs);
      onData(list);
    },
    (error) => {
      if (onError) {
        onError(error);
        return;
      }
      handleFirestoreError(error, OperationType.LIST, ATTENDANCE_COLLECTION);
    }
  );
}

function hashProfileIdentity(nama: string, departemen: string): string {
  const key = `${nama.trim().toLowerCase()}|${departemen.trim().toLowerCase()}`;
  let h1 = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h1 ^= key.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0');
}

export async function submitEmployeeAttendanceToFirestore(
  uid: string,
  record: {
    tanggal: string;
    jam: string;
    nama: string;
    departemen: string;
    jabatan: string;
    status: 'HADIR' | 'TERLAMBAT';
    qrCode: string;
    timestampMs: number;
  }
): Promise<{ created: boolean; record: AttendanceRecord }> {
  const profileHash = hashProfileIdentity(record.nama, record.departemen);
  const recordId = `${record.tanggal}_${uid}_${profileHash}`;
  const path = `${ATTENDANCE_COLLECTION}/${recordId}`;
  const docRef = doc(db, ATTENDANCE_COLLECTION, recordId);

  try {
    const empRef = doc(db, EMPLOYEES_COLLECTION, uid);
    const empSnap = await getDoc(empRef);
    if (!empSnap.exists()) {
      await setDoc(empRef, {
        uid,
        nama: sanitizeField(record.nama, VALIDATION_LIMITS.MAX_NAME_LENGTH),
        departemen: sanitizeField(record.departemen, VALIDATION_LIMITS.MAX_DEPT_LENGTH),
        jabatan: sanitizeField(record.jabatan, VALIDATION_LIMITS.MAX_ROLE_LENGTH),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const existingSnap = await getDoc(docRef);
    if (existingSnap.exists()) {
      return {
        created: false,
        record: mapAttendanceDoc(existingSnap.id, existingSnap.data()),
      };
    }

    const sanitizedPayload = {
      uid,
      tanggal: record.tanggal,
      jam: record.jam,
      nama: sanitizeField(record.nama, VALIDATION_LIMITS.MAX_NAME_LENGTH),
      departemen: sanitizeField(record.departemen, VALIDATION_LIMITS.MAX_DEPT_LENGTH),
      jabatan: sanitizeField(record.jabatan, VALIDATION_LIMITS.MAX_ROLE_LENGTH),
      status: record.status,
      qrCode: record.qrCode.trim().toUpperCase().slice(0, VALIDATION_LIMITS.MAX_QR_LENGTH),
      timestampMs: record.timestampMs,
      createdAt: serverTimestamp(),
    };

    await setDoc(docRef, sanitizedPayload);

    return {
      created: true,
      record: {
        id: recordId,
        uid,
        tanggal: sanitizedPayload.tanggal,
        jam: sanitizedPayload.jam,
        nama: sanitizedPayload.nama,
        departemen: sanitizedPayload.departemen,
        jabatan: sanitizedPayload.jabatan,
        status: sanitizedPayload.status,
        qrCode: sanitizedPayload.qrCode,
        timestampMs: sanitizedPayload.timestampMs,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function resetDailyAttendanceAdmin(dateKey: string): Promise<number> {
  try {
    const q = query(
      collection(db, ATTENDANCE_COLLECTION),
      where('tanggal', '==', dateKey),
      limit(300)
    );
    const snap = await getDocs(q);
    if (snap.empty) return 0;

    const batch = writeBatch(db);
    snap.docs.forEach((docSnap) => {
      batch.delete(docSnap.ref);
    });
    await batch.commit();
    return snap.size;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, ATTENDANCE_COLLECTION);
  }
}
