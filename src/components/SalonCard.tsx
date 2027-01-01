import { useMemo, type CSSProperties } from 'react';

import { brandVars } from '../lib/brand';
import { DEFAULT_PULSE_RANGE } from '../lib/dates';
import { computeDelta, formatKpiValue } from '../lib/format';
import { useTween } from '../lib/motion';
import type { Salon, SalonTheme } from '../lib/types';
import { mockDashboardForRange, mockKpiBreakdown } from '../mock/fixtures';
import { risingRange } from './LivePulse';
import { linePath } from './StellaInsight';
import { SparkStar } from './SparkMark';

const WIDTH = 320;
const HEIGHT = 100;

/**
 * The salon's own card, carried through setup: it takes the name, then the colours, then the numbers. Decoration, so
 * screen readers skip it. Without a `theme` it waits, uncoloured. `progress` (0 to 1) draws it by hand while numbers
 * are being added.
 */
export function SalonCard({
  salon,
  website,
  theme,
  real = false,
  progress,
}: {
  salon: Salon;
  /** Shown under the name, once there is one. */
  website?: string;
  theme: SalonTheme | null;
  /** Shows this week, as Pulse will open, instead of a sample week. */
  real?: boolean;
  progress?: number;
}) {
  const { id } = salon;
  const data = useMemo(() => {
    const ready: Salon = { ...salon, syncStatus: 'ok' };
    const range = real ? DEFAULT_PULSE_RANGE : risingRange(ready);
    const revenue = mockDashboardForRange(id, range, ready).kpis.find((kpi) => kpi.key === 'REVENUE');
    const { bars } = mockKpiBreakdown(id, 'REVENUE', range, null, ready, 'PREVIOUS');
    const values = bars.map((bar) => bar.value);
    // Days still to come are dashed, as on Pulse.
    const past = values.filter((_, i) => !bars[i]?.expected);
    const [low, max] = [Math.min(...values), Math.max(...values, 1)];
    // Drawn between the quietest and busiest day, so the week's shape shows.
    const height = (value: number) => (max > low ? (value - low) / (max - low) : 0.5) * (HEIGHT - 34);
    const points = values.map((value, i) => ({ x: (i / (values.length - 1)) * WIDTH, y: HEIGHT - 24 - height(value) }));
    return {
      revenue,
      line: linePath(points.slice(0, past.length)),
      ahead: linePath(points.slice(past.length - 1)),
      end: points[past.length - 1]?.x ?? WIDTH,
      peak: points[past.indexOf(Math.max(...past))],
    };
    // The numbers depend on which salon it is, not on what it is called.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, real]);
  const total = data.revenue?.value ?? 0;
  const [counted = total] = useTween([total], { fromZero: true, duration: 1800 });
  const amount = progress === undefined ? counted : total * progress;
  const change = data.revenue ? computeDelta(data.revenue) : null;

  return (
    <div className={`salon-card ${theme ? '' : 'plain'}`} style={brandVars(theme) as CSSProperties} aria-hidden="true">
      <div className="salon-card-top">
        <span className="avatar">{salon.name ? salon.name.charAt(0).toUpperCase() : <SparkStar />}</span>
        <div>
          <strong>{salon.name || 'Your salon'}</strong>
          {website ? <span>{website}</span> : null}
        </div>
      </div>
      <div className="salon-card-panel">
        <span>{real ? 'Revenue this week' : 'Revenue, sample week'}</span>
        <div>
          <strong>{formatKpiValue(amount === total ? total : Math.round(amount), 'currency', salon.currency)}</strong>
          {change && progress === undefined ? <em className={change.direction}>{change.arrowLabel}</em> : null}
        </div>
        <div
          className={`salon-card-chart ${progress === undefined ? 'draws' : ''}`}
          style={progress === undefined ? undefined : { clipPath: `inset(-8px ${(1 - progress) * 100}% 0 0)` }}
        >
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" fill="none">
            <path className="area" d={`${data.line}V${HEIGHT}H0Z`} />
            <path className="line" d={data.line} />
            {data.end < WIDTH ? <path className="line ahead" d={data.ahead} /> : null}
          </svg>
          {data.peak && progress === undefined ? (
            <i style={{ left: `${(data.peak.x / WIDTH) * 100}%`, top: `${(data.peak.y / HEIGHT) * 100}%` }}>
              <SparkStar />
            </i>
          ) : null}
        </div>
      </div>
    </div>
  );
}
