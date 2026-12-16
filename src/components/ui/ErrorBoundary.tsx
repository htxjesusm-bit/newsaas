import { Component, type ReactNode } from 'react';
import { firstRenderDone } from './splash';

/** A page whose code failed to load (connection dropped, new version deployed) says so and offers a way on. */
export class PageBoundary extends Component<{ children: ReactNode; resetKey?: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: Error) { console.error('page', e.message); firstRenderDone(); /* never leave the loading screen over the error */ }
  componentDidUpdate(prev: { resetKey?: string }) { if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false }); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="page-failed" role="alert">
        <h1>This page did not load</h1>
        <p>The connection may have dropped, or a newer version was just released. Your saved work is not affected.</p>
        <div className="btn-row"><button className="btn btn--md btn--primary" onClick={() => window.location.reload()}>Reload</button><a className="btn btn--md btn--secondary" href="/">Go to the dashboard</a></div>
      </div>
    );
  }
}
