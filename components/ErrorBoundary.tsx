import React from 'react';

interface Props {
  children: React.ReactNode;
  resetKey?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
  resetKey?: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null, resetKey: props.resetKey };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    // ChunkLoadError = stale HTML referencing old JS chunk hashes after a deploy.
    // Auto-reload once to get fresh HTML. sessionStorage guard prevents infinite
    // reload loops if the error persists after reloading (e.g. mid-deploy).
    const isChunkError =
      error.name === 'ChunkLoadError' ||
      /loading chunk|failed to fetch dynamically imported module|importing a module script failed/i.test(
        error.message
      );
    if (isChunkError) {
      // Key is per-pathname so a guide page reload doesn't block a car page reload
      const key = 'chunk_reload_' + window.location.pathname;
      const lastReloadStr = sessionStorage.getItem(key);
      const lastReload = lastReloadStr ? parseInt(lastReloadStr, 10) : 0;
      if (Date.now() - lastReload > 5000) {
        sessionStorage.setItem(key, String(Date.now()));
        window.location.reload();
        return { hasError: false, error: null };
      }
      // Reloaded too recently on this page — fall through to the error screen
      sessionStorage.removeItem(key);
    }
    return { hasError: true, error };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    // Reset error boundary when the resetKey changes (e.g., route change)
    if (props.resetKey !== state.resetKey) {
      return { hasError: false, error: null, resetKey: props.resetKey };
    }
    return null;
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary]', error.message, error.stack, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      const isDev = import.meta.env?.DEV ?? process.env.NODE_ENV === 'development';
      const errorMsg = this.state.error?.message || 'Unknown error';
      return (
        <div className="min-h-screen bg-white flex items-center justify-center px-6">
          <div className="max-w-md text-center">
            <div className="text-5xl mb-6">🔧</div>
            <h1 className="text-2xl font-bold text-gray-900 mb-3">Something went wrong</h1>
            <p className="text-gray-500 mb-4">
              We hit an unexpected error. Try refreshing the page — if the problem persists, search for a different car.
            </p>
            {isDev && (
              <details className="text-left mb-6 text-xs text-gray-400 bg-gray-50 rounded-lg p-3 cursor-pointer">
                <summary className="font-medium">Error details</summary>
                <pre className="mt-2 whitespace-pre-wrap break-all">{errorMsg}</pre>
              </details>
            )}
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-6 py-3 bg-[#1c3c95] text-white rounded-lg font-medium hover:bg-[#162e75] transition-colors"
            >
              Refresh page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
