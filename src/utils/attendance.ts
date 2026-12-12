import {
  AttendanceRecord,
  ClockOverride,
  EmployeeProfile,
  LiveMeetingSession,
  REQUIRED_WIFI_SSID,
  TimeWindowState,
  VALIDATION_LIMITS,
  WifiSimulationMode,
} from '../types/attendance';

const PROFILE_KEY_PREFIX = 'echo_fs_employee_profile_';

const DAYS_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function pad2(num: number): string {
  return String(num).padStart(2, '0');
}

export function sessionToClockOverride(
  session: LiveMeetingSession | null
): ClockOverride | null {
  if (!session || !session.clockOverrideActive) return null;
  return {
    hours: session.clockOverrideHours,
    minutes: session.clockOverrideMinutes,
    seconds: session.clockOverrideSeconds,
    setAtMs: session.clockOverrideSetAtMs,
    label: session.clockOverrideLabel || `${pad2(session.clockOverrideHours)}.${pad2(session.clockOverrideMinutes)}`,
  };
}

export function getEffectiveNow(override: ClockOverride | null): Date {
  const real = new Date();
  if (!override) return real;
  const base = new Date(real.getTime());
  base.setHours(override.hours, override.minutes, override.seconds, 0);
  const elapsedMs = Math.max(0, real.getTime() - override.setAtMs);
  return new Date(base.getTime() + elapsedMs);
}

export function getTodayDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  return `${y}-${m}-${d}`;
}

export function getCompactDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  return `${y}${m}${d}`;
}

export function formatIndonesianDate(date: Date): string {
  const dayName = DAYS_ID[date.getDay()];
  const dayNum = date.getDate();
  const monthName = MONTHS_ID[date.getMonth()];
  const year = date.getFullYear();
  return `${dayName}, ${dayNum} ${monthName} ${year}`;
}

export function formatShortIndonesianDate(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  const [y, m, d] = parts;
  const monthIdx = Number(m) - 1;
  const monthName = MONTHS_ID[monthIdx] ?? m;
  return `${Number(d)} ${monthName} ${y}`;
}

export function formatTimeHHMMSS(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

export interface WindowEvaluation {
  state: TimeWindowState;
  label: string;
  description: string;
}

/**
 * Aturan Jam Meeting Pagi Echo F/S:
 * - Sebelum 05.50: Belum Dibuka!
 * - 05.50 - 06.10: HADIR
 * - 06.10 - 07.00: TERLAMBAT
 * - Setelah 07.00: DITUTUP
 */
export function evaluateAttendanceWindow(now: Date): WindowEvaluation {
  const totalSeconds = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const openSeconds = 5 * 3600 + 50 * 60; // 05:50:00
  const lateStartSeconds = 6 * 3600 + 10 * 60; // 06:10:00
  const closeSeconds = 7 * 3600; // 07:00:00

  if (totalSeconds < openSeconds) {
    return {
      state: 'BELUM_DIBUKA',
      label: 'Belum Dibuka!',
      description: 'Absensi meeting pagi baru dibuka mulai pukul 05.50.',
    };
  }
  if (totalSeconds < lateStartSeconds) {
    return {
      state: 'HADIR',
      label: 'HADIR',
      description: 'Periode hadir tepat waktu (05.50 – 06.10).',
    };
  }
  if (totalSeconds < closeSeconds) {
    return {
      state: 'TERLAMBAT',
      label: 'TERLAMBAT',
      description: 'Periode hadir terlambat (06.10 – 07.00).',
    };
  }
  return {
    state: 'DITUTUP',
    label: 'DITUTUP',
    description: 'Absensi meeting pagi sudah ditutup sejak pukul 07.00.',
  };
}

export function generateQrToken(date: Date = new Date()): string {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let token = '';
  for (let i = 0; i < 6; i++) {
    const idx = Math.floor(Math.random() * charset.length);
    token += charset[idx];
  }
  return `ECHO-${getCompactDateKey(date)}-${token}`;
}

export function isValidEchoQr(rawValue: string): boolean {
  const cleaned = rawValue.trim().toUpperCase();
  return (
    cleaned.length <= VALIDATION_LIMITS.MAX_QR_LENGTH &&
    VALIDATION_LIMITS.QR_TOKEN_REGEX.test(cleaned)
  );
}

export function sanitizeField(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function loadCachedEmployeeProfile(uid: string): EmployeeProfile | null {
  try {
    const raw = localStorage.getItem(`${PROFILE_KEY_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<EmployeeProfile>;
    if (!parsed.nama || !parsed.departemen || !parsed.jabatan) return null;
    return {
      uid,
      nama: parsed.nama,
      departemen: parsed.departemen,
      jabatan: parsed.jabatan,
      savedAt: parsed.savedAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveCachedEmployeeProfile(uid: string, profile: EmployeeProfile): void {
  try {
    localStorage.setItem(`${PROFILE_KEY_PREFIX}${uid}`, JSON.stringify(profile));
  } catch {
    // Ignore localStorage quota issues
  }
}

export function clearCachedEmployeeProfile(uid: string): void {
  try {
    localStorage.removeItem(`${PROFILE_KEY_PREFIX}${uid}`);
  } catch {
    // Ignore localStorage errors
  }
}

interface NetworkInformationLike {
  type?: string;
}

export interface NativeWifiSnapshot {
  granted: boolean;
  isWifi: boolean;
  locationEnabled: boolean;
  ssid: string | null;
  reason: string;
}

export interface WifiCheckResult {
  allowed: boolean;
  needsManualConfirm: boolean;
  nativeAction?: 'REQUEST_PERMISSION' | 'OPEN_LOCATION' | 'REFRESH';
  statusLabel: string;
  message: string;
}

export function evaluateWifiRequirement(
  wifiMode: WifiSimulationMode,
  isOnline: boolean,
  userConfirmedWifi: boolean,
  nativeWifi: NativeWifiSnapshot | null = null
): WifiCheckResult {
  if (wifiMode === 'WRONG_WIFI') {
    return {
      allowed: false,
      needsManualConfirm: false,
      statusLabel: `Tidak Terhubung ke ${REQUIRED_WIFI_SSID}`,
      message: `Absensi ditolak. Perangkat harus terhubung ke Wi-Fi "${REQUIRED_WIFI_SSID}".`,
    };
  }

  if (wifiMode === 'CONNECTED_ONWJ') {
    return {
      allowed: true,
      needsManualConfirm: false,
      statusLabel: `Terhubung ke Wi-Fi ${REQUIRED_WIFI_SSID}`,
      message: `Koneksi Wi-Fi "${REQUIRED_WIFI_SSID}" terverifikasi.`,
    };
  }

  // AUTO di Android APK (baca SSID nyata via plugin native EchoWifi)
  if (nativeWifi !== null) {
    if (!nativeWifi.granted) {
      return {
        allowed: false,
        needsManualConfirm: false,
        nativeAction: 'REQUEST_PERMISSION',
        statusLabel: 'Izin Lokasi Diperlukan',
        message: `Izinkan akses Lokasi agar aplikasi dapat membaca SSID Wi-Fi "${REQUIRED_WIFI_SSID}" secara otomatis.`,
      };
    }

    if (!nativeWifi.locationEnabled) {
      return {
        allowed: false,
        needsManualConfirm: false,
        nativeAction: 'OPEN_LOCATION',
        statusLabel: 'Lokasi / GPS Nonaktif',
        message: `Aktifkan Lokasi (GPS) di HP Anda agar Android dapat membaca Wi-Fi "${REQUIRED_WIFI_SSID}".`,
      };
    }

    if (!nativeWifi.isWifi) {
      return {
        allowed: false,
        needsManualConfirm: false,
        nativeAction: 'REFRESH',
        statusLabel: 'Tidak Terhubung Wi-Fi',
        message: `Perangkat belum terhubung ke Wi-Fi. Sambungkan ke "${REQUIRED_WIFI_SSID}" lalu periksa ulang.`,
      };
    }

    if (nativeWifi.ssid && nativeWifi.ssid === REQUIRED_WIFI_SSID) {
      return {
        allowed: true,
        needsManualConfirm: false,
        statusLabel: `Terhubung ke Wi-Fi ${REQUIRED_WIFI_SSID}`,
        message: `SSID Wi-Fi "${REQUIRED_WIFI_SSID}" terverifikasi otomatis oleh Android.`,
      };
    }

    return {
      allowed: false,
      needsManualConfirm: false,
      nativeAction: 'REFRESH',
      statusLabel: nativeWifi.ssid ? `Wi-Fi Aktif: ${nativeWifi.ssid}` : 'SSID Tidak Terbaca',
      message: nativeWifi.ssid
        ? `Anda sedang terhubung ke "${nativeWifi.ssid}". Pindah ke Wi-Fi "${REQUIRED_WIFI_SSID}" untuk absen.`
        : `Nama Wi-Fi belum terbaca. Pastikan HP terhubung ke "${REQUIRED_WIFI_SSID}" dan GPS aktif.`,
    };
  }

  // AUTO di Browser Web
  if (!isOnline) {
    return {
      allowed: false,
      needsManualConfirm: false,
      statusLabel: 'Perangkat Offline',
      message: `Tidak ada koneksi jaringan. Hubungkan HP ke Wi-Fi "${REQUIRED_WIFI_SSID}" untuk absen.`,
    };
  }

  const navWithConn = navigator as Navigator & { connection?: NetworkInformationLike };
  const connType = navWithConn.connection?.type;
  if (connType === 'cellular') {
    return {
      allowed: false,
      needsManualConfirm: false,
      statusLabel: 'Terdeteksi Data Seluler',
      message: `Matikan Data Seluler dan hubungkan HP Anda ke Wi-Fi "${REQUIRED_WIFI_SSID}" untuk melakukan absensi.`,
    };
  }

  if (!userConfirmedWifi) {
    return {
      allowed: false,
      needsManualConfirm: true,
      statusLabel: `Wajib Wi-Fi ${REQUIRED_WIFI_SSID}`,
      message: `Pastikan HP terhubung ke Wi-Fi "${REQUIRED_WIFI_SSID}" lalu centang konfirmasi di bawah.`,
    };
  }

  return {
    allowed: true,
    needsManualConfirm: true,
    statusLabel: `Siap Absen (Wi-Fi ${REQUIRED_WIFI_SSID})`,
    message: `Konfirmasi koneksi Wi-Fi "${REQUIRED_WIFI_SSID}" aktif.`,
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportAttendanceCsv(records: AttendanceRecord[], dateKey: string): void {
  const headers = ['No', 'Tanggal', 'Jam', 'Nama', 'Departemen', 'Jabatan', 'Status', 'Kode QR'];
  const rows = records.map((rec, index) => [
    index + 1,
    rec.tanggal,
    rec.jam,
    rec.nama,
    rec.departemen,
    rec.jabatan,
    rec.status,
    rec.qrCode,
  ]);

  const csvContent =
    '\uFEFF' +
    [headers, ...rows]
      .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
      .join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `Absensi_Meeting_Pagi_Echo_FS_${dateKey}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
