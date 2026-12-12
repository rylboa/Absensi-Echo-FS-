import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  History,
  LogOut,
  QrCode,
  UserCheck,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import {
  AttendanceRecord,
  ClockOverride,
  EmployeeProfile,
  REQUIRED_WIFI_SSID,
  WifiSimulationMode,
} from '../types/attendance';
import {
  clearEmployeeProfile,
  evaluateAttendanceWindow,
  evaluateWifiRequirement,
  formatIndonesianDate,
  formatShortIndonesianDate,
  formatTimeHHMMSS,
  getEffectiveNow,
  getTodayDateKey,
  isValidEchoQr,
  loadDailyAttendance,
  loadEmployeeHistory,
  loadEmployeeProfile,
  saveDailyAttendance,
  saveEmployeeHistory,
  saveEmployeeProfile,
} from '../utils/attendance';
import {
  NativeWifiInfo,
  fetchNativeWifiInfo,
  isNativeAndroidApp,
  openNativeLocationSettings,
  requestNativeWifiPermission,
} from '../utils/nativeWifi';
import { QrScannerModal } from './QrScannerModal';

interface EmployeeModeProps {
  clockOverride: ClockOverride | null;
  wifiMode: WifiSimulationMode;
}

export const EmployeeMode: React.FC<EmployeeModeProps> = ({ clockOverride, wifiMode }) => {
  const [profile, setProfile] = useState<EmployeeProfile | null>(() => loadEmployeeProfile());
  const [history, setHistory] = useState<AttendanceRecord[]>(() => loadEmployeeHistory());

  // Login form states (kosong agar diisi manual)
  const [nama, setNama] = useState('');
  const [departemen, setDepartemen] = useState('');
  const [jabatan, setJabatan] = useState('');
  const [loginError, setLoginError] = useState('');

  // Clock & scanner states
  const [now, setNow] = useState<Date>(() => getEffectiveNow(clockOverride));
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scanFeedback, setScanFeedback] = useState<{
    type: 'error' | 'warning';
    title: string;
    message: string;
  } | null>(null);
  const [latestResult, setLatestResult] = useState<AttendanceRecord | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [userConfirmedWifi, setUserConfirmedWifi] = useState(false);
  const [nativeWifi, setNativeWifi] = useState<NativeWifiInfo | null>(null);
  const isNative = useMemo(() => isNativeAndroidApp(), []);

  useEffect(() => {
    setNow(getEffectiveNow(clockOverride));
    const interval = setInterval(() => {
      setNow(getEffectiveNow(clockOverride));
    }, 1000);
    return () => clearInterval(interval);
  }, [clockOverride]);

  useEffect(() => {
    const updateOnline = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);

    const navConn = (
      navigator as Navigator & {
        connection?: { addEventListener?: (t: string, cb: () => void) => void; removeEventListener?: (t: string, cb: () => void) => void };
      }
    ).connection;
    navConn?.addEventListener?.('change', updateOnline);

    return () => {
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
      navConn?.removeEventListener?.('change', updateOnline);
    };
  }, []);

  const refreshNativeWifi = async () => {
    if (!isNative) return;
    try {
      const info = await fetchNativeWifiInfo();
      setNativeWifi(info);
    } catch {
      // Ignore transient bridge errors
    }
  };

  useEffect(() => {
    if (!isNative) return;
    refreshNativeWifi();
    const timer = setInterval(refreshNativeWifi, 3000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshNativeWifi();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isNative]);

  const todayKey = useMemo(() => getTodayDateKey(now), [now]);
  const windowEval = useMemo(() => evaluateAttendanceWindow(now), [now]);
  const wifiEval = useMemo(
    () => evaluateWifiRequirement(wifiMode, isOnline, userConfirmedWifi, nativeWifi),
    [wifiMode, isOnline, userConfirmedWifi, nativeWifi]
  );

  // Check if current profile already has an attendance record for today
  const todayRecord = useMemo(() => {
    if (!profile) return null;
    if (latestResult && latestResult.tanggal === todayKey && latestResult.nama === profile.nama) {
      return latestResult;
    }
    return (
      history.find(
        (item) =>
          item.tanggal === todayKey &&
          item.nama.toLowerCase() === profile.nama.toLowerCase() &&
          item.departemen === profile.departemen
      ) ?? null
    );
  }, [history, latestResult, profile, todayKey]);

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = nama.trim();
    const trimmedDepartemen = departemen.trim();
    const trimmedJabatan = jabatan.trim();

    if (!trimmedName || !trimmedDepartemen || !trimmedJabatan) {
      setLoginError('Nama, Departemen, dan Jabatan wajib diisi.');
      return;
    }

    const nextProfile: EmployeeProfile = {
      nama: trimmedName,
      departemen: trimmedDepartemen,
      jabatan: trimmedJabatan,
      savedAt: new Date().toISOString(),
    };
    saveEmployeeProfile(nextProfile);
    setProfile(nextProfile);
    setLoginError('');
    setScanFeedback(null);
  };

  const handleLogout = () => {
    clearEmployeeProfile();
    setProfile(null);
    setNama('');
    setDepartemen('');
    setJabatan('');
    setLatestResult(null);
    setScanFeedback(null);
    setConfirmLogout(false);
  };

  const handleQrDetected = (qrValue: string) => {
    setIsScannerOpen(false);
    if (!profile) return;

    const currentWifiEval = evaluateWifiRequirement(
      wifiMode,
      isOnline,
      userConfirmedWifi,
      nativeWifi
    );
    if (!currentWifiEval.allowed) {
      setScanFeedback({
        type: 'error',
        title: `Wajib Wi-Fi ${REQUIRED_WIFI_SSID}`,
        message: currentWifiEval.message,
      });
      return;
    }

    const currentNow = getEffectiveNow(clockOverride);
    const currentDateKey = getTodayDateKey(currentNow);
    const currentJam = formatTimeHHMMSS(currentNow);

    // 1. Validasi QR: harus diawali "ECHO-"
    if (!isValidEchoQr(qrValue)) {
      setScanFeedback({
        type: 'error',
        title: 'QR Code Tidak Valid',
        message: `Kode "${qrValue}" tidak dikenali. Pastikan Anda scan QR Code resmi Meeting Pagi yang diawali ECHO-.`,
      });
      return;
    }

    // 2. Validasi Jam (pakai jam HP)
    const evaluation = evaluateAttendanceWindow(currentNow);

    if (evaluation.state === 'BELUM_DIBUKA') {
      setScanFeedback({
        type: 'warning',
        title: 'Belum Dibuka!',
        message: `Sekarang pukul ${currentJam}. Absensi Meeting Pagi Echo F/S baru dibuka mulai pukul 05.50.`,
      });
      return;
    }

    if (evaluation.state === 'DITUTUP') {
      setScanFeedback({
        type: 'error',
        title: 'DITUTUP',
        message: `Sekarang pukul ${currentJam}. Absensi Meeting Pagi sudah ditutup pada pukul 07.00.`,
      });
      return;
    }

    // 3. Cegah duplikasi absen hari yang sama untuk karyawan yang sama
    const existingToday = history.find(
      (item) =>
        item.tanggal === currentDateKey &&
        item.nama.toLowerCase() === profile.nama.toLowerCase() &&
        item.departemen === profile.departemen
    );

    if (existingToday) {
      setLatestResult(existingToday);
      setScanFeedback({
        type: 'warning',
        title: 'Sudah Absen Hari Ini',
        message: `Anda sudah tercatat ${existingToday.status} hari ini pada pukul ${existingToday.jam}.`,
      });
      return;
    }

    const newRecord: AttendanceRecord = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      tanggal: currentDateKey,
      jam: currentJam,
      nama: profile.nama,
      departemen: profile.departemen,
      jabatan: profile.jabatan,
      status: evaluation.state,
      qrCode: qrValue.trim(),
      timestampMs: currentNow.getTime(),
    };

    const updatedHistory = [newRecord, ...history];
    saveEmployeeHistory(updatedHistory);
    setHistory(updatedHistory);

    const dailyRecords = loadDailyAttendance(currentDateKey);
    saveDailyAttendance(currentDateKey, [newRecord, ...dailyRecords]);

    setLatestResult(newRecord);
    setScanFeedback(null);
  };

  // -------------------------
  // HALAMAN LOGIN PERTAMA KALI
  // -------------------------
  if (!profile) {
    return (
      <div className="mx-auto max-w-5xl px-4 sm:px-6 py-6 sm:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Info Panel (Left on Desktop, compact top summary on mobile) */}
          <div className="lg:col-span-5 bg-[#0B162C] border border-slate-800/90 rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-medium text-sky-400">
                <Building2 className="w-4 h-4 shrink-0" />
                <span>Echo F/S · Absensi Karyawan</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight leading-tight text-balance">
                Masuk Sekali untuk Absensi Meeting Pagi
              </h1>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                Data profil Anda tersimpan otomatis di perangkat ini sehingga Anda tidak perlu
                login ulang setiap pagi.
              </p>
            </div>

            <div className="mt-8 pt-6 border-t border-slate-800 space-y-3">
              <div className="text-xs font-medium text-slate-400">Jadwal & Aturan Kehadiran</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-2.5 text-sm">
                <div className="flex items-center justify-between py-2 border-b border-slate-800/70">
                  <span className="text-slate-300">Hadir Tepat Waktu</span>
                  <span className="font-mono tabular-nums font-semibold text-emerald-400">
                    05.50 – 06.10
                  </span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-800/70">
                  <span className="text-slate-300">Terlambat</span>
                  <span className="font-mono tabular-nums font-semibold text-orange-400">
                    06.10 – 07.00
                  </span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className="text-slate-300">Absensi Ditutup</span>
                  <span className="font-mono tabular-nums font-semibold text-rose-400">
                    07.00
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Login Form Card */}
          <div className="lg:col-span-7 bg-[#0B162C] border border-slate-800/90 rounded-2xl p-6 sm:p-8">
            <h2 className="text-xl font-bold text-white mb-1">Data Diri Karyawan</h2>
            <p className="text-sm text-slate-400 mb-6">
              Lengkapi identitas berikut sebelum memindai QR Code meeting.
            </p>

            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="emp-nama"
                  className="block text-sm font-medium text-slate-200 mb-1.5"
                >
                  Nama
                </label>
                <input
                  id="emp-nama"
                  type="text"
                  required
                  value={nama}
                  onChange={(e) => {
                    setNama(e.target.value);
                    if (loginError) setLoginError('');
                  }}
                  placeholder="Isi nama Anda"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#060D1A] border border-slate-700 text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400 text-base"
                />
              </div>

              <div>
                <label
                  htmlFor="emp-departemen"
                  className="block text-sm font-medium text-slate-200 mb-1.5"
                >
                  Departemen
                </label>
                <input
                  id="emp-departemen"
                  type="text"
                  required
                  value={departemen}
                  onChange={(e) => {
                    setDepartemen(e.target.value);
                    if (loginError) setLoginError('');
                  }}
                  placeholder="Isi departemen Anda"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#060D1A] border border-slate-700 text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400 text-base"
                />
              </div>

              <div>
                <label
                  htmlFor="emp-jabatan"
                  className="block text-sm font-medium text-slate-200 mb-1.5"
                >
                  Jabatan
                </label>
                <input
                  id="emp-jabatan"
                  type="text"
                  required
                  value={jabatan}
                  onChange={(e) => {
                    setJabatan(e.target.value);
                    if (loginError) setLoginError('');
                  }}
                  placeholder="Isi jabatan Anda"
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[#060D1A] border border-slate-700 text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400 text-base"
                />
              </div>

              {loginError && (
                <p className="text-sm text-rose-400 font-medium" role="alert">
                  {loginError}
                </p>
              )}

              <div className="pt-2">
                <button
                  type="submit"
                  className="w-full min-h-[54px] px-6 py-3.5 rounded-xl bg-sky-500 hover:bg-sky-400 active:scale-[0.99] text-slate-950 font-bold text-base flex items-center justify-center gap-2.5 transition-all cursor-pointer"
                >
                  <UserCheck className="w-5 h-5" />
                  Simpan & Masuk
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------
  // HALAMAN UTAMA KARYAWAN
  // -------------------------
  const windowStatusStyle = (() => {
    switch (windowEval.state) {
      case 'HADIR':
        return {
          text: 'text-emerald-400',
          border: 'border-emerald-500/35',
          bg: 'bg-emerald-500/10',
        };
      case 'TERLAMBAT':
        return {
          text: 'text-orange-400',
          border: 'border-orange-500/35',
          bg: 'bg-orange-500/10',
        };
      case 'BELUM_DIBUKA':
        return {
          text: 'text-sky-300',
          border: 'border-sky-500/35',
          bg: 'bg-sky-500/10',
        };
      case 'DITUTUP':
        return {
          text: 'text-rose-400',
          border: 'border-rose-500/35',
          bg: 'bg-rose-500/10',
        };
    }
  })();

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-5 sm:py-8 space-y-6">
      {/* Greeting & Profile Strip */}
      <section className="bg-[#0B162C] border border-slate-800/90 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight truncate">
            Halo, {profile.nama}
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-300">
            <span className="font-medium text-sky-300">{profile.departemen}</span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span>{profile.jabatan}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!confirmLogout ? (
            <button
              type="button"
              onClick={() => setConfirmLogout(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#112240] hover:bg-[#162C52] border border-slate-700/80 text-sm font-medium text-slate-200 flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4 text-slate-400" />
              Ganti Akun / Logout
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-sm font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                Ya, Logout
              </button>
              <button
                type="button"
                onClick={() => setConfirmLogout(false)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#112240] hover:bg-[#162C52] text-sm font-medium text-slate-300 transition-colors whitespace-nowrap cursor-pointer"
              >
                Batal
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Main 2-Column Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left/Top Column: Meeting Card + Scan Button + Result */}
        <div className="lg:col-span-7 space-y-5">
          {/* Card Meeting */}
          <section className="bg-[#0B162C] border border-slate-800/90 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-medium text-sky-400">Jadwal Harian</p>
                <h2 className="text-xl sm:text-2xl font-bold text-white">
                  Meeting Pagi 06.00 - 07.00
                </h2>
                <p className="text-sm text-slate-400">{formatIndonesianDate(now)}</p>
              </div>

              <div className="sm:text-right">
                <div className="text-xs text-slate-400 mb-0.5">
                  {clockOverride
                    ? `Jam Meeting (Simulasi Admin · ${clockOverride.label})`
                    : 'Jam Perangkat'}
                </div>
                <div className="text-2xl sm:text-3xl font-mono font-bold tabular-nums text-white">
                  {formatTimeHHMMSS(now)}
                </div>
              </div>
            </div>

            {/* Info Aturan */}
            <div className="py-3.5 px-4 rounded-xl bg-[#060D1A] border border-slate-800/90 text-xs sm:text-sm text-slate-300 leading-relaxed">
              Hadir: <span className="font-mono font-semibold text-emerald-400">05.50 - 06.10</span>
              <span className="mx-2 text-slate-600">|</span>
              Terlambat:{' '}
              <span className="font-mono font-semibold text-orange-400">06.10 - 07.00</span>
              <span className="mx-2 text-slate-600">|</span>
              Tutup: <span className="font-mono font-semibold text-rose-400">07.00</span>
              <span className="mx-2 text-slate-600">|</span>
              Wi-Fi Wajib: <span className="font-mono font-semibold text-sky-300">{REQUIRED_WIFI_SSID}</span>
            </div>

            {/* Status Jendela Saat Ini */}
            <div
              className={`rounded-xl px-4 py-3 border ${windowStatusStyle.bg} ${windowStatusStyle.border} flex items-center justify-between gap-3`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Clock className={`w-5 h-5 shrink-0 ${windowStatusStyle.text}`} />
                <div className="min-w-0">
                  <div className={`text-sm font-bold ${windowStatusStyle.text}`}>
                    Status Saat Ini: {windowEval.label}
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5">{windowEval.description}</p>
                </div>
              </div>
            </div>

            {/* Syarat Koneksi Wi-Fi ONWJ-GUEST */}
            <div
              className={`rounded-xl px-4 py-3.5 border space-y-2.5 ${
                wifiEval.allowed
                  ? 'bg-emerald-500/10 border-emerald-500/35'
                  : 'bg-[#060D1A] border-slate-700/80'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {wifiEval.allowed ? (
                  <Wifi className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <WifiOff className="w-5 h-5 text-orange-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div
                    className={`text-sm font-bold ${
                      wifiEval.allowed ? 'text-emerald-400' : 'text-orange-300'
                    }`}
                  >
                    Syarat Wi-Fi: {wifiEval.statusLabel}
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                    {wifiEval.message}
                  </p>
                </div>
              </div>

              {wifiEval.needsManualConfirm && (
                <label className="flex items-center gap-3 pt-2 border-t border-slate-800/80 min-h-[44px] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={userConfirmedWifi}
                    onChange={(e) => {
                      setUserConfirmedWifi(e.target.checked);
                      if (e.target.checked && scanFeedback?.title.includes(REQUIRED_WIFI_SSID)) {
                        setScanFeedback(null);
                      }
                    }}
                    className="w-5 h-5 rounded border-slate-600 bg-[#060D1A] accent-sky-500 shrink-0 cursor-pointer"
                  />
                  <span className="text-sm font-medium text-white">
                    Saya sudah terhubung ke Wi-Fi{' '}
                    <span className="font-mono text-sky-300">{REQUIRED_WIFI_SSID}</span>
                  </span>
                </label>
              )}

              {wifiEval.nativeAction && (
                <div className="pt-2 border-t border-slate-800/80 flex flex-wrap gap-2">
                  {wifiEval.nativeAction === 'REQUEST_PERMISSION' && (
                    <button
                      type="button"
                      onClick={async () => {
                        const info = await requestNativeWifiPermission();
                        setNativeWifi(info);
                      }}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
                    >
                      Izinkan Akses Lokasi
                    </button>
                  )}
                  {wifiEval.nativeAction === 'OPEN_LOCATION' && (
                    <button
                      type="button"
                      onClick={() => openNativeLocationSettings()}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
                    >
                      Aktifkan GPS / Lokasi
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={refreshNativeWifi}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#112240] hover:bg-[#162C52] border border-slate-700 text-slate-200 font-medium text-xs sm:text-sm transition-colors cursor-pointer"
                  >
                    Cek Ulang Wi-Fi
                  </button>
                </div>
              )}
            </div>

            {/* Tombol Besar SCAN QR DI LAYAR */}
            <button
              type="button"
              onClick={() => {
                if (!wifiEval.allowed) {
                  setScanFeedback({
                    type: 'warning',
                    title: `Wajib Konek Wi-Fi ${REQUIRED_WIFI_SSID}`,
                    message: wifiEval.message,
                  });
                  return;
                }
                setScanFeedback(null);
                setIsScannerOpen(true);
              }}
              className={`w-full min-h-[64px] px-6 py-4 rounded-2xl font-bold text-lg tracking-wide flex items-center justify-center gap-3 transition-all cursor-pointer ${
                wifiEval.allowed
                  ? 'bg-sky-500 hover:bg-sky-400 active:scale-[0.99] text-slate-950 shadow-lg shadow-sky-950/50'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
              }`}
            >
              <QrCode className="w-6 h-6 shrink-0" />
              <span>SCAN QR DI LAYAR</span>
            </button>
          </section>

          {/* Pesan Validasi / Error Scan */}
          {scanFeedback && (
            <section
              role="alert"
              className={`rounded-2xl p-5 border ${
                scanFeedback.type === 'error'
                  ? 'bg-rose-950/40 border-rose-500/50'
                  : 'bg-orange-950/40 border-orange-500/50'
              }`}
            >
              <div className="flex items-start gap-3.5">
                {scanFeedback.type === 'error' ? (
                  <XCircle className="w-6 h-6 text-rose-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-6 h-6 text-orange-400 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <h3
                    className={`text-base font-bold ${
                      scanFeedback.type === 'error' ? 'text-rose-300' : 'text-orange-300'
                    }`}
                  >
                    {scanFeedback.title}
                  </h3>
                  <p className="text-sm text-slate-200 leading-relaxed">{scanFeedback.message}</p>
                </div>
              </div>
            </section>
          )}

          {/* Card Besar Hasil Absen Hari Ini */}
          {todayRecord && (
            <section
              className={`rounded-2xl p-6 border ${
                todayRecord.status === 'HADIR'
                  ? 'bg-emerald-950/35 border-emerald-500/50'
                  : 'bg-orange-950/35 border-orange-500/50'
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-slate-300">
                    Hasil Absensi Hari Ini · {formatShortIndonesianDate(todayRecord.tanggal)}
                  </p>
                  <div className="flex items-center gap-2.5 pt-1">
                    <CheckCircle2
                      className={`w-8 h-8 shrink-0 ${
                        todayRecord.status === 'HADIR' ? 'text-emerald-400' : 'text-orange-400'
                      }`}
                    />
                    <span
                      className={`text-3xl font-bold tracking-tight ${
                        todayRecord.status === 'HADIR' ? 'text-emerald-400' : 'text-orange-400'
                      }`}
                    >
                      {todayRecord.status}
                    </span>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-xs text-slate-400">Jam Absen</div>
                  <div className="text-2xl font-mono font-bold tabular-nums text-white">
                    {todayRecord.jam}
                  </div>
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-700/60 grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                <div>
                  <div className="text-xs text-slate-400">Nama</div>
                  <div className="font-semibold text-white truncate">{todayRecord.nama}</div>
                </div>
                <div>
                  <div className="text-xs text-slate-400">Departemen / Jabatan</div>
                  <div className="font-medium text-slate-200 truncate">
                    {todayRecord.departemen} · {todayRecord.jabatan}
                  </div>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <div className="text-xs text-slate-400">Kode QR</div>
                  <div className="font-mono text-xs text-sky-300 truncate">{todayRecord.qrCode}</div>
                </div>
              </div>
            </section>
          )}
        </div>

        {/* Right/Bottom Column: Riwayat Absen */}
        <section className="lg:col-span-5 bg-[#0B162C] border border-slate-800/90 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-800">
            <div className="flex items-center gap-2.5">
              <History className="w-5 h-5 text-sky-400 shrink-0" />
              <h2 className="text-lg font-bold text-white">Riwayat Absen</h2>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              {history.length} catatan
            </span>
          </div>

          {history.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-300">Belum ada riwayat absensi</p>
              <p className="text-xs text-slate-400 max-w-xs mx-auto leading-relaxed">
                Tekan tombol SCAN QR DI LAYAR saat Meeting Pagi berlangsung untuk mencatat
                kehadiran Anda.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-800/80 max-h-[480px] overflow-y-auto">
              {history.map((item) => (
                <li
                  key={item.id}
                  className="py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-sm font-semibold text-white truncate">
                      {formatShortIndonesianDate(item.tanggal)}
                    </div>
                    <div className="text-xs text-slate-400 truncate">
                      {item.departemen} · {item.jabatan} ·{' '}
                      <span className="font-mono">{item.qrCode}</span>
                    </div>
                  </div>

                  <div className="text-right shrink-0 space-y-0.5">
                    <div
                      className={`text-xs font-bold ${
                        item.status === 'HADIR' ? 'text-emerald-400' : 'text-orange-400'
                      }`}
                    >
                      {item.status}
                    </div>
                    <div className="text-sm font-mono tabular-nums text-slate-200">{item.jam}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <QrScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onDetected={handleQrDetected}
      />
    </div>
  );
};
