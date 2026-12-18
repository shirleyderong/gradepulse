import React from 'react';
import { AlertOctagon, AlertTriangle, Clock, CheckCircle2 } from 'lucide-react';

const RISK_STYLES = {
  high: {
    container: 'border-red-400 bg-red-50 text-red-950',
    icon: AlertOctagon,
    defaultLabel: 'High Risk: Immediate Action'
  },
  medium: {
    container: 'border-amber-400 bg-amber-50 text-amber-950',
    icon: AlertTriangle,
    defaultLabel: 'At Risk: Early Warning'
  },
  low: {
    container: 'border-sky-400 bg-sky-50 text-sky-950',
    icon: Clock,
    defaultLabel: 'Watch: Needs Attention'
  },
  none: {
    container: 'border-emerald-400 bg-emerald-50 text-emerald-950',
    icon: CheckCircle2,
    defaultLabel: 'On Track'
  }
};

/**
 * WCAG 2.1 Level AA accessible risk indicator:
 * Always combines an explicit icon + high-contrast text label + distinct border (never colour alone).
 */
export default function RiskBadge({ level = 'none', label }) {
  const cfg = RISK_STYLES[level] || RISK_STYLES.none;
  const Icon = cfg.icon;
  const text = label || cfg.defaultLabel;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border-2 px-3 py-1 text-sm font-bold leading-tight ${cfg.container}`}
      aria-label={`Academic status: ${text}`}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{text}</span>
    </span>
  );
}
