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
      <main
        className="route-loading"
        role="alert"
        style={{ padding: '24px', textAlign: 'center' }}
      >
        <div
          style={{
            display: 'grid',
            gap: '14px',
            maxWidth: '400px',
            padding: '28px 24px',
            borderRadius: '20px',
            background: 'var(--card)',
            color: 'var(--foreground)',
            boxShadow: 'var(--control-shadow)',
          }}
        >
          <h1 style={{ fontSize: '20px', fontWeight: 660, letterSpacing: '-0.03em', margin: 0 }}>
            {chunkErr ? 'A newer version is ready' : 'Could not open this page'}
          </h1>
          <p style={{ fontSize: '14px', lineHeight: 1.5, color: 'var(--muted-foreground)', margin: 0 }}>
            {chunkErr
              ? 'Reload to finish opening your meeting room.'
              : 'Something interrupted loading this screen. Try reloading or returning to meetings.'}
          </p>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', marginTop: '4px' }}>
            <button
              type="button"
              className="ink-button"
              style={{ minHeight: '40px', padding: '0 18px', fontSize: '14px' }}
              onClick={() => window.location.reload()}
            >
              Reload
            </button>
            <button
              type="button"
              className="snow-button"
              style={{ minHeight: '40px', padding: '0 18px', fontSize: '14px' }}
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
