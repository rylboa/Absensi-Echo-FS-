import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Lock,
  LogIn,
  LogOut,
  Play,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Square,
  Trash2,
  Wifi,
} from 'lucide-react';
import { FirebaseAuthState } from '../hooks/useFirebaseAuth';
import {
  AttendanceRecord,
  LiveMeetingSession,
  QR_REFRESH_SECONDS,
  REQUIRED_WIFI_SSID,
  WifiSimulationMode,
} from '../types/attendance';
import {
  exportAttendanceCsv,
  formatIndonesianDate,
  formatTimeHHMMSS,
  generateQrToken,
  getEffectiveNow,
  getTodayDateKey,
  sessionToClockOverride,
} from '../utils/attendance';
import {
  createMeetingSession,
  resetDailyAttendanceAdmin,
  subscribeDailyAttendanceAdmin,
  subscribeMeetingSession,
  updateMeetingSession,
} from '../utils/firestoreAttendance';

interface AdminModeProps {
  authState: FirebaseAuthState;
  onExitToEmployee: () => void;
}

const ADMIN_CLOCK_PRESETS: Array<{
  id: string;
  label: string;
  preset: { hours: number; minutes: number; seconds: number; shortLabel: string } | null;
}> = [
  { id: 'real', label: 'Jam Asli', preset: null },
  {
    id: '0540',
    label: '05.40 · Belum Dibuka',
    preset: { hours: 5, minutes: 40, seconds: 0, shortLabel: '05.40' },
  },
  {
    id: '0558',
    label: '05.58 · Hadir',
    preset: { hours: 5, minutes: 58, seconds: 0, shortLabel: '05.58' },
  },
  {
    id: '0620',
    label: '06.20 · Terlambat',
    preset: { hours: 6, minutes: 20, seconds: 0, shortLabel: '06.20' },
  },
  {
    id: '0715',
    label: '07.15 · Ditutup',
    preset: { hours: 7, minutes: 15, seconds: 0, shortLabel: '07.15' },
  },
];

export const AdminMode: React.FC<AdminModeProps> = ({ authState, onExitToEmployee }) => {
  const {
    user,
    authReady,
    isAdmin,
    adminChecked,
    authError,
    signingIn,
    loginWithGoogle,
    logoutGoogle,
  } = authState;

  const [liveSession, setLiveSession] = useState<LiveMeetingSession | null>(null);
  const [sessionInitialized, setSessionInitialized] = useState(false);

  const clockOverride = useMemo(() => sessionToClockOverride(liveSession), [liveSession]);
  const wifiMode = liveSession?.wifiMode ?? 'AUTO';

  const [now, setNow] = useState<Date>(() => getEffectiveNow(clockOverride));
  const todayKey = useMemo(() => getTodayDateKey(now), [now]);

  const [qrToken, setQrToken] = useState<string>(() => generateQrToken(new Date()));
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [countdown, setCountdown] = useState<number>(QR_REFRESH_SECONDS);

  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'HADIR' | 'TERLAMBAT'>('ALL');
  const [confirmReset, setConfirmReset] = useState(false);
  const [resettingData, setResettingData] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [customTimeInput, setCustomTimeInput] = useState('05:55');

  const qrTokenRef = useRef(qrToken);
  qrTokenRef.current = qrToken;
  const clockOverrideRef = useRef(clockOverride);
  clockOverrideRef.current = clockOverride;
  const todayKeyRef = useRef(todayKey);
  todayKeyRef.current = todayKey;
  const creatingSessionRef = useRef(false);

  // Tick real-time clock every 1 second
  useEffect(() => {
    setNow(getEffectiveNow(clockOverride));
    const timer = setInterval(() => {
      setNow(getEffectiveNow(clockOverride));
    }, 1000);
    return () => clearInterval(timer);
  }, [clockOverride]);

  // Subscribe to meeting_sessions/current when verified admin is active
  const adminUid = user?.uid ?? '';
  useEffect(() => {
    if (!authReady || !adminChecked || !isAdmin || !adminUid) return;

    const unsubscribe = subscribeMeetingSession((session) => {
      if (!session) {
        setLiveSession(null);
        setSessionInitialized(true);
        return;
      }
      setLiveSession(session);
      setSessionInitialized(true);
      if (session.activeQrToken) {
        setQrToken(session.activeQrToken);
      }
    });

    return unsubscribe;
  }, [authReady, adminChecked, isAdmin, adminUid]);

  // Bootstrap initial meeting_sessions/current doc once if missing
  useEffect(() => {
    if (!authReady || !adminChecked || !isAdmin || !adminUid || !sessionInitialized) return;
    if (liveSession !== null || creatingSessionRef.current) return;

    creatingSessionRef.current = true;
    const initialDate = getEffectiveNow(null);
    const initialToken = generateQrToken(initialDate);

    createMeetingSession({
      sessionDate: getTodayDateKey(initialDate),
      status: 'SIAP',
      activeQrToken: initialToken,
      previousQrToken: '',
      qrUpdatedAtMs: Date.now(),
      startedAt: '',
      endedAt: '',
      clockOverrideActive: false,
      clockOverrideHours: 6,
      clockOverrideMinutes: 0,
      clockOverrideSeconds: 0,
      clockOverrideSetAtMs: 0,
      clockOverrideLabel: '',
      wifiMode: 'AUTO',
      updatedBy: adminUid,
    })
      .catch(() => {
        // ErrorBoundary handles fatal errors; reset ref on transient failure
      })
      .finally(() => {
        creatingSessionRef.current = false;
      });
  }, [authReady, adminChecked, isAdmin, adminUid, sessionInitialized, liveSession]);

  // Subscribe to today's attendance records in real time
  useEffect(() => {
    if (!authReady || !adminChecked || !isAdmin || !adminUid) return;
    const unsubscribe = subscribeDailyAttendanceAdmin(todayKey, (nextRecords) => {
      setRecords(nextRecords);
    });
    return unsubscribe;
  }, [authReady, adminChecked, isAdmin, adminUid, todayKey]);

  // 5-second QR rotation countdown synced to Firestore
  const meetingStatus = liveSession?.status ?? 'SIAP';
  useEffect(() => {
    if (!authReady || !isAdmin || !adminUid || !liveSession || meetingStatus === 'SELESAI') {
      return;
    }

    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          const effectiveNow = getEffectiveNow(clockOverrideRef.current);
          const previousToken = qrTokenRef.current;
          const nextToken = generateQrToken(effectiveNow);
          setQrToken(nextToken);
          void updateMeetingSession(adminUid, {
            sessionDate: todayKeyRef.current,
            activeQrToken: nextToken,
            previousQrToken: previousToken,
            qrUpdatedAtMs: Date.now(),
          });
          return QR_REFRESH_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [authReady, isAdmin, adminUid, liveSession !== null, meetingStatus]);

  // Render crisp QR image whenever qrToken updates
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(qrToken, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 420,
      color: {
        dark: '#060D1A',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        // Ignore transient QR render errors
      });

    return () => {
      active = false;
    };
  }, [qrToken]);

  const handleStartMeeting = async () => {
    if (!user) return;
    const current = getEffectiveNow(clockOverride);
    const nextToken = generateQrToken(current);
    const prevToken = qrTokenRef.current;
    setQrToken(nextToken);
    setCountdown(QR_REFRESH_SECONDS);

    await updateMeetingSession(user.uid, {
      sessionDate: getTodayDateKey(current),
      status: 'BERLANGSUNG',
      startedAt: formatTimeHHMMSS(current),
      endedAt: '',
      activeQrToken: nextToken,
      previousQrToken: prevToken,
      qrUpdatedAtMs: Date.now(),
    });
  };

  const handleFinishMeeting = async () => {
    if (!user) return;
    const current = getEffectiveNow(clockOverride);
    await updateMeetingSession(user.uid, {
      status: 'SELESAI',
      endedAt: formatTimeHHMMSS(current),
    });
  };

  const handleManualRotateQr = async () => {
    if (!user) return;
    const effectiveNow = getEffectiveNow(clockOverride);
    const prevToken = qrTokenRef.current;
    const nextToken = generateQrToken(effectiveNow);
    setQrToken(nextToken);
    setCountdown(QR_REFRESH_SECONDS);
    setCopiedCode(false);

    await updateMeetingSession(user.uid, {
      sessionDate: todayKey,
      activeQrToken: nextToken,
      previousQrToken: prevToken,
      qrUpdatedAtMs: Date.now(),
    });
  };

  const handleCopyQrCode = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(qrToken);
      } else {
        throw new Error('Clipboard API unavailable');
      }
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = qrToken;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleResetToday = async () => {
    setResettingData(true);
    try {
      await resetDailyAttendanceAdmin(todayKey);
      setConfirmReset(false);
    } finally {
      setResettingData(false);
    }
  };

  const handleApplyPresetClock = async (
    preset: { hours: number; minutes: number; seconds: number; shortLabel: string } | null
  ) => {
    if (!user) return;
    if (!preset) {
      const realNow = new Date();
      await updateMeetingSession(user.uid, {
        sessionDate: getTodayDateKey(realNow),
        clockOverrideActive: false,
        clockOverrideHours: 6,
        clockOverrideMinutes: 0,
        clockOverrideSeconds: 0,
        clockOverrideSetAtMs: 0,
        clockOverrideLabel: '',
      });
      return;
    }

    const simulated = new Date();
    simulated.setHours(preset.hours, preset.minutes, preset.seconds, 0);
    await updateMeetingSession(user.uid, {
      sessionDate: getTodayDateKey(simulated),
      clockOverrideActive: true,
      clockOverrideHours: preset.hours,
      clockOverrideMinutes: preset.minutes,
      clockOverrideSeconds: preset.seconds,
      clockOverrideSetAtMs: Date.now(),
      clockOverrideLabel: preset.shortLabel,
    });
  };

  const handleApplyCustomClock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const parts = customTimeInput.split(':');
    if (parts.length < 2) return;
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) return;
    const label = `${String(h).padStart(2, '0')}.${String(m).padStart(2, '0')}`;
    const simulated = new Date();
    simulated.setHours(h, m, 0, 0);

    await updateMeetingSession(user.uid, {
      sessionDate: getTodayDateKey(simulated),
      clockOverrideActive: true,
      clockOverrideHours: h,
      clockOverrideMinutes: m,
      clockOverrideSeconds: 0,
      clockOverrideSetAtMs: Date.now(),
      clockOverrideLabel: label,
    });
  };

  const handleChangeWifiMode = async (mode: WifiSimulationMode) => {
    if (!user) return;
    await updateMeetingSession(user.uid, { wifiMode: mode });
  };

  const stats = useMemo(() => {
    const totalHadir = records.filter((r) => r.status === 'HADIR').length;
    const totalTerlambat = records.filter((r) => r.status === 'TERLAMBAT').length;
    return {
      hadir: totalHadir,
      terlambat: totalTerlambat,
      total: records.length,
    };
  }, [records]);

  const filteredRecords = useMemo(() => {
    const queryText = searchQuery.trim().toLowerCase();
    return records.filter((rec) => {
      const matchesStatus = statusFilter === 'ALL' || rec.status === statusFilter;
      const matchesSearch =
        !queryText ||
        rec.nama.toLowerCase().includes(queryText) ||
        rec.departemen.toLowerCase().includes(queryText) ||
        rec.jabatan.toLowerCase().includes(queryText);
      return matchesStatus && matchesSearch;
    });
  }, [records, searchQuery, statusFilter]);

  // -------------------------
  // ADMIN AUTH GATE
  // -------------------------
  if (!authReady || !adminChecked) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center space-y-3">
        <div className="w-9 h-9 mx-auto rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
        <p className="text-sm text-slate-300">Memverifikasi akses Dashboard Admin...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-12 sm:py-16">
        <div className="bg-[#0B162C] border border-slate-800/90 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center">
              <Lock className="w-5 h-5 text-sky-400" />
            </div>
            <h1 className="text-xl font-bold text-white pt-1">
              Dashboard Admin Web / Layar Meeting
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed">
              Masuk dengan akun Google Admin untuk menampilkan QR Code 5 detik dan memantau absensi
              semua HP karyawan secara realtime.
            </p>
          </div>

          {authError && (
            <p className="text-sm text-rose-400 font-medium" role="alert">
              {authError}
            </p>
          )}

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              disabled={signingIn}
              onClick={loginWithGoogle}
              className="w-full min-h-[48px] px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>{signingIn ? 'Menghubungkan Google...' : 'Masuk dengan Google (Admin)'}</span>
            </button>
            <button
              type="button"
              onClick={onExitToEmployee}
              className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#112240] hover:bg-[#162C52] border border-slate-700 text-slate-300 font-medium text-sm transition-colors cursor-pointer"
            >
              Kembali ke Tampilan Karyawan
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-md px-4 py-12 sm:py-16">
        <div className="bg-[#0B162C] border border-rose-500/40 rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="w-11 h-11 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center">
            <ShieldAlert className="w-5 h-5 text-rose-400" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-white">Akses Admin Ditolak</h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Akun <span className="font-mono text-sky-300">{user.email}</span> tidak terdaftar
              sebagai pengelola Dashboard Admin Web.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={logoutGoogle}
              className="flex-1 min-h-[46px] px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm transition-colors cursor-pointer"
            >
              Ganti Akun Google
            </button>
            <button
              type="button"
              onClick={onExitToEmployee}
              className="min-h-[46px] px-4 py-2 rounded-xl bg-[#112240] hover:bg-[#162C52] border border-slate-700 text-slate-200 font-medium text-sm transition-colors cursor-pointer"
            >
              Mode Karyawan
            </button>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------
  // LAYAR MEETING ADMIN (WEB DASHBOARD)
  // -------------------------
  const progressPercent = (countdown / QR_REFRESH_SECONDS) * 100;

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-8">
      {/* Top Banner: Judul Besar + Jam Real-Time + Kontrol Meeting */}
      <section className="bg-[#0B162C] border border-slate-800/90 rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-sky-400">
              Web Dashboard Admin · {formatIndonesianDate(now)}
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold text-white tracking-tight">
              Echo F/S - Meeting Pagi
            </h1>
            <p className="text-sm text-slate-400">
              Hadir: <span className="font-mono text-emerald-400">05.50 - 06.10</span>
              <span className="mx-2 text-slate-600">|</span>
              Terlambat: <span className="font-mono text-orange-400">06.10 - 07.00</span>
              <span className="mx-2 text-slate-600">|</span>
              Tutup: <span className="font-mono text-rose-400">07.00</span>
              <span className="mx-2 text-slate-600">|</span>
              Wi-Fi Wajib: <span className="font-mono text-sky-300">{REQUIRED_WIFI_SSID}</span>
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 lg:gap-8">
            <div className="sm:text-right">
              <div className="text-xs text-slate-400">
                {clockOverride ? (
                  <span className="text-sky-300 font-medium">
                    Jam Simulasi Admin ({clockOverride.label})
                  </span>
                ) : (
                  'Waktu Real-Time'
                )}
              </div>
              <div className="text-4xl sm:text-5xl font-mono font-bold tabular-nums text-white tracking-tight">
                {formatTimeHHMMSS(now)}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleStartMeeting}
                disabled={meetingStatus === 'BERLANGSUNG'}
                className={`min-h-[48px] px-5 py-2.5 rounded-xl font-semibold text-sm flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  meetingStatus === 'BERLANGSUNG'
                    ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 cursor-default'
                    : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                }`}
              >
                <Play className="w-4 h-4 shrink-0" />
                <span>
                  {meetingStatus === 'BERLANGSUNG' ? 'Meeting Berlangsung' : 'Mulai Meeting'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleFinishMeeting}
                disabled={meetingStatus === 'SELESAI'}
                className={`min-h-[48px] px-5 py-2.5 rounded-xl font-semibold text-sm flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  meetingStatus === 'SELESAI'
                    ? 'bg-slate-800 border border-slate-700 text-slate-400 cursor-default'
                    : 'bg-[#112240] hover:bg-rose-600 border border-slate-700 hover:border-rose-500 text-slate-200 hover:text-white'
                }`}
              >
                <Square className="w-4 h-4 shrink-0" />
                <span>Selesai Meeting</span>
              </button>

              <button
                type="button"
                onClick={logoutGoogle}
                title={`Keluar (${user.email ?? 'Admin'})`}
                className="min-h-[48px] px-3.5 py-2.5 rounded-xl bg-[#060D1A] hover:bg-[#112240] border border-slate-800 text-slate-400 hover:text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Keluar</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Center Stage: QR Code Besar di Tengah + Statistik */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-[#0B162C] border border-slate-800/90 rounded-2xl p-6 sm:p-8 flex flex-col items-center justify-center text-center space-y-5">
          <div className="space-y-1">
            <h2 className="text-lg sm:text-xl font-bold text-white">
              Scan QR Code untuk Absensi
            </h2>
            <p className="text-sm text-slate-400">
              {meetingStatus === 'SELESAI'
                ? 'Sesi meeting telah ditutup oleh Admin.'
                : 'Gunakan aplikasi Android / web HP karyawan. Kode diperbarui realtime setiap 5 detik.'}
            </p>
          </div>

          {meetingStatus === 'SELESAI' ? (
            <div className="w-64 h-64 sm:w-80 sm:h-80 rounded-2xl bg-[#060D1A] border border-slate-800 flex flex-col items-center justify-center p-6 space-y-3">
              <CheckCircle2 className="w-12 h-12 text-emerald-400" />
              <div className="text-xl font-bold text-white">Meeting Selesai</div>
              <p className="text-xs text-slate-400">
                Selesai pada pukul{' '}
                <span className="font-mono text-slate-200">{liveSession?.endedAt || '-'}</span>
              </p>
              <button
                type="button"
                onClick={handleStartMeeting}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
              >
                Buka Kembali Meeting
              </button>
            </div>
          ) : (
            <>
              <div className="p-4 sm:p-5 bg-white rounded-2xl shadow-xl">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR Code Absensi ${qrToken}`}
                    className="w-64 h-64 sm:w-80 sm:h-80 block select-none"
                  />
                ) : (
                  <div className="w-64 h-64 sm:w-80 sm:h-80 bg-slate-100 rounded-xl" />
                )}
              </div>

              <div className="w-full max-w-sm space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-mono font-semibold text-sky-300 tracking-wide">
                    {qrToken}
                  </span>
                  <span className="font-mono font-bold tabular-nums text-white">
                    Ganti dalam {countdown} dtk
                  </span>
                </div>

                <div className="w-full h-2 rounded-full bg-[#060D1A] overflow-hidden border border-slate-800">
                  <div
                    className="h-full bg-sky-400 transition-all duration-500 ease-linear"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>

                <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyQrCode}
                    className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap cursor-pointer ${
                      copiedCode
                        ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                        : 'bg-[#112240] hover:bg-[#162C52] border-slate-700 text-sky-300 hover:text-white'
                    }`}
                  >
                    {copiedCode ? (
                      <>
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>Kode Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        <span>Copy Kode</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleManualRotateQr}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-[#112240] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    <span>Perbarui QR Sekarang</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Right Side: Statistik & Aksi Data */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-6">
          <div className="bg-[#0B162C] border border-slate-800/90 rounded-2xl p-6 space-y-5">
            <div>
              <h2 className="text-lg font-bold text-white">Statistik Kehadiran Realtime</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Tersinkronisasi otomatis via Firebase ({todayKey})
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="bg-[#060D1A] border border-slate-800 rounded-xl p-4">
                <div className="text-xs text-emerald-400 font-medium">Total Hadir</div>
                <div className="text-3xl sm:text-4xl font-mono font-bold tabular-nums text-white mt-1.5">
                  {stats.hadir}
                </div>
              </div>

              <div className="bg-[#060D1A] border border-slate-800 rounded-xl p-4">
                <div className="text-xs text-orange-400 font-medium">Total Terlambat</div>
                <div className="text-3xl sm:text-4xl font-mono font-bold tabular-nums text-white mt-1.5">
                  {stats.terlambat}
                </div>
              </div>

              <div className="bg-[#060D1A] border border-slate-800 rounded-xl p-4">
                <div className="text-xs text-sky-400 font-medium">Total</div>
                <div className="text-3xl sm:text-4xl font-mono font-bold tabular-nums text-white mt-1.5">
                  {stats.total}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-[#0B162C] border border-slate-800/90 rounded-2xl p-6 space-y-4">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-white">Kelola Data Kehadiran</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Unduh rekap absensi ke format Excel / CSV atau bersihkan data uji coba hari ini.
              </p>
            </div>

            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => exportAttendanceCsv(records, todayKey)}
                disabled={records.length === 0}
                className={`w-full min-h-[50px] px-5 py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors whitespace-nowrap ${
                  records.length === 0
                    ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    : 'bg-sky-500 hover:bg-sky-400 text-slate-950 cursor-pointer'
                }`}
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Export Excel / CSV</span>
              </button>

              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  disabled={records.length === 0}
                  className={`w-full min-h-[48px] px-5 py-2.5 rounded-xl font-medium text-sm border flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                    records.length === 0
                      ? 'bg-[#060D1A] border-slate-800 text-slate-600 cursor-not-allowed'
                      : 'bg-[#060D1A] hover:bg-rose-950/50 border-slate-700 hover:border-rose-500/60 text-slate-300 hover:text-rose-300 cursor-pointer'
                  }`}
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>Reset Data Hari Ini</span>
                </button>
              ) : (
                <div className="p-3.5 rounded-xl bg-rose-950/35 border border-rose-500/40 space-y-2.5">
                  <p className="text-xs text-rose-200 font-medium">
                    Hapus seluruh data absensi hari ini ({records.length} peserta) dari Firebase?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={resettingData}
                      onClick={handleResetToday}
                      className="flex-1 min-h-[42px] px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer"
                    >
                      {resettingData ? 'Menghapus...' : 'Ya, Hapus Data'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="flex-1 min-h-[42px] px-4 py-2 rounded-lg bg-[#112240] hover:bg-[#162C52] text-slate-200 text-xs font-medium transition-colors cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Simulasi Jam Admin & Syarat Wi-Fi (Sinkron Realtime ke Semua HP) */}
          <div className="bg-[#0B162C] border border-slate-800/90 rounded-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-sky-400 shrink-0" />
                  <h3 className="text-base font-bold text-white">Simulasi Jam Meeting</h3>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Jam pada seluruh HP karyawan otomatis mengikuti pengaturan ini secara realtime.
                </p>
              </div>
              {clockOverride && (
                <button
                  type="button"
                  onClick={() => handleApplyPresetClock(null)}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-sky-300 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Reset ke Asli
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {ADMIN_CLOCK_PRESETS.map((item) => {
                const isActive =
                  (item.preset === null && clockOverride === null) ||
                  (item.preset !== null &&
                    clockOverride !== null &&
                    item.preset.hours === clockOverride.hours &&
                    item.preset.minutes === clockOverride.minutes);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleApplyPresetClock(item.preset)}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                        : 'bg-[#060D1A] border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <form
              onSubmit={handleApplyCustomClock}
              className="pt-2 border-t border-slate-800/80 flex items-center gap-2"
            >
              <label htmlFor="admin-custom-time" className="text-xs text-slate-400 shrink-0">
                Atur Jam:
              </label>
              <input
                id="admin-custom-time"
                type="time"
                value={customTimeInput}
                onChange={(e) => setCustomTimeInput(e.target.value)}
                className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#060D1A] border border-slate-700 text-sm font-mono text-white focus:outline-none focus:border-sky-400"
              />
              <button
                type="submit"
                className="min-h-[42px] px-4 rounded-xl bg-[#112240] hover:bg-[#162C52] border border-slate-700 text-xs font-semibold text-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Terapkan
              </button>
            </form>

            {/* Kontrol Uji Coba Syarat Wi-Fi ONWJ-GUEST */}
            <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
              <div className="flex items-center gap-2">
                <Wifi className="w-4 h-4 text-sky-400 shrink-0" />
                <span className="text-xs font-semibold text-white">
                  Syarat Wi-Fi {REQUIRED_WIFI_SSID}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'AUTO', label: 'Otomatis (Perangkat)' },
                    { id: 'CONNECTED_ONWJ', label: `Simulasi ${REQUIRED_WIFI_SSID}` },
                    { id: 'WRONG_WIFI', label: 'Simulasi Bukan ONWJ' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleChangeWifiMode(opt.id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                      wifiMode === opt.id
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                        : 'bg-[#060D1A] border-slate-800 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Tabel Daftar Hadir di Bawah QR */}
      <section className="bg-[#0B162C] border border-slate-800/90 rounded-2xl overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-white">Daftar Hadir Meeting Pagi</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Menampilkan {filteredRecords.length} dari {records.length} peserta hari ini (realtime)
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#060D1A] border border-slate-800 rounded-xl">
              {(['ALL', 'HADIR', 'TERLAMBAT'] as const).map((statusKey) => (
                <button
                  key={statusKey}
                  type="button"
                  onClick={() => setStatusFilter(statusKey)}
                  className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    statusFilter === statusKey
                      ? 'bg-[#112240] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {statusKey === 'ALL' ? 'Semua' : statusKey}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama, departemen, jabatan..."
                className="w-full sm:w-64 min-h-[44px] pl-10 pr-4 rounded-xl bg-[#060D1A] border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
              />
            </div>
          </div>
        </div>

        {records.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <p className="text-base font-semibold text-slate-200">
              Belum ada peserta yang melakukan absensi hari ini
            </p>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              Minta karyawan membuka aplikasi di HP mereka dan memindai QR Code di atas.
            </p>
          </div>
        ) : filteredRecords.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-1.5">
            <p className="text-sm font-semibold text-slate-200">
              Tidak ada data yang cocok dengan pencarian
            </p>
            <p className="text-xs text-slate-400">
              Coba ubah kata kunci atau pilih filter Semua.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-[#060D1A]/60 text-xs font-semibold text-slate-400">
                  <th className="py-3.5 px-5">Jam</th>
                  <th className="py-3.5 px-5">Nama</th>
                  <th className="py-3.5 px-5">Departemen</th>
                  <th className="py-3.5 px-5">Jabatan</th>
                  <th className="py-3.5 px-5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-sm">
                {filteredRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-[#112240]/40 transition-colors">
                    <td className="py-3.5 px-5 font-mono tabular-nums text-slate-200 whitespace-nowrap">
                      {rec.jam}
                    </td>
                    <td className="py-3.5 px-5 font-semibold text-white">{rec.nama}</td>
                    <td className="py-3.5 px-5 text-slate-300">{rec.departemen}</td>
                    <td className="py-3.5 px-5 text-slate-300">{rec.jabatan}</td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <span
                        className={`font-bold text-xs tracking-wide ${
                          rec.status === 'HADIR' ? 'text-emerald-400' : 'text-orange-400'
                        }`}
                      >
                        {rec.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
