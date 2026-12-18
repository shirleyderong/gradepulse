import React, { useState } from 'react';
import { ShieldAlert, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export default function SessionExpiryBanner() {
  const { showExpiryWarning, secondsRemaining, refreshSession, logout } = useAuth();
  const [extending, setExtending] = useState(false);
  const [error, setError] = useState('');

  if (!showExpiryWarning) return null;

  const mins = Math.floor((secondsRemaining || 0) / 60);
  const secs = String((secondsRemaining || 0) % 60).padStart(2, '0');

  const handleExtend = async () => {
    setExtending(true);
    setError('');
    try {
      await refreshSession();
    } catch (err) {
      setError(err.message || 'Unable to extend session. Please save your work and sign in again.');
    } finally {
      setExtending(false);
    }
  };

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="border-b-2 border-gold-500 bg-gold-50 px-4 py-3 text-maroon-950"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-maroon-800" aria-hidden="true" />
          <div>
            <p className="text-base font-bold">
              Session expiring in {mins}:{secs} — Extend your session so entered scores are not lost.
            </p>
            {error && <p className="mt-1 text-base font-semibold text-red-900">{error}</p>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExtend}
            disabled={extending}
            className="btn-primary"
          >
            <RefreshCw className={`h-4 w-4 ${extending ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{extending ? 'Extending…' : 'Extend Session'}</span>
          </button>
          <button type="button" onClick={logout} className="btn-secondary">
            Sign Out Now
          </button>
        </div>
      </div>
    </div>
  );
}
