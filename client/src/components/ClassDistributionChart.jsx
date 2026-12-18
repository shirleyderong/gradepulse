import React, { useId } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend
} from 'chart.js';
import { Bar } from 'react-chartjs-2';
import { FileText } from 'lucide-react';

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

export default function ClassDistributionChart({ distribution = {}, subjectCode = '' }) {
  const summaryId = useId();
  const entries = Object.entries(distribution);
  const totalGraded = entries.reduce((sum, [, count]) => sum + Number(count || 0), 0);

  if (totalGraded === 0) {
    return (
      <div className="rounded-lg border border-dashed border-stone-300 bg-stone-50 p-5 text-base text-stone-700">
        No student grades recorded yet for {subjectCode || 'this class'}.
      </div>
    );
  }

  const labels = entries.map(([label]) => label);
  const values = entries.map(([, count]) => Number(count));

  const data = {
    labels,
    datasets: [
      {
        label: 'Students in Standing Tier',
        data: values,
        backgroundColor: [
          '#047857', // emerald-700: 1.00-1.50
          '#741f2f', // maroon-700: 1.75-2.25
          '#8f5609', // gold-700: 2.50-2.75
          '#b45309', // amber-700: 3.00 borderline
          '#b91c1c'  // red-700: 5.00 failing
        ],
        borderRadius: 6
      }
    ]
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false }
    },
    scales: {
      y: {
        beginAtZero: true,
        ticks: {
          stepSize: 1,
          color: '#44403c',
          font: { size: 13 }
        },
        grid: { color: '#e7e5e4' }
      },
      x: {
        ticks: {
          color: '#44403c',
          font: { size: 12, weight: '600' }
        },
        grid: { display: false }
      }
    }
  };

  const summaryParts = entries
    .filter(([, count]) => count > 0)
    .map(([tier, count]) => `${count} in ${tier}`);
  const summaryText = `Out of ${totalGraded} graded students in ${subjectCode || 'this class'}, standings are distributed as: ${summaryParts.join(', ')}.`;

  return (
    <div className="space-y-3">
      <div
        className="h-60 w-full rounded-lg border border-stone-200 bg-white p-3"
        role="img"
        aria-label={`Class standing distribution chart for ${subjectCode}`}
        aria-describedby={summaryId}
      >
        <Bar data={data} options={options} />
      </div>
      <div
        id={summaryId}
        className="flex items-start gap-2.5 rounded-lg border border-stone-200 bg-stone-50 p-3.5 text-base text-stone-800"
      >
        <FileText className="mt-0.5 h-5 w-5 shrink-0 text-maroon-700" aria-hidden="true" />
        <p>
          <strong className="text-stone-950">Chart summary:</strong> {summaryText}
        </p>
      </div>
    </div>
  );
}
