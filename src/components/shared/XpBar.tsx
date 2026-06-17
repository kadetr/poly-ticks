// =============================================================================
// components/shared/XpBar.tsx — xp/xpToNextLevel horizontal bar.
// =============================================================================

interface XpBarProps {
  current: number;
  max: number;
}

export function XpBar({ current, max }: XpBarProps) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (current / max) * 100)) : 0;
  return (
    <div className="stat-bar stat-bar--xp" title={`xp ${current}/${max}`}>
      <div className="stat-bar__fill" style={{ width: `${pct}%` }} />
      <span className="stat-bar__label">XP {current}/{max}</span>
    </div>
  );
}
