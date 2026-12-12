import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Terjadi gangguan sinkronisasi data.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendlyDetail =
        'Terjadi kendala saat menghubungkan ke database realtime. Silakan muat ulang aplikasi.';

      try {
        const parsed = JSON.parse(this.state.errorMessage) as {
          error?: string;
          operationType?: string;
        };
        if (parsed.error?.includes('Quota exceeded')) {
          friendlyDetail =
            'Kuota harian database tercapai. Silakan coba lagi setelah kuota direset.';
        } else if (parsed.error?.toLowerCase().includes('permission')) {
          friendlyDetail =
            'Akses ditolak oleh aturan keamanan database. Pastikan Anda login dengan akun Google yang sesuai.';
        }
      } catch {
        // Keep friendly default message
      }

      return (
        <div className="min-h-dvh bg-[#060D1A] text-slate-100 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-[#0B162C] border border-slate-800 rounded-2xl p-6 space-y-4">
            <div className="w-11 h-11 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5 text-rose-400" />
            </div>
            <h1 className="text-xl font-bold text-white">Kendala Sinkronisasi Database</h1>
            <p className="text-sm text-slate-300 leading-relaxed">{friendlyDetail}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Muat Ulang Aplikasi</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
