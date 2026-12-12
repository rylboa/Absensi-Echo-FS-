import React, { useState } from 'react';
import { Monitor, Smartphone } from 'lucide-react';
import { AdminMode } from './components/AdminMode';
import { AppLogo } from './components/AppLogo';
import { EmployeeMode } from './components/EmployeeMode';
import { useFirebaseAuth } from './hooks/useFirebaseAuth';

type WebAppMode = 'employee' | 'admin';

function resolveInitialWebMode(): WebAppMode {
  if (typeof window === 'undefined') return 'employee';
  const params = new URLSearchParams(window.location.search);
  if (
    params.get('mode') === 'admin' ||
    window.location.hash === '#admin' ||
    window.location.pathname.endsWith('/admin')
  ) {
    return 'admin';
  }
  return 'employee';
}

export const WebApp: React.FC = () => {
  const [mode, setMode] = useState<WebAppMode>(() => resolveInitialWebMode());
  const authState = useFirebaseAuth(mode === 'admin');

  const switchMode = (nextMode: WebAppMode) => {
    setMode(nextMode);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (nextMode === 'admin') {
        url.searchParams.set('mode', 'admin');
      } else {
        url.searchParams.delete('mode');
      }
      window.history.replaceState(null, '', url.toString());
    }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[#060D1A] text-slate-100">
      <header className="sticky top-0 z-30 bg-[#060D1A]/90 backdrop-blur-md border-b border-slate-800/80 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              switchMode('employee');
            }}
            className="flex items-center gap-2.5 text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            <AppLogo />
            <span>Echo F/S Absensi</span>
          </a>

          <div className="flex items-center shrink-0">
            {mode === 'employee' ? (
              <button
                type="button"
                onClick={() => switchMode('admin')}
                className="min-h-[40px] px-3.5 sm:px-4 py-1.5 rounded-xl bg-[#112240] hover:bg-[#162C52] border border-slate-700/80 text-xs sm:text-sm font-semibold text-sky-300 hover:text-white flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Monitor className="w-4 h-4 shrink-0" />
                <span>Dashboard Admin (Web)</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => switchMode('employee')}
                className="min-h-[40px] px-3.5 sm:px-4 py-1.5 rounded-xl bg-[#112240] hover:bg-[#162C52] border border-slate-700/80 text-xs sm:text-sm font-semibold text-slate-200 hover:text-white flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Smartphone className="w-4 h-4 text-sky-400 shrink-0" />
                <span>Mode Karyawan</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {mode === 'employee' ? (
          <EmployeeMode authState={authState} />
        ) : (
          <AdminMode
            authState={authState}
            onExitToEmployee={() => switchMode('employee')}
          />
        )}
      </main>
    </div>
  );
};
