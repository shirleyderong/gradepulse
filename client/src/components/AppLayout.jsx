import React, { useState } from 'react';
import { Scale, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import GradeScaleModal from './GradeScaleModal.jsx';
import SessionExpiryBanner from './SessionExpiryBanner.jsx';

const ROLE_LABELS = {
  student: 'Student',
  instructor: 'Instructor / Adviser',
  admin: 'Administrator'
};

function Logo() {
  return (
    <div className="flex items-center gap-3">
      <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
        <rect width="40" height="40" rx="6" fill="#fbcc4d" />
        <path
          d="M6 22h6l3-8 5 15 4-12 2 5h8"
          fill="none"
          stroke="#611b29"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <div className="leading-tight">
        <span className="block font-serif text-2xl font-bold tracking-tight text-white">GradePulse</span>
        <span className="block text-xs font-semibold uppercase tracking-widest text-gold-200">
          Academic Standing System
        </span>
      </div>
    </div>
  );
}

export default function AppLayout({ children }) {
  const { user, logout, triggerSessionWarningPreview, showExpiryWarning } = useAuth();
  const [scaleOpen, setScaleOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-stone-50">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <SessionExpiryBanner />

      <header className="border-b-4 border-gold-400 bg-maroon-800">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Logo />

          <nav aria-label="Account and reference actions" className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setScaleOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-md px-3 text-base font-semibold text-white hover:bg-maroon-700"
            >
              <Scale className="h-4 w-4 text-gold-300" aria-hidden="true" />
              <span>Grading Scale</span>
            </button>

            {user && (
              <div className="border-l border-maroon-600 pl-4 text-right leading-tight">
                <span className="block text-base font-semibold text-white">{user.name}</span>
                <span className="block text-sm text-gold-200">
                  {ROLE_LABELS[user.role]}
                  {user.id_number ? ` · ${user.id_number}` : ''}
                </span>
              </div>
            )}

            {user && (
              <button
                type="button"
                onClick={logout}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-gold-400 px-4 text-base font-semibold text-maroon-950 hover:bg-gold-300"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            )}
          </nav>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        {children}
      </main>

      <footer className="border-t border-stone-200 bg-white px-4 py-5 text-center text-sm text-stone-600">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-4 gap-y-2">
          <span>
            GradePulse · Alerts are rule-based prompts for academic action, not official registrar determinations.
          </span>
          {user && !showExpiryWarning && (
            <button
              type="button"
              onClick={triggerSessionWarningPreview}
              className="inline-flex min-h-[44px] items-center px-2 font-semibold text-maroon-800 underline underline-offset-2 hover:text-maroon-950"
            >
              Preview session-expiry warning
            </button>
          )}
        </div>
      </footer>

      <GradeScaleModal open={scaleOpen} onClose={() => setScaleOpen(false)} />
    </div>
  );
}
