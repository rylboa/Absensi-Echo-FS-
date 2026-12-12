/**
 * Phase 0 Payload-First Security Test Specification (Reference Runner)
 * Verifies that all "Dirty Dozen" adversarial payloads fail against firestore.rules.
 */

export interface DirtyPayloadCase {
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyPayloadCase[] = [
  {
    name: '1. Shadow field isAdmin on employee profile create',
    collectionPath: 'employees/emp_1',
    operation: 'create',
    auth: { uid: 'emp_1', email: 'emp1@example.com', email_verified: true },
    payload: {
      uid: 'emp_1',
      nama: 'Budi',
      departemen: 'Operations',
      jabatan: 'Technician',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Identity spoofing creating another user profile',
    collectionPath: 'employees/emp_2',
    operation: 'create',
    auth: { uid: 'emp_1', email: 'emp1@example.com', email_verified: true },
    payload: {
      uid: 'emp_2',
      nama: 'Spoofer',
      departemen: 'Ops',
      jabatan: 'Staff',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Immutable uid tampering on employee update',
    collectionPath: 'employees/emp_1',
    operation: 'update',
    auth: { uid: 'emp_1', email: 'emp1@example.com', email_verified: true },
    payload: { uid: 'emp_999', nama: 'Budi' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Client-supplied timestamp forgery on create',
    collectionPath: 'employees/emp_1',
    operation: 'create',
    auth: { uid: 'emp_1', email: 'emp1@example.com', email_verified: true },
    payload: {
      uid: 'emp_1',
      nama: 'Budi',
      departemen: 'Ops',
      jabatan: 'Staff',
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Resource poisoning oversized string (>100 chars)',
    collectionPath: 'employees/emp_1',
    operation: 'create',
    auth: { uid: 'emp_1', email: 'emp1@example.com', email_verified: true },
    payload: {
      uid: 'emp_1',
      nama: 'A'.repeat(500),
      departemen: 'Ops',
      jabatan: 'Staff',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Path ID poisoning with illegal characters',
    collectionPath: 'employees/invalid$id!bad',
    operation: 'get',
    auth: { uid: 'emp_1', email: 'emp1@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Email spoofing with unverified admin email',
    collectionPath: 'meeting_sessions/current',
    operation: 'update',
    auth: { uid: 'attacker', email: 'rylboa@gmail.com', email_verified: false },
    payload: { status: 'BERLANGSUNG' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Non-admin modifying meeting session state',
    collectionPath: 'meeting_sessions/current',
    operation: 'update',
    auth: { uid: 'emp_1', email: 'emp1@example.com', email_verified: true },
    payload: { activeQrToken: 'ECHO-20261212-HACKED' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Orphan attendance record without registered employee profile',
    collectionPath: 'attendance/2026-12-12_unregistered',
    operation: 'create',
    auth: { uid: 'unregistered', email: 'x@example.com', email_verified: true },
    payload: {
      uid: 'unregistered',
      tanggal: '2026-12-12',
      jam: '06:00:00',
      nama: 'Anon',
      departemen: 'Ops',
      jabatan: 'Staff',
      status: 'HADIR',
      qrCode: 'ECHO-20261212-ABC123',
      timestampMs: 1797055200000,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Invalid QR code token pattern on attendance create',
    collectionPath: 'attendance/2026-12-12_emp_1',
    operation: 'create',
    auth: { uid: 'emp_1', email: 'emp1@example.com', email_verified: true },
    payload: {
      uid: 'emp_1',
      tanggal: '2026-12-12',
      jam: '06:00:00',
      nama: 'Budi',
      departemen: 'Ops',
      jabatan: 'Staff',
      status: 'HADIR',
      qrCode: 'INVALID-QR',
      timestampMs: 1797055200000,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Employee modifying attendance status after check-in',
    collectionPath: 'attendance/2026-12-12_emp_1',
    operation: 'update',
    auth: { uid: 'emp_1', email: 'emp1@example.com', email_verified: true },
    payload: { status: 'HADIR' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Employee attempting unscoped list of all attendance records',
    collectionPath: 'attendance',
    operation: 'list',
    auth: { uid: 'emp_1', email: 'emp1@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
