import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { AnalyticsChart } from '../components/AnalyticsChart';
import { AnalyticsFilters } from '../components/AnalyticsFilters';
import { BpmTitleRing } from '../components/BpmWidget';
import { SampleBadge } from '../components/LiveStatus';
import { Collapse } from '../components/Collapse';
import { PickPill } from '../components/PickPill';
import { NoNumbersYet } from '../components/PulseNotices';
import { StellaStar } from '../components/StellaStar';
import { Button, Card, Field, SegmentedControl } from '../components/ui';
import { analyticsCompareTo, analyticsComparedWith, analyticsWindow, comparisonWindow, formatSpan, utcToday } from '../lib/dates';
import { computeDelta, formatGoal, formatKpiValue, goalProgress } from '../lib/format';
import { goalColor } from '../lib/kpis';
import { prefersReducedMotion } from '../lib/motion';
import type { AnalyticsCompare, AnalyticsPeriod, AnalyticsView, KpiKey, PulseKpi } from '../lib/types';
import { ANALYTICS_CATEGORIES, analyticsQuestion, goalWords, type AnalyticsData, type AnalyticsPoint, type AnalyticsRow } from '../mock/analytics';
import { teamOf } from '../mock/fixtures';
import { useStore } from '../mock/store';
import { firstNameOf } from '../mock/stylists';
import { useCalendar } from '../shell/TabShell';

const PERIODS: Array<{ value: AnalyticsPeriod; label: string; name?: string }> = [
  { value: 'W1', label: '1W', name: '1 week' },
  { value: 'W4', label: '4W', name: '4 weeks' },
  { value: 'W12', label: '12W', name: '12 weeks' },
  { value: 'YTD', label: 'YTD', name: 'Year to date' },
  { value: 'CUSTOM', label: 'Custom' },
];

const COMPARE: Array<{ value: AnalyticsCompare; label: string }> = [
  { value: 'PREVIOUS', label: 'Previous period' },
  { value: 'LAST_YEAR', label: 'Last year' },
  { value: 'GOAL', label: 'Goal' },
];

type Split = 'stylists' | 'services';

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function TrendsScreen() {
  const { activeSalon, analyticsSalon, analytics: view, setAnalytics, analyticsData } = useStore();
  const { calendarOpen, setCalendarOpen } = useCalendar();
  const [filtering, setFiltering] = useState(false);
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const chartRef = useRef<HTMLDivElement | null>(null);
  const data = analyticsData();
  if (!activeSalon || !data) return <div className="empty">No salon selected.</div>;
  if (data.empty) {
    return (
      <div className="analytics">
        <div className="title">Analytics</div>
        <NoNumbersYet />
      </div>
    );
  }

  const { range, comparedWith } = data;
  const pickPeriod = (period: AnalyticsPeriod) => {
    if (period !== 'CUSTOM') {
      setCalendarOpen(false);
      setAnalytics({ period });
      return;
    }
    setCalendarOpen(view.period === 'CUSTOM' ? !calendarOpen : true);
    // Starts from the dates on screen, so nothing jumps before they are changed.
    if (view.period !== 'CUSTOM') setAnalytics({ period, customStart: range.start, customEnd: range.end });
  };
  const filters = [data.stylist ? firstNameOf(data.stylist.displayName) : null, data.service?.label].filter(Boolean);

  return (
    <div className="analytics">
      <div className="title bpm-title">
        Analytics
        <SampleBadge />
        <BpmTitleRing />
      </div>
      <p className="caption muted a-dates" aria-live="polite">
        <span>{formatSpan(range.start, range.end)}</span> <span>Compared with {comparedWith}</span>
      </p>

      <div data-dev="analytics.dates">
        <SegmentedControl options={PERIODS} value={view.period} onChange={pickPeriod} />
        <Collapse open={calendarOpen}>
          <Dates
            key={`${range.start}${range.end}`}
            start={range.start}
            end={range.end}
            onApply={(customStart, customEnd) => {
              setAnalytics({ period: 'CUSTOM', customStart, customEnd });
              setCalendarOpen(false);
            }}
          />
        </Collapse>
        <div className="compare-row a-tools">
          <CompareMenu view={view} onChange={(compareTo) => setAnalytics({ compareTo })} />
          <button
            type="button"
            className="compare-toggle"
            data-dev="analytics.filters"
            aria-haspopup="dialog"
            aria-label={filters.length ? `Filters: ${filters.join(', ')}. Change` : 'Filters'}
            onClick={() => setFiltering(true)}
          >
            <span>{filters.join(' · ') || 'Filters'}</span>
          </button>
        </div>
      </div>

      <div className="a-tabs" role="group" aria-label="Category">
        {ANALYTICS_CATEGORIES.map((category) => (
          <button
            key={category.value}
            type="button"
            aria-pressed={category.value === view.category}
            onClick={() => setAnalytics({ category: category.value, metric: category.metrics[0]! })}
          >
            {category.label}
          </button>
        ))}
      </div>

      <div ref={chartRef} className="a-anchor">
        <ChartCard key={JSON.stringify([activeSalon.id, view])} data={data} view={view} open={breakdownOpen} onOpenChange={setBreakdownOpen} />
      </div>

      <GoalCard
        data={data}
        view={view}
        onPick={(row) => {
          if (view.category === 'TEAM') setAnalytics({ stylistId: row.key === data.stylist?.id ? null : row.key });
          else setAnalytics({ metric: row.key as KpiKey });
          chartRef.current?.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
        }}
      />

      {filtering ? (
        <AnalyticsFilters
          team={teamOf(analyticsSalon)}
          value={{ stylistId: data.stylist?.id ?? null, service: view.service }}
          onApply={setAnalytics}
          onClose={() => setFiltering(false)}
        />
      ) : null}
    </div>
  );
}

function Dates({ start, end, onApply }: { start: string; end: string; onApply: (start: string, end: string) => void }) {
  const [from, setFrom] = useState(start);
  const [to, setTo] = useState(end);
  return (
    <div className="custom-range">
      <Field label="From" type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} />
      <Field label="To" type="date" value={to} min={from} max={utcToday()} onChange={(event) => setTo(event.target.value)} />
      <Button label="Show these dates" variant="secondary" disabled={!from || !to || from > to} onClick={() => onApply(from, to)} />
    </div>
  );
}

function CompareMenu({ view, onChange }: { view: AnalyticsView; onChange: (compareTo: AnalyticsCompare) => void }) {
  const range = analyticsWindow(view);
  // Nothing comes just before a year to date, so last year is its previous period. One service has no goal.
  const ytd = view.period === 'YTD';
  const options = COMPARE.filter(({ value }) => (value !== 'PREVIOUS' || !ytd) && (value !== 'GOAL' || !view.service)).map((option) => {
    const compareTo = analyticsCompareTo({ ...view, compareTo: option.value });
    const before = compareTo ? comparisonWindow(range, compareTo) : null;
    return { ...option, detail: before ? formatSpan(before.start, before.end) : undefined };
  });
  const chosen = view.compareTo === 'GOAL' && view.service ? 'PREVIOUS' : view.compareTo;
  const value = ytd && chosen === 'PREVIOUS' ? 'LAST_YEAR' : chosen;
  const text = `vs. ${analyticsComparedWith(view).replace(/^the /, '')}`;
  return <PickPill text={text} label={`${text}. Change what it is compared with`} options={options} value={value} onChange={onChange} />;
}

/** How a number moved, or how far along it is when measured against goal. */
function changeWords(kpi: PulseKpi, view: AnalyticsView, currency: string): string {
  if (analyticsCompareTo(view)) return computeDelta(kpi)?.arrowLabel ?? '';
  const words = goalWords(kpi, currency);
  return words.achieved ? words.achieved.replace('achieved', 'of goal') : words.gap;
}

function ChartCard({ data, view, open, onOpenChange }: { data: AnalyticsData; view: AnalyticsView; open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const [selected, setSelected] = useState<string | null>(null);
  const { currency, points, comparedWith } = data;
  const point = points.find((item) => item.key === selected) ?? null;
  const kpi = point?.kpi ?? data.kpi;
  const toGoal = !analyticsCompareTo(view);
  const team = points.some((item) => item.stylistId !== points[0]?.stylistId);
  const show = (value: number | null) => formatKpiValue(value, kpi.unit, currency);
  const change = changeWords(kpi, view, currency);
  const marks = team && toGoal ? 'Own goal' : toGoal ? null : capital(comparedWith.replace(/^the /, ''));
  const line = !team && kpi.unit === 'percent';
  const markOf = (item: AnalyticsPoint) => (team && toGoal ? item.kpi.target : item.kpi.previousValue);

  const ask = () => {
    const params = new URLSearchParams({ from: 'analytics', kpi: kpi.key });
    if (point) {
      if (point.stylistId) params.set('who', point.stylistId);
      if (!team) {
        params.set('start', point.start);
        params.set('end', point.end);
      }
    }
    params.set('q', analyticsQuestion(kpi));
    navigate(`/stella?${params}`);
  };

  return (
    <section className="hero a-card" data-dev="analytics.trends">
      <div className="a-head">
        <h2>{kpi.label}</h2>
        {change ? <span className="chip">{change}</span> : null}
      </div>
      <div aria-live="polite">
        <div className="a-value">{show(kpi.value)}</div>
        <div className="caption hero-ink-muted">
          {[
            point?.name,
            kpi.previousValue !== null
              ? `was ${show(kpi.previousValue)}`
              : toGoal && kpi.target !== null
                ? `${kpi.higherIsBetter ? 'goal' : 'limit'} ${formatGoal(kpi.target, kpi.unit, currency)}`
                : null,
          ]
            .filter(Boolean)
            .map((text, i) => (i ? text : capital(text!)))
            .join(' · ')}
        </div>
      </div>
      <AnalyticsChart
        label={`${kpi.label} ${team ? 'by stylist' : 'over time'}`}
        points={points.map((item) => {
          const mark = markOf(item);
          return {
            key: item.key,
            label: item.label,
            name: `${item.name}, ${show(item.kpi.value)}${mark === null ? '' : `, ${team && toGoal ? 'goal' : 'was'} ${show(mark)}`}`,
            value: item.kpi.value,
            mark,
          };
        })}
        goal={data.goalLine}
        unit={kpi.unit}
        currency={currency}
        line={line}
        selected={selected}
        onSelect={(key) => setSelected(key === selected ? null : key)}
      />
      {marks ? (
        <div className={`caption hero-ink-muted a-key ${line ? 'line' : ''}`}>
          <i />
          {marks}
        </div>
      ) : null}
      <div className="a-actions">
        <button type="button" className="btn a-ask" onClick={ask}>
          <StellaStar tone="light" className="insight-ask-star" />
          Ask Stella
        </button>
        <Breakdown data={data} point={point} view={view} team={team} open={open} onOpenChange={onOpenChange} />
      </div>
    </section>
  );
}

function Breakdown({
  data,
  point,
  view,
  team,
  open,
  onOpenChange,
}: {
  data: AnalyticsData;
  point: AnalyticsPoint | null;
  view: AnalyticsView;
  team: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { analyticsBreakdown } = useStore();
  const [split, setSplit] = useState<Split>('stylists');
  const found = analyticsBreakdown(point ? { start: point.start, end: point.end, stylistId: team ? point.stylistId : null } : undefined);
  const choices = (
    [
      ['stylists', 'By stylist'],
      ['services', 'By service'],
    ] as const
  ).filter(([key]) => found?.[key].length);
  if (!found || !choices.length) return null;
  const shown = choices.some(([key]) => key === split) ? split : choices[0]![0];
  const rows = found[shown];
  const most = Math.max(...rows.map((row) => row.kpi.value ?? 0)) || 1;
  return (
    <>
      <button type="button" className="btn a-more" aria-expanded={open} aria-controls="a-breakdown" onClick={() => onOpenChange(!open)}>
        {open ? 'Hide breakdown' : 'See breakdown'}
      </button>
      <Collapse open={open} id="a-breakdown">
        <div className="a-splits">
          {choices.map(([key, label]) =>
            choices.length > 1 ? (
              <button key={key} type="button" aria-pressed={key === shown} onClick={() => setSplit(key)}>
                {label}
              </button>
            ) : (
              <span key={key}>{label}</span>
            ),
          )}
        </div>
        <ul className="a-rows">
          {rows.map((row) => (
            <li key={row.key}>
              <span>{row.label}</span>
              <span className="hero-ink-muted">{analyticsCompareTo(view) ? computeDelta(row.kpi)?.arrowLabel : null}</span>
              <strong>{formatKpiValue(row.kpi.value, row.kpi.unit, data.currency)}</strong>
              <i style={{ width: `${((row.kpi.value ?? 0) / most) * 100}%` }} />
            </li>
          ))}
        </ul>
      </Collapse>
    </>
  );
}

/** How far along each number is and what is left. Tap one to put it in the chart. */
function GoalCard({ data, view, onPick }: { data: AnalyticsData; view: AnalyticsView; onPick: (row: AnalyticsRow) => void }) {
  const hasGoals = data.rows.some((row) => row.kpi.target !== null);
  const category = ANALYTICS_CATEGORIES.find((item) => item.value === view.category)!;
  const current = view.category === 'TEAM' ? data.stylist?.id : data.kpi.key;
  return (
    <Card data-dev="analytics.goals">
      <h2 className="body-strong a-goals-title">{hasGoals ? 'Goal progress' : category.label}</h2>
      {data.rows.map((row) => (
        <GoalRow key={row.key} row={row} currency={data.currency} hasGoals={hasGoals} current={row.key === current} onPick={() => onPick(row)} />
      ))}
    </Card>
  );
}

function GoalRow({ row, currency, hasGoals, current, onPick }: { row: AnalyticsRow; currency: string; hasGoals: boolean; current: boolean; onPick: () => void }) {
  const { kpi, label } = row;
  const words = goalWords(kpi, currency);
  return (
    <button type="button" className="a-goal-row" aria-pressed={current} onClick={onPick}>
      <span className="a-goal-line">
        <span className="body-strong">{label}</span>
        <span>
          <strong>{formatKpiValue(kpi.value, kpi.unit, currency)}</strong>
          {kpi.target === null ? null : <span className="muted"> / {formatGoal(kpi.target, kpi.unit, currency)}</span>}
        </span>
      </span>
      {kpi.target === null ? null : (
        <span className="track">
          <span style={{ width: `${(goalProgress(kpi) ?? 0) * 100}%`, background: goalColor(kpi.status) }} />
        </span>
      )}
      {hasGoals ? (
        <span className="a-goal-line caption muted">
          {words.achieved ? <span>{words.achieved}</span> : null}
          <span>{words.gap}</span>
        </span>
      ) : null}
    </button>
  );
}
