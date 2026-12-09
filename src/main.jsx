import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './ui/App.jsx';
import { installNativeAssets } from './nativeAssets.js';

installNativeAssets();

class ErrorBoundary extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error)
      return (
        <main className="crash-card">
          <h1>valofab</h1>
          <h2>The workspace could not open</h2>
          <p>Your saved job has not been replaced.</p>
          <pre>{this.state.error.message}</pre>
          <button onClick={() => location.reload()}>Retry</button>
          <button
            onClick={() => {
              location.href = 'recovery.html';
            }}>
            Open recovery
          </button>
        </main>
      );
    return this.props.children;
  }
}
createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
