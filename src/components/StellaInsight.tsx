import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { comparisonWindow, dayPairLabels, formatSpan, labelStep, resolveRange } from '../lib/dates';
import { formatExpected, formatKpiValue, formatPeriod, formatValue } from '../lib/format';
import type { ChartGrain } from '../lib/types';
import { revenueQuestionOn } from '../mock/stella';
import { useStore } from '../mock/store';
import { useTween } from '../lib/motion';
import { AttentionCard } from './Attention';
import { CompareControl } from './CompareControl';
import { Icons } from './Icons';
import { QuestCard } from './Quests';
import { SparkStar } from './SparkMark';
import { StellaStar } from './StellaStar';

interface InsightBar {
  key: string;
  label: string;
  value: number;
  /** Still to come, so the value is what such a day usually brings. */
  expected?: boolean;
  compare?: { start: string; end: string; value: number };
}

/** A smooth line through the bar tops, from left to right. Level tangents keep it from overshooting. */
export function linePath(points: Array<{ x: number; y: number }>): string {
  return points
    .map((point, i) => {
      const prev = points[i - 1];
      if (!prev) return `M${point.x} ${point.y}`;
      const mid = (prev.x + point.x) / 2;
      return `C${mid} ${prev.y} ${mid} ${point.y} ${point.x} ${point.y}`;
    })
    .join('');
}

function InsightChart({ bars, grain, currency }: { bars: InsightBar[]; grain: ChartGrain; currency: string }) {
  const [selected, setSelected] = useState<number | null>(null);
  const values = bars.map((bar) => bar.value);
  const max = Math.max(...values, 1);
  // Days still to come are drawn after the ones that have happened, and never take the star.
  const past = bars.filter((bar) => !bar.expected).map((bar) => bar.value);
  const best = past.indexOf(Math.max(...past));
  const active = selected ?? best;
  const step = labelStep(bars.length, grain);
  const points = bars.map((bar, i) => ({ x: ((i + 0.5) / bars.length) * 100, y: 100 - (bar.value / max) * 100 }));
  const picked = selected === null ? null : bars[selected];
  const star = points[picked?.expected ? best : active];
  const tipAt = points[active];
  const money = (value: number) => formatValue(value, 'currency', currency);
  const compareText = ({ compare }: InsightBar) =>
    compare ? `${formatPeriod({ ...compare, label: '' })}: ${money(compare.value)}` : null;
  const amount = ({ value, expected }: InsightBar) => (expected ? `about ${formatExpected(value, 'currency', currency)} expected` : money(value));

  return (
    <>
      <div className="insight-plot">
        <div className={`insight-bars ${bars.length > 14 ? 'dense' : ''}`}>
          {bars.map((bar, i) => (
            <button
              key={bar.key}
              type="button"
              className={`insight-bar ${i === active ? 'active' : ''} ${bar.expected ? 'expected' : ''}`}
              aria-label={`${bar.label}, ${amount(bar)}${bar.compare ? `. ${compareText(bar)}` : ''}`}
              aria-pressed={selected === i}
              onClick={() => setSelected(selected === i ? null : i)}
            >
              <span style={{ height: `${(bar.value / max) * 100}%` }} />
            </button>
          ))}
          <svg className="insight-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path d={linePath(points.slice(0, past.length))} />
            {past.length < bars.length ? <path className="expected" d={linePath(points.slice(past.length - 1))} /> : null}
          </svg>
          {star ? (
            <span className="insight-peak" style={{ left: `${star.x}%`, bottom: `${100 - star.y}%` }}>
              <SparkStar />
            </span>
          ) : null}
        </div>
        {picked && tipAt ? (
          <span className="insight-tip" style={{ left: `${tipAt.x}%`, transform: `translateX(-${tipAt.x}%)` }} aria-hidden="true">
            {picked.label} · {amount(picked)}
            {picked.compare ? <span> vs. {money(picked.compare.value)}</span> : null}
          </span>
        ) : null}
      </div>
      <div className="insight-labels" aria-hidden="true">
        {bars.map((bar, i) => (
          <span key={bar.key} className={bar.expected ? 'expected' : undefined}>{i % step === 0 ? bar.label : null}</span>
        ))}
      </div>
    </>
  );
}

/** A single day beside the day it is measured against. Both amounts are always on show, so there is nothing to tap. */
function DayPair({ bars, currency }: { bars: InsightBar[]; currency: string }) {
  const max = Math.max(...bars.map((bar) => bar.value), 1);
  return (
    <div className="insight-pair">
      {bars.map((bar) => (
        <div key={bar.key} className={bar.key}>
          <strong>{formatValue(bar.value, 'currency', currency)}</strong>
          <span className="insight-pair-bar" style={{ height: `${(bar.value / max) * 48}px` }} />
          <span className="insight-pair-day">{bar.label}</span>
        </div>
      ))}
    </div>
  );
}

/** A dollar amount that counts to its new value when the dates change, or up from nothing as an `intro`. */
function CountUp({ value, format, intro }: { value: number; format: (value: number) => string; intro: boolean }) {
  const [shown = value] = useTween([value], intro ? { fromZero: true, duration: 1500 } : undefined);
  return format(shown === value ? value : Math.round(shown));
}

/** Stella on the homepage: one panel with the headline, total and chart, then what needs attention, what to do about it and the next quest. */
export function StellaInsight({ intro = false }: { intro?: boolean }) {
  const navigate = useNavigate();
  const { pulseDashboard, stellaHeadline, kpiBreakdown, pulseRange, compareTo, setCompareTo } = useStore();
  const data = pulseDashboard();
  const headline = stellaHeadline();
  const breakdown = kpiBreakdown('REVENUE');
  const revenue = data?.kpis.find((kpi) => kpi.key === 'REVENUE');
  if (!data || !headline || !breakdown || !revenue) return null;

  const { start, end } = data.period;
  const { comparison } = breakdown;
  const comparisonTotal = formatKpiValue(revenue.previousValue, revenue.unit, data.currency);
  const total = formatKpiValue(revenue.value, revenue.unit, data.currency);
  const range = resolveRange(pulseRange);
  const labels = dayPairLabels(range, comparisonWindow(range, compareTo), compareTo);
  const bars: InsightBar[] =
    breakdown.grain === 'none'
      ? [
          { key: 'previous', label: labels.before, value: revenue.previousValue ?? 0 },
          { key: 'current', label: labels.day, value: revenue.value ?? 0 },
        ]
      : breakdown.bars;
  // Remounting on a new salon or range clears the picked bar and closes the explanation.
  const viewKey = `${data.salonId}:${data.period.label}:${start}:${end}:${comparison.compareTo}`;

  return (
    <section className="insight" aria-label="Stella's insight">
      <div className="insight-panel pulse-panel" data-dev="pulse.revenue">
        <div className="insight-top">
          <h2 className="insight-headline">
            {headline.before}
            {headline.value ? (
              <>
                {' '}
                <span className={headline.tone}>{headline.value}</span> {headline.after}
              </>
            ) : null}
          </h2>
        </div>
        {revenue.value !== null ? (
          <>
            <div className="insight-total">
              <button
                type="button"
                className="insight-amount"
                aria-label={`Total revenue ${total}. Open revenue`}
                onClick={() => navigate('/dashboard/REVENUE')}
              >
                <CountUp intro={intro} value={revenue.value} format={(value) => formatKpiValue(value, revenue.unit, data.currency)} />
                <Icons.chevron size={18} />
              </button>
              <CompareControl range={range} value={compareTo} onChange={setCompareTo} />
            </div>
            <p className="insight-dates">
              {formatSpan(start, end)}
              {revenue.previousValue !== null ? <span> · was {comparisonTotal}</span> : null}
              {breakdown.bars.some((bar) => bar.expected) ? <span className="expected-key">Expected</span> : null}
              {data.note ? <span className="worked-out">{data.note}</span> : null}
            </p>
            {breakdown.grain === 'none' ? (
              <DayPair key={viewKey} bars={bars} currency={data.currency} />
            ) : (
              <InsightChart key={viewKey} bars={bars} grain={breakdown.grain} currency={data.currency} />
            )}
          </>
        ) : null}
        <div className="insight-links">
          {revenue.value !== null ? (
            <button
              type="button"
              className="btn insight-main"
              aria-label="Ask Stella why"
              onClick={() =>
                navigate(`/stella?q=${encodeURIComponent(revenueQuestionOn(data, range, compareTo, comparison, breakdown.bars.some((bar) => bar.expected)))}`)
              }
            >
              <StellaStar tone="light" className="insight-ask-star" />
              Ask Stella
            </button>
          ) : null}
          {revenue.value !== null ? (
            <button type="button" className="btn insight-more" aria-label="Revenue breakdown" onClick={() => navigate('/dashboard/REVENUE#breakdown')}>
              Breakdown
            </button>
          ) : null}
          <button type="button" className="btn insight-more" onClick={() => navigate('/dashboard/all')}>
            Key metrics
          </button>
        </div>
      </div>
      {revenue.value !== null ? <AttentionCard key={`${viewKey}:attention`} /> : null}
      <QuestCard key={data.salonId} />
    </section>
  );
}
