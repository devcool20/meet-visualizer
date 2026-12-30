import { Component, type ErrorInfo, type ReactNode } from 'react';

const CHUNK_RELOAD_KEY = 'orumi:chunk-reload';
const CHUNK_RELOAD_WINDOW_MS = 15_000;

function shouldReloadForChunk(pathname: string): boolean {
  try {
    const raw = sessionStorage.getItem(CHUNK_RELOAD_KEY);
    if (raw) {
      const sep = raw.lastIndexOf(':');
      const prevPath = sep >= 0 ? raw.slice(0, sep) : raw;
      const prevAt = sep >= 0 ? Number(raw.slice(sep + 1)) : 0;
      if (prevPath === pathname && Date.now() - prevAt < CHUNK_RELOAD_WINDOW_MS) return false;
    }
    sessionStorage.setItem(CHUNK_RELOAD_KEY, `${pathname}:${Date.now()}`);
    return true;
  } catch {
    return false;
  }
}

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
    if (!shouldReloadForChunk(window.location.pathname)) return;
    window.location.reload();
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
