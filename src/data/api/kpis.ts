import { api, dataOf } from '../../api/backend';
import type { Schemas } from '../../api/client';
import type { CompareTo, Dashboard, DateRangeKey, DateRangeSelection, Granularity, KpiBreakdownData, KpiUnit, PulseKpi, RevenueBar } from '../../lib/types';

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
 * Set once `/kpis/dashboard`, `/kpis/{key}` and `/stylists/rankings` take `from`, `to` and `compareTo`
 * (docs/api-request-compare.md). Until then only whole weeks against the period before come from the API, and the
 * rest is worked out on the phone from visits and tickets.
 */
export const API_SUPPORTS_COMPARE = false;

/** The dates and comparison to send the API once it takes them. */
export interface CompareQuery {
  from: string;
  to: string;
  compareTo: CompareTo;
}

const API_RANGES = new Set<DateRangeKey>(['LAST_WEEK', 'LAST_MONTH', 'LAST_QUARTER']);

export function apiCanAnswer(range: DateRangeSelection, compareTo: CompareTo): boolean {
  return API_SUPPORTS_COMPARE || (API_RANGES.has(range.key) && compareTo === 'PREVIOUS');
}

/** Extra query parameters for the API, sent only once it takes them. */
export function compareQuery(dates?: CompareQuery): Partial<CompareQuery> {
  return API_SUPPORTS_COMPARE && dates ? dates : {};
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

export async function loadDashboard(salonId: string, branchId: string | undefined, granularity: Granularity, dates?: CompareQuery): Promise<Dashboard> {
  const data = await dataOf(api.GET('/api/v1/kpis/dashboard', { params: { query: { granularity, branchId, ...compareQuery(dates) } } }));
  return {
    salonId,
    currency: data.currency,
    // Stella's headline reads the label into a sentence ("Revenue fell 12% last week"); the dates show beside it.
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
  return dataOf(api.GET('/api/v1/kpis/{key}', { params: { path: { key }, query: { granularity, branchId, periods: 8, ...compareQuery(dates) } } }));
}

export function breakdownOf(data: KpiDetail, granularity: Granularity): KpiBreakdownData {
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
