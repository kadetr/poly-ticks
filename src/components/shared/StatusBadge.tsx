// =============================================================================
// components/shared/StatusBadge.tsx — small label pill. Used for hero.status
// and event.status; the label string is resolved by the caller (config
// lookups for hero status live alongside other label resolution, §6).
// =============================================================================

import './shared.css';

interface StatusBadgeProps {
  label: string;
  variant?: 'default' | 'good' | 'bad' | 'warning';
}

export function StatusBadge({ label, variant = 'default' }: StatusBadgeProps) {
  return <span className={`status-badge status-badge--${variant}`}>{label}</span>;
}
