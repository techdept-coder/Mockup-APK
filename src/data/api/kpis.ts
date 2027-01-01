import { api, dataOf } from '../../api/backend';
import type { Schemas } from '../../api/client';
import { formatDayLabel, formatDayNumber, formatMonthLabel, formatWeekLabel } from '../../lib/dates';
import type { ChartGrain, CompareTo, Dashboard, DateRangeKey, DateRangeSelection, Granularity, KpiBreakdownData, KpiUnit, PulseKpi, RevenueBar } from '../../lib/types';

const UNITS: Record<Schemas['KpiEntryDto']['unit'], KpiUnit> = { CURRENCY: 'currency', PERCENT: 'percent', COUNT: 'count' };

/**
 * The API measures whole weeks, four weeks or twelve weeks. Each date chip reads the span closest to it, and the
 * screen shows the API's own dates for it, so no number is stretched over days it doesn't cover.
 */
export function granularityFor(range: DateRangeSelection): Granularity {
  switch (range.key) {
    case 'LAST_MONTH':
      return 'FOUR_WEEKS';
    case 'LAST_QUARTER':
    case 'LAST_YEAR':
      return 'TWELVE_WEEKS';
    case 'CUSTOM': {
      const days = range.customStart && range.customEnd ? (Date.parse(range.customEnd) - Date.parse(range.customStart)) / 86_400_000 + 1 : 7;
      return days > 42 ? 'TWELVE_WEEKS' : days > 10 ? 'FOUR_WEEKS' : 'WEEK';
    }
    default:
      return 'WEEK';
  }
}

/**
 * Which endpoints take `from`, `to` and `compareTo` (docs/api-request-compare.md). Where one doesn't, only whole weeks
 * against the period before come from the API, and the rest is worked out on the phone from visits and tickets.
 */
export const API_COMPARE = { kpis: true, rankings: false };

type Endpoints = keyof typeof API_COMPARE;

/** The dates and comparison to send the API. `to` can be in the future: the API counts only the days so far. */
export interface CompareQuery {
  from: string;
  to: string;
  compareTo: CompareTo;
}

const API_RANGES = new Set<DateRangeKey>(['LAST_WEEK', 'LAST_MONTH', 'LAST_QUARTER']);

export function apiCanAnswer(range: DateRangeSelection, compareTo: CompareTo, endpoints: Endpoints = 'kpis'): boolean {
  return API_COMPARE[endpoints] || (API_RANGES.has(range.key) && compareTo === 'PREVIOUS');
}

/** The query that picks the dates: `from`, `to` and `compareTo` where the endpoint takes them, or else `granularity`. */
export function datesQuery(granularity: Granularity, dates: CompareQuery | undefined, endpoints: Endpoints = 'kpis'): { granularity?: Granularity } & Partial<CompareQuery> {
  return API_COMPARE[endpoints] && dates ? dates : { granularity };
}

/** What the dated endpoints add to a period, a trend point and a KPI. Not yet in `openapi.json`, whose docs need a login. */
interface DatedPeriod {
  countedEnd?: string;
  days?: number;
  grain?: 'DAY' | 'WEEK' | 'MONTH';
}

interface DatedComparison {
  start: string;
  end: string;
  compareTo: CompareTo;
  label: string;
}

interface DatedPoint {
  start: string;
  end: string;
  value: number | null;
  expected?: boolean;
  comparison?: { start: string; end: string; value: number | null };
}

/** How the screen names the dates and what they're measured against: "This week", "Last week". */
export interface DatesLabels {
  label: string;
  comparisonLabel: string;
}

export const PERIOD_LABELS: Record<Granularity, string> = { WEEK: 'Last week', FOUR_WEEKS: 'Last 4 weeks', TWELVE_WEEKS: 'Last 12 weeks' };

export const COMPARISON_LABELS: Record<Granularity, string> = { WEEK: 'Week before', FOUR_WEEKS: 'Four weeks before', TWELVE_WEEKS: 'Twelve weeks before' };

export function kpiOf(entry: Schemas['KpiEntryDto']): PulseKpi {
  return {
    key: entry.key,
    label: entry.label,
    unit: UNITS[entry.unit],
    value: entry.value,
    previousValue: entry.previousValue,
    target: entry.target,
    benchmark: entry.benchmark,
    higherIsBetter: entry.higherIsBetter,
    status: entry.status,
    trend: entry.trend,
  };
}

export async function loadDashboard(salonId: string, branchId: string | undefined, granularity: Granularity, dates?: CompareQuery, labels?: DatesLabels): Promise<Dashboard> {
  const data = await dataOf(api.GET('/api/v1/kpis/dashboard', { params: { query: { branchId, ...datesQuery(granularity, dates) } } }));
  const period = data.period as typeof data.period & DatedPeriod;
  const comparison = (data as { comparison?: DatedComparison }).comparison;
  if (comparison && labels) {
    return {
      salonId,
      currency: data.currency,
      // Stella's headline reads the label into a sentence ("Revenue rose 4% this week"), so it is the chip's name.
      period: { start: period.start, end: period.countedEnd ?? period.end, granularity: period.granularity, label: labels.label },
      comparisonLabel: labels.comparisonLabel,
      comparison: { start: comparison.start, end: comparison.end, label: labels.comparisonLabel, compareTo: comparison.compareTo },
      kpis: data.kpis.map(kpiOf),
      attention: data.attention,
    };
  }
  return {
    salonId,
    currency: data.currency,
    period: { ...data.period, label: PERIOD_LABELS[data.period.granularity] },
    comparisonLabel: COMPARISON_LABELS[data.period.granularity],
    kpis: data.kpis.map(kpiOf),
    attention: data.attention,
  };
}

/**
 * One KPI's weeks and who is behind it, from `/kpis/{key}`. The API has no bill, visit or shift records, so those
 * lists stay empty and their cards don't show.
 */
export async function loadKpi(key: PulseKpi['key'], branchId: string | undefined, granularity: Granularity): Promise<KpiBreakdownData> {
  return breakdownOf(await loadKpiDetail(key, branchId, granularity), granularity);
}

export type KpiDetail = Schemas['KpiDetailDto'];

/** `/kpis/{key}` as the API sends it, with each stylist's goal and the weekly report's "What this means". */
export function loadKpiDetail(key: PulseKpi['key'], branchId: string | undefined, granularity: Granularity, dates?: CompareQuery): Promise<KpiDetail> {
  const query = API_COMPARE.kpis && dates ? { branchId, ...dates } : { granularity, branchId, periods: 8 };
  return dataOf(api.GET('/api/v1/kpis/{key}', { params: { path: { key }, query } }));
}

const GRAINS: Record<NonNullable<DatedPeriod['grain']>, Exclude<ChartGrain, 'none'>> = { DAY: 'day', WEEK: 'week', MONTH: 'month' };

function barLabel(start: string, grain: Exclude<ChartGrain, 'none'>, days: number): string {
  if (grain === 'month') return formatMonthLabel(start);
  if (grain === 'week') return formatWeekLabel(start);
  return days <= 7 ? formatDayLabel(start) : formatDayNumber(start);
}

/** `/kpis/{key}` for chosen dates: a bar for each day, week or month, each beside the matching part of the comparison. */
function datedBreakdownOf(data: KpiDetail, comparison: DatedComparison, labels: DatesLabels): KpiBreakdownData {
  const period = data.period as KpiDetail['period'] & DatedPeriod;
  const days = period.days ?? 7;
  const grain: ChartGrain = days <= 1 ? 'none' : GRAINS[period.grain ?? 'DAY'];
  const bars: RevenueBar[] =
    grain === 'none'
      ? []
      : (data.trend as DatedPoint[])
          .filter((point) => point.value !== null)
          .map((point) => ({
            key: point.start,
            start: point.start,
            end: point.end,
            label: barLabel(point.start, grain, days),
            value: point.value!,
            grain,
            ...(point.expected ? { expected: true } : {}),
            ...(point.comparison && point.comparison.value !== null ? { compare: { start: point.comparison.start, end: point.comparison.end, value: point.comparison.value } } : {}),
          }));
  return {
    ...breakdownOf(data, period.granularity),
    start: period.start,
    end: period.countedEnd ?? period.end,
    comparison: { start: comparison.start, end: comparison.end, label: labels.comparisonLabel, compareTo: comparison.compareTo },
    bars,
    grain,
  };
}

export function breakdownOf(data: KpiDetail, granularity: Granularity, labels?: DatesLabels): KpiBreakdownData {
  const comparison = (data as { comparison?: DatedComparison }).comparison;
  if (comparison && labels) return datedBreakdownOf(data, comparison, labels);
  const key = data.key;
  const bars: RevenueBar[] = data.trend
    .filter((point) => point.value !== null)
    .map((point) => ({ key: point.start, start: point.start, end: point.end, label: point.start, value: point.value!, grain: 'week' }));
  const previous = data.trend.at(-2);
  const total = data.byStylist.reduce((sum, row) => sum + (row.value ?? 0), 0);
  return {
    key,
    start: data.period.start,
    end: data.period.end,
    value: data.value,
    previousValue: data.previousValue,
    comparison: { start: previous?.start ?? data.period.start, end: previous?.end ?? data.period.end, label: COMPARISON_LABELS[data.period.granularity], compareTo: 'PREVIOUS' },
    bars,
    grain: granularity === 'WEEK' ? 'none' : 'week',
    // Only revenue adds up across stylists, so only revenue gets shares.
    stylists:
      data.unit === 'CURRENCY' && key === 'REVENUE' && total > 0
        ? data.byStylist
            .filter((row) => row.value !== null)
            .map((row) => ({ id: row.id, name: row.name, revenue: row.value!, share: row.value! / total }))
            .sort((a, b) => b.revenue - a.revenue)
        : [],
    transactions: [],
    visits: [],
    shifts: [],
    cancellations: [],
  };
}

/** The week, four weeks or twelve weeks around one bar of the chart. */
export function focusOf(breakdown: KpiBreakdownData, focus: { start: string; end: string }): KpiBreakdownData {
  const at = breakdown.bars.findIndex((bar) => bar.start === focus.start);
  const bar = breakdown.bars[at];
  if (!bar) return breakdown;
  const before = breakdown.bars[at - 1];
  return {
    ...breakdown,
    start: bar.start,
    end: bar.end,
    value: bar.value,
    previousValue: before?.value ?? null,
    comparison: { ...breakdown.comparison, start: before?.start ?? bar.start, end: before?.end ?? bar.end },
    bars: [bar],
    grain: 'none',
    stylists: [],
  };
}
