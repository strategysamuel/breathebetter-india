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

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const rawMsg = error instanceof Error ? error.message : '';
    return {
      hasError: true,
      message: rawMsg.trim() || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary] Uncaught UI error:', error?.message || error, info.componentStack);
  }

  handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          aria-live="assertive"
          className="mx-auto my-12 max-w-2xl rounded-xl border border-[#D4E1E5] bg-white p-8 text-[#0F2529]"
        >
          <h2 className="text-xl font-semibold">Something went wrong in the interface</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#3E5A60]">{this.state.message}</p>
          <button
            type="button"
            onClick={this.handleReset}
            className="mt-5 inline-flex min-h-10 items-center justify-center rounded-lg bg-[#0D4A52] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#166570]"
          >
            Reload Workspace
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
