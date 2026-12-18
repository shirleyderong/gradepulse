import React from 'react';
import { formatGradeValue } from '../lib/grading.js';

export default function GradeBadge({ grade, label, percent, size = 'md' }) {
  if (grade === null || grade === undefined) {
    return (
      <span className="inline-flex items-center rounded-lg border border-stone-300 bg-stone-100 px-2.5 py-1 text-sm font-semibold text-stone-700">
        No scores recorded yet
      </span>
    );
  }

  const num = Number(grade);
  let style = 'border-emerald-300 bg-emerald-50 text-emerald-950';
  if (num >= 5.0) {
    style = 'border-red-300 bg-red-50 text-red-950';
  } else if (num >= 2.75) {
    style = 'border-amber-300 bg-amber-50 text-amber-950';
  } else if (num >= 2.0) {
    style = 'border-maroon-300 bg-maroon-50 text-maroon-950';
  }

  const sizeClass =
    size === 'lg' ? 'px-3.5 py-1.5 text-lg font-bold' : 'px-2.5 py-1 text-base font-bold';

  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 rounded-lg border ${style} ${sizeClass}`}>
      <span>{formatGradeValue(num)}</span>
      {percent !== null && percent !== undefined && (
        <span className="text-sm font-semibold opacity-90">({Number(percent).toFixed(1)}%)</span>
      )}
      {label && <span className="text-sm font-medium opacity-90">· {label}</span>}
    </span>
  );
}
