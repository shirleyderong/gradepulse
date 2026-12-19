import React, { useEffect, useRef } from 'react';
import { CheckCircle2, AlertTriangle, X } from 'lucide-react';

/**
 * Floating message shown at the bottom of the screen after an action ("Score saved", errors).
 * It stays visible wherever the user is on the page, so the result of pressing a button is never
 * hidden off-screen. Screen readers announce it (polite for success, assertive for errors).
 * Success messages close by themselves after 6 seconds; errors stay until dismissed.
 */
export default function Toast({ feedback, onClose }) {
  // Keep the latest onClose without restarting the timer on every re-render
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!feedback || feedback.type === 'error') return undefined;
    const timer = window.setTimeout(() => onCloseRef.current(), 6000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const isError = feedback?.type === 'error';

  return (
    <div
      aria-live={isError ? 'assertive' : 'polite'}
      role={isError ? 'alert' : 'status'}
      className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4"
    >
      {feedback && (
        <div
          className={`pointer-events-auto flex w-full max-w-xl items-start gap-3 rounded-lg border-2 p-4 text-base font-semibold shadow-lg ${
            isError
              ? 'border-red-400 bg-red-50 text-red-950'
              : 'border-emerald-400 bg-emerald-50 text-emerald-950'
          }`}
        >
          {isError ? (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          )}
          <span className="flex-1">{feedback.text}</span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md hover:bg-black/5"
            aria-label="Close message"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
