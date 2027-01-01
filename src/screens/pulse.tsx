import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';

import { BpmWidget } from '../components/BpmWidget';
import { CategoryView, type Category } from '../components/BreakdownPie';
import { CompareControl } from '../components/CompareControl';
import { Icons } from '../components/Icons';
import { CancellationList, ShiftList, TransactionList, VisitList } from '../components/RecordLists';
import { NoNumbersYet, TrialReminder } from '../components/PulseNotices';
import { RangeChips } from '../components/RangeChips';
import { StellaInsight } from '../components/StellaInsight';
import { StellaInsights } from '../components/StellaInsights';
import { StellaStar } from '../components/StellaStar';
import { Card, KpiCard, ScreenHeader, SegmentedControl, StylistAvatar, TrendBars, shortName } from '../components/ui';
import { dayCount, formatDayLabel, formatMonthLabel, formatWeekLabel, resolveRange, scaleWeeklyTarget } from '../lib/dates';
import {
  computeDelta,
  formatChairHours,
  formatExpected,
  formatGapToGoal,
  formatKpiValue,
  formatPeriod,
  formatRelative,
  formatShortCurrency,
  formatValue,
  formatWholePercent,
} from '../lib/format';
import { KPI_DESCRIPTIONS, KPI_KEYS, KPI_UNIT, goalColor, statusOf } from '../lib/kpis';
import { canSeeSyncDiagnostics } from '../lib/roles';
import type {
  KpiBreakdownData,
  KpiKey,
  PulseKpi,
  RevenueBar,
  RevenueTransaction,
} from '../lib/types';
import { goalOn } from '../mock/fixtures';
import { whyQuestion } from '../mock/stella';
import { useStore } from '../mock/store';
import { openMinutes } from '../mock/timeOff';
import { useCalendar } from '../shell/TabShell';
import { FocusDashboardScreen } from './focusPulse';

export function DashboardScreen() {
  const { uiMode } = useStore();
  if (uiMode === 'focus') return <FocusDashboardScreen />;
  return <ClassicDashboardScreen />;
}

function ClassicDashboardScreen() {
  const { calendarOpen, setCalendarOpen } = useCalendar();
  const navigate = useNavigate();
  const { session, activeSalon, pulseDashboard, prefsForSalon, pulseRange, setPulseRange } = useStore();
  const data = pulseDashboard();
  const prefs = prefsForSalon(activeSalon?.id ?? null);

  if (!activeSalon || !data) {
    return (
      <div className="empty">
        <div className="heading">No salons yet</div>
        <p className="caption muted">Your account isn&apos;t linked to a salon.</p>
      </div>
    );
  }

  if (activeSalon.syncStatus === 'not_connected') {
    return (
      <div>
        <TrialReminder />
        <NoNumbersYet />
      </div>
    );
  }

  const byKey = new Map(data.kpis.map((k) => [k.key, k]));
  const shown = prefs.metrics.map((key) => byKey.get(key)).filter((k): k is PulseKpi => Boolean(k));
  const attention = data.attention.filter((key) => prefs.metrics.includes(key));
  // The number the salon wants to see first, then the rest in their own order.
  const firstKey = prefs.heroMode === 'FIXED' ? prefs.heroKpi : (attention[0] ?? shown[0]?.key);
  const numbers = [...shown.filter((k) => k.key === firstKey), ...shown.filter((k) => k.key !== firstKey)];

  return (
    <div className="wide">
      <BpmWidget />
      <RangeChips value={pulseRange} onChange={setPulseRange} datesOpen={calendarOpen} onDatesOpenChange={setCalendarOpen} />

      <TrialReminder />
      <StellaInsight />

      <div className="heading" style={{ margin: '24px 0 12px' }}>
        Your numbers
      </div>
      <div className="kpi-grid" data-dev="pulse.numbers">
        {numbers.map((kpi) => (
          <KpiCard key={kpi.key} kpi={kpi} currency={data.currency} onClick={() => navigate(`/dashboard/${kpi.key}`)} />
        ))}
      </div>

      {canSeeSyncDiagnostics(session?.user.role ?? null) ? (
        <Card muted>
          <div className="overline muted">PHOREST SYNC</div>
          <div className="row" style={{ marginTop: 8 }}>
            <span className="caption">{activeSalon.syncStatus}</span>
            <span className="caption faint">Last synced {formatRelative(activeSalon.lastSyncedAt)}</span>
          </div>
        </Card>
      ) : null}
    </div>
  );
}

/** Every KPI for the salon, including the ones hidden from the homepage. */
export function AllKpisScreen() {
  const navigate = useNavigate();
  const { activeSalon, pulseDashboard, pulseRange, setPulseRange, compareTo, setCompareTo } = useStore();
  const { calendarOpen, setCalendarOpen } = useCalendar();
  const data = pulseDashboard();
  if (!activeSalon || !data) return <div className="empty">No salon selected.</div>;

  return (
    <div className="wide">
      <ScreenHeader
        title="Key metrics"
        subtitle={data.note ? `${formatPeriod(data.period)} · ${data.note}` : formatPeriod(data.period)}
        onBack={() => navigate('/dashboard')}
      />
      <RangeChips value={pulseRange} onChange={setPulseRange} datesOpen={calendarOpen} onDatesOpenChange={setCalendarOpen} />
      <div className="compare-row">
        <CompareControl range={resolveRange(pulseRange)} value={compareTo} onChange={setCompareTo} />
      </div>
      <StellaInsights />
      <div className="kpi-grid" data-dev="metrics.all">
        {data.kpis.map((kpi) => (
          <KpiCard
            key={kpi.key}
            kpi={kpi}
            currency={data.currency}
            onClick={() => navigate(`/dashboard/${kpi.key}`, { state: { from: '/dashboard/all' } })}
          />
        ))}
      </div>
    </div>
  );
}

function isKpiKey(value: string | undefined): value is KpiKey {
  return Boolean(value && KPI_KEYS.includes(value as KpiKey));
}

export function MetricDetailScreen() {
  const { kpiId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const backTo = (location.state as { from?: string } | null)?.from ?? '/dashboard';
  const breakdownRef = useRef<HTMLDivElement | null>(null);
  const { calendarOpen, setCalendarOpen } = useCalendar();
  const { activeSalon, pulseDashboard, pulseRange, setPulseRange, compareTo, setCompareTo, kpiBreakdown, dayKpis, stellaKpiRead } = useStore();
  const data = pulseDashboard();
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [drill, setDrill] = useState<{ start: string; end: string; label: string } | null>(null);

  useEffect(() => {
    setSelectedDay(null);
    setDrill(null);
  }, [pulseRange.key, pulseRange.customStart, pulseRange.customEnd, kpiId]);

  useEffect(() => {
    if (location.hash !== '#breakdown') return;
    breakdownRef.current?.scrollIntoView({ block: 'start' });
    breakdownRef.current?.focus({ preventScroll: true });
  }, [location.hash, kpiId]);

  const validKey = isKpiKey(kpiId) ? kpiId : null;
  const dayData = selectedDay ? dayKpis(selectedDay) : null;
  const baseKpi = (dayData?.kpis ?? data?.kpis)?.find((k) => k.key === validKey);
  const weeklyTarget = activeSalon && data && validKey ? goalOn(activeSalon, validKey, selectedDay ?? drill?.end ?? data.period.end) : null;
  const breakdown = validKey
    ? kpiBreakdown(validKey, selectedDay ? { start: selectedDay, end: selectedDay } : drill)
    : null;
  const chart = validKey ? kpiBreakdown(validKey, drill) : null;

  if (!data || !baseKpi || !validKey) {
    return (
      <div className="empty">
        <div className="heading">Metric not found</div>
        <button type="button" className="btn btn-secondary" style={{ marginTop: 16 }} onClick={() => navigate('/dashboard')}>
          Back to dashboard
        </button>
      </div>
    );
  }

  const drillDays = drill ? Math.max(1, Math.round((Date.parse(drill.end) - Date.parse(drill.start)) / 86400000) + 1) : null;
  const kpi: PulseKpi =
    drill && !selectedDay && breakdown
      ? (() => {
          const target = weeklyTarget !== null ? scaleWeeklyTarget(validKey, weeklyTarget, drillDays ?? 1) : null;
          const next: PulseKpi = {
            ...baseKpi,
            value: breakdown.value,
            previousValue: breakdown.previousValue,
            target,
          };
          next.status = statusOf(next);
          return next;
        })()
      : baseKpi;

  const comparisonLabel = selectedDay
    ? (dayData?.comparisonLabel ?? 'Day before')
    : drill
      ? (breakdown?.comparison.label ?? 'Previous period')
      : (data.comparisonLabel ?? 'Week before');
  const tag =
    kpi.status === 'ON_TRACK'
      ? 'On track'
      : kpi.status === 'WATCH'
        ? 'Just short of goal'
        : kpi.status === 'BELOW'
          ? 'Below goal'
          : kpi.status === 'NO_DATA'
            ? (kpi.unavailable ?? 'No data')
            : null;
  const delta = computeDelta(kpi);
  const gap = formatGapToGoal(kpi, data.currency);
  const third =
    kpi.benchmark !== null
      ? { value: formatValue(kpi.benchmark, kpi.unit, data.currency), label: 'Industry target' }
      : gap
        ? { value: gap, label: 'To goal' }
        : kpi.value === null || kpi.target === null
          ? { value: '—', label: 'To goal' }
          : { value: 'On track', label: 'Goal met' };

  const periodLabel = selectedDay
    ? formatPeriod({ start: selectedDay, end: selectedDay, label: selectedDay })
    : drill
      ? formatPeriod({ start: drill.start, end: drill.end, label: drill.label })
      : formatPeriod(data.period);

  // The pill has to describe the day, week or month on screen, not the whole range around it.
  const range = resolveRange(pulseRange);
  const picked = selectedDay ? { start: selectedDay, end: selectedDay } : drill;
  const view = picked
    ? {
        start: picked.start,
        end: picked.end,
        label: range.label,
        comparisonLabel: selectedDay ? 'Day before' : 'Previous period',
        days: dayCount(picked.start, picked.end),
      }
    : range;

  // Goals for a week still under way cover only the days so far.
  const unfinished = !picked && data.period.end < range.end;

  const dailyChartTarget =
    weeklyTarget !== null ? scaleWeeklyTarget(validKey, weeklyTarget, 1) : null;
  const stellaRead = stellaKpiRead(
    validKey,
    selectedDay ? { start: selectedDay, end: selectedDay } : drill,
    selectedDay ?? drill?.label ?? data.period.label,
  );

  return (
    <div className="wide">
      <RangeChips value={pulseRange} onChange={setPulseRange} datesOpen={calendarOpen} onDatesOpenChange={setCalendarOpen} />

      <div className="cols">
        <div>
          <div className="hero" data-dev="kpi.summary">
            <img className="hero-art" src="/art/dryer.png" alt="" />
            <button type="button" className="icon-btn hero-chip" aria-label="Back" onClick={() => navigate(backTo)}>
              <Icons.back size={20} />
            </button>
            {tag ? (
              <div className="chip" style={{ background: 'var(--hero-chip)', marginTop: 16 }}>
                {tag}
              </div>
            ) : null}
            <div className="title" style={{ marginTop: 12 }}>
              {kpi.label}
            </div>
            <div className="caption hero-ink-muted" style={{ marginTop: 4 }}>
              {periodLabel}
              {data.note ? <span className="worked-out">{data.note}</span> : null}
            </div>
            <div className="numeral" style={{ marginTop: 8 }}>
              {formatKpiValue(kpi.value, kpi.unit, data.currency)}
            </div>
            <div className="compare-row">
              {delta ? (
                <span className="chip" style={{ background: 'var(--hero-chip)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                  {delta.arrowLabel}
                </span>
              ) : null}
              <CompareControl range={view ?? resolveRange(pulseRange)} value={compareTo} onChange={setCompareTo} />
            </div>
          </div>

          <div className="stat-tiles" data-dev="kpi.summary">
            {[
              { value: formatKpiValue(kpi.target, kpi.unit, data.currency), label: 'Goal', bg: 'var(--accent-soft)' },
              { value: formatKpiValue(kpi.previousValue, kpi.unit, data.currency), label: comparisonLabel, bg: 'var(--surface-muted)' },
              { value: third.value, label: third.label, bg: 'var(--warning-soft)' },
            ].map((stat) => (
              <div key={stat.label} style={{ background: stat.bg }}>
                <div className="heading">{stat.value}</div>
                <div className="caption muted">{stat.label}</div>
              </div>
            ))}
          </div>

          {chart ? (
            <KpiChartCard
              key={`${validKey}:${chart.start}:${chart.end}`}
              chart={chart}
              currency={data.currency}
              selectedDay={selectedDay}
              drillLabel={drill?.label ?? null}
              target={dailyChartTarget}
              highlight={goalColor(kpi.status)}
              onSelectDay={setSelectedDay}
              onDrill={setDrill}
              onReset={() => {
                setSelectedDay(null);
                setDrill(null);
              }}
            />
          ) : null}

        </div>
        <div>
          {stellaRead ? (
            <Card className="stella-read" data-dev="kpi.stella">
              <div className="stella-briefing-head">
                <StellaStar className="report-star" />
                <div>
                  <div className="body-strong">Stella&apos;s read</div>
                  <div className="caption muted">{kpi.label} · {periodLabel}</div>
                </div>
              </div>
              <p className="body-strong" style={{ marginTop: 12 }}>
                {stellaRead.headline}
              </p>
              {stellaRead.facts.length ? (
                <ul className={`insight-facts ${stellaRead.facts.length === 1 ? 'single' : ''}`} aria-label={`What moved ${kpi.label.toLowerCase()}`}>
                  {stellaRead.facts.map((fact) => (
                    <li key={fact.title} className={fact.tone === 'bad' ? 'fell' : fact.tone === 'good' ? 'grew' : 'bills'}>
                      <strong>{fact.title}</strong>
                      <span>{fact.detail}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {stellaRead.summary ? (
                <p className="body" style={{ marginTop: 12 }}>
                  {stellaRead.summary}
                </p>
              ) : null}
              <p className="body stella-next">
                <strong>Next:</strong> {stellaRead.nextStep}
              </p>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ marginTop: 12, minHeight: 44 }}
                onClick={() =>
                  navigate(
                    `/stella?kpi=${validKey}${selectedDay ? `&day=${selectedDay}` : ''}&q=${encodeURIComponent(whyQuestion(kpi.label))}`,
                  )
                }
              >
                Ask Stella
              </button>
            </Card>
          ) : null}

          {breakdown ? (
            <div ref={breakdownRef} id="breakdown" tabIndex={-1} className="breakdown-anchor" data-dev="kpi.breakdown">
              <KpiBreakdownCard
                key={`${validKey}:${breakdown.start}:${breakdown.end}`}
                breakdown={breakdown}
                currency={data.currency}
              />
            </div>
          ) : null}

          <div style={{ height: 16 }} />
          <Card muted>
            <div className="body-strong">What this means</div>
            <p className="body muted" style={{ marginTop: 8 }}>
              {kpi.key === 'REVENUE'
                ? 'Everything the salon sold, services and retail together.'
                : KPI_DESCRIPTIONS[kpi.key]}
              {kpi.value !== null && kpi.target !== null
                ? gap
                  ? ` You ${unfinished ? 'are' : 'finished'} ${gap} ${kpi.higherIsBetter ? 'below' : 'over'} goal${unfinished ? ' so far' : ''}.`
                  : ` You ${unfinished ? 'are on' : 'met your'} goal${unfinished ? ' so far' : ''}.`
                : ''}
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}

function KpiChartCard({
  chart,
  currency,
  selectedDay,
  drillLabel,
  target,
  highlight,
  onSelectDay,
  onDrill,
  onReset,
}: {
  chart: KpiBreakdownData;
  currency: string;
  selectedDay: string | null;
  drillLabel: string | null;
  target: number | null;
  highlight: string;
  onSelectDay: (day: string | null) => void;
  onDrill: (slice: { start: string; end: string; label: string } | null) => void;
  onReset: () => void;
}) {
  // A day still to come has no records to open, so tapping it only says what such a day usually brings.
  const [aheadDay, setAheadDay] = useState<string | null>(null);
  if (chart.grain === 'none' && !selectedDay && !drillLabel) return null;

  const about = (bar: RevenueBar) => `about ${formatExpected(bar.value, KPI_UNIT[chart.key], currency)} expected`;
  const ahead = chart.bars.find((bar) => bar.expected && bar.start === aheadDay);
  const selectedIndex = ahead ? chart.bars.indexOf(ahead) : selectedDay ? chart.bars.findIndex((bar) => bar.start === selectedDay) : null;
  const title =
    drillLabel ??
    (chart.grain === 'day' ? 'Each day' : chart.grain === 'week' ? 'Each week' : chart.grain === 'month' ? 'Each month' : 'This day');
  const hint =
    chart.grain === 'day'
      ? 'Tap a day'
      : chart.grain === 'week'
        ? 'Tap a week'
        : chart.grain === 'month'
          ? 'Tap a month'
          : null;

  return (
    <Card data-dev="kpi.chart">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="body-strong">{title}</div>
        {ahead ? (
          <div className="caption muted" role="status">
            {ahead.label} · {about(ahead)}
          </div>
        ) : selectedDay || drillLabel ? (
          <button type="button" className="caption" style={{ border: 0, background: 'transparent', color: 'var(--accent)' }} onClick={onReset}>
            Whole period
          </button>
        ) : hint ? (
          <div className="caption faint">{hint}</div>
        ) : null}
      </div>
      {chart.bars.length ? (
        <div style={{ marginTop: 16 }}>
          <TrendBars
            values={chart.bars.map((bar) => bar.value)}
            labels={chart.bars.map((bar, index) =>
              chart.bars.length <= 10 || index === 0 || index === chart.bars.length - 1 || (index + 1) % 7 === 0
                ? bar.label
                : '',
            )}
            target={chart.grain === 'day' ? target : null}
            highlight={highlight}
            selectedIndex={selectedIndex === -1 ? null : selectedIndex}
            scroll={chart.bars.length > 8}
            expected={chart.bars.map((bar) => Boolean(bar.expected))}
            barNames={chart.bars.map((bar) => (bar.expected ? `${bar.label}, ${about(bar)}` : undefined))}
            onBarClick={(index) => {
              const bar = chart.bars[index];
              if (!bar) return;
              setAheadDay(bar.expected && bar.start !== aheadDay ? bar.start : null);
              if (bar.expected) {
                onSelectDay(null);
                return;
              }
              if (bar.grain === 'day') {
                onSelectDay(bar.start);
                return;
              }
              onSelectDay(null);
              onDrill({
                start: bar.start,
                end: bar.end,
                label: bar.grain === 'week' ? `Week of ${formatWeekLabel(bar.start)}` : formatMonthLabel(bar.start),
              });
            }}
          />
          {chart.bars.some((bar) => bar.expected) ? (
            <div className="caption muted chart-key">
              <span className="expected-key">Expected</span>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="caption muted" style={{ marginTop: 12 }}>
          {selectedDay ? formatDayLabel(selectedDay) : 'This range is a single day, so the breakdown below is the full picture.'}
        </p>
      )}
    </Card>
  );
}

type TabKey = 'overall' | 'stylist' | 'services' | 'fourth';

function tabsForKpi(key: KpiKey): ReadonlyArray<readonly [TabKey, string]> {
  switch (key) {
    case 'REVENUE':
    case 'AVERAGE_TICKET':
    case 'RETAIL_PERCENTAGE':
      return [
        ['stylist', 'Stylist'],
        ['overall', 'Overall'],
        ['services', 'Services'],
        ['fourth', 'Retail'],
      ];
    case 'REBOOKING_RATE':
    case 'NEW_CLIENT_RETENTION':
    case 'NEW_CLIENTS':
      return [
        ['stylist', 'Stylist'],
        ['overall', 'Overall'],
        ['services', 'Services'],
        ['fourth', 'Outcome'],
      ];
    case 'UTILISATION':
      return [
        ['stylist', 'Stylist'],
        ['overall', 'Overall'],
        ['services', 'Services'],
        ['fourth', 'Time off'],
      ];
    case 'CANCELLATIONS':
      return [
        ['stylist', 'Stylist'],
        ['overall', 'Overall'],
        ['services', 'Services'],
        ['fourth', 'Source'],
      ];
  }
}

function KpiBreakdownCard({ breakdown, currency }: { breakdown: KpiBreakdownData; currency: string }) {
  const [view, setView] = useState<TabKey>('stylist');
  const [openId, setOpenId] = useState<string | null>(null);
  const [filter, setFilter] = useState<{ kind: string; id: string; label: string } | null>(null);

  const tabs = tabsForKpi(breakdown.key);

  return (
    <>
      <div style={{ height: 16 }} />
      <Card>
        <div className="body-strong">Breakdown</div>
        <div style={{ marginTop: 12 }}>
          <SegmentedControl
            compact
            options={tabs.map(([value, label]) => ({ value, label }))}
            value={view}
            onChange={(next) => {
              setView(next);
              setFilter(null);
              setOpenId(null);
            }}
          />
        </div>

        {(breakdown.key === 'REVENUE' || breakdown.key === 'AVERAGE_TICKET' || breakdown.key === 'RETAIL_PERCENTAGE') ? (
          <SalesKpiBreakdownBody
            kpiKey={breakdown.key}
            breakdown={breakdown}
            currency={currency}
            view={view}
            filter={filter}
            setFilter={setFilter}
            openId={openId}
            setOpenId={setOpenId}
          />
        ) : null}

        {(breakdown.key === 'REBOOKING_RATE' || breakdown.key === 'NEW_CLIENT_RETENTION' || breakdown.key === 'NEW_CLIENTS') ? (
          <VisitKpiBreakdownBody
            kpiKey={breakdown.key}
            breakdown={breakdown}
            currency={currency}
            view={view}
            filter={filter}
            setFilter={setFilter}
            openId={openId}
            setOpenId={setOpenId}
          />
        ) : null}

        {breakdown.key === 'UTILISATION' ? (
          <UtilisationBreakdownBody
            breakdown={breakdown}
            currency={currency}
            view={view}
            filter={filter}
            setFilter={setFilter}
            openId={openId}
            setOpenId={setOpenId}
          />
        ) : null}

        {breakdown.key === 'CANCELLATIONS' ? (
          <CancellationsBreakdownBody
            breakdown={breakdown}
            currency={currency}
            view={view}
            filter={filter}
            setFilter={setFilter}
            openId={openId}
            setOpenId={setOpenId}
          />
        ) : null}
      </Card>
    </>
  );
}

function SalesKpiBreakdownBody({
  kpiKey,
  breakdown,
  currency,
  view,
  filter,
  setFilter,
  openId,
  setOpenId,
}: {
  kpiKey: 'REVENUE' | 'AVERAGE_TICKET' | 'RETAIL_PERCENTAGE';
  breakdown: KpiBreakdownData;
  currency: string;
  view: TabKey;
  filter: { kind: string; id: string; label: string } | null;
  setFilter: (next: { kind: string; id: string; label: string } | null) => void;
  openId: string | null;
  setOpenId: (id: string | null) => void;
}) {
  const baseTransactions = breakdown.transactions;
  const visible = baseTransactions.filter((tx) => {
    if (!filter) return true;
    if (filter.kind === 'stylist') return tx.stylistId === filter.id;
    if (filter.kind === 'service') return tx.lines.some((line) => line.kind === 'SERVICE' && line.name === filter.id);
    if (filter.kind === 'retail') return tx.lines.some((line) => line.kind === 'RETAIL' && line.name === filter.id);
    return true;
  });

  if (view === 'stylist' && !filter) {
    const totalRevenue = breakdown.stylists.reduce((sum, s) => sum + s.revenue, 0);
    const totalRetail = baseTransactions.reduce((sum, tx) => sum + tx.retailAmount, 0);
    const pieSlices: Category[] = breakdown.stylists.map((stylist) => {
      const txs = baseTransactions.filter((tx) => tx.stylistId === stylist.id);
      const billCount = txs.length;
      const avgBill = billCount ? stylist.revenue / billCount : 0;
      const retailSum = txs.reduce((sum, tx) => sum + tx.retailAmount, 0);
      const retailShare = stylist.revenue ? (retailSum / stylist.revenue) * 100 : 0;
      return {
        id: stylist.id,
        label: shortName(stylist.name),
        weight: kpiKey === 'RETAIL_PERCENTAGE' ? retailSum : stylist.revenue,
        displayValue:
          kpiKey === 'AVERAGE_TICKET'
            ? formatValue(avgBill, 'currency', currency)
            : kpiKey === 'RETAIL_PERCENTAGE'
              ? formatValue(retailShare, 'percent', currency)
              : formatShortCurrency(stylist.revenue, currency),
      };
    });
    const centerValue =
      kpiKey === 'AVERAGE_TICKET'
        ? formatValue(breakdown.value ?? 0, 'currency', currency)
        : kpiKey === 'RETAIL_PERCENTAGE'
          ? formatShortCurrency(totalRetail, currency)
          : formatShortCurrency(totalRevenue, currency);
    const centerLabel =
      kpiKey === 'AVERAGE_TICKET'
        ? 'Avg ticket'
        : kpiKey === 'RETAIL_PERCENTAGE'
          ? 'Retail sold'
          : 'Total revenue';

    return (
      <CategoryView
        view={view}
        items={pieSlices}
        // The live API sends each stylist's total without the bills behind it.
        hasRecords={baseTransactions.length > 0 || breakdown.stylists.length > 0}
        empty="Nothing sold in this range."
        centerValue={centerValue}
        centerLabel={centerLabel}
        onSelect={(id, label) => setFilter({ kind: 'stylist', id, label })}
      >
        {breakdown.stylists.map((stylist) => {
          const txs = baseTransactions.filter((tx) => tx.stylistId === stylist.id);
          const billCount = txs.length;
          const avgBill = billCount ? stylist.revenue / billCount : 0;
          const retailSum = txs.reduce((sum, tx) => sum + tx.retailAmount, 0);
          const retailShare = stylist.revenue ? (retailSum / stylist.revenue) * 100 : 0;
          const rightLabel =
            kpiKey === 'AVERAGE_TICKET'
              ? formatValue(avgBill, 'currency', currency)
              : kpiKey === 'RETAIL_PERCENTAGE'
                ? formatValue(retailShare, 'percent', currency)
                : formatShortCurrency(stylist.revenue, currency);
          const subLabel =
            kpiKey === 'AVERAGE_TICKET'
              ? `${billCount} bill${billCount === 1 ? '' : 's'} · ${formatShortCurrency(stylist.revenue, currency)} total`
              : kpiKey === 'RETAIL_PERCENTAGE'
                ? `${formatShortCurrency(retailSum, currency)} retail of ${formatShortCurrency(stylist.revenue, currency)}`
                : `${formatWholePercent(stylist.share * 100)} of revenue · ${billCount} bills`;

          return (
            <button
              key={stylist.id}
              type="button"
              className="stylist-row press-row"
              onClick={() => setFilter({ kind: 'stylist', id: stylist.id, label: shortName(stylist.name) })}
            >
              <StylistAvatar id={stylist.id} name={stylist.name} />
              <div className="grow">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="body-strong">{shortName(stylist.name)}</span>
                  <span className="caption">{rightLabel}</span>
                </div>
                <div className="caption faint" style={{ marginTop: 4 }}>
                  {subLabel}
                </div>
              </div>
            </button>
          );
        })}
      </CategoryView>
    );
  }

  if (view !== 'overall' && !filter) {
    const isServices = view === 'services';
    const lines = groupLines(baseTransactions, isServices ? 'SERVICE' : 'RETAIL');
    const total = lines.reduce((sum, line) => sum + line.amount, 0);
    const count = lines.reduce((sum, line) => sum + line.count, 0);
    const isAverage = kpiKey === 'AVERAGE_TICKET';
    return (
      <CategoryView
        view={view}
        items={lines.map((line) => ({
          id: line.name,
          label: line.name,
          weight: line.amount,
          displayValue: isAverage
            ? formatValue(line.amount / line.count, 'currency', currency)
            : formatShortCurrency(line.amount, currency),
          sub: `${line.count} sale${line.count === 1 ? '' : 's'}${isAverage ? ` · ${formatShortCurrency(line.amount, currency)} total` : ''}`,
        }))}
        centerValue={isAverage ? formatValue(count ? total / count : 0, 'currency', currency) : formatShortCurrency(total, currency)}
        centerLabel={isAverage ? 'Avg per sale' : isServices ? 'Service sales' : 'Retail sales'}
        hasRecords={lines.length > 0}
        empty="Nothing sold in this range."
        onSelect={(id, label) => setFilter({ kind: isServices ? 'service' : 'retail', id, label })}
      />
    );
  }

  return (
    <TransactionList
      kpiKey={kpiKey}
      title={filter ? filter.label : `${visible.length} ${kpiKey === 'AVERAGE_TICKET' ? 'bills' : 'transactions'}`}
      transactions={visible}
      currency={currency}
      openId={openId}
      onOpen={setOpenId}
      onBack={
        filter
          ? () => {
              setFilter(null);
              setOpenId(null);
            }
          : undefined
      }
    />
  );
}

function VisitKpiBreakdownBody({
  kpiKey,
  breakdown,
  currency,
  view,
  filter,
  setFilter,
  openId,
  setOpenId,
}: {
  kpiKey: 'REBOOKING_RATE' | 'NEW_CLIENT_RETENTION' | 'NEW_CLIENTS';
  breakdown: KpiBreakdownData;
  currency: string;
  view: TabKey;
  filter: { kind: string; id: string; label: string } | null;
  setFilter: (next: { kind: string; id: string; label: string } | null) => void;
  openId: string | null;
  setOpenId: (id: string | null) => void;
}) {
  const baseVisits =
    kpiKey === 'REBOOKING_RATE'
      ? breakdown.visits
      : breakdown.visits.filter((v) => v.firstVisit);

  const visible = baseVisits.filter((visit) => {
    if (!filter) return true;
    if (filter.kind === 'stylist') return visit.stylistId === filter.id;
    if (filter.kind === 'service') return visit.serviceName === filter.id;
    if (filter.kind === 'outcome') {
      if (filter.id === 'rebooked') return visit.rebooked;
      if (filter.id === 'not_rebooked') return !visit.rebooked;
      if (filter.id === 'retained') return visit.retained;
      if (filter.id === 'awaiting') return !visit.retained;
    }
    return true;
  });

  const visitsLabel = kpiKey === 'REBOOKING_RATE' ? 'Visits' : kpiKey === 'NEW_CLIENTS' ? 'New clients' : 'First visits';

  if (view === 'stylist' && !filter) {
    const totalPositive =
      kpiKey === 'REBOOKING_RATE'
        ? baseVisits.filter((v) => v.rebooked).length
        : baseVisits.filter((v) => v.retained).length;
    const pieSlices: Category[] = breakdown.stylists.map((stylist) => {
      const rows = baseVisits.filter((v) => v.stylistId === stylist.id);
      const total = rows.length;
      const positive =
        kpiKey === 'REBOOKING_RATE'
          ? rows.filter((v) => v.rebooked).length
          : rows.filter((v) => v.retained).length;
      const rate = total ? (positive / total) * 100 : 0;
      return {
        id: stylist.id,
        label: shortName(stylist.name),
        weight: kpiKey === 'NEW_CLIENTS' ? total : positive,
        displayValue:
          kpiKey === 'NEW_CLIENTS'
            ? `${total} new`
            : formatValue(rate, 'percent', currency),
      };
    });
    const centerValue =
      kpiKey === 'NEW_CLIENTS'
        ? `${baseVisits.length}`
        : `${totalPositive}/${baseVisits.length}`;
    const centerLabel =
      kpiKey === 'REBOOKING_RATE'
        ? 'Rebooked'
        : kpiKey === 'NEW_CLIENT_RETENTION'
          ? 'Retained'
          : 'New clients';

    return (
      <CategoryView
        view={view}
        items={pieSlices}
        hasRecords={baseVisits.length > 0}
        empty="No client visits in this range."
        centerValue={centerValue}
        centerLabel={centerLabel}
        onSelect={(id, label) => setFilter({ kind: 'stylist', id, label })}
      >
        {breakdown.stylists.map((stylist) => {
          const rows = baseVisits.filter((v) => v.stylistId === stylist.id);
          const total = rows.length;
          const positive =
            kpiKey === 'REBOOKING_RATE'
              ? rows.filter((v) => v.rebooked).length
              : rows.filter((v) => v.retained).length;
          const rate = total ? (positive / total) * 100 : 0;
          const rightLabel =
            kpiKey === 'NEW_CLIENTS'
              ? `${total} new`
              : formatValue(rate, 'percent', currency);
          const subLabel =
            kpiKey === 'REBOOKING_RATE'
              ? `${positive} of ${total} visits rebooked on the day`
              : kpiKey === 'NEW_CLIENT_RETENTION'
                ? `${positive} of ${total} first visits returned or booked`
                : `${positive} retained · ${formatShortCurrency(rows.reduce((s, r) => s + r.totalRevenue, 0), currency)} spend`;

          return (
            <button
              key={stylist.id}
              type="button"
              className="stylist-row press-row"
              onClick={() => setFilter({ kind: 'stylist', id: stylist.id, label: shortName(stylist.name) })}
            >
              <StylistAvatar id={stylist.id} name={stylist.name} />
              <div className="grow">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="body-strong">{shortName(stylist.name)}</span>
                  <span className="caption">{rightLabel}</span>
                </div>
                <div className="caption faint" style={{ marginTop: 4 }}>
                  {subLabel}
                </div>
              </div>
            </button>
          );
        })}
      </CategoryView>
    );
  }

  if (view === 'services' && !filter) {
    const byService = new Map<string, { name: string; total: number; positive: number; revenue: number }>();
    for (const v of baseVisits) {
      const current = byService.get(v.serviceName) ?? { name: v.serviceName, total: 0, positive: 0, revenue: 0 };
      current.total += 1;
      current.positive += (kpiKey === 'REBOOKING_RATE' ? v.rebooked : v.retained) ? 1 : 0;
      current.revenue += v.totalRevenue;
      byService.set(v.serviceName, current);
    }
    const items = [...byService.values()].sort((a, b) => b.total - a.total);
    return (
      <CategoryView
        view={view}
        items={items.map((item) => ({
          id: item.name,
          label: item.name,
          weight: item.total,
          displayValue: kpiKey === 'NEW_CLIENTS' ? `${item.total}` : formatValue((item.positive / item.total) * 100, 'percent', currency),
          sub:
            kpiKey === 'REBOOKING_RATE'
              ? `${item.positive} of ${item.total} rebooked`
              : `${item.total} first visit${item.total === 1 ? '' : 's'} · ${item.positive} retained`,
        }))}
        centerValue={`${baseVisits.length}`}
        centerLabel={visitsLabel}
        hasRecords={baseVisits.length > 0}
        empty="No client visits in this range."
        onSelect={(id, label) => setFilter({ kind: 'service', id, label })}
      />
    );
  }

  if (view === 'fourth' && !filter) {
    const outcomes =
      kpiKey === 'REBOOKING_RATE'
        ? [
            {
              id: 'rebooked',
              label: 'Rebooked on the day',
              legend: 'Rebooked',
              count: baseVisits.filter((v) => v.rebooked).length,
              sub: 'Next Phorest appointment created by end of visit day',
            },
            {
              id: 'not_rebooked',
              label: 'Left without rebooking',
              legend: 'Not rebooked',
              count: baseVisits.filter((v) => !v.rebooked).length,
              sub: 'Completed visit with no future booking that day',
            },
          ]
        : [
            {
              id: 'retained',
              label: 'Returned or booked',
              legend: 'Retained',
              count: baseVisits.filter((v) => v.retained).length,
              sub: 'Second visit completed or booked within 90 days',
            },
            {
              id: 'awaiting',
              label: 'Awaiting return',
              legend: 'Awaiting',
              count: baseVisits.filter((v) => !v.retained).length,
              sub: 'First visit completed; no follow-up visit yet',
            },
          ];

    return (
      <CategoryView
        view={view}
        items={outcomes.map(({ count, ...outcome }) => ({ ...outcome, weight: count, displayValue: `${count}` }))}
        centerValue={`${baseVisits.length}`}
        centerLabel={visitsLabel}
        hasRecords={baseVisits.length > 0}
        empty="No client visits in this range."
        onSelect={(id, label) => setFilter({ kind: 'outcome', id, label })}
      />
    );
  }

  return (
    <VisitList
      kpiKey={kpiKey}
      title={filter ? filter.label : `${visible.length} ${kpiKey === 'REBOOKING_RATE' ? 'completed visits' : 'first-time visits'}`}
      visits={visible}
      currency={currency}
      openId={openId}
      onOpen={setOpenId}
      onBack={
        filter
          ? () => {
              setFilter(null);
              setOpenId(null);
            }
          : undefined
      }
    />
  );
}

function shortHours(minutes: number): string {
  return formatChairHours(minutes).replace(/ chair-hours?$/, 'h');
}

function UtilisationBreakdownBody({
  breakdown,
  currency,
  view,
  filter,
  setFilter,
  openId,
  setOpenId,
}: {
  breakdown: KpiBreakdownData;
  currency: string;
  view: TabKey;
  filter: { kind: string; id: string; label: string } | null;
  setFilter: (next: { kind: string; id: string; label: string } | null) => void;
  openId: string | null;
  setOpenId: (id: string | null) => void;
}) {
  const { activeSalon } = useStore();
  const baseShifts = breakdown.shifts;
  /** Recorded time away that still counts as open. Phorest's own is already out of the shift. */
  const awayOn = (shift: (typeof baseShifts)[number]) => Math.max(0, shift.availableMinutes - shift.bookedMinutes) - openMinutes(shift, activeSalon?.absences);
  const visible = baseShifts.filter((shift) => {
    if (!filter) return true;
    if (filter.kind === 'stylist') return shift.stylistId === filter.id;
    if (filter.kind === 'service') return shift.appointments.some((a) => a.serviceName === filter.id);
    if (filter.kind === 'timeoff') {
      if (filter.id === 'TIME_OFF') return shift.timeOffMinutes > 0;
      if (filter.id === 'AWAY') return awayOn(shift) > 0;
      if (filter.id === 'BREAKS') return shift.breakMinutes > 0;
    }
    return true;
  });

  if (view === 'stylist' && !filter) {
    const totalBooked = baseShifts.reduce((sum, s) => sum + s.bookedMinutes, 0);
    const pieSlices: Category[] = breakdown.stylists.map((stylist) => {
      const rows = baseShifts.filter((s) => s.stylistId === stylist.id);
      const booked = rows.reduce((sum, s) => sum + s.bookedMinutes, 0);
      const available = rows.reduce((sum, s) => sum + s.availableMinutes, 0);
      const util = available ? (booked / available) * 100 : 0;
      return {
        id: stylist.id,
        label: shortName(stylist.name),
        weight: booked,
        displayValue: formatValue(util, 'percent', currency),
      };
    });

    return (
      <CategoryView
        view={view}
        items={pieSlices}
        hasRecords={baseShifts.length > 0}
        empty="No rostered shifts in this range."
        centerValue={shortHours(totalBooked)}
        centerLabel="Booked hours"
        onSelect={(id, label) => setFilter({ kind: 'stylist', id, label })}
      >
        {breakdown.stylists.map((stylist) => {
          const rows = baseShifts.filter((s) => s.stylistId === stylist.id);
          const booked = rows.reduce((sum, s) => sum + s.bookedMinutes, 0);
          const available = rows.reduce((sum, s) => sum + s.availableMinutes, 0);
          const util = available ? (booked / available) * 100 : 0;
          return (
            <button
              key={stylist.id}
              type="button"
              className="stylist-row press-row"
              onClick={() => setFilter({ kind: 'stylist', id: stylist.id, label: shortName(stylist.name) })}
            >
              <StylistAvatar id={stylist.id} name={stylist.name} />
              <div className="grow">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="body-strong">{shortName(stylist.name)}</span>
                  <span className="caption">{formatValue(util, 'percent', currency)}</span>
                </div>
                <div className="caption faint" style={{ marginTop: 4 }}>
                  {formatChairHours(booked)} booked of {formatChairHours(available)} available
                </div>
              </div>
            </button>
          );
        })}
      </CategoryView>
    );
  }

  if (view === 'services' && !filter) {
    const byService = new Map<string, { name: string; minutes: number; count: number }>();
    for (const shift of baseShifts) {
      for (const appt of shift.appointments) {
        const current = byService.get(appt.serviceName) ?? { name: appt.serviceName, minutes: 0, count: 0 };
        current.minutes += appt.durationMinutes;
        current.count += 1;
        byService.set(appt.serviceName, current);
      }
    }
    // Shares the rostered booked time between services, so this tab adds up to the same hours as the Stylist tab.
    const totalBooked = baseShifts.reduce((sum, s) => sum + s.bookedMinutes, 0);
    const listed = [...byService.values()].reduce((sum, item) => sum + item.minutes, 0);
    const items = [...byService.values()]
      .map((item) => ({ ...item, minutes: listed ? (item.minutes / listed) * totalBooked : 0 }))
      .sort((a, b) => b.minutes - a.minutes);
    return (
      <CategoryView
        view={view}
        items={items.map((item) => ({
          id: item.name,
          label: item.name,
          weight: item.minutes,
          displayValue: shortHours(item.minutes),
          sub: `${item.count} booked appointment${item.count === 1 ? '' : 's'}`,
        }))}
        centerValue={shortHours(totalBooked)}
        centerLabel="Booked hours"
        hasRecords={items.length > 0}
        empty="No booked appointments in this range."
        onSelect={(id, label) => setFilter({ kind: 'service', id, label })}
      />
    );
  }

  if (view === 'fourth' && !filter) {
    const totalBreaks = baseShifts.reduce((sum, s) => sum + s.breakMinutes, 0);
    const totalTimeOff = baseShifts.reduce((sum, s) => sum + s.timeOffMinutes, 0);
    const totalAway = baseShifts.reduce((sum, s) => sum + awayOn(s), 0);
    const awayShifts = baseShifts.filter((s) => awayOn(s) > 0).length;
    const timeOffShifts = baseShifts.filter((s) => s.timeOffMinutes > 0).length;
    const rows = [
      ...(totalAway
        ? [{ id: 'AWAY', label: 'Recorded time away', legend: 'Away', minutes: totalAway, sub: `${awayShifts} shift${awayShifts === 1 ? '' : 's'}, still counted as open` }]
        : []),
      {
        id: 'TIME_OFF',
        label: 'Phorest time off',
        legend: 'Time off',
        minutes: totalTimeOff,
        sub: `${timeOffShifts} shift${timeOffShifts === 1 ? '' : 's'} with sick or paid leave`,
      },
      {
        id: 'BREAKS',
        label: 'Rostered breaks',
        legend: 'Breaks',
        minutes: totalBreaks,
        sub: `${baseShifts.length} rostered shift${baseShifts.length === 1 ? '' : 's'}`,
      },
    ];
    return (
      <CategoryView
        view={view}
        items={rows.map(({ minutes, ...row }) => ({ ...row, weight: minutes, displayValue: shortHours(minutes) }))}
        centerValue={shortHours(totalAway + totalTimeOff + totalBreaks)}
        centerLabel="Off the chair"
        hasRecords={totalAway + totalTimeOff + totalBreaks > 0}
        empty="No time off or breaks in this range."
        onSelect={(id, label) => setFilter({ kind: 'timeoff', id, label })}
      />
    );
  }

  return (
    <ShiftList
      title={filter ? filter.label : `${visible.length} rostered shifts`}
      shifts={visible}
      currency={currency}
      openId={openId}
      onOpen={setOpenId}
      onBack={
        filter
          ? () => {
              setFilter(null);
              setOpenId(null);
            }
          : undefined
      }
    />
  );
}

function CancellationsBreakdownBody({
  breakdown,
  currency,
  view,
  filter,
  setFilter,
  openId,
  setOpenId,
}: {
  breakdown: KpiBreakdownData;
  currency: string;
  view: TabKey;
  filter: { kind: string; id: string; label: string } | null;
  setFilter: (next: { kind: string; id: string; label: string } | null) => void;
  openId: string | null;
  setOpenId: (id: string | null) => void;
}) {
  const base = breakdown.cancellations;
  const visible = base.filter((item) => {
    if (!filter) return true;
    if (filter.kind === 'stylist') return item.stylistId === filter.id;
    if (filter.kind === 'service') return item.serviceName === filter.id;
    if (filter.kind === 'source') return item.source === filter.id;
    return true;
  });

  if (view === 'stylist' && !filter) {
    const pieSlices: Category[] = breakdown.stylists.map((stylist) => {
      const rows = base.filter((c) => c.stylistId === stylist.id);
      return {
        id: stylist.id,
        label: shortName(stylist.name),
        weight: rows.length,
        displayValue: `${rows.length}`,
      };
    });

    return (
      <CategoryView
        view={view}
        items={pieSlices}
        hasRecords={base.length > 0}
        empty="No cancellations in this range."
        centerValue={`${base.length}`}
        centerLabel="Cancelled"
        onSelect={(id, label) => setFilter({ kind: 'stylist', id, label })}
      >
        {breakdown.stylists.map((stylist) => {
          const rows = base.filter((c) => c.stylistId === stylist.id);
          const valueLost = rows.reduce((sum, c) => sum + c.price, 0);
          const minutesLost = rows.reduce((sum, c) => sum + c.durationMinutes, 0);
          return (
            <button
              key={stylist.id}
              type="button"
              className="stylist-row press-row"
              onClick={() => setFilter({ kind: 'stylist', id: stylist.id, label: shortName(stylist.name) })}
            >
              <StylistAvatar id={stylist.id} name={stylist.name} />
              <div className="grow">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="body-strong">{shortName(stylist.name)}</span>
                  <span className="caption">{rows.length} cancelled</span>
                </div>
                <div className="caption faint" style={{ marginTop: 4 }}>
                  {formatChairHours(minutesLost)} · {formatShortCurrency(valueLost, currency)} scheduled
                </div>
              </div>
            </button>
          );
        })}
      </CategoryView>
    );
  }

  if (view === 'services' && !filter) {
    const byService = new Map<string, { name: string; count: number; price: number }>();
    for (const item of base) {
      const current = byService.get(item.serviceName) ?? { name: item.serviceName, count: 0, price: 0 };
      current.count += 1;
      current.price += item.price;
      byService.set(item.serviceName, current);
    }
    const items = [...byService.values()].sort((a, b) => b.count - a.count);
    return (
      <CategoryView
        view={view}
        items={items.map((item) => ({
          id: item.name,
          label: item.name,
          weight: item.count,
          displayValue: `${item.count}`,
          sub: `${formatShortCurrency(item.price, currency)} scheduled value`,
        }))}
        centerValue={`${base.length}`}
        centerLabel="Cancelled"
        hasRecords={base.length > 0}
        empty="No cancellations in this range."
        onSelect={(id, label) => setFilter({ kind: 'service', id, label })}
      />
    );
  }

  if (view === 'fourth' && !filter) {
    const bySource = new Map<string, { source: string; count: number; requested: number }>();
    for (const item of base) {
      const current = bySource.get(item.source) ?? { source: item.source, count: 0, requested: 0 };
      current.count += 1;
      current.requested += item.staffRequested ? 1 : 0;
      bySource.set(item.source, current);
    }
    const items = [...bySource.values()].sort((a, b) => b.count - a.count);
    return (
      <CategoryView
        view={view}
        items={items.map((item) => ({
          id: item.source,
          label: item.source,
          weight: item.count,
          displayValue: `${item.count}`,
          sub: `${item.requested} staff requested`,
        }))}
        centerValue={`${base.length}`}
        centerLabel="Cancelled"
        hasRecords={base.length > 0}
        empty="No cancellations in this range."
        onSelect={(id, label) => setFilter({ kind: 'source', id, label })}
      />
    );
  }

  return (
    <CancellationList
      title={filter ? filter.label : `${visible.length} cancelled appointments`}
      cancellations={visible}
      currency={currency}
      openId={openId}
      onOpen={setOpenId}
      onBack={
        filter
          ? () => {
              setFilter(null);
              setOpenId(null);
            }
          : undefined
      }
    />
  );
}

function groupLines(transactions: RevenueTransaction[], kind: 'SERVICE' | 'RETAIL') {
  const map = new Map<string, { name: string; amount: number; count: number }>();
  for (const tx of transactions) {
    for (const line of tx.lines) {
      if (line.kind !== kind) continue;
      const current = map.get(line.name) ?? { name: line.name, amount: 0, count: 0 };
      current.amount += line.amount;
      current.count += 1;
      map.set(line.name, current);
    }
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount);
}
