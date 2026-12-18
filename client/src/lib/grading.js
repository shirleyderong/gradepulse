export const UNIVERSITY_GRADING_SCALE = [
  { grade: 1.00, minPercent: 96.0, maxPercent: 100.0, label: 'Excellent' },
  { grade: 1.25, minPercent: 92.0, maxPercent: 95.99, label: 'Excellent' },
  { grade: 1.50, minPercent: 88.0, maxPercent: 91.99, label: 'Very Good' },
  { grade: 1.75, minPercent: 84.0, maxPercent: 87.99, label: 'Very Good' },
  { grade: 2.00, minPercent: 80.0, maxPercent: 83.99, label: 'Good' },
  { grade: 2.25, minPercent: 75.0, maxPercent: 79.99, label: 'Good' },
  { grade: 2.50, minPercent: 70.0, maxPercent: 74.99, label: 'Satisfactory' },
  { grade: 2.75, minPercent: 65.0, maxPercent: 69.99, label: 'Fair (Near Borderline)' },
  { grade: 3.00, minPercent: 60.0, maxPercent: 64.99, label: 'Passing (Borderline)' },
  { grade: 5.00, minPercent: 0.0,  maxPercent: 59.99, label: 'Failing' }
];

export function percentageToGrade(percent) {
  if (percent === null || percent === undefined || Number.isNaN(Number(percent))) {
    return null;
  }
  const p = Number(percent);
  for (const tier of UNIVERSITY_GRADING_SCALE) {
    if (p >= tier.minPercent) return tier;
  }
  return UNIVERSITY_GRADING_SCALE[UNIVERSITY_GRADING_SCALE.length - 1];
}

export function formatGradeValue(grade) {
  if (grade === null || grade === undefined || Number.isNaN(Number(grade))) {
    return '—';
  }
  return Number(grade).toFixed(2);
}
