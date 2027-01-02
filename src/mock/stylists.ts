import { addDays, compareText, comparedWords, periodWords, resolveRange, scaleWeeklyTarget, soFar, utcToday } from '../lib/dates';
import { computeDelta, formatChairHours, formatGoal, formatKpiValue, formatOfGoal } from '../lib/format';
import { STYLIST_KPI_LABELS, statusOf } from '../lib/kpis';
import type {
  CompareTo,
  DateRangeSelection,
  DateWindow,
  KpiBreakdownData,
  KpiKey,
  PulseKpi,
  RevenueLine,
  RevenueTransaction,
  Salon,
  StylistGoalKey,
  StylistKpiRead,
  StylistRanking,
  StylistRead,
  StylistReport,
} from '../lib/types';
import { KPI_KNOWLEDGE } from '../knowledge';
import { RETURN_DAYS, findCause, type Settled } from './causes';
import { mockKpiBreakdown, teamOf } from './fixtures';
import { mockRevenueReason, type StellaReply } from './stella';
import { answerKnown, correction, matchKpi } from './stellaKnowledge';
import { awayDuring, awaySentence, daysShort, effectSentence, hoursText, openMinutes, presentShare, withoutAway } from './timeOff';

export const STYLIST_GOAL_KEYS: readonly StylistGoalKey[] = [
  'REVENUE',
  'REBOOKING_RATE',
  'AVERAGE_TICKET',
  'NEW_CLIENT_RETENTION',
  'UTILISATION',
];

interface Profile {
  title: string;
  /** `.example` addresses and numbers from the ranges Australia sets aside for fiction, so none reach a real person. */
  email: string;
  mobile: string;
  /** Weekly goals, in the order of STYLIST_GOAL_KEYS. */
  goals: readonly [number, number, number, number, number];
}

const PROFILES: Record<string, Profile> = {
  st_tanya: { title: 'Senior stylist', email: 'tanya@tantrumhair.example', mobile: '0491 570 006', goals: [7000, 65, 105, 60, 82] },
  st_kai: { title: 'Stylist', email: 'kai@tantrumhair.example', mobile: '0491 570 156', goals: [5500, 50, 100, 40, 80] },
  st_mia: { title: 'Stylist', email: 'mia@tantrumhair.example', mobile: '0491 570 157', goals: [5000, 45, 100, 40, 80] },
  st_jules: { title: 'Junior stylist', email: 'jules@tantrumhair.example', mobile: '0491 570 158', goals: [3500, 35, 92, 35, 80] },
  st_ruby: { title: 'Senior stylist', email: 'ruby@tantrumhair.example', mobile: '0491 570 313', goals: [7500, 60, 110, 45, 82] },
  st_noah: { title: 'Stylist', email: 'noah@tantrumhair.example', mobile: '0491 570 737', goals: [6000, 50, 105, 40, 80] },
  st_isla: { title: 'Senior stylist', email: 'isla@tantrumhair.example', mobile: '0491 571 266', goals: [8000, 60, 110, 45, 82] },
  st_grace: { title: 'Senior stylist', email: 'grace@tantrumhair.example', mobile: '0491 571 491', goals: [7500, 60, 110, 45, 82] },
  st_eli: { title: 'Stylist', email: 'eli@tantrumhair.example', mobile: '0491 571 804', goals: [6000, 50, 105, 40, 80] },
  st_zoe: { title: 'Senior stylist', email: 'zoe@tantrumhair.example', mobile: '0491 572 549', goals: [8000, 60, 110, 45, 82] },
  st_amy: { title: 'Senior stylist', email: 'amy@yoursalon.example', mobile: '0491 572 665', goals: [7000, 60, 105, 45, 82] },
  st_ben: { title: 'Stylist', email: 'ben@yoursalon.example', mobile: '0491 572 983', goals: [5500, 50, 100, 40, 80] },
  st_lily: { title: 'Stylist', email: 'lily@yoursalon.example', mobile: '0491 573 770', goals: [5000, 45, 100, 40, 80] },
  st_sean: { title: 'Junior stylist', email: 'sean@yoursalon.example', mobile: '0491 573 087', goals: [3500, 35, 92, 35, 80] },
  st_ana: { title: 'Stylist', email: 'ana@thirdsalon.example', mobile: '0491 570 159', goals: [8000, 40, 130, 35, 80] },
  st_leo: { title: 'Senior stylist', email: 'leo@thirdsalon.example', mobile: '0491 570 110', goals: [14500, 60, 140, 55, 80] },
};

export function stylistContact(stylistId: string): { email: string; mobile: string } {
  const profile = PROFILES[stylistId];
  return { email: profile?.email ?? '', mobile: profile?.mobile ?? '' };
}

export function firstNameOf(name: string): string {
  return name.split(/\s+/)[0] ?? name;
}

const WEEKS_SHOWN = 5;

type Dates = Pick<DateWindow, 'start' | 'end'>;

/** A salon's records between two dates. Kept, because every stylist's report reads the same ones. */
const loaded = new Map<string, KpiBreakdownData>();

export function recordsBetween(salon: Salon, { start, end }: Dates): KpiBreakdownData {
  const id = [salon.id, salon.syncStatus, utcToday(), start, end].join('|');
  const known = loaded.get(id);
  if (known) return known;
  const data = mockKpiBreakdown(salon.id, 'REVENUE', { key: 'LAST_WEEK' }, { start, end }, salon);
  if (loaded.size >= 12) loaded.clear();
  loaded.set(id, data);
  return data;
}

export type Records = Pick<KpiBreakdownData, 'transactions' | 'visits' | 'shifts' | 'cancellations'>;
export type StylistRecords = Pick<Records, 'transactions' | 'visits' | 'shifts'>;

export function within(data: KpiBreakdownData, start: string, end: string, stylistId?: string): Records {
  const keep = <T extends { date: string; stylistId: string }>(rows: T[]) =>
    rows.filter((row) => row.date >= start && row.date <= end && (!stylistId || row.stylistId === stylistId));
  return {
    transactions: keep(data.transactions),
    visits: keep(data.visits),
    shifts: keep(data.shifts),
    cancellations: keep(data.cancellations),
  };
}

/** One stylist's bills, visits and shifts between two dates. */
export function stylistRecords(salon: Salon, stylistId: string, { start, end }: Dates): Records {
  return within(recordsBetween(salon, { start, end }), start, end, stylistId);
}

/** Null for a number stylists have no goal of their own for. */
export function goalFor(key: KpiKey, stylistId: string, days: number): number | null {
  const weekly = PROFILES[stylistId]?.goals[STYLIST_GOAL_KEYS.indexOf(key as StylistGoalKey)];
  return weekly === undefined ? null : scaleWeeklyTarget(key, weekly, days);
}

const total = <T>(rows: T[], pick: (row: T) => number) => rows.reduce((sum, row) => sum + pick(row), 0);
const round1 = (value: number) => Math.round(value * 10) / 10;
const percent = (part: number, whole: number) => (whole ? round1((part / whole) * 100) : null);

export function valueOf(key: KpiKey, records: Records): number | null {
  const { transactions, visits, shifts, cancellations } = records;
  const firsts = visits.filter((visit) => visit.firstVisit);
  switch (key) {
    case 'REVENUE':
      return total(transactions, (bill) => bill.total);
    case 'AVERAGE_TICKET':
      return transactions.length ? Math.round((total(transactions, (bill) => bill.total) / transactions.length) * 100) / 100 : null;
    case 'REBOOKING_RATE':
      return percent(visits.filter((visit) => visit.rebooked).length, visits.length);
    case 'NEW_CLIENT_RETENTION':
      return percent(firsts.filter((visit) => visit.retained).length, firsts.length);
    case 'UTILISATION':
      return percent(total(shifts, (shift) => shift.bookedMinutes), total(shifts, (shift) => shift.availableMinutes));
    case 'RETAIL_PERCENTAGE':
      return percent(
        total(transactions, (bill) => amountToward(bill, 'Retail')),
        total(transactions, (bill) => bill.total),
      );
    case 'NEW_CLIENTS':
      return firsts.length;
    case 'CANCELLATIONS':
      return cancellations.length;
  }
}

/** First visits from this many days that have since had the full time to return. */
export function returnDates(end: string, days: number): Dates {
  const last = addDays(end, -RETURN_DAYS);
  return { start: addDays(last, 1 - days), end: last };
}

/** How new client retention stands once everyone has had time to return. Null when there are too few to say. */
export function settledReturns(salon: Salon, stylistId?: string): Settled | null {
  const dates = returnDates(addDays(utcToday(), -1), 28);
  if (salon.recordsFrom && salon.recordsFrom > dates.start) return null;
  const records = within(recordsBetween(salon, dates), dates.start, dates.end, stylistId);
  const count = records.visits.filter((visit) => visit.firstVisit).length;
  const value = valueOf('NEW_CLIENT_RETENTION', records);
  return value === null || count < (KPI_KNOWLEDGE.NEW_CLIENT_RETENTION.sample?.few ?? 0) ? null : { value, count, ...dates };
}

/** The last four finished weeks, for questions about days rather than the dates on screen. */
export function recentRecords(salon: Salon, stylistId?: string): Records {
  const dates = { start: addDays(utcToday(), -28), end: addDays(utcToday(), -1) };
  return within(recordsBetween(salon, dates), dates.start, dates.end, stylistId);
}

function kpiFor(key: StylistGoalKey, now: Records, before: Records, target: number | null): PulseKpi {
  const kpi: PulseKpi = {
    key,
    label: STYLIST_KPI_LABELS[key],
    unit: key === 'REVENUE' || key === 'AVERAGE_TICKET' ? 'currency' : 'percent',
    value: valueOf(key, now),
    previousValue: valueOf(key, before),
    target,
    benchmark: null,
    higherIsBetter: true,
    status: 'NO_TARGET',
    trend: [],
  };
  return { ...kpi, status: statusOf(kpi) };
}

export function mockRankings(
  salon: Salon,
  selection: DateRangeSelection,
  compareTo: CompareTo,
): {
  currency: string;
  range: DateWindow;
  /** "on the week before", to finish a sentence about a change. */
  comparedWith: string;
  team: { stylists: number; revenue: number; previousRevenue: number; utilisation: number | null };
  items: StylistRanking[];
  /** How the numbers were arrived at, when not by Salon Pulse itself. */
  note?: string;
} {
  const whole = resolveRange(selection);
  const { now: range, before } = soFar(whole, compareTo);
  const everyone = recordsBetween(salon, range);
  const revenue = total(everyone.transactions, (bill) => bill.total);
  const stylists = everyone.transactions.length ? teamOf(salon) : [];
  const items = stylists
    .map((stylist) => {
      const records = stylistRecords(salon, stylist.id, range);
      const sales = valueOf('REVENUE', records) ?? 0;
      const away = awayDuring(records.shifts, salon.absences, range.days);
      return {
        rank: 0,
        stylist,
        revenue: sales,
        previousRevenue: valueOf('REVENUE', stylistRecords(salon, stylist.id, before)) ?? 0,
        rebookingRate: valueOf('REBOOKING_RATE', records),
        averageTicket: valueOf('AVERAGE_TICKET', records),
        share: revenue ? sales / revenue : 0,
        goal: goalFor('REVENUE', stylist.id, range.days),
        away: away ? `Away ${daysShort(away.people[0]!.dates, away.short)}, ${hoursText(away.minutes)}` : null,
        present: presentShare(records.shifts, salon.absences),
      };
    })
    .sort((a, b) => b.revenue - a.revenue)
    .map((item, i) => ({ ...item, rank: i + 1 }));
  return {
    currency: salon.currency,
    range,
    comparedWith: comparedWords(whole, compareTo),
    team: { stylists: items.length, revenue, previousRevenue: total(items, (item) => item.previousRevenue), utilisation: valueOf('UTILISATION', everyone) },
    items,
  };
}

/** Whether a line is part of one of the report's sales categories. */
export const countsToward = (line: RevenueLine, mixLabel: string) => (line.mixLabel ?? (line.kind === 'RETAIL' ? 'Retail' : line.name)) === mixLabel;

/** What a bill put toward one part of the service mix. "Retail" is every product on it. */
export function amountToward(bill: RevenueTransaction, mixLabel: string): number {
  return total(
    bill.lines.filter((line) => countsToward(line, mixLabel)),
    (line) => line.amount,
  );
}

function serviceMix(bills: RevenueTransaction[]): StylistReport['mix'] {
  const labels = [...new Set(bills.flatMap((bill) => bill.lines.map((line) => (line.kind === 'RETAIL' ? 'Retail' : line.name))))];
  const items = labels.map((label) => ({ label, amount: total(bills, (bill) => amountToward(bill, label)) }));
  const all = total(items, (item) => item.amount);
  return items
    .map((item) => ({ ...item, share: all ? item.amount / all : 0 }))
    .sort((a, b) => b.amount - a.amount);
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

function readFor(
  kpi: PulseKpi,
  now: Records,
  before: Records,
  base: KpiBreakdownData,
  dates: { range: DateWindow; comparison: DateWindow; comparedWith: string },
  currency: string,
  settled: Settled | null,
  absences: Salon['absences'],
): StylistKpiRead {
  const { range, comparison, comparedWith } = dates;
  const delta = computeDelta(kpi);
  const moved = !delta
    ? `${kpi.label} came to ${formatKpiValue(kpi.value, kpi.unit, currency)}.`
    : delta.direction === 'flat'
      ? `${kpi.label} held steady ${comparedWith}.`
      : `${kpi.label} ${delta.direction === 'up' ? 'rose' : 'fell'} ${delta.label.replace(/^[+-]/, '')} ${comparedWith}.`;
  if (kpi.value === null || (kpi.key === 'REVENUE' && !now.transactions.length)) {
    return {
      moved: `${kpi.key === 'NEW_CLIENT_RETENTION' ? 'No first-time clients' : 'Nothing recorded'} ${periodWords(range.label)}.`,
      facts: [],
      summary: '',
      nextStep: 'Check again after their next visits.',
      tooFew: true,
    };
  }

  const current: KpiBreakdownData = { ...base, start: range.start, end: range.end, ...now, key: kpi.key, value: kpi.value, previousValue: kpi.previousValue };
  const previous: KpiBreakdownData = {
    ...base,
    ...before,
    key: kpi.key,
    start: comparison.start,
    end: comparison.end,
    value: kpi.previousValue,
    previousValue: null,
  };

  if (kpi.key === 'REVENUE') {
    const reason = mockRevenueReason({ kpis: [kpi], currency }, current, previous, absences);
    const open = total(now.shifts, (shift) => openMinutes(shift, absences));
    const noProduct = now.transactions.filter((bill) => amountToward(bill, 'Retail') <= 0).length;
    const spendFell = delta?.direction === 'down' && reason?.part === 'spend';
    return {
      moved,
      facts: reason
        ? [
            { title: reason.bills.title, detail: reason.bills.detail, tone: 'neutral' },
            { title: reason.biggest.title, detail: reason.biggest.detail, tone: reason.biggest.fell ? 'bad' : 'good' },
          ]
        : [],
      summary: reason?.away ?? '',
      nextStep:
        spendFell
          ? 'Check recent bills for extra colour or toner that wasn’t charged.'
          : reason?.away
            ? reason.nextStep
            : open < 60
              ? `Recommend one product for a problem the client names. ${noProduct} of ${now.transactions.length} bills had none.`
              : `Have the front desk offer their open times to overdue clients. ${formatChairHours(open)} went unbooked.`,
      tooFew: now.transactions.length < 10 || before.transactions.length < 10,
    };
  }

  const cause = findCause(kpi, current, previous, currency, { single: true, settled, absences });
  return {
    moved,
    facts: cause?.facts ?? [],
    summary: cause?.summary ?? cause?.sentence ?? '',
    nextStep: cause?.nextStep ?? '',
    tooFew: cause?.tooFew ?? false,
    early: cause?.early,
  };
}

const ratioOf = (kpi: PulseKpi) => (kpi.value ?? 0) / (kpi.target ?? 1);

/** The numbers someone can fairly be judged on: sales against the hours they were there, and utilisation without time away. */
function fairKpi(kpi: PulseKpi, now: Records, absences: Salon['absences']): PulseKpi {
  if (kpi.key === 'REVENUE' && kpi.target !== null) return { ...kpi, target: kpi.target * presentShare(now.shifts, absences) };
  if (kpi.key === 'UTILISATION') return { ...kpi, value: valueOf('UTILISATION', { ...now, shifts: withoutAway(now.shifts, absences) }) ?? kpi.value };
  return kpi;
}

/** Leads with the number furthest from goal that has enough records to explain, and says so when one was passed over. */
function mainRead(
  name: string,
  kpis: PulseKpi[],
  reads: StylistReport['reads'],
  firstVisits: number,
  currency: string,
  fairly: (kpi: PulseKpi) => PulseKpi,
): StylistRead {
  const fairRatio = (kpi: PulseKpi) => ratioOf(fairly(kpi));
  const ranked = kpis.filter((kpi) => kpi.value !== null && kpi.target !== null).sort((a, b) => fairRatio(a) - fairRatio(b));
  const below = ranked.filter((kpi) => fairRatio(kpi) < 1);
  // Short of a goal only because of the time away.
  const excused = ranked.some((kpi) => ratioOf(kpi) < 1);
  const lowest = below[0] ?? ranked[0] ?? kpis[0]!;
  const focus = below.find((kpi) => !reads[kpi.key as StylistGoalKey].tooFew) ?? lowest;
  const read = reads[focus.key as StylistGoalKey];
  const against = `${formatKpiValue(focus.value, focus.unit, currency)} against ${formatGoal(focus.target, focus.unit, currency)}`;
  const passed = focus !== lowest ? lowest : null;
  const early = passed ? reads[passed.key as StylistGoalKey].early : false;
  const headline = !below.length
    ? excused
      ? `${name} met every goal for the hours they were here.`
      : `${name} met every goal. ${focus.label} was the closest, at ${against}.`
    : passed
      ? `${focus.label} is the one to work on, at ${against}.`
      : `${focus.label} is furthest from goal, at ${against}.`;
  return {
    ...read,
    moved: read.moved.replace(focus.label, 'It'),
    kpi: focus.key as StylistGoalKey,
    headline,
    aside: passed
      ? early
        ? `${passed.label} is further from goal, but it’s too early to judge.`
        : passed.key === 'NEW_CLIENT_RETENTION'
        ? `${passed.label} is further from goal, but ${count(firstVisits, 'first visit')} ${firstVisits === 1 ? 'is' : 'are'} too few to find a cause.`
        : `${passed.label} is further from goal, but there are too few records to find a cause.`
      : null,
  };
}

function recentWeeks(salon: Salon, stylistId: string, week: DateWindow): StylistReport['weeks'] {
  const first = addDays(week.start, -7 * (WEEKS_SHOWN - 1));
  const base = recordsBetween(salon, { start: first, end: week.end });
  return Array.from({ length: WEEKS_SHOWN }, (_, i) => {
    const start = addDays(first, 7 * i);
    return { start, revenue: valueOf('REVENUE', within(base, start, addDays(start, 6), stylistId)) ?? 0 };
  });
}

export function mockStylistReport(
  salon: Salon,
  stylistId: string,
  selection: DateRangeSelection,
  compareTo: CompareTo,
): StylistReport | null {
  const rankings = mockRankings(salon, selection, compareTo);
  const ranking = rankings.items.find((item) => item.stylist.id === stylistId);
  if (!ranking) return null;

  const { range } = rankings;
  const whole = resolveRange(selection);
  const comparison = soFar(whole, compareTo).before;
  const base = recordsBetween(salon, range);
  const now = stylistRecords(salon, stylistId, range);
  const before = stylistRecords(salon, stylistId, comparison);
  const profile = PROFILES[stylistId];
  const kpis = STYLIST_GOAL_KEYS.map((key) => kpiFor(key, now, before, goalFor(key, stylistId, range.days)));
  const dates = { range, comparison, comparedWith: rankings.comparedWith };
  const reads = Object.fromEntries(
    kpis.map((kpi) => [kpi.key, readFor(kpi, now, before, base, dates, salon.currency, kpi.key === 'NEW_CLIENT_RETENTION' ? settledReturns(salon, stylistId) : null, salon.absences)]),
  ) as StylistReport['reads'];
  const firstVisits = now.visits.filter((visit) => visit.firstVisit).length;
  const timeAway = awayDuring(now.shifts, salon.absences, range.days);
  const utilisation = kpis.find((kpi) => kpi.key === 'UTILISATION')!;
  const away = (salon.absences ?? [])
    .filter((item) => item.stylistId === stylistId && item.date >= range.start && item.date <= range.end)
    .sort((a, b) => b.date.localeCompare(a.date));

  return {
    stylist: { ...ranking.stylist, title: profile?.title ?? 'Stylist' },
    salonId: salon.id,
    salonName: salon.name,
    currency: salon.currency,
    start: range.start,
    end: range.end,
    label: range.label,
    comparison: { start: comparison.start, end: comparison.end, compareTo, text: compareText(whole, compareTo) },
    rank: ranking.rank,
    kpis,
    clients: {
      visits: now.visits.length,
      firstVisits,
      notRebooked: now.visits.filter((visit) => !visit.rebooked).length,
    },
    mix: serviceMix(now.transactions),
    weeks: selection.key === 'LAST_WEEK' || selection.key === 'THIS_WEEK' ? recentWeeks(salon, stylistId, range) : [],
    attendance: {
      callOuts: away.filter((item) => item.type === 'CALL_OUT').length,
      absences: away.filter((item) => item.type === 'ABSENCE').length,
      minutes: total(away, (item) => item.minutes),
      latest: away[0]?.date ?? null,
    },
    away: timeAway ? { text: awaySentence(timeAway), effect: effectSentence(timeAway, utilisation.value) } : null,
    reads,
    read: mainRead(firstNameOf(ranking.stylist.displayName), kpis, reads, firstVisits, salon.currency, (kpi) => fairKpi(kpi, now, salon.absences)),
  };
}

export interface TeamRead {
  body: string;
  nextStep: string;
  /** The stylist to start with, and what to ask Stella about them. */
  stylistId: string;
  firstName: string;
  question: string;
}

/** Stella's read of the whole team: who moved the total, how many reached goal, and who to start with. */
export function mockTeamRead(salon: Salon, selection: DateRangeSelection, compareTo: CompareTo): TeamRead | null {
  const { items, team, comparedWith, currency } = mockRankings(salon, selection, compareTo);
  if (!items.length) return null;

  const change = (item: { revenue: number; previousRevenue: number }) => item.revenue - item.previousRevenue;
  const delta = computeDelta({ value: team.revenue, previousValue: team.previousRevenue, higherIsBetter: true, unit: 'currency' });
  const byChange = [...items].sort((a, b) => change(b) - change(a));
  const mover = delta?.direction === 'down' ? byChange[byChange.length - 1]! : byChange[0]!;
  const fell = mover.away && delta?.direction === 'down' ? ` ${firstNameOf(mover.stylist.displayName)} was away for part of it.` : '';
  const moved = !delta
    ? null
    : delta.direction === 'flat'
      ? `Team revenue held steady ${comparedWith}.`
      : `${firstNameOf(mover.stylist.displayName)} ${delta.direction === 'up' ? 'did most to lift revenue, up' : 'had the biggest fall, down'} ${formatGoal(Math.round(Math.abs(change(mover))), 'currency', currency)} ${comparedWith}.${fell}`;

  const ratio = (item: StylistRanking) => (item.goal ? item.revenue / item.goal : Infinity);
  /** Against the hours they were there. Nobody away the whole time is someone to start with. */
  const fairRatio = (item: StylistRanking) => (item.present ? ratio(item) / item.present : Infinity);
  const withGoals = items.filter((item) => item.goal);
  const reached = withGoals.filter((item) => ratio(item) >= 1).length;
  const goals = !withGoals.length
    ? null
    : reached === withGoals.length
      ? 'Everyone reached their revenue goal.'
      : reached === 0
        ? 'Nobody reached their revenue goal.'
        : `${reached} of ${withGoals.length} reached their revenue goal.`;

  // Whoever is furthest from their own goal, or sold least when there are no goals.
  const first = withGoals.length ? [...withGoals].sort((a, b) => fairRatio(a) - fairRatio(b))[0]! : items[items.length - 1]!;
  const report = mockStylistReport(salon, first.stylist.id, selection, compareTo);
  if (!report) return null;
  const firstName = firstNameOf(first.stylist.displayName);
  const share = formatOfGoal(first.revenue, first.goal && first.goal * (first.present ?? 1));
  return {
    body: [moved, goals].filter(Boolean).join(' '),
    nextStep: `Start with ${firstName}${share ? `, at ${share} of goal${first.away ? ' for the hours worked' : ''}` : ''}. ${report.read.nextStep}`,
    stylistId: first.stylist.id,
    firstName,
    question: stylistQuestions(report)[0]!,
  };
}

export function stylistQuestions(report: StylistReport): string[] {
  const name = firstNameOf(report.stylist.displayName);
  return [
    `What should ${name} work on first?`,
    `How does ${name} compare with the team?`,
    `What should I say to ${name}?`,
  ];
}

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
const LEAST_VISITS = KPI_KNOWLEDGE.REBOOKING_RATE.sample?.few ?? 0;

/** `recent` is the stylist's last four finished weeks. */
export function mockStylistAsk(question: string, report: StylistReport, rankings: StylistRanking[], recent: () => Records, shown: () => Records): StellaReply {
  const name = firstNameOf(report.stylist.displayName);
  const q = question.toLowerCase();
  const show = (kpi: PulseKpi) => formatKpiValue(kpi.value, kpi.unit, report.currency);
  const goal = (kpi: PulseKpi) => formatGoal(kpi.target, kpi.unit, report.currency);
  const { read } = report;
  const join = (...parts: Array<string | null>) => parts.filter(Boolean).join(' ');
  const few = report.clients.visits < LEAST_VISITS ? `${count(report.clients.visits, 'visit')} ${periodWords(report.label)}, so it’s too early to tell.` : null;
  /** Said beside a number that time away brings down. */
  const away = (key: KpiKey) => {
    if (!report.away || (key !== 'REVENUE' && key !== 'UTILISATION') || report.reads[key].summary.includes('was away')) return null;
    return key === 'UTILISATION' ? `${report.away.text} ${report.away.effect}` : report.away.text;
  };
  const followUps = () => stylistQuestions(report).filter((item) => item.toLowerCase() !== q);
  const known = answerKnown({
    question,
    open: null,
    team: rankings.map((item) => firstNameOf(item.stylist.displayName)),
    currency: report.currency,
    when: periodWords(report.label),
    person: name,
    kpiFor: (key) => report.kpis.find((item) => item.key === key) ?? null,
    records: shown,
    recent,
    start: () => join(few, read.headline, read.nextStep),
    followUps,
  });
  if (known) return known;

  const asked = report.kpis.find((kpi) => kpi.key === matchKpi(question));
  const kpi = asked ?? report.kpis.find((item) => item.key === report.read.kpi) ?? report.kpis[0]!;
  const evidence = (facts: StylistKpiRead['facts']) => (facts[0] ? `${facts[0].title} (${facts[0].detail}).` : null);

  let answer: string;
  if (q.includes('compare') || q.includes('team')) {
    const mine = rankings.find((item) => item.stylist.id === report.stylist.id);
    const place = mine ? rankings.filter((item) => item.revenue > mine.revenue).length : 0;
    const share = Math.round((mine?.share ?? 0) * 100);
    const ofGoal = mine ? formatOfGoal(mine.revenue, mine.goal) : null;
    // Coming last mostly reflects hours and role, so it is left as a share.
    const last = place > 0 && place === rankings.length - 1;
    answer = join(
      few,
      ofGoal ? `${name} reached ${ofGoal} of their own revenue goal ${periodWords(report.label)}.` : null,
      last ? `They brought in ${share}% of team sales.` : `They came ${ORDINALS[place] ?? 'further down'} of ${rankings.length} for revenue, with ${share}% of team sales.`,
      'Hours and role affect that, so look at their own goal first.',
    );
  } else if (!asked && (q.includes('say') || q.includes('tell') || q.includes('talk'))) {
    const best = [...report.kpis].filter((item) => item.value !== null && item.target !== null).sort((a, b) => ratioOf(b) - ratioOf(a))[0];
    answer = join(
      best ? `Start with ${ratioOf(best) >= 1 ? 'what went well' : 'the number closest to goal'}: ${best.label.toLowerCase()} was ${show(best)} against ${goal(best)}.` : null,
      report.away?.text ?? null,
      best?.key === read.kpi ? null : `Then bring up ${kpi.label.toLowerCase()}, at ${show(kpi)} against ${goal(kpi)}.`,
      read.nextStep,
      'Ask what they have noticed first.',
    );
  } else if (asked) {
    const own = report.reads[asked.key as StylistGoalKey];
    answer = join(few, `${name}’s ${asked.label.toLowerCase()} was ${show(asked)} against ${goal(asked)}.`, correction(question, asked, report.currency, periodWords(report.label)) ?? (own.early ? null : own.moved), away(asked.key), own.summary || evidence(own.facts), own.nextStep);
  } else {
    answer = join(few, read.headline, read.moved, read.kpi === 'REVENUE' || read.kpi === 'UTILISATION' ? away(read.kpi) : (report.away?.text ?? null), read.summary || evidence(read.facts), read.nextStep, read.aside);
  }

  return {
    answer,
    highlights: [
      { label: kpi.label, value: show(kpi) },
      { label: 'Goal', value: goal(kpi) },
    ],
    followUps: followUps(),
  };
}
