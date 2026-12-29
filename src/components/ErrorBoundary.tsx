import { Component, ErrorInfo, ReactNode } from 'react';
import { BUSINESS_INFO } from '../lib/constants';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error.message || 'An unexpected error occurred.' };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught application error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0B0D] text-[#F6F2EB] flex items-center justify-center p-6">
          <div className="max-w-lg w-full border border-[#F6F2EB]/15 bg-[#141417] p-8 md:p-10 rounded-xl text-center">
            <h1 className="font-serif text-3xl text-[#F6F2EB] mb-3">
              Something interrupted your session
            </h1>
            <p className="text-sm text-[#A9A39A] leading-relaxed mb-6">
              Please reload the page to continue, or reach us directly at{' '}
              <a href={BUSINESS_INFO.phoneHref} className="text-[#C5A265] underline">
                {BUSINESS_INFO.phoneDisplay}
              </a>{' '}
              for immediate chauffeur reservations.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-6 py-2.5 rounded-full bg-[#C5A265] text-[#0B0B0D] text-sm font-medium hover:bg-[#D6B77E] transition-colors whitespace-nowrap"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
