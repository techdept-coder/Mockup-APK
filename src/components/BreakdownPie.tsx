import { useId, useState, type ReactNode } from 'react';

import { formatWholePercent } from '../lib/format';
import { useTween } from '../lib/motion';

const PIE_COLORS: ReadonlyArray<{ from: string; to: string; solid: string }> = [
  { from: '#7170EE', to: '#4241B8', solid: '#5251D4' },
  { from: '#FF63BD', to: '#D81F97', solid: '#E42DA4' },
  { from: '#FFBF52', to: '#F08C00', solid: '#FFA41B' },
  { from: 'var(--slice-deep-from)', to: 'var(--slice-deep-to)', solid: 'var(--slice-deep)' },
  { from: '#B3B2F5', to: '#8B8AE8', solid: '#A09FEF' },
  { from: '#FFA3D9', to: '#FF6FC4', solid: '#FF8ACF' },
];

function colorAt(index: number) {
  return PIE_COLORS[index % PIE_COLORS.length]!;
}

export interface Category {
  id: string;
  label: string;
  /** Shorter name for the legend, when the label is long. */
  legend?: string;
  /** Size of the slice. */
  weight: number;
  /** Shown in the middle of the pie when the slice is picked out, and at the end of its row. */
  displayValue: string;
  sub?: string;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function donutSlicePath(cx: number, cy: number, outerR: number, innerR: number, startAngle: number, endAngle: number): string {
  const clampedSpan = Math.min(359.8, Math.max(0.5, endAngle - startAngle));
  const actualEnd = startAngle + clampedSpan;
  const largeArc = clampedSpan > 180 ? 1 : 0;
  const p1 = polarToCartesian(cx, cy, outerR, startAngle);
  const p2 = polarToCartesian(cx, cy, outerR, actualEnd);
  const p3 = polarToCartesian(cx, cy, innerR, actualEnd);
  const p4 = polarToCartesian(cx, cy, innerR, startAngle);
  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

/** Slices sweep open the first time, then reshape in place when the categories change. */
export function BreakdownPie({
  items,
  total,
  centerValue,
  centerLabel,
  onSelect,
}: {
  items: Category[];
  total: number;
  centerValue: string;
  centerLabel: string;
  onSelect: (id: string, label: string) => void;
}) {
  const gradientId = useId();
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const shares = items.map((item) => item.weight / total);
  const shown = useTween(shares, { fromZero: true });
  const picked = items.find((item) => item.id === hoveredId);
  const hasGaps = shown.filter((share) => share > 0.001).length > 1;

  let angle = 0;
  const slices = shown.map((share, index) => {
    const start = angle;
    const sweep = share * 360;
    angle += sweep;
    const gap = hasGaps ? Math.min(2.4, sweep * 0.4) : 0;
    return { index, item: items[index], share, start: start + gap / 2, end: start + sweep - gap / 2 };
  });

  return (
    <div className="pie-stage">
      <div className="pie-svg-wrap">
        <svg className="pie-svg" viewBox="0 0 148 148" role="img" aria-label={`${centerLabel} pie chart`}>
          <defs>
            {slices.map(({ index }) => (
              <linearGradient key={index} id={`${gradientId}-${index}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" style={{ stopColor: colorAt(index).from }} />
                <stop offset="100%" style={{ stopColor: colorAt(index).to }} />
              </linearGradient>
            ))}
          </defs>
          {slices.map(({ index, item, share, start, end }) =>
            share > 0.001 ? (
              <path
                key={index}
                d={donutSlicePath(74, 74, 68, 45, start, end)}
                fill={`url(#${gradientId}-${index})`}
                className={`pie-slice ${item && hoveredId === item.id ? 'active' : ''}`}
                onMouseEnter={() => setHoveredId(item?.id ?? null)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => item && onSelect(item.id, item.label)}
              />
            ) : null,
          )}
        </svg>
        <div className="pie-center">
          <div className="pie-center-value">{picked ? picked.displayValue : centerValue}</div>
          <div className="pie-center-label">{picked ? (picked.legend ?? picked.label) : centerLabel}</div>
        </div>
      </div>

      <div className="pie-legend">
        {items.map((item, index) => (
          <button
            key={item.id}
            type="button"
            className={`pie-legend-item ${hoveredId === item.id ? 'active' : ''}`}
            onMouseEnter={() => setHoveredId(item.id)}
            onMouseLeave={() => setHoveredId(null)}
            onClick={() => onSelect(item.id, item.label)}
          >
            <span className="pie-swatch" style={{ background: colorAt(index).solid }} />
            <span className="grow caption" style={{ fontWeight: 600, color: 'var(--text)' }}>
              {item.legend ?? item.label}
            </span>
            <span className="caption muted" style={{ fontWeight: 600 }}>
              {formatWholePercent(shares[index]! * 100)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * One breakdown tab: the pie, then a row for each category. Every tab renders this in the same place, which is what
 * lets the pie reshape from one tab to the next. Pass children to replace the standard rows.
 */
export function CategoryView({
  view,
  items,
  centerValue,
  centerLabel,
  hasRecords,
  empty,
  onSelect,
  children,
}: {
  view: string;
  items: Category[];
  centerValue: string;
  centerLabel: string;
  hasRecords: boolean;
  empty: string;
  onSelect: (id: string, label: string) => void;
  children?: ReactNode;
}) {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  if (!hasRecords) {
    return (
      <p className="caption muted" style={{ marginTop: 16 }}>
        {empty}
      </p>
    );
  }

  return (
    <div>
      {total > 0 ? (
        <BreakdownPie items={items} total={total} centerValue={centerValue} centerLabel={centerLabel} onSelect={onSelect} />
      ) : null}
      <div key={view} className="fade-in" style={{ marginTop: 12 }}>
        {children ??
          items.map((item, index) => (
            <button key={item.id} type="button" className="press-row" onClick={() => onSelect(item.id, item.label)}>
              <span className="pie-swatch" style={{ background: colorAt(index).solid }} />
              <span className="grow">
                <span className="body-strong">{item.label}</span>
                {item.sub ? (
                  <span className="caption muted" style={{ display: 'block' }}>
                    {item.sub}
                  </span>
                ) : null}
              </span>
              <span className="caption">{item.displayValue}</span>
            </button>
          ))}
      </div>
    </div>
  );
}
