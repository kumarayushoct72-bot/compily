import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Kinetix UI error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-[#05070e] text-slate-100 p-6 text-center">
          <div className="max-w-md w-full rounded-xl border border-slate-700/80 bg-[#0b101b] p-6 space-y-4">
            <h1 className="font-display text-2xl font-bold text-white">Kinetix couldn&apos;t load</h1>
            <p className="text-sm text-slate-400 leading-relaxed">
              Your browser encountered an error while rendering the page.
            </p>
            <p className="rounded-lg bg-[#05070e] border border-slate-800 px-3 py-2 font-mono text-xs text-rose-300 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="neon-btn-primary rounded-md px-5 py-2 text-xs font-semibold cursor-pointer"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
