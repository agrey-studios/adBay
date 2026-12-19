import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected application error occurred.' };
  }

  render() {
    if (this.state.hasError) {
      let parsedMsg = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed && parsed.error) {
          parsedMsg = `${parsed.error} (${parsed.operationType || 'operation'} on ${parsed.path || 'unknown'})`;
        }
      } catch {
        // non-JSON error message
      }

      return (
        <div className="min-h-screen bg-[#F6F7F9] dark:bg-[#121212] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-6 shadow-sm dark:shadow-none">
            <h1 className="text-lg font-bold text-slate-900 dark:text-white mb-2">Something went wrong</h1>
            <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3] mb-4 break-words">{parsedMsg}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-[#1DB954] text-black text-[13px] font-bold rounded-full hover:bg-[#1ed760] transition-colors"
            >
              Reload adBay
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
