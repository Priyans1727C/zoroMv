import { Component } from "react";

/** Shows a way out when a page crashes, or can't load after a new version went live. */
export default class ErrorBoundary extends Component {
  state = { path: null };

  static getDerivedStateFromError() {
    return { path: window.location.pathname };
  }

  componentDidUpdate() {
    // They moved on to another page: try that one.
    if (this.state.path && this.state.path !== window.location.pathname) this.setState({ path: null });
  }

  render() {
    if (!this.state.path) return this.props.children;
    return (
      <div role="alert" className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
        <h1 className="text-2xl font-bold">This page stopped working</h1>
        <p className="text-sm text-muted-foreground">Reload it, or go back to Home if it happens again.</p>
        <div className="mt-3 flex gap-3">
          <button onClick={() => window.location.reload()} className="min-h-11 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground">Reload</button>
          <a href="/" className="glass-panel inline-flex min-h-11 items-center rounded-full px-6 text-sm font-semibold">Home</a>
        </div>
      </div>
    );
  }
}
