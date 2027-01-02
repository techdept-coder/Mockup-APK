import { chartGrainFor, compareText, comparisonWindow, dayPairLabels, formatDayLabel, formatSpan, resolveRange } from '../lib/dates';
import { computeDelta, formatGapToGoal, formatKpiValue } from '../lib/format';
import type { CompareTo, DateRangeSelection, KpiKey, PulseKpi, Salon } from '../lib/types';
import { amountsBehind, mockDashboardForRange, mockTrendBars } from './fixtures';
import { MOVES } from './quests';
import type { StellaKpiRead } from './stella';

/** One bar, covering the same dates as its twin on the revenue chart. */
export interface AttentionPoint {
  start: string;
  end: string;
  /** Under the bar, as on the revenue chart: "Mon", "8 Nov" or "Oct". */
  label: string;
  /** In full: "Mon 21 Dec", or "8 – 14 Nov". */
  name: string;
  /** Null when there was nothing to measure, such as a day with no new clients. */
  value: number | null;
  /** What the value is made of, such as "$310 of $2,480". Null for a day still to come. */
  amounts: string | null;
  /** Still to come, so the value is what such a day usually brings. */
  expected?: boolean;
}

/** A number and how it is going, without the reason. */
export interface AttentionLine {
  kpi: PulseKpi;
  tone: 'bad' | 'watch' | 'good';
  /** Which way it is going, since an arrow up is bad news for cancellations. Null when it held steady. */
  better: boolean | null;
  /** "32.1%" */
  value: string;
  /** What the value is made of: "$1,858 of $13,974", "52 of 141 visits". */
  amounts: string | null;
  /** "↓ 9.8 pts". When it held steady, where it stands against the goal: "3.2 pts below goal". */
  change: string;
  /** What the change is measured against: "vs. last week". */
  against: string | null;
}

export interface AttentionItem extends AttentionLine {
  /** The same bars as the revenue chart. One day gets two: the day it is compared with, then itself. */
  trend: AttentionPoint[];
  /** One day was chosen, so the second bar is that day and the first is what it is compared with. */
  oneDay: boolean;
  /** The likely cause in a few words, or who to talk to about it. */
  cause: string;
  /** The dollars behind the cause, when it has them: "$493, was $210". */
  causeAmounts: string | null;
  /** It is working, but hasn't reached its goal yet. */
  short: boolean;
  read: StellaKpiRead;
}

export interface AttentionBrief {
  currency: string;
  period: { start: string; end: string; label: string };
  /** What one bar covers. */
  each: 'day' | 'week' | 'month';
  /** Too few visits in either period to call anything a trend. The lists are then empty. */
  tooFew: boolean;
  /** At most two, the most important first. */
  needs: AttentionItem[];
  working: AttentionItem | null;
  rest: AttentionLine[];
}

const FEWEST_BILLS = 10;

/**
 * What matters most to a salon besides revenue. Clients coming back leads, since keeping one costs far less than
 * finding one, then the chairs those clients fill, then what each visit is worth.
 */
export const ORDER: KpiKey[] = ['NEW_CLIENT_RETENTION', 'REBOOKING_RATE', 'UTILISATION', 'CANCELLATIONS', 'AVERAGE_TICKET', 'RETAIL_PERCENTAGE', 'NEW_CLIENTS'];

const nameOf = (start: string, end: string) => (start === end ? `${formatDayLabel(start)} ${formatSpan(start, end)}` : formatSpan(start, end));

export const isBehind = (kpi: PulseKpi) => kpi.status === 'BELOW' || kpi.status === 'WATCH';

export function directionOf(kpi: PulseKpi): 'better' | 'worse' | 'steady' {
  const delta = computeDelta(kpi);
  if (!delta || delta.direction === 'flat') return 'steady';
  // One client or cancellation either way is chance.
  if (kpi.unit === 'count' && Math.abs((kpi.value ?? 0) - (kpi.previousValue ?? 0)) < 2) return 'steady';
  return delta.isGood ? 'better' : 'worse';
}

export function lineFor(kpi: PulseKpi, currency: string, against: string, amounts: string | null): AttentionLine {
  const direction = directionOf(kpi);
  const value = formatKpiValue(kpi.value, kpi.unit, currency);
  if (direction === 'steady') {
    const gap = isBehind(kpi) ? formatGapToGoal(kpi, currency) : null;
    const change = gap ? `${gap} ${kpi.higherIsBetter ? 'below' : 'over'} goal` : kpi.target === null ? 'No change' : 'On goal';
    return { kpi, tone: gap ? 'watch' : 'good', better: null, value, amounts, change, against: null };
  }
  const better = direction === 'better';
  return { kpi, tone: better ? 'good' : 'bad', better, value, amounts, change: computeDelta(kpi)?.arrowLabel ?? 'No change', against };
}

/** Behind goal and getting worse, then behind and steady, then on goal but slipping. Null when it can wait. */
export function urgencyOf(kpi: PulseKpi): number | null {
  const direction = directionOf(kpi);
  if (isBehind(kpi)) return direction === 'worse' ? 0 : direction === 'steady' ? 1 : null;
  return direction === 'worse' ? 2 : null;
}

/** How much a number improved for its size, so rates, dollars and counts can be put in order. Null when it didn't. */
export function gainOf(kpi: PulseKpi): number | null {
  if (directionOf(kpi) !== 'better' || !kpi.previousValue || kpi.value === null) return null;
  return Math.abs(kpi.value - kpi.previousValue) / kpi.previousValue;
}

/**
 * One short line: whoever or whatever moved the number. When nothing moved it, the one with most room to improve, as a
 * person to talk to if the number needs the owner.
 */
function causeOf({ facts, movers, early, away }: StellaKpiRead, kpi: PulseKpi, working: boolean): string {
  if (early) return 'Too early to judge';
  if (away) return away;
  const moved = facts.find((fact) => fact.tone !== 'neutral');
  if (moved) return moved.title;
  const lead = movers?.[0];
  // Bringing in the most new clients is nothing to fix.
  if (lead?.rank && kpi.key !== 'NEW_CLIENTS') return lead.stylist && !working ? `Review with ${lead.label}` : `Largest opportunity: ${lead.label}`;
  const fact = facts[0];
  if (!fact) return 'No single cause stands out';
  return fact.title.includes(':') ? `${fact.title}, ${fact.detail}` : fact.title;
}

/** What needs the owner and what is working, for every number except revenue, which has the panel above. */
export function mockAttention(
  salon: Salon,
  range: DateRangeSelection,
  compareTo: CompareTo,
  readFor: (key: KpiKey, range: DateRangeSelection) => StellaKpiRead | null,
): AttentionBrief | null {
  const data = mockDashboardForRange(salon.id, range, salon, compareTo);
  const kpiOf = (key: KpiKey) => data.kpis.find((kpi) => kpi.key === key);
  const [revenue, ticket] = [kpiOf('REVENUE'), kpiOf('AVERAGE_TICKET')];
  if (!revenue || revenue.value === null || !ticket) return null;

  const window = resolveRange(range);
  const against = compareText(window, compareTo);
  const grain = chartGrainFor(window, range.key);
  const bills = (total: number | null, average: number | null) => (total && average ? Math.round(total / average) : 0);
  const tooFew = Math.min(bills(revenue.value, ticket.value), bills(revenue.previousValue, ticket.previousValue)) < FEWEST_BILLS;
  const brief: AttentionBrief = {
    currency: data.currency,
    period: data.period,
    each: grain === 'none' ? 'day' : grain,
    tooFew,
    needs: [],
    working: null,
    rest: [],
  };
  if (tooFew) return brief;

  const kpis = ORDER.map(kpiOf).filter((kpi): kpi is PulseKpi => Boolean(kpi && kpi.value !== null));
  // Sorting keeps the order above for numbers that are equally urgent.
  const needs = kpis
    .filter((kpi) => urgencyOf(kpi) !== null)
    .sort((a, b) => urgencyOf(a)! - urgencyOf(b)!)
    .slice(0, 2);
  const others = kpis.filter((kpi) => !needs.includes(kpi));
  const improved = others.filter((kpi) => gainOf(kpi) !== null).sort((a, b) => gainOf(b)! - gainOf(a)!)[0];
  const working = improved ?? others.find((kpi) => kpi.status === 'ON_TRACK' && directionOf(kpi) !== 'worse');

  const barsOf = (kpi: PulseKpi): AttentionPoint[] => {
    if (grain !== 'none')
      return mockTrendBars(salon, window, grain, kpi.key).map(({ start, end, label, value, expected }) => ({ start, end, label, name: nameOf(start, end), value, amounts: expected || value === null ? null : amountsBehind(salon, { start, end }, kpi.key), expected }));
    const before = comparisonWindow(window, compareTo);
    const labels = dayPairLabels(window, before, compareTo);
    return [
      { start: before.start, end: before.end, label: labels.before, name: nameOf(before.start, before.end), value: kpi.previousValue, amounts: amountsBehind(salon, before, kpi.key) },
      { start: window.start, end: window.end, label: labels.day, name: nameOf(window.start, window.end), value: kpi.value, amounts: amountsBehind(salon, window, kpi.key) },
    ];
  };

  const lineOf = (kpi: PulseKpi) => lineFor(kpi, data.currency, against, amountsBehind(salon, data.period, kpi.key));

  const itemFor = (kpi: PulseKpi): AttentionItem[] => {
    const read = readFor(kpi.key, range);
    if (!read) return [];
    const line = lineOf(kpi);
    const cause = causeOf(read, kpi, kpi === working);
    return [
      {
        ...line,
        trend: barsOf(kpi),
        oneDay: grain === 'none',
        cause,
        causeAmounts: read.facts.find((fact) => fact.title === cause)?.amounts ?? null,
        short: kpi === working && isBehind(kpi),
        read,
      },
    ];
  };

  return {
    ...brief,
    needs: needs.flatMap(itemFor),
    working: (working && itemFor(working)[0]) ?? null,
    rest: others.filter((kpi) => kpi !== working).map(lineOf),
  };
}

/** The next step as a quest. The title matches the salon's starter quests, so the same job is never listed twice. */
export function questFrom({ kpi, read }: AttentionItem): { title: string; detail: string } {
  return { title: MOVES[kpi.key], detail: read.nextStep };
}
