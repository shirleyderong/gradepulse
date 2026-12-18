import React, { useId } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import { FileText } from 'lucide-react';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

export default function GradeTrendChart({ trend = [], summary = '', title = 'Running Grade Trend' }) {
  const summaryId = useId();

  if (!trend || trend.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-stone-300 bg-stone-50 p-6 text-base text-stone-700">
        <p className="font-semibold text-stone-900">No recorded assessments yet</p>
        <p className="mt-1">
          Record at least one assessment score to generate the running grade trend chart.
        </p>
      </div>
    );
  }

  const labels = trend.map((pt, idx) =>
    pt.label.length > 22 ? `${idx + 1}. ${pt.label.slice(0, 20)}…` : `${idx + 1}. ${pt.label}`
  );

  const data = {
    labels,
    datasets: [
      {
        label: 'Cumulative Running Standing (%)',
        data: trend.map((pt) => pt.running_percent),
        borderColor: '#741f2f', // maroon-800 (high contrast)
        backgroundColor: 'rgba(116, 31, 47, 0.08)',
        borderWidth: 3,
        pointRadius: 5,
        pointHoverRadius: 7,
        pointBackgroundColor: '#4d1621',
        fill: true,
        tension: 0.25
      },
      {
        label: 'Individual Assessment Score (%)',
        data: trend.map((pt) => pt.assessment_percent),
        borderColor: '#b87606', // gold-600
        backgroundColor: '#b87606',
        borderWidth: 2,
        borderDash: [4, 4],
        pointRadius: 4,
        pointStyle: 'rectRot',
        fill: false,
        tension: 0.15
      },
      {
        label: 'Passing Cutoff (60% · Grade 3.00)',
        data: trend.map(() => 60),
        borderColor: '#b91c1c', // red-700
        borderWidth: 2,
        borderDash: [8, 4],
        pointRadius: 0,
        fill: false
      }
    ]
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: 'index',
      intersect: false
    },
    plugins: {
      legend: {
        position: 'top',
        labels: {
          color: '#1c1917',
          font: { size: 13, weight: '600' },
          usePointStyle: true,
          padding: 16
        }
      },
      tooltip: {
        callbacks: {
          afterBody: (items) => {
            const idx = items[0]?.dataIndex;
            const pt = trend[idx];
            if (!pt) return '';
            return `University Standing: ${pt.running_grade ? pt.running_grade.toFixed(2) : '—'}`;
          }
        }
      }
    },
    scales: {
      y: {
        min: 0,
        max: 100,
        ticks: {
          color: '#44403c',
          font: { size: 13 },
          callback: (val) => `${val}%`
        },
        grid: {
          color: '#e7e5e4'
        }
      },
      x: {
        ticks: {
          color: '#44403c',
          font: { size: 12 }
        },
        grid: {
          display: false
        }
      }
    }
  };

  return (
    <div className="space-y-3">
      <div
        className="h-72 w-full rounded-lg border border-stone-200 bg-white p-3"
        role="img"
        aria-label={title}
        aria-describedby={summaryId}
      >
        <Line data={data} options={options} />
      </div>

      {/* Accessible Plain-Text Summary for Screen Readers & Sighted Users (Section C Page 5) */}
      <div
        id={summaryId}
        className="flex items-start gap-2.5 rounded-lg border border-stone-200 bg-stone-50 p-3.5 text-base text-stone-800"
      >
        <FileText className="mt-0.5 h-5 w-5 shrink-0 text-maroon-700" aria-hidden="true" />
        <p>
          <strong className="text-stone-950">Chart summary:</strong> {summary}
        </p>
      </div>
    </div>
  );
}
