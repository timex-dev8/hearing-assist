import { Component, type ReactNode } from 'react';

type Props = { children: ReactNode; fallback: (retry: () => void) => ReactNode };

/**
 * A crash below this shows `fallback` instead of unmounting the whole app (a blank white screen).
 * `retry` renders the children again, for example after a download that failed.
 */
export class ErrorBoundary extends Component<Props, { failed: boolean; attempt: number }> {
  state = { failed: false, attempt: 0 };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.error(error); }
  retry = () => this.setState(s => ({ failed: false, attempt: s.attempt + 1 }));
  render() {
    // The key remounts the children on retry, so a lazy component asks for its download again.
    return this.state.failed ? this.props.fallback(this.retry) : <Wrap key={this.state.attempt}>{this.props.children}</Wrap>;
  }
}
const Wrap = ({ children }: { children: ReactNode }) => <>{children}</>;

/** Shown when the app itself can't be drawn. Plain markup: whatever broke may be the app's own components. */
export function AppCrashed({ retry }: { retry: () => void }) {
  return <main className="empty" style={{ minHeight: '100dvh', alignContent: 'center' }}>
    <h1 className="empty-title">Something went wrong</h1>
    <p className="empty-detail">Your saved sessions are safe in this browser.</p>
    <p style={{ display: 'flex', gap: '0.5rem' }}>
      <button type="button" className="btn secondary md" onClick={retry}>Try again</button>
      <button type="button" className="btn primary md" onClick={() => location.reload()}>Reload</button>
    </p>
  </main>;
}
