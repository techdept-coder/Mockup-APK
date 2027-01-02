import { comparedWords, dayCount, formatSpan, periodWords } from '../lib/dates';
import { computeDelta, formatGapToGoal, formatKpiValue, formatShortDay } from '../lib/format';
import { KPI_INFO } from '../lib/kpis';
import type { Absence, CompareTo, Comparison, Dashboard, DateWindow, KpiBreakdownData, KpiKey, PulseKpi, RevenueTransaction } from '../lib/types';
import type { CauseFact, CauseMover, StellaCause } from './causes';
import { answerKnown, correction, matchKpi, opening, type Asking } from './stellaKnowledge';
import type { TeamRead } from './stylists';
import { awayDuring, whoWasAway, withoutAway, type EmptyDay } from './timeOff';
import type { NewAbsence, TimeOffDraft } from './timeOffChat';

export interface StellaHighlight {
  label: string;
  value: string;
}

/** One sentence split around its key number, so the number can be coloured. */
export interface StellaHeadline {
  before: string;
  value: string | null;
  after: string;
  tone: 'good' | 'bad' | 'neutral';
}

export interface ReasonFact {
  title: string;
  detail: string;
}

/** Why revenue moved: what changed in the bills, then the service or retail that changed most. */
export interface StellaReason {
  bills: ReasonFact;
  biggest: ReasonFact & { fell: boolean };
  /** Whichever half moved revenue more. */
  part: 'bills' | 'spend';
  /** Both halves, with their numbers. */
  sentence: string;
  /** Who was away, when that explains most of the fewer bills. Already in the sentence. */
  away?: string;
  nextStep: string;
}

export interface StellaKpiRead {
  headline: string;
  body: string;
  /** The body without the numbers already shown in `facts`. */
  summary: string;
  nextStep: string;
  driver: string | null;
  /** What moved the number, as short facts. */
  facts: CauseFact[];
  /** The one or two people, services or days behind it, for showing as rows. */
  movers?: CauseMover[];
  who: string | null;
  /** New clients haven't had time to return, so the number can't be judged yet. */
  early?: boolean;
  /** Time away is the main cause: "Kai was away Tue". */
  away?: string;
}

export interface StellaReply {
  answer: string;
  highlights: StellaHighlight[];
  followUps: string[];
  /** Time off she would note, once the owner taps Save. */
  offer?: NewAbsence[];
  /** What she has understood so far, to hand back with the next message. */
  draft?: TimeOffDraft;
  /** A day with nothing booked, asked about after the answer. A call leaves it out, since it can't save. */
  emptyDay?: EmptyDay;
  /** The chat this answer belongs to. Null when Stella answered on the phone and the chat has no ID yet. */
  conversationId?: string | null;
}

export interface StellaAskContext {
  /** The chat on screen, so the answer follows from it. Omitted or null starts a new one. */
  conversationId?: string | null;
  /** Asked from the Pulse breakdown, about the salon's score. */
  bpm?: boolean;
  kpiKey?: KpiKey | null;
  focusDay?: string | null;
  /** Asks about one stylist's report instead of the whole salon. */
  stylistId?: string | null;
  /** Asked from Analytics, about its dates and filters, or one bar of its chart. */
  analytics?: { start?: string | null; end?: string | null; stylistId?: string | null } | null;
  /** Time off she is still asking about. */
  waiting?: TimeOffDraft | null;
}

function kpiOf(data: Pick<Dashboard, 'kpis'>, key: KpiKey): PulseKpi | undefined {
  return data.kpis.find((row) => row.key === key);
}

function furthestFromGoal(data: Dashboard): PulseKpi | null {
  const attention = data.attention
    .map((key) => kpiOf(data, key))
    .filter((kpi): kpi is PulseKpi => Boolean(kpi && kpi.value !== null && kpi.target !== null));
  if (attention[0]) return attention[0];
  return data.kpis.find((kpi) => kpi.status === 'BELOW' || kpi.status === 'WATCH') ?? data.kpis[0] ?? null;
}

function shortName(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  const first = parts[0] ?? name;
  const last = parts.length > 1 ? parts[parts.length - 1] : undefined;
  return last ? `${first} ${last.charAt(0).toUpperCase()}.` : first;
}

function topStylist(breakdown: KpiBreakdownData | null): { name: string; share: number } | null {
  const top = breakdown?.stylists[0];
  if (!top) return null;
  return { name: shortName(top.name), share: top.share };
}

export function mockStellaHeadline(data: Dashboard): StellaHeadline {
  const revenue = kpiOf(data, 'REVENUE');
  if (!revenue || revenue.value === null) {
    return { before: 'Your numbers aren’t in yet.', value: null, after: '', tone: 'neutral' };
  }

  const when = data.period.label === 'Custom' ? 'for this period' : data.period.label.toLowerCase();
  const delta = computeDelta(revenue);
  const lastYear = data.comparison && data.comparison.compareTo !== 'PREVIOUS';
  // "On last year" would be wrong when the dates themselves are last year, or older custom dates.
  const isRecent = data.period.label !== 'Last year' && data.period.label !== 'Custom';
  const scope = lastYear ? (isRecent ? 'on last year' : 'on the year before') : when;
  if (!delta) {
    return { before: 'Revenue is', value: formatKpiValue(revenue.value, revenue.unit, data.currency), after: `${when}.`, tone: 'neutral' };
  }
  if (delta.direction === 'flat') {
    return { before: `Revenue held steady ${scope}.`, value: null, after: '', tone: 'neutral' };
  }
  return {
    before: `Revenue ${delta.direction === 'up' ? 'rose' : 'fell'}`,
    value: delta.label.replace(/^[+-]/, ''),
    after: `${scope}.`,
    tone: delta.isGood ? 'good' : 'bad',
  };
}

export const LINE_NAMES: Record<string, string> = {
  'Cut & finish': 'Cuts',
  Colour: 'Colour',
  'Blow dry': 'Blow dries',
  Treatment: 'Treatments',
};

function salesByLine(transactions: RevenueTransaction[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const transaction of transactions) {
    for (const line of transaction.lines) {
      const name = line.kind === 'RETAIL' ? 'Retail' : (LINE_NAMES[line.name] ?? line.name);
      totals.set(name, (totals.get(name) ?? 0) + line.amount);
    }
  }
  return totals;
}

const partOf = (bills: number, billsBefore: number, spend: number, spendBefore: number): StellaReason['part'] =>
  Math.abs(spend / spendBefore - 1) > Math.abs(bills / billsBefore - 1) ? 'spend' : 'bills';

/** "85 bills, down from 90. Spend held at $98.53 a bill." The half that moved most comes first. */
function halves(bills: number, billsBefore: number, spend: number, spendBefore: number, currency: string): string {
  const show = (value: number) => formatKpiValue(Math.round(value * 100) / 100, 'currency', currency).replace(/\.00$/, '');
  const count = (n: number) => n.toLocaleString('en-AU');
  const billsText = bills === billsBefore ? `You had the same number of bills, ${count(bills)}.` : `You had ${count(bills)} bills, ${bills > billsBefore ? 'up' : 'down'} from ${count(billsBefore)}.`;
  const spendText = Math.abs(spend / spendBefore - 1) < 0.005 ? `Spend held at ${show(spend)} a bill.` : `Spend went from ${show(spendBefore)} to ${show(spend)} a bill.`;
  return partOf(bills, billsBefore, spend, spendBefore) === 'spend' ? `${spendText} ${billsText}` : `${billsText} ${spendText}`;
}

type Trading = Pick<KpiBreakdownData, 'transactions' | 'visits' | 'shifts'>;
type Dates = Pick<KpiBreakdownData, 'start' | 'end'>;

/** Works on the half of revenue that fell. When nothing fell, on the goal. */
function revenueStep(kpi: PulseKpi, part: StellaReason['part'], now: Trading, before: Trading, sameDays: boolean, away: { names: string } | null): string {
  const minutes = ({ shifts }: Trading, field: 'availableMinutes' | 'bookedMinutes') => shifts.reduce((total, shift) => total + shift[field], 0);
  const firsts = ({ visits }: Trading) => visits.filter((visit) => visit.firstVisit).length;
  const regulars = (data: Trading) => data.visits.length - firsts(data);
  if (computeDelta(kpi)?.direction === 'down') {
    if (away) return `Offer ${away.names} regulars another time.`;
    if (part === 'spend') return 'Check recent bills for extra colour or toner that wasn’t charged.';
    const cutHours = (minutes(before, 'availableMinutes') - minutes(now, 'availableMinutes')) / minutes(before, 'availableMinutes');
    const fewer = 1 - now.transactions.length / before.transactions.length;
    if (sameDays && cutHours > 0.02 && cutHours >= fewer * 0.8) return 'Check the roster first. Fewer hours were worked, so fewer clients could come in.';
    if (firsts(before) - firsts(now) > regulars(before) - regulars(now)) return 'Book a first visit on your own phone, to check it’s easy. New clients fell most.';
    return 'Have the front desk contact regulars who are overdue.';
  }
  if (kpi.target === null || kpi.value! >= kpi.target) return 'Keep doing what you’re doing.';
  const full = minutes(now, 'bookedMinutes') >= minutes(now, 'availableMinutes') * 0.85;
  return full ? 'Chairs are nearly full, so look at prices before adding hours.' : 'Have the front desk offer open times to overdue regulars first.';
}

/** Who was away, when that explains at least half of a fall in bills. She only says fewer hours were worked, never what it cost. */
function fewerHours(now: Trading & Dates, before: Trading & Dates, absences: Absence[]): { sentence: string; names: string } | null {
  const days = dayCount(now.start, now.end);
  const away = awayDuring(now.shifts, absences, days);
  const fewer = 1 - now.transactions.length / before.transactions.length;
  if (!away || fewer <= 0 || days !== dayCount(before.start, before.end)) return null;
  const hours = (shifts: Trading['shifts']) => withoutAway(shifts, absences).reduce((total, shift) => total + shift.availableMinutes, 0);
  const [worked, earlier] = [hours(now.shifts), hours(before.shifts)];
  if (!earlier || 1 - worked / earlier < fewer * 0.5) return null;
  const names = away.people.length > 2 ? 'their' : away.people.map(({ name }) => `${name}’s`).join(' and ');
  return { sentence: `${whoWasAway(away.people, away.short)}, so fewer hours were worked.`, names };
}

/** Leads with whichever moved revenue more: the number of bills or the average spend. */
function billsFact(bills: number, billsBefore: number, spend: number, spendBefore: number): ReasonFact {
  const extra = bills - billsBefore;
  const count = Math.abs(extra).toLocaleString('en-AU');
  const billsText = extra === 0 ? 'Same number of bills' : `${count} ${extra > 0 ? 'more' : 'fewer'} bill${Math.abs(extra) === 1 ? '' : 's'}`;
  const change = Math.round(((spend - spendBefore) / spendBefore) * 1000) / 10;
  const moved = `${change > 0 ? 'up' : 'down'} ${Math.abs(change)}%`;

  if (Math.abs(change) < 0.5) return { title: billsText, detail: 'Average spend steady' };
  if (partOf(bills, billsBefore, spend, spendBefore) === 'spend') return { title: `Spend ${moved} a bill`, detail: billsText };
  return { title: billsText, detail: `Average spend ${moved}` };
}

export function mockRevenueReason(data: Pick<Dashboard, 'kpis' | 'currency'>, current: Trading & Dates, before: Trading & Dates, absences: Absence[] = []): StellaReason | null {
  const revenue = kpiOf(data, 'REVENUE');
  const delta = revenue ? computeDelta(revenue) : null;
  if (!delta || !revenue?.value || !revenue.previousValue || !current.transactions.length || !before.transactions.length) return null;

  const now = salesByLine(current.transactions);
  const then = salesByLine(before.transactions);
  const changes = [...new Set([...now.keys(), ...then.keys()])]
    .map((name) => ({ name, amount: (now.get(name) ?? 0) - (then.get(name) ?? 0) }))
    .sort((a, b) => a.amount - b.amount);
  const fell = changes[0]!;
  const rose = changes[changes.length - 1]!;
  const money = (amount: number) =>
    new Intl.NumberFormat('en-AU', { style: 'currency', currency: data.currency, maximumFractionDigits: 0 }).format(Math.abs(amount));

  const up = `${rose.name} up ${money(rose.amount)}`;
  const down = `${fell.name} down ${money(fell.amount)}`;
  let biggest: StellaReason['biggest'];
  if (delta.direction === 'down') biggest = { title: down, detail: 'Fell most', fell: true };
  else if (delta.direction === 'up') biggest = { title: up, detail: 'Grew most', fell: false };
  else if (rose.amount > 0 && fell.amount < 0) biggest = { title: up, detail: down, fell: false };
  else biggest = { title: 'No big changes', detail: 'Across services and retail', fell: false };

  const counts = [current.transactions.length, before.transactions.length] as const;
  const spend = [revenue.value / counts[0], revenue.previousValue / counts[1]] as const;
  const part = partOf(...counts, ...spend);
  const away = delta.direction === 'down' && part === 'bills' ? fewerHours(current, before, absences) : null;
  return {
    bills: billsFact(...counts, ...spend),
    biggest,
    part,
    sentence: [halves(...counts, ...spend, data.currency), away?.sentence].filter(Boolean).join(' '),
    away: away?.sentence,
    nextStep: revenueStep(revenue, part, current, before, dayCount(current.start, current.end) === dayCount(before.start, before.end), away),
  };
}

/** Spelled out only for last-year comparisons. The previous period is what people assume. */
function comparedWith(data: Dashboard): string {
  if (data.comparison?.compareTo === 'LAST_YEAR_DATE') return ', compared with the same dates a year earlier';
  if (data.comparison?.compareTo === 'LAST_YEAR_WEEKDAY') return ', compared with the same weekdays a year earlier';
  return '';
}

/** "this week", "on Fri, 20 Nov" or "for 1 – 7 Nov", to finish a sentence. */
export function periodPhrase(label: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(label)) return `on ${formatShortDay(label)}`;
  if (label === 'Custom') return 'for this period';
  if (/^(today|yesterday|this |last )/i.test(label)) return label.toLowerCase();
  return `for ${label}`;
}

export function mockStellaKpiRead(
  kpi: PulseKpi,
  data: Dashboard,
  periodLabel: string,
  cause: StellaCause | null,
  reason: StellaReason | null = null,
): StellaKpiRead {
  const currency = data.currency;
  const delta = computeDelta(kpi);
  const when = periodPhrase(periodLabel);
  const movement = delta
    ? delta.direction === 'flat'
      ? 'held steady'
      : `${delta.direction === 'up' ? 'rose' : 'fell'} ${delta.label.replace(/^[+-]/, '')}`
    : `${kpi.unit === 'count' ? 'came to' : 'is'} ${formatKpiValue(kpi.value, kpi.unit, currency)}`;
  const headline = `${kpi.label} ${movement} ${when}${delta ? comparedWith(data) : ''}.`;

  if (kpi.value === null) {
    return {
      headline: `${kpi.label} isn’t in yet.`,
      body: '',
      summary: '',
      nextStep: 'Add your numbers to see what is moving it.',
      driver: null,
      facts: [],
      who: null,
    };
  }
  if (cause) {
    return { headline, body: cause.sentence, summary: cause.summary ?? cause.sentence, nextStep: cause.nextStep, driver: cause.away ?? cause.facts.find((fact) => fact.tone !== 'neutral')?.title ?? null, facts: cause.facts, movers: cause.movers, who: cause.who, early: cause.early, away: cause.away };
  }

  const gap = formatGapToGoal(kpi, currency);
  const goalBit = gap ? `You’re ${gap} short of goal.` : kpi.target !== null ? 'You’re on goal.' : '';
  if (!reason) {
    const body = [`${kpi.label} is at ${formatKpiValue(kpi.value, kpi.unit, currency)}.`, goalBit].filter(Boolean).join(' ');
    return { headline, body, summary: body, nextStep: 'Look at the number of bills first, then the average spend.', driver: null, facts: [], who: null };
  }
  const { bills, biggest } = reason;
  return {
    headline,
    body: [reason.sentence, goalBit].filter(Boolean).join(' '),
    summary: [reason.away, goalBit].filter(Boolean).join(' '),
    nextStep: reason.nextStep,
    driver: bills.title,
    facts: [
      { ...bills, tone: 'neutral' },
      { title: biggest.title, detail: biggest.detail, tone: delta?.direction === 'flat' ? 'neutral' : biggest.fell ? 'bad' : 'good' },
    ],
    who: null,
  };
}

export function whyQuestion(label: string): string {
  const name = label.toLowerCase();
  return /^(cancellations|new clients)$/.test(name) ? `Why are ${name} where they are?` : `Why is ${name} where it is?`;
}

export function concernQuestion(label: string): string {
  return `What should we do about ${label.toLowerCase()}?`;
}

/** For the revenue card on Pulse: "Why is revenue down?" */
export function revenueQuestion(data: Dashboard): string {
  const revenue = kpiOf(data, 'REVENUE');
  const direction = (revenue && computeDelta(revenue)?.direction) ?? 'down';
  return `Why is revenue ${direction === 'flat' ? 'steady' : direction}?`;
}

/**
 * For the revenue card on Pulse, with the dates and what they're compared with, so Stella answers about what's on
 * screen: "Why is revenue down 8% this week so far (28 Dec 2026 – 1 Jan 2027, $13,974) compared with the same days last
 * week (21 – 25 Dec 2026, $15,195)?"
 */
export function revenueQuestionOn(data: Dashboard, range: DateWindow, compareTo: CompareTo, comparison: Comparison, soFar: boolean): string {
  const revenue = kpiOf(data, 'REVENUE');
  const delta = revenue && computeDelta(revenue);
  if (!revenue || revenue.value === null || revenue.previousValue === null || !delta) return revenueQuestion(data);
  const money = (value: number) => formatKpiValue(value, 'currency', data.currency);
  const move = delta.direction === 'flat' ? 'steady' : `${delta.direction} ${Math.round(Math.abs(delta.amount))}%`;
  const words = periodWords(range.label);
  const period = `${/^last \d/.test(words) ? `over the ${words}` : words}${soFar ? ' so far' : ''}`;
  const against = comparedWords(range, compareTo).replace(/^on /, '');
  const compared = soFar && compareTo === 'PREVIOUS' ? `the same days ${against.replace(/^the /, '')}` : against;
  const tense = soFar || range.label === 'Today' ? 'is' : 'was';
  return `Why ${tense} revenue ${move} ${period} (${formatSpan(data.period.start, data.period.end)}, ${money(revenue.value)}) compared with ${compared} (${formatSpan(comparison.start, comparison.end)}, ${money(revenue.previousValue)})?`;
}

/** Questions to start from. `concern` is what needs the owner most, so Stella raises it first. */
export function mockStellaSuggestions(data: Dashboard, context: StellaAskContext = {}, concern?: KpiKey): string[] {
  if (context.kpiKey) {
    const label = KPI_INFO[context.kpiKey].label;
    return [
      whyQuestion(label),
      `Which stylist is driving ${label.toLowerCase()}?`,
      `What should we do about ${label.toLowerCase()} this week?`,
    ];
  }
  if (concern) return [concernQuestion(KPI_INFO[concern].label), revenueQuestion(data), 'Who should I talk to on the team today?'];
  const focus = furthestFromGoal(data);
  return [
    revenueQuestion(data),
    focus ? (focus.higherIsBetter ? `What is holding ${focus.label.toLowerCase()} back?` : `What is pushing ${focus.label.toLowerCase()} up?`) : 'Which number needs me first?',
    'Who should I talk to on the team today?',
  ];
}

/** What the salon tells Stella besides its numbers for the dates on screen. */
export interface StellaSalon extends Pick<Asking, 'team' | 'recent' | 'records'> {
  /** What needs the owner most and is fair to judge. */
  concern: KpiKey | null;
  /** Who to start with, against their own goal. */
  teamRead: () => TeamRead | null;
}

export function mockStellaAsk(
  question: string,
  data: Dashboard,
  readFor: (key: KpiKey) => { kpi: PulseKpi; breakdown: KpiBreakdownData; read: StellaKpiRead } | null,
  context: StellaAskContext,
  salon: StellaSalon,
): StellaReply {
  const q = question.toLowerCase();
  const followUps = (key: KpiKey | null) => mockStellaSuggestions(data, key ? { kpiKey: key } : {}).filter((item) => item.toLowerCase() !== q).slice(0, 3);
  const when = periodPhrase(context.focusDay ?? data.period.label);
  const known = answerKnown({
    ...salon,
    question,
    open: context.kpiKey ?? null,
    currency: data.currency,
    when,
    person: null,
    kpiFor: (key) => readFor(key)?.kpi ?? null,
    start: () => salon.teamRead()?.nextStep ?? null,
    followUps,
  });
  if (known) return known;

  const named = matchKpi(question) ?? context.kpiKey;
  const asksWho = /\bwho\b|stylist|\bteam\b/.test(q);
  if (!named && asksWho) {
    const team = salon.teamRead();
    if (team) return { answer: `${team.nextStep} Ask what they have noticed first.`, highlights: [{ label: 'Start with', value: team.firstName }], followUps: followUps(null) };
  }
  const key = named ?? salon.concern ?? furthestFromGoal(data)?.key ?? 'REVENUE';
  const found = readFor(key);
  if (!found) return { answer: 'I could not find that number for this salon.', highlights: [], followUps: [] };
  const { kpi, breakdown, read } = found;
  const join = (...parts: string[]) => parts.filter(Boolean).join(' ');
  const wrong = correction(question, kpi, data.currency, when);

  // Good news only when something that improved can be pointed to.
  const judged = /\bis (that|this|it) (a )?good\b/.test(q) && read.driver && computeDelta(kpi)?.isGood ? 'Yes.' : '';

  let answer = join(judged, opening(wrong, read.headline), read.body, read.nextStep);
  if (asksWho) {
    const top = topStylist(breakdown);
    if (read.who) answer = join(read.who, read.body, read.nextStep);
    else if (key === 'REVENUE' && top) answer = `${top.name} brought in the most, ${Math.round(top.share * 100)}% of sales. Hours and role affect that, so compare each person with their own goal.`;
    else answer = join(read.body, read.nextStep);
  } else if (/discount|promo|special offer|\bsale\b/.test(q)) {
    answer = join('Not yet. Find the cause first.', opening(wrong, read.headline), read.body, read.nextStep);
  } else if (!wrong && /should|first|what next/.test(q)) {
    answer = join(read.nextStep, read.headline, read.body);
  }

  return {
    answer,
    highlights: [
      { label: kpi.label, value: formatKpiValue(kpi.value, kpi.unit, data.currency) },
      ...(kpi.target === null ? [] : [{ label: 'Goal', value: formatKpiValue(kpi.target, kpi.unit, data.currency) }]),
      ...(read.driver ? [{ label: 'Main cause', value: read.driver }] : []),
    ].slice(0, 3),
    followUps: followUps(key),
  };
}
