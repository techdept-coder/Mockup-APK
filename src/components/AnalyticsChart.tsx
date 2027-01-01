import { formatTick } from '../lib/format';
import type { KpiUnit } from '../lib/types';

export interface ChartPoint {
  key: string;
  /** Under the bar. Empty when there is no room for it. */
  label: string;
  /** What a screen reader calls it. */
  name: string;
  value: number | null;
  /** What it is compared with: a small line across a bar, or a second line. */
  mark: number | null;
}

const STEPS = [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10];

/** Where the goal's words can sit on its line, and roughly which part of the chart they cover there. */
const GOAL_PLACES = [
  { side: 'right', from: 0.58, to: 1 },
  { side: 'left', from: 0, to: 0.42 },
  { side: 'middle', from: 0.29, to: 0.71 },
] as const;

/** Three round values that cover everything drawn. Bars start from zero. A line can start higher, so small changes show. */
function scaleFor(values: number[], fromZero: boolean, whole: boolean): [number, number, number] {
  const high = Math.max(...values, 0) || 1;
  const low = fromZero ? 0 : Math.min(...values, high);
  const size = 10 ** Math.floor(Math.log10(Math.max(high - low, high * 0.05) / 2));
  for (const step of STEPS.map((n) => n * size)) {
    if (whole && !Number.isInteger(step)) continue;
    const start = Math.floor(low / step) * step;
    if (start + step * 2 >= high) return [start, start + step, start + step * 2];
  }
  const step = Math.ceil(high / 2);
  return [0, step, step * 2];
}

/** One number over time, or across the team: bars for amounts, a line for rates. Tap a bar or point to choose it. */
export function AnalyticsChart({
  points,
  goal,
  unit,
  currency,
  line,
  selected,
  onSelect,
  label,
}: {
  points: ChartPoint[];
  /** Drawn across the chart with its words on it. */
  goal: { value: number; label: string } | null;
  unit: KpiUnit;
  currency: string;
  line: boolean;
  selected: string | null;
  onSelect: (key: string) => void;
  label: string;
}) {
  const numbers = [...points.flatMap((point) => [point.value, point.mark]), goal?.value ?? null].filter((value): value is number => value !== null);
  const ticks = scaleFor(numbers, !line, unit === 'count');
  const at = (value: number) => ((value - ticks[0]) / (ticks[2] - ticks[0])) * 100;
  const x = (index: number) => ((index + 0.5) / points.length) * 100;
  // A gap in the numbers is a gap in the line.
  const pathOf = (values: Array<number | null>) =>
    values.map((value, i) => (value === null ? '' : `${i && values[i - 1] !== null ? 'L' : 'M'}${x(i)} ${100 - at(value)}`)).join(' ');
  // Wherever they cover the fewest bars.
  const covered = ({ from, to }: { from: number; to: number }) =>
    points.filter((point, i) => goal && (i + 1) / points.length > from && i / points.length < to && Math.max(point.value ?? 0, point.mark ?? 0) > goal.value).length;
  const place = GOAL_PLACES.reduce((best, item) => (covered(item) < covered(best) ? item : best));

  return (
    <div className={`a-chart ${selected ? 'has-selected' : ''}`} role="group" aria-label={label}>
      <div className="a-ticks" aria-hidden="true">
        {ticks.map((tick) => (
          <span key={tick} style={{ bottom: `${at(tick)}%` }}>
            {formatTick(tick, unit, currency)}
          </span>
        ))}
      </div>
      <div className="a-plot">
        {ticks.map((tick) => (
          <i key={tick} className="a-grid" style={{ bottom: `${at(tick)}%` }} />
        ))}
        {line ? (
          <svg className="a-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path className="a-line-before" d={pathOf(points.map((point) => point.mark))} fill="none" vectorEffect="non-scaling-stroke" />
            <path d={pathOf(points.map((point) => point.value))} fill="none" vectorEffect="non-scaling-stroke" />
          </svg>
        ) : null}
        <div className="a-cols">
          {points.map((point) => (
            <button key={point.key} type="button" className="a-hit" aria-label={point.name} aria-pressed={point.key === selected} onClick={() => onSelect(point.key)}>
              {point.value === null ? null : <span className={line ? 'a-dot' : 'a-bar'} style={line ? { bottom: `${at(point.value)}%` } : { height: `${at(point.value)}%` }} />}
              {point.mark === null || line ? null : <span className="a-mark" style={{ bottom: `${at(point.mark)}%` }} />}
            </button>
          ))}
        </div>
        {goal ? (
          <div className={`a-goal ${place.side}`} style={{ bottom: `${at(goal.value)}%` }}>
            <span>{goal.label}</span>
          </div>
        ) : null}
      </div>
      <div className="a-labels" aria-hidden="true">
        {points.map((point) => (
          <span key={point.key}>
            <span>{point.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
