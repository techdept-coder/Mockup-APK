import { addDays, dayCount, formatSpan, scaleWeeklyTarget, utcToday } from '../lib/dates';
import { formatGoal, formatKpiValue } from '../lib/format';
import { KPI_INFO, KPI_UNIT } from '../lib/kpis';
import type { KpiBreakdownData, KpiKey, KpiUnit, Quest, Salon } from '../lib/types';
import { goalOn } from './fixtures';
import { MOVES } from './quests';
import type { StellaReply } from './stella';
import { recordsBetween, returnDates, valueOf, within } from './stylists';

export type BpmMetric = Extract<KpiKey, 'REVENUE' | 'AVERAGE_TICKET' | 'REBOOKING_RATE' | 'NEW_CLIENT_RETENTION' | 'UTILISATION'>;

/** Provisional until checked against real salons. They add up to 100. */
export const BPM_WEIGHTS: Record<BpmMetric, number> = {
  REVENUE: 25,
  AVERAGE_TICKET: 15,
  REBOOKING_RATE: 20,
  NEW_CLIENT_RETENTION: 20,
  UTILISATION: 20,
};
export const BPM_METRICS = Object.keys(BPM_WEIGHTS) as BpmMetric[];

/** The days each score covers. */
export const BPM_DAYS = 28;
const HISTORY_WEEKS = 12;
/** Fewer than this can't stand for the whole salon. */
const LEAST_METRICS = 3;

export type BpmStatus = 'ON_TRACK' | 'NEEDS_FOCUS' | 'FALLING_BEHIND';

/** Provisional, like the weights. */
const STATUS_FROM: ReadonlyArray<[number, BpmStatus]> = [
  [90, 'ON_TRACK'],
  [70, 'NEEDS_FOCUS'],
  [0, 'FALLING_BEHIND'],
];

export const BPM_STATUS_LABELS: Record<BpmStatus, string> = { ON_TRACK: 'On track', NEEDS_FOCUS: 'Needs focus', FALLING_BEHIND: 'Falling behind' };

export interface BpmPart {
  key: BpmMetric;
  label: string;
  unit: KpiUnit;
  value: number;
  /** For the days covered. */
  goal: number;
  /** Whole points, which add up to the score. */
  points: number;
  /** The most this metric can give. More than its weight when another metric is left out. */
  outOf: number;
  /** Points before rounding, for finding what moved. */
  exact: number;
  start: string;
  end: string;
}

export interface BpmScore {
  /** The day the score was worked out. It covers the 28 days before. */
  day: string;
  start: string;
  end: string;
  score: number;
  status: BpmStatus;
  parts: BpmPart[];
  leftOut: Array<{ label: string; why: 'No goal set' | 'Not enough records' }>;
}

export interface Bpm {
  currency: string;
  now: BpmScore;
  /** The score 28 days earlier. */
  before: BpmScore | null;
  change: number | null;
  /** One score a week, ending today. */
  history: BpmScore[];
  /** Whether a goal that counts changed in those 28 days. */
  goalsChanged: boolean;
}

/** What is still missing before there can be a score. */
export interface BpmPending {
  pending: 'DAYS' | 'GOALS' | 'RECORDS';
  have: number;
  need: number;
}

const labelOf = (key: BpmMetric) => (key === 'AVERAGE_TICKET' ? 'Average ticket' : KPI_INFO[key].label);

export const statusFor = (score: number): BpmStatus => STATUS_FROM.find(([from]) => score >= from)![1];

/** Whole numbers that add up to `total`, each as close as possible to its exact value. A part short of its goal keeps short of full marks where it can. */
function wholeNumbers(exact: number[], total: number, most?: number[]): number[] {
  const whole = exact.map(Math.floor);
  let left = total - whole.reduce((sum, n) => sum + n, 0);
  const byRemainder = exact.map((_, i) => i).sort((a, b) => exact[b]! - whole[b]! - (exact[a]! - whole[a]!));
  const roomy = byRemainder.filter((i) => !most || exact[i]! >= most[i]! || whole[i]! + 1 < most[i]!);
  for (const i of [...roomy, ...byRemainder.filter((i) => !roomy.includes(i))]) {
    if (left <= 0) break;
    whole[i]! += 1;
    left -= 1;
  }
  return whole;
}

function scoreOn(salon: Salon, records: KpiBreakdownData, day: string): BpmScore | null {
  const end = addDays(day, -1);
  const start = addDays(end, 1 - BPM_DAYS);
  if (salon.recordsFrom && salon.recordsFrom > start) return null;
  const leftOut: BpmScore['leftOut'] = [];
  const found = BPM_METRICS.flatMap((key) => {
    const goal = scaleWeeklyTarget(key, goalOn(salon, key, day) ?? 0, BPM_DAYS);
    const dates = key === 'NEW_CLIENT_RETENTION' ? returnDates(end, BPM_DAYS) : { start, end };
    const value = salon.recordsFrom && salon.recordsFrom > dates.start ? null : valueOf(key, within(records, dates.start, dates.end));
    if (!goal || value === null) {
      leftOut.push({ label: labelOf(key), why: goal ? 'Not enough records' : 'No goal set' });
      return [];
    }
    return [{ key, value, goal, ...dates }];
  });
  if (found.length < LEAST_METRICS) return null;

  const weights = found.map((item) => BPM_WEIGHTS[item.key]);
  const total = weights.reduce((sum, n) => sum + n, 0);
  const shares = weights.map((weight) => (weight / total) * 100);
  const outOf = wholeNumbers(shares, 100);
  const exact = found.map((item, i) => outOf[i]! * Math.min(1, item.value / item.goal));
  const met = found.every((item) => item.value >= item.goal);
  const sum = exact.reduce((all, n) => all + n, 0);
  const score = met ? 100 : Math.min(99, Math.round(sum));
  const points = wholeNumbers(exact, score, outOf);
  return {
    day,
    start,
    end,
    score,
    status: statusFor(score),
    parts: found.map((item, i) => ({ ...item, label: labelOf(item.key), unit: KPI_UNIT[item.key], points: points[i]!, outOf: outOf[i]!, exact: exact[i]! })),
    leftOut,
  };
}

/** Each score reads five months of records, so answers are kept. */
const known = new Map<string, Bpm | BpmPending | null>();

/** The salon's score today, how it got there, or what is still missing. Null before the salon has any numbers. */
export function mockBpm(salon: Salon): Bpm | BpmPending | null {
  if (salon.syncStatus === 'not_connected') return null;
  const today = utcToday();
  const id = JSON.stringify([salon.id, salon.syncStatus, salon.recordsFrom, today, salon.goals]);
  if (!known.has(id)) {
    if (known.size >= 20) known.clear();
    known.set(id, workOut(salon, today));
  }
  return known.get(id)!;
}

function workOut(salon: Salon, today: string): Bpm | BpmPending {
  const yesterday = addDays(today, -1);
  const have = salon.recordsFrom ? Math.max(0, dayCount(salon.recordsFrom, yesterday)) : BPM_DAYS;
  if (have < BPM_DAYS) return { pending: 'DAYS', have, need: BPM_DAYS };
  const withGoals = BPM_METRICS.filter((key) => goalOn(salon, key, today)).length;
  if (withGoals < LEAST_METRICS) return { pending: 'GOALS', have: withGoals, need: LEAST_METRICS };

  const days = Array.from({ length: HISTORY_WEEKS }, (_, i) => addDays(today, -7 * (HISTORY_WEEKS - 1 - i)));
  const records = recordsBetween(salon, { start: returnDates(addDays(days[0]!, -1), BPM_DAYS).start, end: yesterday });
  const history = days.map((day) => scoreOn(salon, records, day)).filter((score): score is BpmScore => score !== null);
  const now = history.at(-1);
  if (!now || now.day !== today) return { pending: 'RECORDS', have: 0, need: LEAST_METRICS };
  const earlier = addDays(today, -BPM_DAYS);
  const before = history.find((score) => score.day === earlier) ?? null;
  const goalsChanged = BPM_METRICS.some((key) => goalOn(salon, key, today) !== goalOn(salon, key, earlier));
  return { currency: salon.currency, now, before, change: before ? now.score - before.score : null, history, goalsChanged };
}

export const isScored = (bpm: Bpm | BpmPending | null): bpm is Bpm => bpm !== null && 'now' in bpm;

const pts = (n: number) => `${Math.abs(n)} pt${Math.abs(n) === 1 ? '' : 's'}`;

/** "↑ 2 pts", or null with no earlier score. */
export function changeText(change: number | null): string | null {
  if (change === null) return null;
  return change === 0 ? 'No change' : `${change > 0 ? '↑' : '↓'} ${pts(change)}`;
}

/** What is missing, in a few words. */
export function pendingText({ pending, have, need }: BpmPending): string {
  if (pending === 'DAYS') return `${have} of ${need} days so far`;
  if (pending === 'GOALS') return `${have} of ${need} goals set`;
  return 'Not enough records yet';
}

export const lostBy = (part: BpmPart) => part.outOf - part.points;

/** Most points to win back first. */
export const byLost = (parts: BpmPart[]) => [...parts].sort((a, b) => b.outOf - b.exact - (a.outOf - a.exact));

/** The metric with the most to win back. Null when every goal is met. */
export function costliest(score: BpmScore): BpmPart | null {
  const [first] = byLost(score.parts);
  return first && first.value < first.goal ? first : null;
}

export const partValue = (part: BpmPart, currency: string) => formatKpiValue(part.value, part.unit, currency);
export const partGoal = (part: BpmPart, currency: string) => formatGoal(part.goal, part.unit, currency);

/** One thing to do about the metric with the most to win back. */
export function bpmQuest(bpm: Bpm): (Pick<Quest, 'title'> & { detail: string; kpi: BpmMetric }) | null {
  const part = costliest(bpm.now);
  if (!part) return null;
  const { currency } = bpm;
  const days = part.unit === 'currency' && part.key === 'REVENUE' ? ' over 28 days' : '';
  return { title: MOVES[part.key], detail: `${part.label} ${partValue(part, currency)}${days}, goal ${partGoal(part, currency)}.`, kpi: part.key };
}

export interface BpmRead {
  headline: string;
  /** What moved it. */
  moved: string;
  /** Where the most points are still to win. */
  holding: string;
}

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** What moved the score, and the one metric behind it when there is one. */
function whatMoved({ now, before, change, currency, goalsChanged }: Bpm): { text: string; key: BpmMetric | null } {
  const said = (text: string, key: BpmMetric | null = null) => ({ text, key });
  if (!before || change === null) return said('There is no score from 28 days ago to compare with yet.');
  const moves = now.parts
    .flatMap((part) => {
      const earlier = before.parts.find((item) => item.key === part.key);
      return earlier ? [{ part, earlier, by: part.exact - earlier.exact }] : [];
    })
    .sort((a, b) => b.by - a.by);
  const up = moves[0];
  const down = moves.at(-1);
  const goals = goalsChanged ? ' Your goals changed in that time, which moves it too.' : '';
  if (change === 0) {
    if (up && down && up.by >= 0.5 && down.by <= -0.5) return said(`${up.part.label} gained about what ${lower(down.part.label)} lost.${goals}`);
    return said(`No metric moved it much.${goals}`);
  }
  const top = change > 0 ? up : down;
  if (!top || top.by === 0 || top.by > 0 !== change > 0) return said(`The metrics that count have changed.${goals}`);
  const { part, earlier } = top;
  const rose = part.value - earlier.value;
  const verb = change > 0 ? 'helped' : 'hurt';
  // More points without a better number means its goal, or its share of the score, changed.
  if (rose === 0 || rose > 0 !== change > 0) return said(`${part.label} ${verb} most, because of its goal rather than its result.`, part.key);
  return said(`${part.label} ${verb} most, ${rose > 0 ? 'up' : 'down'} from ${partValue(earlier, currency)} to ${partValue(part, currency)}.${goals}`, part.key);
}

export function bpmRead(bpm: Bpm): BpmRead {
  const { now, change, currency } = bpm;
  const part = costliest(now);
  const headline =
    change === null
      ? `Your Pulse is ${now.score}.`
      : change === 0
        ? `Your Pulse held at ${now.score} over 28 days.`
        : `Your Pulse ${change > 0 ? 'rose' : 'fell'} ${Math.abs(change)} point${Math.abs(change) === 1 ? '' : 's'} to ${now.score} in 28 days.`;
  const points = part ? lostBy(part) : 0;
  const moved = whatMoved(bpm);
  const left = points ? `, ${points} point${points === 1 ? '' : 's'}` : '';
  const holding = !part
    ? 'Every goal is met.'
    : moved.key === part.key
      ? `It ${change !== null && change > 0 ? 'still' : 'also'} has the most to win back${left}. The goal is ${partGoal(part, currency)}.`
      : `${part.label} has the most to win back${left}: ${partValue(part, currency)} against a goal of ${partGoal(part, currency)}.`;
  return { headline, moved: moved.text, holding };
}

export const BPM_QUESTION = 'Why did my Pulse change?';
export const BPM_QUESTIONS = [BPM_QUESTION, 'What would raise my Pulse?', 'How is my Pulse worked out?'];

/** Stella's answers about the score, from the same figures as the Pulse breakdown. */
export function mockBpmAsk(question: string, bpm: Bpm | BpmPending | null): StellaReply {
  const q = question.toLowerCase();
  const followUps = BPM_QUESTIONS.filter((item) => item.toLowerCase() !== q.trim());
  const how = `Five numbers are measured against your goals: revenue counts for 25 points, average ticket 15, and rebooking, new client retention and utilisation 20 each. 100 means every goal was met. It covers the last ${BPM_DAYS} finished days.`;
  const asksHow = /worked out|calculat|what(?: is|[’']?s) my (?:pulse|bpm)|what does|how does/.test(q);
  if (!isScored(bpm)) {
    const why =
      bpm?.pending === 'GOALS'
        ? `Your Pulse needs goals for at least ${bpm.need} of its five numbers. You have ${bpm.have}.`
        : bpm?.pending === 'DAYS'
          ? `Your Pulse needs ${bpm.need} days of records. You have ${bpm.have} so far.`
          : 'There aren’t enough records for Your Pulse yet.';
    return { answer: asksHow ? `${how} ${why}` : why, highlights: [], followUps: asksHow ? [] : [BPM_QUESTIONS[2]!] };
  }
  const { now, change, currency } = bpm;
  const read = bpmRead(bpm);
  const part = costliest(now);
  const quest = bpmQuest(bpm);
  let answer = `${read.headline} ${read.moved} ${read.holding}`;
  if (asksHow) {
    const kept = now.parts.find((item) => item.key === 'NEW_CLIENT_RETENTION');
    answer = `${how}${kept ? ` Retention looks at first visits from ${formatSpan(kept.start, kept.end)}, so everyone has had 8 weeks to return.` : ''}`;
  } else if (/raise|improve|increase|should|do about|better|focus/.test(q)) {
    answer =
      quest && part
        ? `Start with ${lower(part.label)}: ${partValue(part, currency)} against a goal of ${partGoal(part, currency)}. ${quest.title}.`
        : 'Every goal is met. Keep doing what you are doing, or set a higher goal in Account.';
  }
  return {
    answer,
    highlights: [
      { label: 'Your Pulse', value: `${now.score} of 100` },
      ...(change === null || asksHow ? [] : [{ label: '28 days', value: changeText(change)! }]),
      ...(part && !asksHow ? [{ label: part.label, value: partValue(part, currency) }] : []),
    ],
    followUps,
  };
}
