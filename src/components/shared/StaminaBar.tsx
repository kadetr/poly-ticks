// =============================================================================
// components/shared/StaminaBar.tsx — current/max horizontal bar.
// =============================================================================

interface StaminaBarProps {
  current: number;
  max: number;
}

export function StaminaBar({ current, max }: StaminaBarProps) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (current / max) * 100)) : 0;
  return (
    <div
      className='stat-bar stat-bar--stamina'
      title={`stamina ${current}/${max}`}
    >
      <div className='stat-bar__fill' style={{ width: `${pct}%` }} />
      <span className='stat-bar__label'>
        Energy {current}/{max}
      </span>
    </div>
  );
}
