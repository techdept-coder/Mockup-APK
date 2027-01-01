import {
  analyticsCompareTo,
  analyticsComparedWith,
  analyticsGrain,
  analyticsWindow,
  comparisonWindow,
  dayCount,
  formatSpan,
  labelStep,
  matchingSlice,
  scaleWeeklyTarget,
  slicesOf,
} from '../lib/dates';
import { computeDelta, formatGapToGoal, formatGoal, formatKpiValue, formatOfGoal } from '../lib/format';
import { KPI_INFO, KPI_UNIT, LOWER_IS_BETTER, statusOf } from '../lib/kpis';
import type { AnalyticsCategory, AnalyticsView, DateWindow, KpiKey, PulseKpi, Salon, Stylist } from '../lib/types';
import { KPI_KNOWLEDGE } from '../knowledge';
import { ROSTER_STEP, cancelledShare, rosterRise, settledText, tooEarly } from './causes';
import { goalOn, teamOf } from './fixtures';
import { LINE_NAMES, mockRevenueReason, type StellaReply } from './stella';
import { answerKnown, correction, matchKpi, opening } from './stellaKnowledge';
import { amountToward, firstNameOf, goalFor, mockTeamRead, recentRecords, recordsBetween, settledReturns, valueOf, within, type Records } from './stylists';
import { BLOCK_STEP, awayBefore, awayEffect, withoutAway } from './timeOff';

export const ANALYTICS_CATEGORIES: ReadonlyArray<{ value: AnalyticsCategory; label: string; metrics: readonly KpiKey[] }> = [
  { value: 'SALES', label: 'Sales', metrics: ['REVENUE', 'AVERAGE_TICKET', 'RETAIL_PERCENTAGE'] },
  { value: 'CLIENTS', label: 'Clients', metrics: ['REBOOKING_RATE', 'NEW_CLIENT_RETENTION', 'NEW_CLIENTS'] },
  { value: 'PRODUCTIVITY', label: 'Productivity', metrics: ['UTILISATION', 'CANCELLATIONS'] },
  { value: 'TEAM', label: 'Team', metrics: ['REVENUE'] },
];

/** Four finished weeks: long enough to show a pattern, short enough to act on. */
export const DEFAULT_ANALYTICS: AnalyticsView = {
  period: 'W4',
  compareTo: 'PREVIOUS',
  category: 'SALES',
  metric: 'REVENUE',
  stylistId: null,
  service: null,
};

export const SERVICE_OPTIONS = Object.entries(LINE_NAMES).map(([value, label]) => ({ value, label }));

/** Added up over time. The other numbers are averages and rates. */
const TOTALS = new Set<KpiKey>(['REVENUE', 'NEW_CLIENTS', 'CANCELLATIONS']);

/** Shifts cover every service, so chair time can't be split by one. */
const splitsByService = (key: KpiKey) => key !== 'UTILISATION';

const labelOf = (key: KpiKey) => (key === 'AVERAGE_TICKET' ? 'Average ticket' : KPI_INFO[key].label);

export interface AnalyticsPoint {
  key: string;
  start: string;
  end: string;
  /** Under the bar. Empty when there is no room for it. */
  label: string;
  /** Its dates, or the stylist it stands for. */
  name: string;
  kpi: PulseKpi;
  stylistId: string | null;
}

export interface AnalyticsRow {
  key: string;
  label: string;
  kpi: PulseKpi;
}

export interface AnalyticsData {
  currency: string;
  empty: boolean;
  range: DateWindow;
  /** Null when measured against goal. */
  before: DateWindow | null;
  /** Finishes "Compared with". */
  comparedWith: string;
  stylist: Stylist | null;
  service: { value: string; label: string } | null;
  /** The number in the chart. */
  kpi: PulseKpi;
  points: AnalyticsPoint[];
  /** The goal for one bar. Null when there is none, or when each bar has its own. */
  goalLine: { value: number; label: string } | null;
  /** The numbers in this category, or the team. */
  rows: AnalyticsRow[];
}

/** Everything one view needs to turn records into numbers. */
interface Scope {
  salon: Salon;
  view: AnalyticsView;
  range: DateWindow;
  before: DateWindow | null;
  empty: boolean;
}

function scopeOf(salon: Salon, view: AnalyticsView): Scope {
  const range = analyticsWindow(view);
  const compareTo = analyticsCompareTo(view);
  const category = ANALYTICS_CATEGORIES.find((item) => item.value === view.category) ?? ANALYTICS_CATEGORIES[0]!;
  // A stylist picked at one location doesn't work at the next, and a service has no chair time.
  const stylistId = teamOf(salon).some((item) => item.id === view.stylistId) ? view.stylistId : null;
  const metrics = category.metrics.filter((key) => !view.service || splitsByService(key));
  return {
    salon,
    view: { ...view, stylistId, metric: metrics.includes(view.metric) ? view.metric : metrics[0]! },
    range,
    before: compareTo ? comparisonWindow(range, compareTo) : null,
    empty: salon.syncStatus === 'not_connected',
  };
}

type Dates = { start: string; end: string };
type Pick = { stylistId?: string | null; service?: string | null };

function recordsFor({ salon }: Scope, whole: Dates, dates: Dates, { stylistId, service }: Pick): Records {
  const found = within(recordsBetween(salon, whole), dates.start, dates.end, stylistId ?? undefined);
  if (!service) return found;
  return {
    transactions: found.transactions.filter((bill) => bill.lines.some((line) => line.name === service)),
    visits: found.visits.filter((visit) => visit.serviceName === service),
    shifts: [],
    cancellations: found.cancellations.filter((item) => item.serviceName === service),
  };
}

/** Sales of one service leave out the products on the same bill, so services and retail add up to the total. */
function numberFrom(key: KpiKey, records: Records, service?: string | null): number | null {
  if (key === 'REVENUE' && service) return records.transactions.reduce((sum, bill) => sum + amountToward(bill, service), 0);
  return valueOf(key, records);
}

const daysIn = ({ start, end }: Dates) => Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;

/** One number for these dates, against the matching dates before. A salon or stylist has a goal, and one service has none. */
function kpiFor(scope: Scope, key: KpiKey, dates: Dates, picked: Pick): PulseKpi {
  const { range, before, empty } = scope;
  const compareTo = analyticsCompareTo(scope.view);
  const earlier = before && compareTo ? (dates.start === range.start && dates.end === range.end ? before : matchingSlice(dates, range, compareTo)) : null;
  const weekly = goalOn(scope.salon, key, dates.end);
  const days = daysIn(dates);
  const target = picked.service ? null : picked.stylistId ? goalFor(key, picked.stylistId, days) : weekly === null ? null : scaleWeeklyTarget(key, weekly, days);
  const kpi: PulseKpi = {
    key,
    label: labelOf(key),
    unit: KPI_UNIT[key],
    value: empty ? null : numberFrom(key, recordsFor(scope, range, dates, picked), picked.service),
    previousValue: empty || !before || !earlier ? null : numberFrom(key, recordsFor(scope, before, earlier, picked), picked.service),
    target,
    benchmark: null,
    higherIsBetter: !LOWER_IS_BETTER.has(key),
    status: 'NO_TARGET',
    trend: [],
  };
  return { ...kpi, status: statusOf(kpi) };
}

function goalLineFor(scope: Scope, key: KpiKey): AnalyticsData['goalLine'] {
  const { salon, view, range } = scope;
  if (view.service) return null;
  const weekly = view.stylistId ? goalFor(key, view.stylistId, 7) : goalOn(salon, key, range.end);
  if (!weekly) return null;
  const word = LOWER_IS_BETTER.has(key) ? 'Limit' : 'Goal';
  if (!TOTALS.has(key)) return { value: weekly, label: `${word} ${formatGoal(weekly, KPI_UNIT[key], salon.currency)}` };
  const grain = analyticsGrain(range);
  const value = (weekly * (grain === 'day' ? 1 : grain === 'week' ? 7 : 365 / 12)) / 7;
  // "Goal 4 a day" would add up to 28 a week when the goal is 30.
  const text = KPI_UNIT[key] === 'count' && value < 10 ? String(Math.round(value * 10) / 10) : formatGoal(Math.round(value), KPI_UNIT[key], salon.currency);
  return { value, label: `${word} ${text} a ${grain}` };
}

export function mockAnalytics(salon: Salon, saved: AnalyticsView): AnalyticsData {
  const scope = scopeOf(salon, saved);
  const { view, range, before, empty } = scope;
  const { metric, stylistId, service } = view;
  const team = teamOf(salon);
  const picked = { stylistId, service };
  const byStylist = view.category === 'TEAM' && !stylistId;

  const grain = analyticsGrain(range);
  const slices = slicesOf(range, grain);
  const step = labelStep(slices.length, grain);
  const points: AnalyticsPoint[] = byStylist
    ? team.map((stylist) => ({
        key: stylist.id,
        start: range.start,
        end: range.end,
        label: firstNameOf(stylist.displayName),
        name: stylist.displayName,
        kpi: kpiFor(scope, metric, range, { stylistId: stylist.id, service }),
        stylistId: stylist.id,
      }))
    : slices.map(({ start, end, label }, i) => ({
        key: start,
        start,
        end,
        label: i % step ? '' : label,
        name: formatSpan(start, end),
        kpi: kpiFor(scope, metric, { start, end }, picked),
        stylistId,
      }));

  const category = ANALYTICS_CATEGORIES.find((item) => item.value === view.category)!;
  const rows: AnalyticsRow[] =
    view.category === 'TEAM'
      ? team.map((stylist) => ({ key: stylist.id, label: stylist.displayName, kpi: kpiFor(scope, 'REVENUE', range, { stylistId: stylist.id, service }) }))
      : category.metrics.filter((key) => !service || splitsByService(key)).map((key) => ({ key, label: labelOf(key), kpi: kpiFor(scope, key, range, picked) }));

  return {
    currency: salon.currency,
    empty,
    range,
    before,
    comparedWith: analyticsComparedWith(view),
    stylist: team.find((item) => item.id === stylistId) ?? null,
    service: SERVICE_OPTIONS.find((item) => item.value === service) ?? null,
    kpi: kpiFor(scope, metric, range, picked),
    points,
    goalLine: byStylist ? null : goalLineFor(scope, metric),
    rows,
  };
}

/** Who and what is behind a number, for the whole range or one bar. A split already chosen in the filters is left out. */
export function mockAnalyticsBreakdown(salon: Salon, saved: AnalyticsView, point?: Pick & Partial<Dates>): { stylists: AnalyticsRow[]; services: AnalyticsRow[] } {
  const scope = scopeOf(salon, saved);
  const { view, range, empty } = scope;
  const { metric, service } = view;
  if (empty) return { stylists: [], services: [] };
  const stylistId = point?.stylistId ?? view.stylistId;
  const dates = { start: point?.start ?? range.start, end: point?.end ?? range.end };
  // Biggest first, and people or services with nothing to show last.
  const inOrder = (rows: AnalyticsRow[]) => rows.sort((a, b) => (b.kpi.value ?? -1) - (a.kpi.value ?? -1));
  const parts = [...SERVICE_OPTIONS, ...(metric === 'REVENUE' ? [{ value: 'Retail', label: 'Retail' }] : [])];
  return {
    stylists:
      stylistId || view.category === 'TEAM'
        ? []
        : inOrder(teamOf(salon).map((stylist) => ({ key: stylist.id, label: stylist.displayName, kpi: kpiFor(scope, metric, dates, { stylistId: stylist.id, service }) }))),
    services:
      service || !splitsByService(metric)
        ? []
        : inOrder(
            parts.map(({ value, label }) => ({
              key: value,
              label,
              kpi: value === 'Retail' ? retailKpi(scope, dates, stylistId) : kpiFor(scope, metric, dates, { stylistId, service: value }),
            })),
          ),
  };
}

/** Products are lines on a bill rather than a service, so they are added up on their own. */
function retailKpi(scope: Scope, dates: Dates, stylistId: string | null): PulseKpi {
  const { range, before, view } = scope;
  const compareTo = analyticsCompareTo(view);
  const retail = (whole: Dates, slice: Dates) => recordsFor(scope, whole, slice, { stylistId }).transactions.reduce((sum, bill) => sum + amountToward(bill, 'Retail'), 0);
  const earlier = before && compareTo ? (dates.start === range.start && dates.end === range.end ? before : matchingSlice(dates, range, compareTo)) : null;
  return {
    ...kpiFor(scope, 'REVENUE', dates, { stylistId, service: 'Retail' }),
    value: retail(range, dates),
    previousValue: before && earlier ? retail(before, earlier) : null,
  };
}

/** "80%" and "$4,799 remaining", or "Goal met". A percentage of a limit would mislead, so cancellations only say how many over. */
export function goalWords(kpi: PulseKpi, currency: string): { achieved: string; gap: string } {
  if (kpi.value === null) return { achieved: '', gap: 'No data yet' };
  if (kpi.target === null) return { achieved: '', gap: 'No goal set' };
  const gap = formatGapToGoal(kpi, currency);
  if (!gap) return { achieved: '', gap: 'Goal met' };
  if (!kpi.higherIsBetter) return { achieved: '', gap: `${gap} over the limit` };
  return { achieved: `${formatOfGoal(kpi.value, kpi.target)} achieved`, gap: `${gap} ${TOTALS.has(kpi.key) ? 'remaining' : 'below goal'}` };
}

/** One bar the question was asked about. */
export interface AnalyticsFocus {
  start?: string | null;
  end?: string | null;
  stylistId?: string | null;
}

export function analyticsQuestion(kpi: PulseKpi): string {
  const direction = computeDelta(kpi)?.direction ?? 'flat';
  const name = kpi.label.toLowerCase().replace(' %', '');
  return direction === 'flat' ? `What is behind ${name}?` : `Why did ${name} ${direction === 'up' ? 'rise' : 'fall'}?`;
}

export function analyticsFollowUps(metric: KpiKey): string[] {
  const name = labelOf(metric).toLowerCase().replace(' %', '');
  return [`Which stylist stands out for ${name}?`, ...(splitsByService(metric) ? [`Which service stands out for ${name}?`] : []), `What should we do about ${name}?`];
}

const starting = (who: string | null) => (who ? `, starting with ${who}` : '');

const NEXT_STEPS: Record<KpiKey, (who: string | null) => string> = {
  REVENUE: () => 'Have the front desk offer open times to overdue regulars first.',
  AVERAGE_TICKET: () => 'Check recent bills for extra colour or toner that wasn’t charged.',
  RETAIL_PERCENTAGE: (who) => `Recommend one product for a problem the client names${starting(who)}.`,
  REBOOKING_RATE: (who) => `Ask the team to name the next date before each client leaves the chair${starting(who)}.`,
  NEW_CLIENT_RETENTION: () => 'Check in with first-timers who have no next visit.',
  NEW_CLIENTS: () => 'Book a first visit on your own phone, to check it’s easy.',
  UTILISATION: (who) => `Have the front desk offer open times to overdue clients${who ? `, starting with ${who}’s` : ''}.`,
  CANCELLATIONS: () => 'Send a reminder two days before, with an easy way to move the booking.',
};

/** Answers from the numbers on the Analytics page: the same dates, comparison and filters. */
export function mockAnalyticsAsk(question: string, salon: Salon, saved: AnalyticsView, opened: KpiKey | null, focus: AnalyticsFocus = {}): StellaReply {
  const asked = matchKpi(question) ?? opened ?? saved.metric;
  if (saved.service && !splitsByService(asked)) {
    return { answer: `${labelOf(asked)} isn’t split by service. Clear the Service filter to see it.`, highlights: [], followUps: [] };
  }
  const category = saved.category === 'TEAM' && asked === 'REVENUE' ? 'TEAM' : ANALYTICS_CATEGORIES.find((item) => item.metrics.includes(asked))!.value;
  const view: AnalyticsView = { ...saved, category, metric: asked, stylistId: focus.stylistId ?? saved.stylistId };
  const scope = scopeOf(salon, view);
  const { range } = scope;
  const dates = { start: focus.start ?? range.start, end: focus.end ?? range.end };
  const { currency } = salon;
  const picked = { stylistId: scope.view.stylistId, service: scope.view.service };
  const kpi = kpiFor(scope, asked, dates, picked);
  const name = kpi.label.toLowerCase().replace(' %', '');
  const q = question.toLowerCase();
  const records = recordsFor(scope, range, dates, picked);
  const stylist = teamOf(salon).find((item) => item.id === picked.stylistId);
  const followUps = () => analyticsFollowUps(asked).filter((item) => item.toLowerCase() !== q);
  const known = answerKnown({
    question,
    open: asked,
    team: teamOf(salon).map((item) => firstNameOf(item.displayName)),
    currency,
    when: `for ${formatSpan(dates.start, dates.end)}`,
    person: stylist ? firstNameOf(stylist.displayName) : null,
    kpiFor: (key) => kpiFor(scope, key, dates, picked),
    records: () => records,
    recent: () => recentRecords(salon, stylist?.id),
    start: () => mockTeamRead(salon, { key: 'LAST_WEEK' }, 'PREVIOUS')?.nextStep ?? null,
    followUps,
  });
  if (known) return known;
  if (kpi.value === null) {
    const text = scope.empty ? 'Your numbers aren’t in yet. Add them and ask me again.' : `There is nothing recorded for ${name} in ${formatSpan(dates.start, dates.end)}.`;
    return { answer: text, highlights: [], followUps: [] };
  }

  const service = SERVICE_OPTIONS.find((item) => item.value === picked.service);
  const subject = [stylist ? `${firstNameOf(stylist.displayName)}’s` : '', name, service ? `from ${service.label.toLowerCase()}` : ''].filter(Boolean).join(' ');
  const value = formatKpiValue(kpi.value, kpi.unit, currency);
  const delta = computeDelta(kpi);
  const against = analyticsComparedWith(view);
  // One bar is measured against its matching days, not the whole earlier period.
  const compareTo = analyticsCompareTo(view);
  const matching = focus.start && compareTo ? matchingSlice(dates, range, compareTo) : null;
  const versus = matching ? formatSpan(matching.start, matching.end) : against;
  const moved = !delta
    ? `${subject} came to ${value}`
    : delta.direction === 'flat'
      ? `${subject} held steady at ${value}, compared with ${versus}`
      : `${subject} ${delta.direction === 'up' ? 'rose' : 'fell'} ${delta.label.replace(/^[+-]/, '')} to ${value}, compared with ${versus}`;
  const words = goalWords(kpi, currency);
  const goal =
    kpi.target === null
      ? ''
      : words.gap === 'Goal met'
        ? 'That meets the goal.'
        : words.gap.endsWith('remaining')
          ? `That is ${words.gap.replace(' remaining', '')} short of goal.`
          : `That is ${words.gap}.`;

  /** A stylist's utilisation in both periods with time away left out. */
  function presentOnly(row: AnalyticsRow): AnalyticsRow {
    const rate = (whole: Dates | null, slice: Dates | null) => {
      const found = whole && slice ? recordsFor(scope, whole, slice, { stylistId: row.key }) : null;
      return found && valueOf('UTILISATION', { ...found, shifts: withoutAway(found.shifts, salon.absences) });
    };
    return { ...row, kpi: { ...row.kpi, value: rate(range, dates), previousValue: rate(scope.before, matching ?? (focus.start ? null : scope.before)) } };
  }

  const breakdown = mockAnalyticsBreakdown(salon, { ...view, category: category === 'TEAM' ? 'SALES' : category }, { ...picked, ...dates });
  // A person's rate only counts once there are enough visits behind it.
  const least = TOTALS.has(asked) ? 0 : (KPI_KNOWLEDGE[asked].sample?.few ?? 0);
  const sizeOf = ({ visits, transactions }: Records) =>
    asked === 'NEW_CLIENT_RETENTION' ? visits.filter((visit) => visit.firstVisit).length : asked === 'REBOOKING_RATE' ? visits.length : transactions.length;
  const fairRows = asked === 'UTILISATION' ? breakdown.stylists.map(presentOnly).sort((a, b) => (b.kpi.value ?? -1) - (a.kpi.value ?? -1)) : breakdown.stylists;
  const fair = fairRows.filter((row) => !least || sizeOf(recordsFor(scope, range, dates, { ...picked, stylistId: row.key })) >= least);
  const unit = asked === 'NEW_CLIENT_RETENTION' ? 'first visit' : asked === 'REBOOKING_RATE' ? 'visit' : 'bill';
  const size = sizeOf(records);
  const few = size < least ? `That is only ${size} ${unit}${size === 1 ? '' : 's'}, so it’s too early to tell.` : '';

  const early = asked === 'NEW_CLIENT_RETENTION' ? tooEarly(records.visits) : null;
  const settled = early && !service ? settledReturns(salon, stylist?.id) : null;
  const who = early || few || asked === 'CANCELLATIONS' ? null : standOut(fair, kpi, currency, true);
  const what = early || few ? null : standOut(breakdown.services, kpi, currency, false);
  const share = asked === 'CANCELLATIONS' ? cancelledShare(records) : null;
  const ofBookings = share ? `${share.cancelled} of ${share.bookings.toLocaleString('en-AU')} bookings were cancelled, or ${share.share.toFixed(1)}%.` : '';

  const earlier = scope.before && !(focus.start && !matching) ? recordsFor(scope, scope.before, matching ?? scope.before, picked) : null;
  const away = asked === 'UTILISATION' ? awayEffect(kpi, records.shifts, earlier?.shifts ?? [], salon.absences, dayCount(dates.start, dates.end)) : null;
  const wasLow = asked === 'UTILISATION' && earlier ? awayBefore(kpi, records.shifts, earlier.shifts, salon.absences) : null;
  const added =
    !away?.leads &&
    asked === 'UTILISATION' && delta?.direction === 'down' && earlier && (matching || dayCount(range.start, range.end) === dayCount(scope.before!.start, scope.before!.end))
      ? rosterRise(records.shifts, earlier.shifts)
      : null;
  const reason =
    asked === 'REVENUE' && !service && earlier ? mockRevenueReason({ kpis: [kpi], currency }, { ...dates, ...records }, { ...(matching ?? scope.before!), ...earlier }, salon.absences) : null;
  const nextStep = away?.leads && away.meetsGoal ? BLOCK_STEP : added ? ROSTER_STEP : (reason?.nextStep ?? NEXT_STEPS[asked](needsHelp(fair, kpi) ?? (stylist ? firstNameOf(stylist.displayName) : null)));

  const wrong = correction(question, kpi, currency, `for ${formatSpan(dates.start, dates.end)}`);
  const start = opening(wrong, `For ${formatSpan(dates.start, dates.end)}, ${moved}.`);
  const noOne =
    asked === 'CANCELLATIONS'
      ? 'No one stands out. The busiest person often has the most.'
      : early
        ? `No one yet. ${early}`
        : fair.length < 2
          ? `No one has enough ${unit}s yet, so it’s too early to name anyone.`
          : '';
  const parts = /should|do about/.test(q)
    ? [nextStep, start, goal, away?.sentence, early]
    : /\bwho\b|stylist|team/.test(q)
      ? [away?.sentence, who?.text ?? (stylist ? `You are looking at ${firstNameOf(stylist.displayName)} only.` : noOne), start, ofBookings, few]
      : /service/.test(q)
        ? [
            what?.text ??
              (service
                ? `You are looking at ${service.label.toLowerCase()} only.`
                : early || few
                  ? ''
                  : splitsByService(asked)
                    ? 'No service stands out.'
                    : `${kpi.label} isn’t split by service.`),
            start,
            few,
            early,
          ]
        : early
          ? [start, early, settled ? settledText(settled) : '', nextStep]
          : added
            ? [start, away?.sentence, `Bookings held. You rostered ${added}.`, nextStep]
            : [start, goal, few, ofBookings, away?.sentence ?? wasLow, reason?.sentence ?? (away?.leads ? '' : (who?.text ?? '')), what?.text ?? '', nextStep];
  return {
    answer: parts.filter(Boolean).join(' '),
    highlights: [
      { label: kpi.label, value },
      ...(kpi.target === null ? [] : [{ label: kpi.higherIsBetter ? 'Goal' : 'Limit', value: formatGoal(kpi.target, kpi.unit, currency) }]),
      ...(who ? [{ label: who.why, value: who.name }] : []),
    ],
    followUps: followUps(),
  };
}

/** Who to start with: whoever slipped furthest, or is furthest behind on a rate. Nobody when the whole team held up. */
function needsHelp(rows: AnalyticsRow[], whole: PulseKpi): string | null {
  const found = rows.filter((row) => row.kpi.value !== null);
  if (found.length < 2) return null;
  const sign = whole.higherIsBetter ? 1 : -1;
  const slipped = found.map((row) => ({ row, by: row.kpi.previousValue === null ? 0 : (row.kpi.value! - row.kpi.previousValue) * sign })).sort((a, b) => a.by - b.by)[0]!;
  if (slipped.by < 0) return firstNameOf(slipped.row.label);
  return TOTALS.has(whole.key) ? null : firstNameOf(found[found.length - 1]!.label);
}

/** Whoever moved the number most in its own direction. With nothing to compare, the furthest behind on a rate or the biggest part of a total. */
function standOut(rows: AnalyticsRow[], whole: PulseKpi, currency: string, person: boolean): { name: string; why: string; text: string } | null {
  const found = rows.filter((row) => row.kpi.value !== null);
  if (found.length < 2) return null;
  const nameOf = (row: AnalyticsRow) => (person ? firstNameOf(row.label) : row.label);
  const show = (value: number) => formatKpiValue(value, whole.unit, currency);
  const direction = computeDelta(whole)?.direction;
  if (direction === 'up' || direction === 'down') {
    const change = (row: AnalyticsRow) => (row.kpi.previousValue === null ? 0 : (row.kpi.value ?? 0) - row.kpi.previousValue);
    const top = [...found].sort((a, b) => (direction === 'up' ? change(b) - change(a) : change(a) - change(b)))[0]!;
    if (change(top) !== 0 && change(top) > 0 === (direction === 'up')) {
      return {
        name: nameOf(top),
        why: direction === 'up' ? 'Rose most' : 'Fell most',
        text: `${nameOf(top)} ${direction === 'up' ? 'rose' : 'fell'} most, from ${show(top.kpi.previousValue!)} to ${show(top.kpi.value!)}.`,
      };
    }
  }
  if (TOTALS.has(whole.key)) {
    const top = found[0]!;
    return whole.value
      ? { name: nameOf(top), why: 'Biggest part', text: `${nameOf(top)} made up the most, ${Math.round(((top.kpi.value ?? 0) / whole.value) * 100)}% of the total.` }
      : null;
  }
  const lowest = found[found.length - 1]!;
  return { name: nameOf(lowest), why: 'Most room', text: `There’s most room with ${nameOf(lowest)}, at ${show(lowest.kpi.value!)}.` };
}
