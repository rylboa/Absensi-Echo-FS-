import React from 'react';
import { AppLogo } from './components/AppLogo';
import { EmployeeMode } from './components/EmployeeMode';
import { useFirebaseAuth } from './hooks/useFirebaseAuth';

export const EmployeeApp: React.FC = () => {
  const authState = useFirebaseAuth(false);

  return (
    <div className="min-h-dvh flex flex-col bg-[#060D1A] text-slate-100">
      <header className="sticky top-0 z-30 bg-[#060D1A]/90 backdrop-blur-md border-b border-slate-800/80 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            <AppLogo />
            <span>Echo F/S Absensi</span>
          </div>

          <span className="text-xs font-medium text-sky-300 whitespace-nowrap">
            Absensi Karyawan
          </span>
        </div>
      </header>

      <main id="top" className="flex-1">
        <EmployeeMode authState={authState} />
      </main>
    </div>
  );
};
