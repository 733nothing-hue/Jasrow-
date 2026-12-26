import React from 'react';
import { AlertTriangle, RotateCcw, Trash2 } from 'lucide-react';
import { clearSavedProject } from '../utils/projectStorage';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

/**
 * Crash-proof studio ErrorBoundary so a subsystem failure never blanks or traps the app.
 */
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

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[JARSOW ErrorBoundary]', error, info.componentStack);
  }

  private handleSoftRecover = () => {
    this.setState({ hasError: false, message: '' });
  };

  private handleHardReload = () => {
    window.location.reload();
  };

  private handleResetAutosave = () => {
    clearSavedProject();
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen w-screen bg-neutral-950 text-neutral-100 flex items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full bg-neutral-900 border border-neutral-800 rounded-xl p-6 shadow-2xl space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-white">Studio Recovery Mode</h1>
              <p className="text-xs text-neutral-400">
                A component hit an error. Your auto-saved timeline is protected.
              </p>
            </div>
          </div>

          <div className="p-3 bg-neutral-950 border border-neutral-800 rounded-lg text-[11px] font-mono text-rose-300 break-words">
            {this.state.message}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              onClick={this.handleSoftRecover}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white text-neutral-900 rounded-lg hover:bg-neutral-200 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retry Workspace</span>
            </button>
            <button
              onClick={this.handleHardReload}
              className="px-3 py-2 text-xs font-semibold bg-neutral-800 text-neutral-100 border border-neutral-700 rounded-lg hover:bg-neutral-700 transition-colors"
            >
              Reload Studio
            </button>
            <button
              onClick={this.handleResetAutosave}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-950/60 border border-rose-900/50 rounded-lg transition-colors ml-auto"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Reset Save</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
