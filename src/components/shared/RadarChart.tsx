// =============================================================================
// components/shared/RadarChart.tsx — the post-resolution "battlefield" radar.
//
// Pure presentational, generic over N axes (config-driven props, §6 — never
// hardcoded to 4). Plots TWO overlaid polygons on the same prop.max-scaled
// axes:
//   - requirements: event.requirements — what the event needed. Never shown
//     to the player before resolution (revealed here for the first time).
//   - combined: getCombinedEffectiveProps of the assigned heroes (effective,
//     i.e. lossStatus-penalty-aware) — what was actually brought. null if no
//     heroes were ever assigned (shouldn't normally happen for a resolved
//     event, but handled defensively — requirements-only in that case).
//
// Per-axis label shows "have/need" (combined/requirements) as text too, so
// the reveal isn't purely visual.
// =============================================================================

import type { HeroProps, PropKey } from '../../types';
import './radar-chart.css';

export interface RadarAxisDef {
  key: PropKey;
  label: string;
  max: number;
  color?: string;
}

export interface RadarChartProps {
  axes: RadarAxisDef[];
  requirements: HeroProps;
  combined: HeroProps | null;
}

const SIZE = 200;
const CENTER = SIZE / 2;
const RADIUS = 58;
const RINGS = 4;

function point(i: number, n: number, r: number): [number, number] {
  const angle = (2 * Math.PI * i) / n - Math.PI / 2;
  return [CENTER + r * Math.cos(angle), CENTER + r * Math.sin(angle)];
}

function polygonPoints(axes: RadarAxisDef[], values: HeroProps): string {
  const n = axes.length;
  return axes
    .map((a, i) => {
      const v = values[a.key] ?? 0;
      const r = a.max > 0 ? RADIUS * Math.max(0, Math.min(1, v / a.max)) : 0;
      return point(i, n, r).join(',');
    })
    .join(' ');
}

export function RadarChart({ axes, requirements, combined }: RadarChartProps) {
  const n = axes.length;
  if (n < 3) return null; // a radar needs at least a triangle

  const ringPolygons = Array.from({ length: RINGS }, (_, k) => {
    const r = (RADIUS * (k + 1)) / RINGS;
    return Array.from({ length: n }, (_, i) => point(i, n, r).join(',')).join(
      ' ',
    );
  });

  return (
    <svg
      className='radar-chart'
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      data-testid='radar-chart'
    >
      {ringPolygons.map((pts, k) => (
        <polygon key={k} className='radar-chart__ring' points={pts} />
      ))}
      {axes.map((a, i) => {
        const [ax, ay] = point(i, n, RADIUS);
        return (
          <line
            key={a.key}
            className='radar-chart__axis-line'
            x1={CENTER}
            y1={CENTER}
            x2={ax}
            y2={ay}
          />
        );
      })}

      <polygon
        className='radar-chart__series radar-chart__series--requirement'
        points={polygonPoints(axes, requirements)}
      />
      {combined && (
        <polygon
          className='radar-chart__series radar-chart__series--combined'
          points={polygonPoints(axes, combined)}
        />
      )}

      {axes.map((a, i) => {
        const [lx, ly] = point(i, n, RADIUS + 24);
        const need = requirements[a.key] ?? 0;
        const have = combined ? (combined[a.key] ?? 0) : null;
        return (
          <g key={a.key} data-testid={`radar-axis-${a.key}`}>
            <text
              className='radar-chart__label'
              x={lx}
              y={ly}
              textAnchor='middle'
            >
              {a.label}
            </text>
            <text
              className='radar-chart__value-label'
              x={lx}
              y={ly + 11}
              textAnchor='middle'
            >
              {have !== null ? `${have}/${need}` : `need ${need}`}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
