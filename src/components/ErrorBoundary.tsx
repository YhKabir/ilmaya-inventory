import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected error' };
  }

  componentDidCatch(error: Error) {
    console.error('App error boundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="login-screen" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: '#fff8f0' }}>
          <div className="panel" style={{ maxWidth: 440, textAlign: 'center' }}>
            <img src="/assets/ilmaya-favicon.png" alt="ILMAYA" style={{ width: 52, height: 56, margin: '0 auto 12px', objectFit: 'contain' }} />
            <h3 style={{ marginBottom: 8 }}>কিছু একটা সমস্যা হয়েছে / Something went wrong</h3>
            <p className="mini" style={{ marginBottom: 16 }}>{this.state.message}</p>
            <button className="btn" type="button" onClick={() => window.location.reload()}>
              রিলোড করুন / Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
