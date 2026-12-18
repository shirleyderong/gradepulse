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
                University 1.00–5.00 Grading Scale & Early-Warning Rules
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
            aria-label="Close grading scale dialog"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-base">
            <thead>
              <tr className="border-b-2 border-stone-200 bg-stone-50 text-stone-900">
                <th scope="col" className="px-3 py-2.5 font-bold">
                  University Grade
                </th>
                <th scope="col" className="px-3 py-2.5 font-bold">
                  Weighted Percentage
                </th>
                <th scope="col" className="px-3 py-2.5 font-bold">
                  Descriptive Standing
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
          <h3 className="font-bold text-stone-900">Rule-Based Early-Warning Triggers</h3>
          <ul className="mt-2 list-disc space-y-1.5 pl-5">
            <li>
              <strong>High Risk:</strong> Running standing below 60.0% (Grade 5.00), 3 or more missed/overdue submissions, or borderline 3.00 combined with 2 missed submissions.
            </li>
            <li>
              <strong>At Risk (Moderate):</strong> Running standing between 60.0% and 69.99% (Grades 3.00 or 2.75 nearing failure), 2 repeated missed submissions, or a sharp 10+ point drop below 75%.
            </li>
            <li>
              <strong>Watch (Low):</strong> 1 overdue unrecorded submission or standing more than 6 points below the student&apos;s saved target grade.
            </li>
          </ul>
        </div>

        <div className="mt-5 flex justify-end">
          <button type="button" onClick={onClose} className="btn-primary">
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}
