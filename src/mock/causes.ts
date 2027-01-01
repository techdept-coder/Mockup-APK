import { KPI_KNOWLEDGE } from '../knowledge';
import { addDays, dayCount, formatSpan, utcToday } from '../lib/dates';
import { computeDelta, formatChairHours, formatGapToGoal, formatGoal } from '../lib/format';
import type { Absence, KpiBreakdownData, KpiKey, PulseKpi, ShiftRecord, VisitRecord } from '../lib/types';
import { BLOCK_STEP, awayBefore, awayEffect, awayLabel, hoursText, withoutAway } from './timeOff';

type Dimension = 'stylist' | 'service' | 'source' | 'weekday' | 'client';

export interface CauseFact {
  title: string;
  detail: string;
  tone: 'good' | 'bad' | 'neutral';
  /** The product sales behind a move in retail: "$493, was $210". */
  amounts?: string;
}

/** Who or what moved a number, as a row to glance at. */
export interface CauseMover {
  label: string;
  now: string;
  /** Null when where it stands matters more than how it moved. `rank` then says why it is listed. */
  before: string | null;
  rank: 'Largest opportunity' | 'Highest' | 'Most' | null;
  /** A stylist, so someone to talk to, rather than a service, day or booking type. */
  stylist: boolean;
}

/** What sits behind a KPI's change, found by comparing the records in both periods. */
export interface StellaCause {
  sentence: string;
  /** The same point without the numbers, for showing under the facts. */
  summary?: string;
  facts: CauseFact[];
  /** The one or two groups behind it. Left out when the records are too few, or no group stands out. */
  movers?: CauseMover[];
  nextStep: string;
  /** The stylist to talk to, and why. Null when the records are too few to single anyone out. */
  who: string | null;
  /** Set when there were not enough records to look for a cause. */
  tooFew?: boolean;
  /** Set when new clients haven't had time to return, so the number can't be judged yet. */
  early?: boolean;
  /** Set when time away is the main cause: "Kai was away Tue". */
  away?: string;
}

/** How long a first-time client has to come back before they count either way. */
export const RETURN_DAYS = KPI_KNOWLEDGE.NEW_CLIENT_RETENTION.waitDays ?? 0;

/** First-time clients who have all had the full time to return. */
export interface Settled {
  value: number;
  count: number;
  start: string;
  end: string;
}

/** Said when too many first-time clients are still inside those weeks to judge. Null when the number is fair. */
export function tooEarly(visits: Pick<VisitRecord, 'date' | 'firstVisit'>[]): string | null {
  const firsts = visits.filter((visit) => visit.firstVisit);
  const recent = firsts.filter((visit) => visit.date > addDays(utcToday(), -RETURN_DAYS)).length;
  if (!recent || recent / firsts.length <= 0.25) return null;
  const weeks = `${RETURN_DAYS / 7} weeks to return`;
  if (recent < firsts.length) return `It’s too early to judge. ${recent} of these ${firsts.length} new clients haven’t had ${weeks}.`;
  return `It’s too early to judge. ${recent === 1 ? 'This new client hasn’t' : `These ${recent} new clients haven’t`} had ${weeks}.`;
}

export const settledText = ({ value, count, start, end }: Settled) => `Of the ${count} from ${formatSpan(start, end)} who have, ${value.toFixed(1)}% came back.`;

/** Set when a fall in utilisation came from adding hours rather than losing bookings. */
export function rosterRise(now: ShiftRecord[], before: ShiftRecord[]): string | null {
  const minutes = (shifts: ShiftRecord[], field: 'bookedMinutes' | 'availableMinutes') => shifts.reduce((total, shift) => total + shift[field], 0);
  const added = minutes(now, 'availableMinutes') - minutes(before, 'availableMinutes');
  const held = minutes(now, 'bookedMinutes') >= minutes(before, 'bookedMinutes') * 0.98;
  return before.length && held && added >= 120 ? `${round1(added / 60)} more hours` : null;
}

export const ROSTER_STEP = 'Check the extra hours were needed. If not, move them to a busier day.';

/** Cancelled as a share of every booking that was either completed or cancelled. */
export function cancelledShare(records: Pick<KpiBreakdownData, 'visits' | 'cancellations'>): { cancelled: number; bookings: number; share: number } | null {
  const cancelled = records.cancellations.length;
  const bookings = records.visits.length + cancelled;
  return bookings ? { cancelled, bookings, share: (cancelled / bookings) * 100 } : null;
}

/** One record. A rate is the sum of `part` over the sum of `whole`; a count only uses `part`. */
interface Row {
  labels: Partial<Record<Dimension, string>>;
  part: number;
  whole: number;
}

interface Group {
  dimension: Dimension;
  label: string;
  now: { part: number; whole: number; rows: number };
  before: { part: number; whole: number; rows: number };
}

interface Finding {
  group: Group;
  /** How far this group alone moved the KPI, in the KPI's own unit. */
  effect: number;
  /** The part of that move beyond simply following the rest of the salon. */
  excess: number;
}

const EMPTY = { part: 0, whole: 0, rows: 0 };
const round1 = (value: number) => Math.round(value * 10) / 10;
const sum = (rows: Row[], field: 'part' | 'whole') => rows.reduce((total, row) => total + row[field], 0);
const rate = ({ part, whole }: { part: number; whole: number }) => (whole ? part / whole : 0);
const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString('en-AU')} ${count === 1 ? one : many}`;

function shortName(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  const last = parts.length > 1 ? parts[parts.length - 1] : undefined;
  return last ? `${parts[0]} ${last.charAt(0).toUpperCase()}.` : name;
}

/** "Kai" for "Kai N.", which reads better inside a sentence. */
function firstName(label: string): string {
  return label.split(' ')[0] ?? label;
}

const WEEKDAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

function weekdayOf(date: string): string {
  return WEEKDAYS[new Date(`${date}T00:00:00.000Z`).getUTCDay()]!;
}

const SOURCE_LABELS: Record<string, string> = {
  'Online booking': 'Online bookings',
  Phone: 'Phone bookings',
  'In salon': 'In-salon bookings',
};

function rowsFor(key: KpiKey, data: KpiBreakdownData): Row[] {
  if (key === 'AVERAGE_TICKET' || key === 'RETAIL_PERCENTAGE') {
    return data.transactions.map((bill) => {
      const retail = bill.lines.filter((line) => line.kind === 'RETAIL').reduce((total, line) => total + line.amount, 0);
      return {
        labels: {
          stylist: shortName(bill.stylistName),
          service: bill.lines.find((line) => line.kind === 'SERVICE')?.name,
          weekday: weekdayOf(bill.date),
        },
        part: key === 'AVERAGE_TICKET' ? bill.total : retail * 100,
        whole: key === 'AVERAGE_TICKET' ? 1 : bill.total,
      };
    });
  }
  if (key === 'UTILISATION') {
    return data.shifts.map((shift) => ({
      labels: { stylist: shortName(shift.stylistName), weekday: weekdayOf(shift.date) },
      part: shift.bookedMinutes * 100,
      whole: shift.availableMinutes,
    }));
  }
  if (key === 'CANCELLATIONS') {
    return data.cancellations.map((item) => ({
      labels: {
        stylist: shortName(item.stylistName),
        service: item.serviceName,
        source: SOURCE_LABELS[item.source],
        weekday: weekdayOf(item.date),
      },
      part: 1,
      whole: 0,
    }));
  }
  const visits = key === 'REBOOKING_RATE' ? data.visits : data.visits.filter((visit) => visit.firstVisit);
  return visits.map((visit) => ({
    labels: {
      stylist: shortName(visit.stylistName),
      service: visit.serviceName,
      source: SOURCE_LABELS[visit.source],
      weekday: weekdayOf(visit.date),
      ...(key === 'REBOOKING_RATE' ? { client: visit.firstVisit ? 'First-time clients' : 'Returning clients' } : {}),
    },
    part: key === 'NEW_CLIENTS' ? 1 : (key === 'REBOOKING_RATE' ? visit.rebooked : visit.retained) ? 100 : 0,
    whole: key === 'NEW_CLIENTS' ? 0 : 1,
  }));
}

function groupsOf(now: Row[], before: Row[], dimensions: Dimension[]): Group[] {
  const groups = new Map<string, Group>();
  for (const [side, rows] of [['now', now], ['before', before]] as const) {
    for (const row of rows) {
      for (const dimension of dimensions) {
        const label = row.labels[dimension];
        if (!label) continue;
        const id = `${dimension}:${label}`;
        const group = groups.get(id) ?? { dimension, label, now: { ...EMPTY }, before: { ...EMPTY } };
        group[side].part += row.part;
        group[side].whole += row.whole;
        group[side].rows += 1;
        groups.set(id, group);
      }
    }
  }
  // A dimension with a single group says nothing: it is the whole salon.
  return [...groups.values()].filter((group) => [...groups.values()].some((other) => other !== group && other.dimension === group.dimension));
}

function dimensionsFor(key: KpiKey, current: KpiBreakdownData, before: KpiBreakdownData): Dimension[] {
  const days = dayCount(current.start, current.end);
  const isCount = key === 'NEW_CLIENTS' || key === 'CANCELLATIONS';
  // Counts only compare weekdays when both periods hold the same number of each one.
  const weekdays = isCount ? days % 7 === 0 && days === dayCount(before.start, before.end) : days >= 7;
  const base: Dimension[] =
    key === 'UTILISATION'
      ? ['stylist']
      : key === 'AVERAGE_TICKET' || key === 'RETAIL_PERCENTAGE'
        ? ['stylist', 'service']
        : key === 'REBOOKING_RATE'
          ? ['stylist', 'service', 'client']
          : // The busiest person usually has the most cancellations, so a count says nothing about them.
            key === 'CANCELLATIONS'
            ? ['service', 'source']
            : ['stylist', 'service', 'source'];
  return weekdays ? [...base, 'weekday'] : base;
}

/** The groups that moved the KPI in the direction it went, the one that stands out most first. */
function findingsFor(groups: Group[], now: Row[], before: Row[], isCount: boolean, enough: (group: Group) => boolean, minShare: number): Finding[] {
  const total = { now: sum(now, 'part'), before: sum(before, 'part') };
  const whole = { now: sum(now, 'whole'), before: sum(before, 'whole') };
  const change = isCount ? total.now - total.before : total.now / whole.now - total.before / whole.before;
  return groups
    .filter(enough)
    .map((group) => {
      if (isCount) {
        const effect = group.now.part - group.before.part;
        return { group, effect, excess: effect - (total.before ? (group.before.part / total.before) * change : 0) };
      }
      const share = (group.now.whole / whole.now + group.before.whole / whole.before) / 2;
      const moved = rate(group.now) - rate(group.before);
      return { group, effect: share * moved, excess: share * (moved - change) };
    })
    .filter(({ effect, excess }) => {
      const sameWay = Math.sign(effect) === Math.sign(change) && Math.sign(excess) === Math.sign(change);
      return sameWay && (isCount ? Math.abs(effect) >= 2 : Math.abs(effect) >= Math.abs(change) * minShare);
    })
    .sort((a, b) => Math.abs(b.excess) - Math.abs(a.excess));
}

interface CauseOptions {
  /** For one stylist's records, where there is no team to compare them with. */
  single?: boolean;
  settled?: Settled | null;
  absences?: Absence[];
}

export function findCause(kpi: PulseKpi, current: KpiBreakdownData, previous: KpiBreakdownData, currency: string, options: CauseOptions = {}): StellaCause | null {
  return (kpi.key === 'UTILISATION' && awayCause(kpi, current, previous, currency, options)) || usualCause(kpi, current, previous, currency, options);
}

/** Looks at time away before anything else, then at what is left once it is taken out. Null when it makes no difference. */
function awayCause(kpi: PulseKpi, current: KpiBreakdownData, previous: KpiBreakdownData, currency: string, options: CauseOptions): StellaCause | null {
  const { absences = [], single } = options;
  const effect = awayEffect(kpi, current.shifts, previous.shifts, absences, dayCount(current.start, current.end));
  const earlier = awayBefore(kpi, current.shifts, previous.shifts, absences);
  if (!effect && !earlier) return null;

  const fair: PulseKpi = { ...kpi, value: effect?.value ?? kpi.value };
  const [now, before] = [
    { ...current, shifts: withoutAway(current.shifts, absences) },
    { ...previous, shifts: withoutAway(previous.shifts, absences) },
  ];
  const previousShifts = before.shifts.reduce((total, shift) => total + shift.availableMinutes, 0);
  fair.previousValue = kpi.previousValue === null || !previousShifts ? null : round1((before.shifts.reduce((total, shift) => total + shift.bookedMinutes, 0) / previousShifts) * 100);
  // Once time away is out, a fall can turn into a rise. The number on screen didn't rise, so only say where there is most room.
  if (computeDelta(fair)?.direction !== computeDelta(kpi)?.direction) fair.previousValue = fair.value;
  const rest = usualCause(fair, now, before, currency, options);
  if (!effect) {
    return rest && { ...rest, sentence: `${earlier} ${rest.sentence}`, summary: [earlier, rest.summary ?? rest.sentence].filter(Boolean).join(' ') };
  }

  const { away, part, leads, meetsGoal, value } = effect;
  const gap = formatGapToGoal(fair, currency);
  const fact: CauseFact = { title: awayLabel(away), detail: hoursText(away.minutes), tone: 'neutral' };
  if (leads) {
    const they = single ? 'they’d' : 'you’d';
    const standing = gap ? `Without that time, ${they} still be ${gap} below goal.` : kpi.target === null ? '' : `Without that time, ${they} be on goal.`;
    const open = now.shifts.reduce((total, shift) => total + Math.max(0, shift.availableMinutes - shift.bookedMinutes), 0);
    const fill = single ? `Have the front desk offer their open times to overdue clients. ${formatChairHours(open)} went unbooked.` : rest?.nextStep;
    return {
      sentence: effect.sentence,
      summary: single ? standing : ['That time still counts as open.', standing].filter(Boolean).join(' '),
      facts: [fact, { title: `${value.toFixed(1)}% without it`, detail: `Reads ${kpi.value!.toFixed(1)}% with it`, tone: 'neutral' }],
      nextStep: meetsGoal ? BLOCK_STEP : (fill ?? BLOCK_STEP),
      who: `No one. Time away explains ${part === 'main' ? 'most of the fall' : 'the gap to goal'}.`,
      away: awayLabel(away),
    };
  }
  const size = part === 'part' ? 'That is part of the fall.' : part === 'little' ? 'That is only a small part of the fall.' : '';
  const others = rest?.sentence ? `Leaving time away out, ${asContinued(rest.sentence)}` : '';
  return {
    ...rest,
    sentence: [effect.sentence, size, others].filter(Boolean).join(' '),
    summary: [effect.sentence, size, rest?.summary ?? ''].filter(Boolean).join(' '),
    facts: [...(rest?.facts.slice(0, 1) ?? []), fact],
    nextStep: rest?.nextStep || BLOCK_STEP,
    who: rest?.who ?? null,
  };
}

/** Joins a sentence on after a comma. A name keeps its capital. */
const asContinued = (sentence: string) => sentence.replace(/^(The|There|There’s|No|Every|Bookings|You)\b/, (word) => word.toLowerCase());

/** `single` is for one stylist's records, where there is no team to compare them with. */
function usualCause(
  kpi: PulseKpi,
  current: KpiBreakdownData,
  previous: KpiBreakdownData,
  currency: string,
  { single = false, settled = null }: CauseOptions,
): StellaCause | null {
  const others = single ? 'the rest' : 'the rest of the salon';
  const key = kpi.key;
  if (key === 'REVENUE' || kpi.value === null) return null;

  const isCount = kpi.unit === 'count';
  const now = rowsFor(key, current);
  const before = rowsFor(key, previous);
  const groups = groupsOf(now, before, dimensionsFor(key, current, previous));
  const few = KPI_KNOWLEDGE[key].sample?.few ?? 0;
  /** A person needs a full sample before their rate says anything about them. */
  const leastFor = ({ dimension }: Group) => (isCount || key === 'UTILISATION' ? 1 : dimension === 'stylist' ? few : 10);
  const enough = (group: Group) => isCount || (group.now.rows >= leastFor(group) && group.before.rows >= leastFor(group));

  const money = (value: number) => new Intl.NumberFormat('en-AU', { style: 'currency', currency }).format(value);
  const show = (value: number) => (isCount ? String(value) : key === 'AVERAGE_TICKET' ? money(value) : `${value.toFixed(1)}%`);
  const size = (value: number) =>
    isCount ? String(Math.abs(value)) : key === 'AVERAGE_TICKET' ? money(Math.abs(value)) : `${Math.abs(value).toFixed(1)} pts`;
  const valueOf = (side: Group['now']) => (isCount ? side.part : rate(side));
  const isBill = key === 'AVERAGE_TICKET';
  const noun = key === 'NEW_CLIENTS' ? 'new client' : key === 'CANCELLATIONS' ? 'cancellation' : key === 'NEW_CLIENT_RETENTION' ? 'first visit' : 'visit';

  const factFor = ({ group }: { group: Group }): CauseFact => {
    const moved = valueOf(group.now) - valueOf(group.before);
    return {
      title: `${group.label} ${moved > 0 ? 'up' : 'down'} ${size(moved)}`,
      detail: `${show(valueOf(group.now))}${isBill ? ' a bill' : ''}, was ${show(valueOf(group.before))}`,
      tone: moved > 0 === kpi.higherIsBetter ? 'good' : 'bad',
      ...(key === 'RETAIL_PERCENTAGE' ? { amounts: `${formatGoal(Math.round(group.now.part / 100), 'currency', currency)}, was ${formatGoal(Math.round(group.before.part / 100), 'currency', currency)}` } : {}),
    };
  };
  const levelFact = (group: Group, title: string): CauseFact => ({
    title,
    detail: `${show(valueOf(group.now))}${isBill ? ' a bill' : ''}`,
    tone: 'neutral',
  });

  const moverFor = (group: Group): CauseMover => ({ label: group.label, now: show(valueOf(group.now)), before: show(valueOf(group.before)), rank: null, stylist: group.dimension === 'stylist' });
  const levelFor = (group: Group, rank: CauseMover['rank']): CauseMover => ({ label: group.label, now: show(valueOf(group.now)), before: null, rank, stylist: group.dimension === 'stylist' });

  // Today's weakest groups, for steps when the KPI held steady or improved.
  const ranked = groups
    .filter((group) => (isCount ? group.now.part > 0 : group.now.rows >= leastFor(group)))
    .sort((a, b) => (isCount ? b.now.part - a.now.part : valueOf(a.now) - valueOf(b.now)));
  const stylistsRanked = ranked.filter((group) => group.dimension === 'stylist');

  // Without a team, the weakest service or day takes the place of the weakest stylist.
  const weakestFirst = isCount || single ? ranked : stylistsRanked;

  const stepFor = (group: Group): string => stepForGroup(key, group, current, single);

  const early = key === 'NEW_CLIENT_RETENTION' ? tooEarly(current.visits) : null;
  if (early) {
    return {
      sentence: [early, settled ? settledText(settled) : ''].filter(Boolean).join(' '),
      summary: early,
      facts: settled ? [{ title: `${settled.value.toFixed(1)}% came back`, detail: `First-timers, ${formatSpan(settled.start, settled.end)}`, tone: 'neutral' }] : [],
      nextStep: checkInStep(current.visits),
      who: 'No one yet.',
      tooFew: true,
      early: true,
    };
  }

  const tooFew = isCount ? now.length + before.length < 6 : key !== 'UTILISATION' && (now.length < few || before.length < few);
  const delta = computeDelta(kpi);
  const direction = delta?.direction ?? (isCount && kpi.value > 0 ? 'up' : 'flat');

  if (isCount && !now.length && !before.length) {
    return { sentence: `No ${noun}s in either period.`, facts: [], nextStep: 'Nothing to act on here yet.', who: null };
  }
  if (tooFew) {
    const visits = key === 'AVERAGE_TICKET' || key === 'RETAIL_PERCENTAGE' ? 'bill' : noun;
    return {
      sentence: `${plural(now.length, visits)} against ${before.length} before. That is too few to point to one cause.`,
      facts: [],
      nextStep: smallStep(key, current, single),
      who: null,
      tooFew: true,
    };
  }

  const findings = direction === 'flat' ? [] : findingsFor(groups, now, before, isCount, enough, single ? 0.25 : 0.15);
  const main = findings[0];
  const support = supportFact(key, current, previous, currency);
  const improved = delta ? delta.isGood : (direction === 'up') === kpi.higherIsBetter;
  const who = whoFor();

  function whoFor(): string | null {
    if (key === 'CANCELLATIONS') return cancelledWho(current, few);
    if (isCount) {
      const top = stylistsRanked[0];
      return top ? `${firstName(top.label)} saw the most, with ${top.now.part} of ${plural(sum(now, 'part'), noun)}.` : null;
    }
    const mover = findings.find(({ group }) => group.dimension === 'stylist')?.group;
    if (mover && !improved) {
      const moved = `, who went from ${show(valueOf(mover.before))} to ${show(valueOf(mover.now))}`;
      return `Start with ${firstName(mover.label)}${mover === main?.group ? '' : moved}.`;
    }
    if (isBill) return 'No one stands out. Colour and cutting bills differ, so compare each person with their own past.';
    const weakest = stylistsRanked[0];
    if (!weakest) return `No one has had ${few} ${key === 'NEW_CLIENT_RETENTION' ? 'first visits' : key === 'RETAIL_PERCENTAGE' ? 'bills' : 'visits'} yet, so it’s too early to name anyone.`;
    // With no main cause, the answer goes on to say how much room there is.
    return main ? `Start with ${firstName(weakest.label)}. There’s most room there, at ${show(valueOf(weakest.now))}.` : `Start with ${firstName(weakest.label)}.`;
  }

  const sameDays = dayCount(current.start, current.end) === dayCount(previous.start, previous.end);
  const added = key === 'UTILISATION' && direction === 'down' && sameDays ? rosterRise(current.shifts, previous.shifts) : null;
  if (added) {
    return { sentence: `Bookings held. You rostered ${added}.`, facts: support ? [support] : [], nextStep: ROSTER_STEP, who: 'No one. The roster grew and bookings held.' };
  }

  if (key === 'AVERAGE_TICKET' && direction === 'down') {
    const mix = smallerWork(now, before);
    if (mix) {
      return {
        sentence: `The work changed, not the prices. ${mix.label} went from ${mix.before}% to ${mix.now}% of bills.`,
        summary: 'The work changed, not the prices.',
        facts: [{ title: `${mix.label} ${mix.now}% of bills`, detail: `Was ${mix.before}%`, tone: 'neutral' }, ...(support ? [support] : [])],
        nextStep: 'Leave prices alone, and look again next period.',
        who: 'No one. The work changed, not the prices.',
      };
    }
  }

  const sales = key === 'RETAIL_PERCENTAGE' && direction !== 'flat' && sameDays ? retailSales(current, previous) : null;
  if (sales) {
    const share = `That moved because services ${direction === 'down' ? 'grew' : 'fell'}.`;
    if (sales.held) {
      return {
        sentence: `Product sales held at ${formatGoal(sales.now, 'currency', currency)}. ${share}`,
        summary: `Product sales held. ${share}`,
        facts: [{ title: 'Product sales held', detail: `${formatGoal(sales.now, 'currency', currency)}, was ${formatGoal(sales.before, 'currency', currency)}`, tone: 'neutral' }],
        nextStep: direction === 'down' ? 'Leave it. Product sales held and services grew.' : 'Look at services first. That is what changed.',
        who: 'No one. Product sales held.',
      };
    }
  }

  const share = key === 'CANCELLATIONS' ? cancelledShare(current) : null;
  const shareBefore = key === 'CANCELLATIONS' ? cancelledShare(previous) : null;
  const ofBookings = share ? `In all, ${share.cancelled} of ${share.bookings.toLocaleString('en-AU')} bookings were cancelled, or ${share.share.toFixed(1)}%.` : '';
  if (share && shareBefore && direction === 'up' && share.bookings > shareBefore.bookings && share.share - shareBefore.share < 0.5) {
    return {
      sentence: `${ofBookings} It was ${shareBefore.share.toFixed(1)}% before, so the share is about the same.`,
      summary: 'You had more bookings, so more were cancelled.',
      facts: support ? [support] : [],
      nextStep: 'Leave it. You had more bookings, so more were cancelled.',
      who,
    };
  }

  if (!main) {
    // Steady, or everyone moved together: say so, then show where the biggest gap is now.
    const spread = direction === 'flat' ? '' : `The ${direction === 'up' ? 'rise' : 'fall'} was spread out, with no single cause.`;
    const top = isCount ? ranked[0] : (stylistsRanked[0] ?? ranked[0]);
    // A blow dry is meant to cost less than a colour, so bills of different kinds are never ranked against each other.
    if (!top || isBill) {
      return { sentence: [ofBookings, spread].filter(Boolean).join(' ') || 'No service or day stands out.', facts: support ? [support] : [], nextStep: smallStep(key, current, single), who };
    }
    if (isCount) {
      const total = sum(now, 'part');
      return {
        sentence: [ofBookings, spread, `${top.label} made up the most, with ${top.now.part} of ${plural(total, noun)}.`].filter(Boolean).join(' '),
        facts: [levelFact(top, `Most: ${top.label}`), ...(support ? [support] : [])],
        movers: [levelFor(top, 'Most')],
        nextStep: key === 'CANCELLATIONS' || !improved ? stepFor(top) : keepStep(top),
        who,
      };
    }
    const peers = ranked.filter((group) => group.dimension === top.dimension);
    const best = peers[peers.length - 1]!;
    const gap = valueOf(best.now) - valueOf(top.now);
    if (single && kpi.unit === 'percent' && gap < 5) {
      const open = Math.max(0, sum(now, 'whole') - sum(now, 'part') / 100);
      return {
        sentence: [spread, key === 'UTILISATION' ? 'Every day was about the same.' : 'No service or day stands out.'].filter(Boolean).join(' '),
        facts: support ? [support] : [],
        nextStep: key === 'UTILISATION' ? `Have the front desk offer open times to overdue clients. ${formatChairHours(open)} went unbooked.` : stepFor(top),
        who,
      };
    }
    if (gap <= 0) return { sentence: spread, facts: support ? [support] : [], nextStep: stepFor(top), who };
    return {
      sentence: [spread, `There’s most room with ${top.label}, at ${show(valueOf(top.now))}. ${best.label} is at ${show(valueOf(best.now))}.`].filter(Boolean).join(' '),
      summary: spread,
      facts: [levelFact(top, `Most room: ${top.label}`), levelFact(best, `Highest: ${best.label}`)],
      movers: [levelFor(top, 'Largest opportunity'), levelFor(best, 'Highest')],
      nextStep: stepFor(top),
      who,
    };
  }

  const move = direction === 'up' ? 'rise' : 'fall';
  const { group, effect } = main;
  const opening = `${group.label} went from ${show(valueOf(group.before))} to ${show(valueOf(group.now))}${isBill ? ' a bill' : ''}.`;
  let weight: string;
  if (isCount) {
    const change = now.length - before.length;
    const rest = change - effect;
    const all = Math.abs(change);
    if (rest === 0) weight = `is the whole ${move}.`;
    else if (Math.sign(rest) === Math.sign(change)) weight = `is ${Math.abs(effect)} of the ${all} ${change > 0 ? 'extra' : 'fewer'} ${noun}s.`;
    else weight = `outweighs ${others}, which ${rest > 0 ? 'rose' : 'fell'} by ${Math.abs(rest)}.`;
  } else {
    const change = rate({ part: sum(now, 'part'), whole: sum(now, 'whole') }) - rate({ part: sum(before, 'part'), whole: sum(before, 'whole') });
    const portion = effect / change;
    if (portion > 1.05) weight = `outweighs the whole ${move}, and ${others} went the other way.`;
    else if (portion >= 0.95) weight = `accounts for the whole ${move}.`;
    else weight = `accounts for about ${Math.round(portion * 100)}% of the ${move}.`;
  }
  const named = group.dimension === 'stylist' || group.dimension === 'weekday' ? group.label : group.label.toLowerCase();
  const inDollars = sales ? `Product sales went from ${formatGoal(sales.before, 'currency', currency)} to ${formatGoal(sales.now, 'currency', currency)}.` : '';
  const sentence = [ofBookings, inDollars, opening, `That ${weight}`].filter(Boolean).join(' ');
  const summary = `The ${direction === 'up' ? 'gain' : 'drop'} for ${named} ${weight}`;

  // The second fact looks at the change from another side: how it happened, or another group that moved.
  const second = support ?? (() => {
    const other = findings.find((item) => item.group.dimension !== group.dimension);
    return other ? factFor(other) : null;
  })();

  const movers = [moverFor(group)];
  // Beside a service, day or booking type, the person to talk to about it.
  if (!improved && group.dimension !== 'stylist' && !isBill && key !== 'CANCELLATIONS') {
    const mover = findings.find((item) => item.group.dimension === 'stylist')?.group;
    const weakest = stylistsRanked[0];
    if (mover) movers.push(moverFor(mover));
    else if (weakest) movers.push(levelFor(weakest, isCount ? 'Most' : 'Largest opportunity'));
  }

  let nextStep: string;
  if (!improved) nextStep = stepFor(group);
  else if (key === 'NEW_CLIENTS') nextStep = keepStep(group);
  else if (isBill) nextStep = smallStep(key, current, single);
  else if (!isCount && group.dimension === 'stylist') nextStep = `Ask ${firstName(group.label)} what changed with ${KEPT[key]}, then share it with the team.`;
  else {
    const weakest = weakestFirst[0];
    nextStep = weakest ? stepFor(weakest) : smallStep(key, current, single);
  }

  return { sentence, summary, facts: [factFor(main), ...(second ? [second] : [])], movers, nextStep, who };
}

/** For "what changed with retail". */
const KEPT: Partial<Record<KpiKey, string>> = { REBOOKING_RATE: 'rebooking', NEW_CLIENT_RETENTION: 'first visits', UTILISATION: 'their bookings', RETAIL_PERCENTAGE: 'retail' };

/** A bigger share of small jobs, when that explains most of a lower average bill. */
function smallerWork(now: Row[], before: Row[]): { label: string; now: number; before: number } | null {
  const byService = (rows: Row[]) => {
    const found = new Map<string, { share: number; average: number }>();
    for (const label of new Set(rows.map((row) => row.labels.service ?? 'Product only'))) {
      const own = rows.filter((row) => (row.labels.service ?? 'Product only') === label);
      found.set(label, { share: own.length / rows.length, average: sum(own, 'part') / own.length });
    }
    return found;
  };
  const [is, was] = [byService(now), byService(before)];
  const average = sum(before, 'part') / before.length;
  const fell = sum(now, 'part') / now.length - average;
  const expected = [...is].reduce((total, [label, { share, average: own }]) => total + share * (was.get(label)?.average ?? own), 0);
  if (fell >= 0 || (expected - average) / fell < 0.6) return null;
  const grew = [...is]
    .filter(([, item]) => item.average < average)
    .map(([label, { share }]) => ({ label, now: Math.round(share * 100), before: Math.round((was.get(label)?.share ?? 0) * 100) }))
    .sort((a, b) => b.now - b.before - (a.now - a.before))[0];
  return grew && grew.now - grew.before >= 3 ? grew : null;
}

/** Product sales in dollars. The share can move only because services did. */
function retailSales(current: KpiBreakdownData, previous: KpiBreakdownData): { now: number; before: number; held: boolean } {
  const of = (data: KpiBreakdownData) =>
    data.transactions.reduce((total, bill) => total + bill.lines.filter((line) => line.kind === 'RETAIL').reduce((all, line) => all + line.amount, 0), 0);
  const [now, before] = [of(current), of(previous)];
  return { now: Math.round(now), before: Math.round(before), held: before > 0 && Math.abs(now - before) / before <= 0.03 };
}

/** Who to talk to about cancellations, by share of their own bookings. */
function cancelledWho(current: KpiBreakdownData, few: number): string {
  const all = cancelledShare(current);
  const name = (row: { stylistName: string }) => firstName(row.stylistName);
  const team = [...new Set([...current.visits, ...current.cancellations].map(name))]
    .map((who) => ({ who, own: cancelledShare({ visits: current.visits.filter((row) => name(row) === who), cancellations: current.cancellations.filter((row) => name(row) === who) })! }))
    .filter(({ own }) => own.bookings >= few)
    .sort((a, b) => b.own.share - a.own.share);
  const top = team[0];
  if (!all || !top) return 'It’s too early to name anyone. The busiest person often has the most.';
  if (top.own.share - all.share < 2) return 'No one stands out. The busiest person often has the most.';
  return `Start with ${top.who}. ${top.own.cancelled} of their ${top.own.bookings} bookings were cancelled, or ${top.own.share.toFixed(1)}%.`;
}

function checkInStep(visits: VisitRecord[]): string {
  const waiting = visits.filter((visit) => visit.firstVisit && !visit.retained).length;
  if (!waiting) return 'Leave it for now. Every first-timer has returned or booked.';
  return waiting === 1 ? 'Check in with the first-timer who has no next visit.' : `Check in with the ${waiting} first-timers who have no next visit.`;
}

/** How the change happened, for KPIs made of two parts. */
function supportFact(key: KpiKey, current: KpiBreakdownData, previous: KpiBreakdownData, currency: string): CauseFact | null {
  const money = (value: number) => new Intl.NumberFormat('en-AU', { style: 'currency', currency }).format(Math.abs(value));
  const way = (value: number) => (value > 0 ? 'up' : 'down');
  const bills = (data: KpiBreakdownData) => {
    const sales = data.transactions.map((bill) =>
      bill.lines.filter((line) => line.kind === 'RETAIL').reduce((total, line) => total + line.amount, 0),
    );
    const retail = sales.reduce((total, amount) => total + amount, 0);
    const withRetail = sales.filter((amount) => amount > 0).length;
    const count = Math.max(1, data.transactions.length);
    const all = data.transactions.reduce((total, bill) => total + bill.total, 0);
    return { service: (all - retail) / count, retail: retail / count, attach: (withRetail / count) * 100, sale: withRetail ? retail / withRetail : 0 };
  };

  if (key === 'AVERAGE_TICKET') {
    const [a, b] = [bills(current), bills(previous)];
    const service = a.service - b.service;
    const retail = a.retail - b.retail;
    const [name, moved, other, otherMoved] =
      Math.abs(service) >= Math.abs(retail) ? (['Services', service, 'Products', retail] as const) : (['Products', retail, 'Services', service] as const);
    return {
      title: `${name} ${way(moved)} ${money(moved)} a bill`,
      detail: Math.abs(otherMoved) < 0.05 ? `${other} steady` : `${other} ${way(otherMoved)} ${money(otherMoved)}`,
      tone: 'neutral',
    };
  }
  if (key === 'RETAIL_PERCENTAGE') {
    const [a, b] = [bills(current), bills(previous)];
    const attach = b.attach ? (a.attach - b.attach) / b.attach : 0;
    const sale = b.sale ? (a.sale - b.sale) / b.sale : 0;
    return Math.abs(attach) > Math.abs(sale)
      ? { title: `${Math.round(a.attach)}% of bills had a product`, detail: `Was ${Math.round(b.attach)}%`, tone: 'neutral' }
      : { title: `Product sales ${way(sale)} ${money(a.sale - b.sale)} each`, detail: `${money(a.sale)}, was ${money(b.sale)}`, tone: 'neutral' };
  }
  if (key === 'CANCELLATIONS') {
    const [now, before] = [cancelledShare(current), cancelledShare(previous)];
    return now ? { title: `${now.share.toFixed(1)}% of bookings`, detail: `${now.cancelled} of ${now.bookings.toLocaleString('en-AU')}${before ? `, was ${before.share.toFixed(1)}%` : ''}`, tone: 'neutral' } : null;
  }
  if (key === 'UTILISATION') {
    const hours = (data: KpiBreakdownData, field: 'bookedMinutes' | 'availableMinutes') =>
      round1(data.shifts.reduce((total, shift) => total + shift[field], 0) / 60);
    const booked = round1(hours(current, 'bookedMinutes') - hours(previous, 'bookedMinutes'));
    const open = round1(hours(current, 'availableMinutes') - hours(previous, 'availableMinutes'));
    return {
      title: booked === 0 ? 'Same booked hours' : `${Math.abs(booked)} ${booked > 0 ? 'more' : 'fewer'} booked hours`,
      detail: open === 0 ? 'Rostered hours unchanged' : `Rostered hours ${way(open)} ${Math.abs(open)}`,
      tone: 'neutral',
    };
  }
  return null;
}

/** The step for the group behind the problem, with the numbers that make it concrete. */
function stepForGroup(key: KpiKey, group: Group, current: KpiBreakdownData, single: boolean): string {
  const { dimension, label } = group;
  const name = firstName(label);
  const lower = label.toLowerCase();
  const isStylist = dimension === 'stylist';

  switch (key) {
    case 'REBOOKING_RATE': {
      const missed = Math.round(group.now.whole - group.now.part / 100);
      const left = `${missed} of ${group.now.whole} visits left without a booking.`;
      const ask = single ? 'Name' : 'Ask the team to name';
      if (isStylist) return `Ask ${name} to name the next date before each client leaves the chair. ${left}`;
      if (dimension === 'client') return `${ask} the next date with ${lower} before they leave the chair. ${left}`;
      if (dimension === 'weekday') return `On ${label}, ${ask.toLowerCase()} the next date before each client leaves the chair. ${left}`;
      return `${ask} the next date at every ${lower} visit. ${left}`;
    }
    case 'NEW_CLIENT_RETENTION': {
      const waiting = Math.round(group.now.whole - group.now.part / 100);
      const clients = plural(waiting, 'first-time client');
      if (!waiting) return `Every first-time client here has returned or booked. ${single ? 'Keep doing the same.' : 'Do the same across the team.'}`;
      if (isStylist) return `Check in with ${name}’s ${clients} who ${waiting === 1 ? 'has' : 'have'} no next visit.`;
      if (dimension === 'service') return `Use each first ${lower} visit to plan the second one together.`;
      return `Check in with the ${clients} from ${dimension === 'weekday' ? label : lower} with no next visit.`;
    }
    case 'AVERAGE_TICKET':
      if (isStylist) return `Go through recent bills with ${name}. Check for extra colour or toner that wasn’t charged.`;
      if (dimension === 'weekday') return `Check recent bills from ${label} for extras that weren’t charged.`;
      return `Check recent ${lower} bills for extras that weren’t charged.`;
    case 'RETAIL_PERCENTAGE': {
      const bills = current.transactions.filter((bill) =>
        isStylist
          ? shortName(bill.stylistName) === label
          : dimension === 'weekday'
            ? weekdayOf(bill.date) === label
            : bill.lines.some((line) => line.kind === 'SERVICE' && line.name === label),
      );
      const without = bills.filter((bill) => !bill.lines.some((line) => line.kind === 'RETAIL' && line.amount > 0)).length;
      const none = `${without} of ${bills.length} bills had no product.`;
      if (isStylist) return `Ask ${name} to recommend one product for a problem the client names. ${none}`;
      return `Recommend one product for a problem the client names ${dimension === 'weekday' ? `on ${label}` : `at each ${lower}`}. ${none}`;
    }
    case 'UTILISATION': {
      const open = Math.max(0, group.now.whole - group.now.part / 100);
      return `Have the front desk offer ${isStylist ? `${name}’s open times` : `open times on ${label}`} to overdue clients. ${formatChairHours(open)} went unbooked.`;
    }
    case 'NEW_CLIENTS':
      if (label === 'Online bookings') return 'Check that online booking shows enough open times for a first visit.';
      if (label === 'Phone bookings') return 'Check for missed calls, and ring new enquiries back the same day.';
      if (label === 'In-salon bookings') return 'Ask regulars to bring a friend, and keep a few walk-in times free.';
      if (isStylist) return `Open more of ${name}’s times to first visits.`;
      if (dimension === 'weekday') return `Keep a few ${label.replace(/s$/, '')} times free for first visits.`;
      return `Check that new clients can book ${lower} online.`;
    case 'CANCELLATIONS':
      if (label === 'Online bookings') return 'Send online bookings a reminder two days before, while there is time to refill the slot.';
      if (label === 'Phone bookings') return 'Text a confirmation after every phone booking, then a reminder two days before.';
      if (label === 'In-salon bookings') return 'Send in-salon bookings a reminder two days before.';
      if (isStylist) return `Confirm ${name}’s bookings two days ahead, and offer any gaps to the waitlist.`;
      if (dimension === 'weekday') return `Confirm ${label.replace(/s$/, '')} bookings two days ahead, and offer any gaps to the waitlist.`;
      return `Confirm ${lower} bookings two days ahead, and offer any gaps to the waitlist.`;
    default:
      return '';
  }
}

/** When new clients are growing: do more of what brought them in. */
function keepStep({ dimension, label }: Group): string {
  const name = firstName(label);
  if (dimension === 'stylist') return `Keep some of ${name}’s times open for first visits, since that is where they are landing.`;
  if (dimension === 'weekday') return `Keep ${label.replace(/s$/, '')} times open for first visits, since that is when they are coming.`;
  if (dimension === 'service') return `Lead with ${label.toLowerCase()} when you promote to new clients.`;
  return `Keep first-visit times open for ${label.toLowerCase()}, since that is where they are coming from.`;
}

/** A step that still holds when there are too few records to single out a cause. */
function smallStep(key: KpiKey, current: KpiBreakdownData, single: boolean): string {
  if (key === 'NEW_CLIENT_RETENTION' || key === 'NEW_CLIENTS') return checkInStep(current.visits);
  if (key === 'REBOOKING_RATE' && current.visits.length) {
    const missed = current.visits.filter((visit) => !visit.rebooked).length;
    if (missed) return `${single ? 'Name' : 'Ask the team to name'} the next date before each client leaves the chair. ${missed} of ${plural(current.visits.length, 'visit')} left without one.`;
  }
  if (key === 'RETAIL_PERCENTAGE' && current.transactions.length) {
    const without = current.transactions.filter((bill) => !bill.lines.some((line) => line.kind === 'RETAIL' && line.amount > 0)).length;
    if (without) return `Recommend one product for a problem the client names. ${without} of ${plural(current.transactions.length, 'bill')} had none.`;
  }
  if (key === 'AVERAGE_TICKET' && current.transactions.length) {
    const plain = current.transactions.filter((bill) => bill.lines.length === 1).length;
    if (plain) return `Recommend one treatment that solves a problem the client names. ${plain} of ${plural(current.transactions.length, 'bill')} had one item.`;
  }
  if (key === 'CANCELLATIONS' && current.cancellations.length) {
    return 'Offer each cancelled time to the waitlist first.';
  }
  return single ? 'Look again after next week’s visits.' : 'Choose a longer range to see a pattern.';
}
