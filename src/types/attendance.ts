export type AttendanceStatus = 'HADIR' | 'TERLAMBAT';

export type TimeWindowState = 'BELUM_DIBUKA' | 'HADIR' | 'TERLAMBAT' | 'DITUTUP';

export interface EmployeeProfile {
  nama: string;
  departemen: string;
  jabatan: string;
  savedAt: string;
}

export interface AttendanceRecord {
  id: string;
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

export const REQUIRED_WIFI_SSID = 'ONWJ-GUEST';
