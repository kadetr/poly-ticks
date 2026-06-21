// =============================================================================
// components/shared/PropSpendBar.tsx — one prop row: label, bar (value/max),
// and a trailing "+" to spend an unspent level point on this prop.
//
// `canSpend` is the visual gate (unspentLevelPoints > 0 && value < max) —
// spendLevelPoint itself is a safe no-op otherwise, so this is affordance
// hygiene, not a correctness guard.
// =============================================================================

interface PropSpendBarProps {
  label: string;
  value: number;
  max: number;
  canSpend: boolean;
  onSpend: () => void;
  color?: string;
}

export function PropSpendBar({
  label,
  value,
  max,
  canSpend,
  onSpend,
  color,
}: PropSpendBarProps) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className='prop-spend-row'>
      <div
        className='stat-bar stat-bar--prop'
        title={`${label} ${value}/${max}`}
      >
        <div
          className='stat-bar__fill'
          style={{ width: `${pct}%`, ...(color ? { background: color } : {}) }}
        />
        <span className='stat-bar__label'>
          {label} {value}/{max}
        </span>
      </div>
      <button
        className='prop-spend-row__plus'
        disabled={!canSpend}
        aria-label={`Spend level point on ${label}`}
        onClick={onSpend}
      >
        +
      </button>
    </div>
  );
}
