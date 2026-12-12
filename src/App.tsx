/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense } from 'react';
import { EmployeeApp } from './EmployeeApp';
import { ErrorBoundary } from './components/ErrorBoundary';
import { isNativeAndroidApp } from './utils/nativeWifi';

const LazyWebApp =
  import.meta.env.VITE_APP_TARGET === 'employee'
    ? null
    : lazy(() => import('./WebApp').then((module) => ({ default: module.WebApp })));

export default function App() {
  const isNative = isNativeAndroidApp();

  if (!LazyWebApp || isNative) {
    return (
      <ErrorBoundary>
        <EmployeeApp />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <Suspense
        fallback={
          <div className="min-h-dvh bg-[#060D1A] text-slate-300 flex items-center justify-center p-4">
            <div className="w-8 h-8 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
          </div>
        }
      >
        <LazyWebApp />
      </Suspense>
    </ErrorBoundary>
  );
}
