import { DATA_MODE } from '../api/config';
import type { AbsenceRange, AnalyticsView, ChartGrain, CompareTo, DateRangeKey, DateRangeSelection, DateWindow } from './types';

const SAMPLE_RANGE_OPTIONS: ReadonlyArray<{ value: DateRangeKey; label: string }> = [
  { value: 'TODAY', label: 'Today' },
  { value: 'YESTERDAY', label: 'Yesterday' },
  { value: 'THIS_WEEK', label: 'This week' },
  { value: 'LAST_WEEK', label: 'Last week' },
  { value: 'LAST_MONTH', label: 'Last month' },
  { value: 'LAST_QUARTER', label: 'Last quarter' },
  { value: 'LAST_YEAR', label: 'Last year' },
  { value: 'CUSTOM', label: 'Custom' },
];

/**
 * The live API measures whole weeks, four weeks and twelve weeks. Today, Yesterday and This week, and any comparison
 * with last year, are worked out on the phone from visits and tickets, which only stays quick over a few months.
 */
const LIVE_RANGE_OPTIONS: ReadonlyArray<{ value: DateRangeKey; label: string }> = [
  { value: 'TODAY', label: 'Today' },
  { value: 'YESTERDAY', label: 'Yesterday' },
  { value: 'THIS_WEEK', label: 'This week' },
  { value: 'LAST_WEEK', label: 'Last week' },
  { value: 'LAST_MONTH', label: 'Last 4 weeks' },
  { value: 'LAST_QUARTER', label: 'Last 12 weeks' },
];

export const DATE_RANGE_OPTIONS = DATA_MODE === 'api' ? LIVE_RANGE_OPTIONS : SAMPLE_RANGE_OPTIONS;

/** Live opens on the last whole week, which Salon Pulse measures itself, rather than one worked out on the phone. */
export const DEFAULT_PULSE_RANGE: DateRangeSelection = { key: DATA_MODE === 'api' ? 'LAST_WEEK' : 'THIS_WEEK' };

/** Team opens on the last finished week, so nobody is judged on a week still under way. */
export const DEFAULT_TEAM_RANGE: DateRangeSelection = { key: 'LAST_WEEK' };

const TOTAL_KPIS = new Set(['REVENUE', 'NEW_CLIENTS', 'CANCELLATIONS']);

export function utcToday(): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString().slice(0, 10);
}

export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function dayCount(start: string, end: string): number {
  const a = Date.parse(`${start}T00:00:00.000Z`);
  const b = Date.parse(`${end}T00:00:00.000Z`);
  return Math.round((b - a) / 86400000) + 1;
}

export function eachDay(start: string, end: string): string[] {
  const days: string[] = [];
  for (let cursor = start; cursor <= end; cursor = addDays(cursor, 1)) days.push(cursor);
  return days;
}

function utcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function isoFromUtc(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function startOfWeek(isoDate: string): string {
  const d = utcDate(isoDate);
  const weekday = d.getUTCDay();
  const diff = weekday === 0 ? 6 : weekday - 1;
  d.setUTCDate(d.getUTCDate() - diff);
  return isoFromUtc(d);
}

function startOfMonth(year: number, monthIndex: number): string {
  return isoFromUtc(new Date(Date.UTC(year, monthIndex, 1)));
}

function endOfMonth(year: number, monthIndex: number): string {
  return isoFromUtc(new Date(Date.UTC(year, monthIndex + 1, 0)));
}

function previousWindow(start: string, end: string): { start: string; end: string } {
  const days = dayCount(start, end);
  const prevEnd = addDays(start, -1);
  return { start: addDays(prevEnd, 1 - days), end: prevEnd };
}

function windowOf(start: string, end: string, label: string, comparisonLabel: string): DateWindow {
  return { start, end, label, comparisonLabel, days: dayCount(start, end) };
}

/** The last whole Monday to Sunday weeks, the spans the live API measures. */
function lastWeeks(today: string, weeks: number): DateWindow {
  const end = addDays(startOfWeek(today), -1);
  return windowOf(addDays(end, 1 - 7 * weeks), end, `Last ${weeks} weeks`, `Previous ${weeks} weeks`);
}

export function resolveRange(selection: DateRangeSelection, today = utcToday()): DateWindow {
  const year = utcDate(today).getUTCFullYear();
  const month = utcDate(today).getUTCMonth();

  switch (selection.key) {
    case 'TODAY':
      return windowOf(today, today, 'Today', 'Yesterday');
    case 'YESTERDAY': {
      const day = addDays(today, -1);
      return windowOf(day, day, 'Yesterday', 'Day before');
    }
    case 'THIS_WEEK': {
      const start = startOfWeek(today);
      const end = addDays(start, 6);
      return windowOf(start, end, 'This week', 'Last week');
    }
    case 'LAST_WEEK': {
      const end = addDays(startOfWeek(today), -1);
      const start = addDays(end, -6);
      return windowOf(start, end, 'Last week', 'Week before');
    }
    case 'LAST_MONTH': {
      if (DATA_MODE === 'api') return lastWeeks(today, 4);
      const lastMonth = month === 0 ? 11 : month - 1;
      const lastYear = month === 0 ? year - 1 : year;
      return windowOf(startOfMonth(lastYear, lastMonth), endOfMonth(lastYear, lastMonth), 'Last month', 'Month before');
    }
    case 'LAST_QUARTER': {
      if (DATA_MODE === 'api') return lastWeeks(today, 12);
      const quarter = Math.floor(month / 3);
      const lastQuarter = quarter === 0 ? 3 : quarter - 1;
      const lastYear = quarter === 0 ? year - 1 : year;
      const startMonth = lastQuarter * 3;
      return windowOf(
        startOfMonth(lastYear, startMonth),
        endOfMonth(lastYear, startMonth + 2),
        'Last quarter',
        'Quarter before',
      );
    }
    case 'LAST_YEAR':
      return windowOf(`${year - 1}-01-01`, `${year - 1}-12-31`, 'Last year', 'Year before');
    case 'CUSTOM': {
      const start = selection.customStart && selection.customEnd && selection.customStart <= selection.customEnd
        ? selection.customStart
        : addDays(today, -6);
      const end = selection.customStart && selection.customEnd && selection.customStart <= selection.customEnd
        ? selection.customEnd
        : today;
      return windowOf(start, end, 'Custom', 'Previous period');
    }
  }
}

/** "21 – 27 Dec", or "28 Nov – 4 Dec" across months. The year shows only when it isn't this one. */
export function formatSpan(start: string, end: string, today = utcToday()): string {
  const format = (date: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-AU', { ...options, timeZone: 'UTC' }).format(utcDate(date));
  const year: Intl.DateTimeFormatOptions = start.slice(0, 4) < today.slice(0, 4) ? { year: 'numeric' } : {};
  const full: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
  if (start === end) return format(end, { ...full, ...year });
  const first = start.slice(0, 7) === end.slice(0, 7) ? { day: 'numeric' as const } : start.slice(0, 4) === end.slice(0, 4) ? full : { ...full, ...year };
  return `${format(start, first)} – ${format(end, { ...full, ...year })}`;
}

/** The dates on screen, to finish a sentence: "last week", or "in these dates" for custom ones. */
export function periodWords(label: string): string {
  return label === 'Custom' ? 'in these dates' : label.toLowerCase();
}

/** What a change is measured against, to finish a sentence: "on the week before". */
export function comparedWords(range: DateWindow, compareTo: CompareTo): string {
  if (compareTo === 'LAST_YEAR_DATE') return `on the same date${range.days > 1 ? 's' : ''} a year earlier`;
  if (compareTo === 'LAST_YEAR_WEEKDAY') return `on the same weekday${range.days > 1 ? 's' : ''} a year earlier`;
  if (range.comparisonLabel === 'Last week') return 'on last week';
  if (range.comparisonLabel === 'Week before') return 'on the week before';
  if (range.days === 1) return range.comparisonLabel === 'Yesterday' ? 'on yesterday' : 'on the day before';
  return `on the ${range.days} days before`;
}

export function absenceWindow(range: AbsenceRange, today = utcToday()): { start: string; end: string } {
  const year = utcDate(today).getUTCFullYear();
  const month = utcDate(today).getUTCMonth();
  if (range === 'THIS_MONTH') return { start: startOfMonth(year, month), end: endOfMonth(year, month) };
  if (range === 'THIS_YEAR') return { start: `${year}-01-01`, end: `${year}-12-31` };
  return resolveRange({ key: range }, today);
}

export const COMPARE_OPTIONS: ReadonlyArray<{ value: CompareTo; label: string }> = [
  { value: 'PREVIOUS', label: 'Previous period' },
  { value: 'LAST_YEAR_DATE', label: 'Same dates last year' },
  { value: 'LAST_YEAR_WEEKDAY', label: 'Same weekdays last year' },
];

/** The comparison in a few words, for the pill beside a number. The list behind it shows the exact dates. */
export function compareText(range: DateWindow, compareTo: CompareTo): string {
  const isRecent = range.label !== 'Last year' && range.label !== 'Custom';
  if (compareTo === 'LAST_YEAR_DATE') return isRecent ? 'vs. last year' : 'vs. year before';
  if (compareTo === 'LAST_YEAR_WEEKDAY') {
    if (range.days > 1) return 'vs. same weekdays';
    return isRecent ? `vs. ${formatDayLabel(range.start)} last year` : 'vs. same weekday';
  }
  if (range.days === 1) return range.comparisonLabel === 'Yesterday' ? 'vs. yesterday' : 'vs. day before';
  if (range.comparisonLabel === 'Last week' || range.comparisonLabel === 'Week before' || /^Previous \d+ weeks$/.test(range.comparisonLabel)) {
    return `vs. ${range.comparisonLabel.toLowerCase()}`;
  }
  return `vs. previous ${range.days} days`;
}

/** The same date a year earlier. 29 February becomes 28 February. */
function yearBefore(isoDate: string): string {
  const monthDay = isoDate.slice(4) === '-02-29' ? '-02-28' : isoDate.slice(4);
  return `${Number(isoDate.slice(0, 4)) - 1}${monthDay}`;
}

/** Whole weeks back, so weekdays line up. At least 52, and more for a longer range so the two never overlap. */
function weekdayShift(range: DateWindow): number {
  return Math.max(52, Math.ceil(range.days / 7)) * 7;
}

export function comparisonWindow(range: DateWindow, compareTo: CompareTo = 'PREVIOUS'): DateWindow {
  if (compareTo === 'LAST_YEAR_DATE') {
    return windowOf(yearBefore(range.start), yearBefore(range.end), 'Year earlier', 'Year earlier');
  }
  if (compareTo === 'LAST_YEAR_WEEKDAY') {
    const shift = weekdayShift(range);
    return windowOf(addDays(range.start, -shift), addDays(range.end, -shift), 'Year earlier', 'Year earlier');
  }
  const prev = previousWindow(range.start, range.end);
  return windowOf(prev.start, prev.end, range.comparisonLabel, range.comparisonLabel);
}

/** What to call a single day and the day it is compared with, side by side: "Yesterday" and "Day before". */
export function dayPairLabels(day: DateWindow, before: DateWindow, compareTo: CompareTo): { before: string; day: string } {
  const custom = day.label === 'Custom';
  const dated = (date: string) => new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(utcDate(date));
  return { before: compareTo === 'PREVIOUS' && !custom ? before.label : dated(before.start), day: custom ? dated(day.start) : day.label };
}

/** Where one bar of a range lands in the comparison period. */
export function matchingSlice(
  slice: { start: string; end: string },
  range: DateWindow,
  compareTo: CompareTo,
): { start: string; end: string } {
  if (compareTo === 'LAST_YEAR_DATE') return { start: yearBefore(slice.start), end: yearBefore(slice.end) };
  const shift = compareTo === 'LAST_YEAR_WEEKDAY' ? weekdayShift(range) : range.days;
  return { start: addDays(slice.start, -shift), end: addDays(slice.end, -shift) };
}

/**
 * The part of a range that has happened, today included, and the matching part of its comparison. A week still under way
 * is measured against the same days of the other week, so it never looks behind just because it isn't over. Finished
 * dates come back whole.
 */
export function soFar(range: DateWindow, compareTo: CompareTo = 'PREVIOUS', today = utcToday()): { now: DateWindow; before: DateWindow } {
  const before = comparisonWindow(range, compareTo);
  if (range.end <= today || range.start > today) return { now: range, before };
  const now = { ...range, end: today, days: dayCount(range.start, today) };
  // Taken from the whole range. The three days before a Monday to Wednesday would be a Friday to Sunday.
  return { now, before: { ...before, ...matchingSlice(now, range, compareTo), days: now.days } };
}

export function scaleWeeklyTarget(key: string, weekly: number, days: number): number {
  if (!TOTAL_KPIS.has(key)) return weekly;
  return Math.round((weekly * days) / 7);
}

export function chartGrainFor(range: DateWindow, rangeKey: DateRangeKey): 'none' | 'day' | 'week' | 'month' {
  if (range.days <= 1) return 'none';
  if (rangeKey === 'THIS_WEEK' || rangeKey === 'LAST_WEEK' || rangeKey === 'LAST_MONTH') return 'day';
  if (rangeKey === 'LAST_QUARTER') return 'week';
  if (rangeKey === 'LAST_YEAR') return 'month';
  if (range.days <= 31) return 'day';
  if (range.days <= 120) return 'week';
  return 'month';
}

export function formatDayLabel(isoDate: string): string {
  return new Intl.DateTimeFormat('en-AU', { weekday: 'short', timeZone: 'UTC' }).format(utcDate(isoDate));
}

export function formatDayNumber(isoDate: string): string {
  return new Intl.DateTimeFormat('en-AU', { day: 'numeric', timeZone: 'UTC' }).format(utcDate(isoDate));
}

export function formatMonthLabel(isoDate: string): string {
  return new Intl.DateTimeFormat('en-AU', { month: 'short', timeZone: 'UTC' }).format(utcDate(isoDate));
}

export function formatWeekLabel(isoDate: string): string {
  return new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(utcDate(isoDate));
}

type AnalyticsDates = Pick<AnalyticsView, 'period' | 'customStart' | 'customEnd' | 'compareTo' | 'service'>;

/** 1W, 4W and 12W are finished Monday to Sunday weeks, so 1W is the same week as Pulse's Last week. */
export function analyticsWindow({ period, customStart, customEnd }: AnalyticsDates, today = utcToday()): DateWindow {
  if (period === 'CUSTOM') return resolveRange({ key: 'CUSTOM', customStart, customEnd }, today);
  if (period === 'YTD') return windowOf(`${today.slice(0, 4)}-01-01`, today, 'Year to date', 'Last year');
  const weeks = period === 'W1' ? 1 : period === 'W4' ? 4 : 12;
  const end = addDays(startOfWeek(today), -1);
  return windowOf(addDays(end, 1 - 7 * weeks), end, weeks === 1 ? 'Last week' : `Last ${weeks} weeks`, weeks === 1 ? 'Week before' : `Previous ${weeks} weeks`);
}

/**
 * Which dates Analytics measures against, or null for the goal. Whole weeks line up with the same weekdays last year.
 * Nothing comes just before a year to date, so its previous period is last year too. One service has no goal, so it
 * falls back to the previous period.
 */
export function analyticsCompareTo({ period, compareTo, service }: AnalyticsDates): CompareTo | null {
  if (compareTo === 'GOAL' && !service) return null;
  if (compareTo !== 'LAST_YEAR' && period !== 'YTD') return 'PREVIOUS';
  return period === 'YTD' || period === 'CUSTOM' ? 'LAST_YEAR_DATE' : 'LAST_YEAR_WEEKDAY';
}

/** What Analytics is measured against, to finish "Compared with" or "vs." */
export function analyticsComparedWith(view: AnalyticsDates, today = utcToday()): string {
  const compareTo = analyticsCompareTo(view);
  const { days } = analyticsWindow(view, today);
  if (!compareTo) return 'goal';
  if (compareTo !== 'PREVIOUS') return view.period === 'CUSTOM' ? 'a year earlier' : 'last year';
  if (view.period === 'W1') return 'the week before';
  return view.period === 'CUSTOM' ? (days === 1 ? 'the day before' : `the previous ${days} days`) : `the previous ${days / 7} weeks`;
}

/** How to cut Analytics into bars: days for a week or two, then weeks, then months. */
export function analyticsGrain(range: DateWindow): Exclude<ChartGrain, 'none'> {
  return range.days <= 14 ? 'day' : range.days <= 120 ? 'week' : 'month';
}

/** The days, weeks or months in a range. The first and last are cut short when the range starts or ends inside one. */
export function slicesOf({ start, end }: { start: string; end: string }, grain: Exclude<ChartGrain, 'none'>): Array<{ start: string; end: string; label: string }> {
  const slices: Array<{ start: string; end: string; label: string }> = [];
  const short = dayCount(start, end) <= 7;
  for (let cursor = start; cursor <= end; cursor = addDays(slices[slices.length - 1]!.end, 1)) {
    const last =
      grain === 'day' ? cursor : grain === 'week' ? addDays(startOfWeek(cursor), 6) : addDays(`${addDays(`${cursor.slice(0, 7)}-01`, 32).slice(0, 7)}-01`, -1);
    slices.push({
      start: cursor,
      end: last > end ? end : last,
      label: grain === 'month' ? formatMonthLabel(cursor) : grain === 'week' ? formatWeekLabel(cursor) : short ? formatDayLabel(cursor) : formatDayNumber(cursor),
    });
  }
  return slices;
}

/** Show every nth label so they never collide on a phone-width chart. */
export function labelStep(count: number, grain: 'none' | 'day' | 'week' | 'month'): number {
  if (grain === 'week') return Math.ceil(count / 5);
  if (grain === 'month') return Math.ceil(count / 6);
  return count > 12 ? Math.ceil(count / 7) : 1;
}
