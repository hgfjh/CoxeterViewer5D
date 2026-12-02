import { Component, type ErrorInfo, type ReactNode } from "react";

interface AppErrorBoundaryState {
  error?: Error;
}

/**
 * Last line of defence: without it, any render error unmounts the whole app
 * and leaves a blank page. This shows the error and a way back instead.
 */
export class AppErrorBoundary extends Component<
  { children: ReactNode },
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = {};

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("CoxeterViewer5D crashed", error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <main className="app-crash" role="alert">
        <h1>CoxeterViewer5D stopped</h1>
        <p>
          The viewer hit an error it could not recover from. Reloading starts it
          again with the default example.
        </p>
        <pre>{error.message}</pre>
        <button type="button" onClick={() => window.location.reload()}>
          Reload
        </button>
        <p className="app-crash-note">
          If this keeps happening, please report the steps that led here and the
          message above.
        </p>
      </main>
    );
  }
}
