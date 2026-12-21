import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = 'Something went wrong while loading the app. Please reload and try again.';
    try {
      const parsed = JSON.parse(error.message) as { error?: unknown };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        message = parsed.error.includes('permission')
          ? 'Your account does not have permission to access this record. Please sign out and sign in again.'
          : parsed.error;
      }
    } catch {
      if (error.message && error.message.length < 220) {
        message = error.message;
      }
    }
    return { hasError: true, message };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled UI error:', error, info.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F6F9F9] px-4 py-10 text-[#0F2A2E]">
          <div className="w-full max-w-sm rounded-2xl border border-[#DCE5E5] bg-white p-6 text-center shadow-[0_1px_3px_rgba(15,42,46,0.05)]">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDF0F0] text-[#9A2525]">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-base font-bold text-[#0F2A2E]">
              Unable to display DischAI
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-[#4B6367]">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#0D7A75] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0A615D] cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Reload App</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
