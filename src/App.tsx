/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { Monitor, Smartphone } from 'lucide-react';
import { AdminMode } from './components/AdminMode';
import { EmployeeMode } from './components/EmployeeMode';
import { ClockOverride, WifiSimulationMode } from './types/attendance';
import {
  CLOCK_OVERRIDE_KEY,
  SYNC_CHANNEL_NAME,
  WIFI_MODE_KEY,
  loadClockOverride,
  loadWifiMode,
  saveClockOverride,
  saveWifiMode,
} from './utils/attendance';

type AppMode = 'employee' | 'admin';

export default function App() {
  const [mode, setMode] = useState<AppMode>('employee');
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('echo_fs_admin_auth') === '1';
    } catch {
      return false;
    }
  });
  const [clockOverride, setClockOverride] = useState<ClockOverride | null>(() =>
    loadClockOverride()
  );
  const [wifiMode, setWifiMode] = useState<WifiSimulationMode>(() => loadWifiMode());

  useEffect(() => {
    const syncSettings = () => {
      setClockOverride(loadClockOverride());
      setWifiMode(loadWifiMode());
    };

    const handleStorage = (e: StorageEvent) => {
      if (!e.key || e.key === CLOCK_OVERRIDE_KEY || e.key === WIFI_MODE_KEY) {
        syncSettings();
      }
    };
    window.addEventListener('storage', handleStorage);

    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
        channel.onmessage = () => syncSettings();
      }
    } catch {
      // Ignore BroadcastChannel errors
    }

    return () => {
      window.removeEventListener('storage', handleStorage);
      channel?.close();
    };
  }, []);

  const handleChangeClockOverride = (next: ClockOverride | null) => {
    saveClockOverride(next);
    setClockOverride(next);
  };

  const handleChangeWifiMode = (next: WifiSimulationMode) => {
    saveWifiMode(next);
    setWifiMode(next);
  };

  const handleAdminAuthenticate = () => {
    setIsAdminAuthenticated(true);
    try {
      sessionStorage.setItem('echo_fs_admin_auth', '1');
    } catch {
      // Ignore sessionStorage errors
    }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[#060D1A] text-slate-100">
      {/* Compact Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-[#060D1A]/90 backdrop-blur-md border-b border-slate-800/80 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setMode('employee');
            }}
            className="flex items-center gap-2.5 text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            <svg
              viewBox="0 0 28 28"
              className="w-6 h-6 text-sky-400 shrink-0"
              fill="none"
              aria-hidden="true"
            >
              <rect
                x="2"
                y="2"
                width="24"
                height="24"
                rx="6"
                stroke="currentColor"
                strokeWidth="2"
              />
              <path
                d="M8.5 14.5L12 18L19.5 10"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>Echo F/S Absensi</span>
          </a>

          <div className="flex items-center shrink-0">
            {mode === 'employee' ? (
              <button
                type="button"
                onClick={() => setMode('admin')}
                className="min-h-[40px] px-3.5 sm:px-4 py-1.5 rounded-xl bg-[#112240] hover:bg-[#162C52] border border-slate-700/80 text-xs sm:text-sm font-semibold text-sky-300 hover:text-white flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Monitor className="w-4 h-4 shrink-0" />
                <span>Mode Admin / Layar Meeting</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setMode('employee')}
                className="min-h-[40px] px-3.5 sm:px-4 py-1.5 rounded-xl bg-[#112240] hover:bg-[#162C52] border border-slate-700/80 text-xs sm:text-sm font-semibold text-slate-200 hover:text-white flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Smartphone className="w-4 h-4 text-sky-400 shrink-0" />
                <span>Mode Karyawan</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="top" className="flex-1">
        {mode === 'employee' ? (
          <EmployeeMode clockOverride={clockOverride} wifiMode={wifiMode} />
        ) : (
          <AdminMode
            isAuthenticated={isAdminAuthenticated}
            onAuthenticate={handleAdminAuthenticate}
            onExitToEmployee={() => setMode('employee')}
            clockOverride={clockOverride}
            onChangeClockOverride={handleChangeClockOverride}
            wifiMode={wifiMode}
            onChangeWifiMode={handleChangeWifiMode}
          />
        )}
      </main>
    </div>
  );
}
