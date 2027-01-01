import type { ReactNode } from 'react';

import type { KpiKey, PulseKpi } from '../lib/types';
import { STRANDS_SQUARE, STRANDS_WIDE } from '../lib/widgetStrands';
import { Icons } from './Icons';

type Visual = 'line' | 'bars' | 'gauge' | 'dots';

/** The same colours, pictures and names as the tiles `MetricWidget` draws on Android. */
export const TILE_STYLES: Record<KpiKey, { label: string; tone: string; visual: Visual }> = {
  REVENUE: { label: 'Revenue', tone: 'blue', visual: 'line' },
  AVERAGE_TICKET: { label: 'Avg ticket', tone: 'purple', visual: 'bars' },
  REBOOKING_RATE: { label: 'Rebooking', tone: 'pink', visual: 'gauge' },
  NEW_CLIENT_RETENTION: { label: 'Retention', tone: 'indigo', visual: 'gauge' },
  UTILISATION: { label: 'Utilisation', tone: 'violet', visual: 'gauge' },
  RETAIL_PERCENTAGE: { label: 'Retail %', tone: 'yellow', visual: 'gauge' },
  NEW_CLIENTS: { label: 'New clients', tone: 'rose', visual: 'dots' },
  CANCELLATIONS: { label: 'Cancellations', tone: 'amber', visual: 'dots' },
};

/**
 * Every colour a tile can take, in the same order as `MetricWidget.TONES`. The defaults only use the first eight:
 * shades of blue, purple, pink and yellow. The rest appear only when someone picks them.
 */
export const TILE_TONES: { key: string; label: string; accent: string; extra?: boolean }[] = [
  { key: 'blue', label: 'Blue', accent: '#ffe24a' },
  { key: 'indigo', label: 'Indigo', accent: '#ffe24a' },
  { key: 'purple', label: 'Purple', accent: '#ffe24a' },
  { key: 'violet', label: 'Violet', accent: '#ffe24a' },
  { key: 'pink', label: 'Pink', accent: '#ffe24a' },
  { key: 'rose', label: 'Rose', accent: '#ffe24a' },
  { key: 'yellow', label: 'Yellow', accent: '#2a1b5e' },
  { key: 'amber', label: 'Amber', accent: '#2a1b5e' },
  { key: 'green', label: 'Green', accent: '#ffe24a', extra: true },
  { key: 'teal', label: 'Teal', accent: '#ffe24a', extra: true },
  { key: 'red', label: 'Red', accent: '#ffe24a', extra: true },
  { key: 'slate', label: 'Slate', accent: '#ffe24a', extra: true },
];

const W = 600;
const H = 240;

function changeText(kpi: PulseKpi, against: string): string {
  const { value, previousValue: before } = kpi;
  if (value === null || before === null) return 'No data yet';
  if (kpi.unit === 'percent') {
    const pts = value - before;
    return `${pts >= 0 ? '+' : '−'}${Math.abs(pts).toFixed(1)} pts on ${against}`;
  }
  if (before === 0) return against;
  const pct = ((value - before) / before) * 100;
  return `${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(0)}% on ${against}`;
}

/** "$21,940" with the symbol and the last part raised, as on the tiles. */
function BigNumber({ kpi, currency }: { kpi: PulseKpi; currency: string }) {
  const { value } = kpi;
  if (value === null) return <>—</>;
  let prefix = '';
  let main: string;
  let tail = '';
  if (kpi.unit === 'percent') {
    const [whole, part] = value.toFixed(1).split('.');
    main = whole!;
    tail = `.${part}%`;
  } else {
    if (kpi.unit === 'currency') prefix = new Intl.NumberFormat('en-US', { style: 'currency', currency }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? '$';
    const whole = Math.round(value);
    if (kpi.unit === 'currency' && value < 1000) {
      const [w, part] = value.toFixed(2).split('.');
      main = w!;
      tail = `.${part}`;
    } else if (whole >= 1000) {
      main = new Intl.NumberFormat('en-US').format(Math.floor(whole / 1000));
      tail = `,${String(whole % 1000).padStart(3, '0')}`;
    } else {
      main = String(whole);
    }
  }
  return (
    <>
      {prefix ? <sup>{prefix}</sup> : null}
      {main}
      {tail ? <sup>{tail}</sup> : null}
    </>
  );
}

function days(kpi: PulseKpi): (number | null)[] {
  return kpi.trend.map((point) => point.value);
}

function lastKnown(values: (number | null)[]): number {
  for (let i = values.length - 1; i >= 0; i -= 1) if (values[i] !== null) return i;
  return -1;
}

function LineVisual({ values, accent }: { values: (number | null)[]; accent: string }) {
  const rulerTop = H - 44;
  const last = lastKnown(values);
  const max = Math.max(0, ...values.map((v) => v ?? 0));
  const step = values.length > 1 ? (W - 16) / (values.length - 1) : 0;
  const points = values.slice(0, last + 1).map((v, i) => [8 + step * i, rulerTop - 10 - (max > 0 ? (v ?? 0) / max : 0) * (rulerTop - 40)] as const);
  const path = points.map(([x, y], i) => (i === 0 ? `M${x},${y}` : `C${(points[i - 1]![0] + x) / 2},${points[i - 1]![1]} ${(points[i - 1]![0] + x) / 2},${y} ${x},${y}`)).join(' ');
  const now = points.at(-1);
  const ticks: ReactNode[] = [];
  for (let x = 8; x < W; x += 14) ticks.push(<line key={x} x1={x} x2={x} y1={rulerTop + 18} y2={H - 6} />);
  return (
    <>
      <g stroke="rgba(255,255,255,0.47)" strokeWidth={3} strokeLinecap="round">
        {ticks}
      </g>
      {path ? <path d={path} fill="none" stroke="#fff" strokeWidth={5} strokeLinecap="round" /> : null}
      {now ? <line x1={now[0]} x2={now[0]} y1={now[1] + 10} y2={H - 4} stroke={accent} strokeWidth={7} strokeLinecap="round" /> : null}
    </>
  );
}

function BarsVisual({ values, accent }: { values: (number | null)[]; accent: string }) {
  const last = lastKnown(values);
  const max = Math.max(0, ...values.map((v) => v ?? 0));
  const slot = W / Math.max(1, values.length);
  const width = Math.min(34, slot * 0.42);
  return (
    <>
      {values.map((v, i) => {
        const height = v === null || max <= 0 ? 8 : Math.max(8, (v / max) * (H - 20));
        return <rect key={i} x={slot * i + (slot - width) / 2} y={H - height} width={width} height={height} rx={width / 2} fill={i === last ? accent : v === null ? 'rgba(255,255,255,0.27)' : 'rgba(255,255,255,0.92)'} />;
      })}
    </>
  );
}

function GaugeVisual({ value, goal, accent }: { value: number | null; goal: number | null; accent: string }) {
  const cx = W / 2;
  const cy = H + 10;
  const r = H - 24;
  const at = (pct: number, radius: number) => {
    const angle = Math.PI + (Math.PI * Math.max(0, Math.min(100, pct))) / 100;
    return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius] as const;
  };
  const arc = (pct: number) => {
    const [x, y] = at(pct, r);
    return `M${cx - r},${cy} A${r},${r} 0 0 1 ${x},${y}`;
  };
  const ticks = Array.from({ length: 61 }, (_, i) => {
    const [x1, y1] = at((i / 60) * 100, r + 10);
    const [x2, y2] = at((i / 60) * 100, r + (i % 5 === 0 ? 24 : 18));
    return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />;
  });
  const goalIn = goal === null ? null : at(goal, r - 16);
  const goalOut = goal === null ? null : at(goal, r + 26);
  return (
    <>
      <g stroke="rgba(255,255,255,0.43)" strokeWidth={3} strokeLinecap="round">
        {ticks}
      </g>
      <path d={arc(100)} fill="none" stroke="rgba(255,255,255,0.24)" strokeWidth={12} strokeLinecap="round" />
      {value !== null ? <path d={arc(value)} fill="none" stroke="#fff" strokeWidth={12} strokeLinecap="round" /> : null}
      {goalIn && goalOut ? <line x1={goalIn[0]} y1={goalIn[1]} x2={goalOut[0]} y2={goalOut[1]} stroke={accent} strokeWidth={8} strokeLinecap="round" /> : null}
    </>
  );
}

function DotsVisual({ value, second, lowerIsBetter }: { value: number | null; second: number | null; lowerIsBetter: boolean }) {
  const cols = 14;
  const rows = 5;
  const per = Math.max(1, Math.ceil(Math.max(value ?? 0, second ?? 0) / (cols * rows)));
  const filled = Math.round((value ?? 0) / per);
  const other = Math.round((second ?? 0) / per);
  const gap = W / cols;
  const radius = Math.min(gap, H / rows) * 0.32;
  return (
    <>
      {Array.from({ length: cols * rows }, (_, i) => {
        const fill = i < filled ? (lowerIsBetter && other > 0 && i >= other ? '#ff9aae' : '#fff') : i < other ? `rgba(255,255,255,${lowerIsBetter ? 0.35 : 0.43})` : 'rgba(255,255,255,0.11)';
        return <circle key={i} cx={gap * (i % cols) + gap / 2} cy={(H / rows) * Math.floor(i / cols) + H / rows / 2} r={radius} fill={fill} />;
      })}
    </>
  );
}

const TILE_ICONS: Record<KpiKey, ReactNode> = {
  REVENUE: <Icons.chart size={16} />,
  AVERAGE_TICKET: <Icons.report size={16} />,
  REBOOKING_RATE: <Icons.flag size={16} />,
  NEW_CLIENT_RETENTION: <Icons.history size={16} />,
  UTILISATION: <Icons.grid size={16} />,
  RETAIL_PERCENTAGE: <Icons.star size={16} />,
  NEW_CLIENTS: <Icons.person size={16} />,
  CANCELLATIONS: <Icons.close size={16} />,
};

function goalText(kpi: PulseKpi, goal: number): string {
  const amount = kpi.unit === 'percent' ? `${Math.round(goal)}%` : new Intl.NumberFormat('en-US').format(Math.round(goal));
  return kpi.higherIsBetter ? `of ${amount} goal` : `goal: under ${amount}`;
}

const strandImages = new Map<boolean, string>();

/** The strands drawn once into a picture. Android's WebView leaves parts of the page blank when it draws them as SVG. */
function strandImage(wide: boolean): string {
  const cached = strandImages.get(wide);
  if (cached !== undefined) return cached;
  const [width, height] = wide ? [400, 200] : [200, 200];
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const context = canvas.getContext('2d');
  if (!context) return '';
  context.scale(scale, scale);
  context.lineCap = 'round';
  for (const strand of wide ? STRANDS_WIDE : STRANDS_SQUARE) {
    context.globalAlpha = strand.alpha;
    context.strokeStyle = strand.color;
    context.lineWidth = strand.width;
    context.stroke(new Path2D(strand.d));
  }
  const image = canvas.toDataURL('image/png');
  strandImages.set(wide, image);
  return image;
}

/** The faint hair strands behind the widget and the tiles. */
export function WidgetStrands({ wide = false }: { wide?: boolean }) {
  const image = strandImage(wide);
  return image ? <img className="widget-strands" src={image} alt="" aria-hidden /> : null;
}

/** One home screen tile, drawn in the app to show what it will look like. */
export function MetricTile({ kpi, currency, against, tone, dim = false }: { kpi: PulseKpi; currency: string; against: string; tone?: string; dim?: boolean }) {
  const style = TILE_STYLES[kpi.key];
  const chosen = TILE_TONES.find((item) => item.key === tone) ?? TILE_TONES.find((item) => item.key === style.tone)!;
  const goal = kpi.target;
  const second = kpi.key === 'CANCELLATIONS' ? kpi.previousValue : goal;
  const showGoal = goal !== null && (style.visual === 'gauge' || style.visual === 'dots');
  return (
    <div className={`metric-tile tone-${chosen.key} ${dim ? 'is-dim' : ''}`}>
      <WidgetStrands />
      <div className="metric-tile-head">
        <span className="metric-tile-icon">{TILE_ICONS[kpi.key]}</span>
        <span className="metric-tile-names">
          <span className="metric-tile-label">{style.label}</span>
          <span className="metric-tile-sub">{changeText(kpi, against)}</span>
        </span>
        <span className="metric-tile-open" aria-hidden>
          ↗
        </span>
      </div>
      <svg className="metric-tile-visual" viewBox={`0 0 ${W} ${H}`} aria-hidden>
        {style.visual === 'line' ? <LineVisual values={days(kpi)} accent={chosen.accent} /> : null}
        {style.visual === 'bars' ? <BarsVisual values={days(kpi)} accent={chosen.accent} /> : null}
        {style.visual === 'gauge' ? <GaugeVisual value={kpi.value} goal={goal} accent={chosen.accent} /> : null}
        {style.visual === 'dots' ? <DotsVisual value={kpi.value} second={second} lowerIsBetter={kpi.key === 'CANCELLATIONS'} /> : null}
      </svg>
      <div className="metric-tile-value">
        <BigNumber kpi={kpi} currency={currency} />
      </div>
      {showGoal ? <div className="metric-tile-note">{goalText(kpi, goal)}</div> : null}
    </div>
  );
}
