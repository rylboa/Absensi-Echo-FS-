export type AttendanceStatus = 'HADIR' | 'TERLAMBAT';

export type TimeWindowState = 'BELUM_DIBUKA' | 'HADIR' | 'TERLAMBAT' | 'DITUTUP';

export interface EmployeeProfile {
  uid?: string;
  nama: string;
  departemen: string;
  jabatan: string;
  savedAt: string;
}

export interface AttendanceRecord {
  id: string;
  uid?: string;
  tanggal: string; // YYYY-MM-DD
  jam: string; // HH:MM:SS
  nama: string;
  departemen: string;
  jabatan: string;
  status: AttendanceStatus;
  qrCode: string;
  timestampMs: number;
}

export type MeetingLifecycleStatus = 'SIAP' | 'BERLANGSUNG' | 'SELESAI';

export interface MeetingSessionState {
  status: MeetingLifecycleStatus;
  startedAt?: string;
  endedAt?: string;
}

export interface ClockOverride {
  hours: number;
  minutes: number;
  seconds: number;
  setAtMs: number;
  label: string;
}

export type WifiSimulationMode = 'AUTO' | 'CONNECTED_ONWJ' | 'WRONG_WIFI';

export interface LiveMeetingSession {
  sessionDate: string;
  status: MeetingLifecycleStatus;
  activeQrToken: string;
  previousQrToken: string;
  qrUpdatedAtMs: number;
  startedAt: string;
  endedAt: string;
  clockOverrideActive: boolean;
  clockOverrideHours: number;
  clockOverrideMinutes: number;
  clockOverrideSeconds: number;
  clockOverrideSetAtMs: number;
  clockOverrideLabel: string;
  wifiMode: WifiSimulationMode;
  updatedBy: string;
}

export const REQUIRED_WIFI_SSID = 'ONWJ-GUEST';
export const QR_REFRESH_SECONDS = 5;

// Validation Synchronicity constants mirrored verbatim from firebase-blueprint.json
export const VALIDATION_LIMITS = {
  UID_REGEX: /^[a-zA-Z0-9_-]+$/,
  DATE_REGEX: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  TIME_REGEX: /^[0-9]{2}:[0-9]{2}:[0-9]{2}$/,
  QR_TOKEN_REGEX: /^ECHO-[0-9]{8}-[A-Z0-9]{6}$/,
  MAX_UID_LENGTH: 128,
  MAX_NAME_LENGTH: 100,
  MAX_DEPT_LENGTH: 100,
  MAX_ROLE_LENGTH: 100,
  MAX_QR_LENGTH: 32,
  MAX_LABEL_LENGTH: 20,
} as const;
