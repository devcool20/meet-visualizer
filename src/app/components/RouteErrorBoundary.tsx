import { Component, type ErrorInfo, type ReactNode } from 'react';

const CHUNK_RELOAD_KEY = 'orumi:chunk-reload';

function isChunkLoadError(error: Error | null): boolean {
  if (!error) return false;
  const msg = `${error.name} ${error.message}`;
  return /ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk \d+ failed/i.test(msg);
}

interface Props {
  children: ReactNode;
  resetKey: string;
}

interface State {
  error: Error | null;
}

export class RouteErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[RouteErrorBoundary]', error, info.componentStack);
    if (!isChunkLoadError(error)) return;
    try {
      const last = sessionStorage.getItem(CHUNK_RELOAD_KEY);
      if (last === window.location.pathname) return;
      sessionStorage.setItem(CHUNK_RELOAD_KEY, window.location.pathname);
      window.location.reload();
    } catch {
      /* storage unavailable; show manual recovery UI */
    }
  }

  componentDidUpdate(prevProps: Props) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    const chunkErr = isChunkLoadError(this.state.error);
    return (
      <main className="route-loading" role="alert">
        <div className="route-message">
          <h1>
            {chunkErr ? 'A newer version is ready' : 'Could not open this page'}
          </h1>
          <p>
            {chunkErr
              ? 'Reload to open the current version of this page.'
              : 'Something interrupted loading this screen. Try reloading or returning to meetings.'}
          </p>
          <div className="route-message-actions">
            <button
              type="button"
              className="ink-button"
              onClick={() => window.location.reload()}
            >
              Reload
            </button>
            <button
              type="button"
              className="snow-button"
              onClick={() => window.location.assign('/meet')}
            >
              Meetings
            </button>
          </div>
        </div>
      </main>
    );
  }
}
