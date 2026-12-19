import React, { useEffect } from 'react';
import { X, Scale } from 'lucide-react';
import { UNIVERSITY_GRADING_SCALE } from '../lib/grading.js';

export default function GradeScaleModal({ open, onClose }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scale-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-stone-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-stone-200 pb-4">
          <div className="flex items-center gap-2.5">
            <Scale className="h-6 w-6 text-maroon-700" aria-hidden="true" />
            <div>
              <h2 id="scale-modal-title" className="text-xl font-bold text-stone-900">
                How grades and warnings work
              </h2>
              <p className="text-base text-stone-700">
                1.00 is the highest grade, 3.00 is the minimum passing mark (60%), and 5.00 is failing.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary !px-3"
            aria-label="Close"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-base">
            <thead>
              <tr className="border-b-2 border-stone-200 bg-stone-50 text-stone-900">
                <th scope="col" className="px-3 py-2.5 font-bold">
                  Grade
                </th>
                <th scope="col" className="px-3 py-2.5 font-bold">
                  Score needed
                </th>
                <th scope="col" className="px-3 py-2.5 font-bold">
                  Meaning
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {UNIVERSITY_GRADING_SCALE.map((row) => (
                <tr key={row.grade} className="hover:bg-stone-50">
                  <td className="px-3 py-2 font-bold text-stone-900">{row.grade.toFixed(2)}</td>
                  <td className="px-3 py-2 text-stone-800">
                    {row.grade === 5.0
                      ? 'Below 60.0%'
                      : `${row.minPercent.toFixed(0)}% – ${row.maxPercent.toFixed(2)}%`}
                  </td>
                  <td className="px-3 py-2 text-stone-800">{row.label}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-5 rounded-lg border border-stone-200 bg-stone-50 p-4 text-base text-stone-800">
          <h3 className="font-bold text-stone-900">When a subject gets a warning</h3>
          <ul className="mt-2 list-disc space-y-1.5 pl-5">
            <li>
              <strong>High Risk:</strong> the grade so far is below 60% (failing), 3 or more items are missed or past due, or the grade is barely passing with 2 missed items.
            </li>
            <li>
              <strong>At Risk:</strong> the grade so far is between 60% and 69.99% (3.00 or 2.75), 2 items are missed, or the grade suddenly dropped 10 or more points to below 75%.
            </li>
            <li>
              <strong>Needs Attention:</strong> 1 item is missed or past due, or the grade is more than 6 points below the student&apos;s goal.
            </li>
          </ul>
        </div>

        <div className="mt-5 flex justify-end">
          <button type="button" onClick={onClose} className="btn-primary">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
