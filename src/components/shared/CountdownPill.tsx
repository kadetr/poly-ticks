// =============================================================================
// components/shared/CountdownPill.tsx — small countdown label, keyed on
// EventOccupancy's countdownKind. Renders nothing for kind === null (caller
// decides what to show instead — e.g. EventCard's "waiting for N more").
// =============================================================================

import type { CountdownKind } from '../../engine';

interface CountdownPillProps {
  kind: CountdownKind;
  ticks: number | null;
}

const PREFIX: Record<Exclude<CountdownKind, null>, string> = {
  deadline: 'expires in',
  work: 'working,',
  dismiss: 'clears in',
};

const SUFFIX: Record<Exclude<CountdownKind, null>, string> = {
  deadline: '',
  work: ' left',
  dismiss: '',
};

export function CountdownPill({ kind, ticks }: CountdownPillProps) {
  if (kind === null || ticks === null) return null;
  return (
    <span className={`countdown-pill countdown-pill--${kind}`}>
      {PREFIX[kind]} {ticks}{SUFFIX[kind]}
    </span>
  );
}
