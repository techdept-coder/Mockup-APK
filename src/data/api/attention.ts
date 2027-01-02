import { formatDayLabel, formatSpan, formatWeekLabel } from '../../lib/dates';
import { formatKpiValue } from '../../lib/format';
import type { Dashboard, KpiKey, PulseKpi, QuestWeek } from '../../lib/types';
import { ORDER, gainOf, isBehind, lineFor, urgencyOf, type AttentionBrief, type AttentionItem, type AttentionPoint } from '../../mock/attention';
import type { CauseMover } from '../../mock/causes';
import { MOVES } from '../../mock/quests';
import type { StellaKpiRead } from '../../mock/stella';
import { firstNameOf } from '../../mock/stylists';
import type { KpiDetail } from './kpis';

/** What "Needs attention" needs from one number, whether the API or the phone worked it out. */
export type AttentionDetail = Pick<KpiDetail, 'trend' | 'byStylist' | 'higherIsBetter' | 'unit' | 'currency' | 'insight'>;

/** How the bars are cut and what the change is measured against: "vs. the week before". */
export interface AttentionView {
  against: string;
  each: AttentionBrief['each'];
  oneDay: boolean;
}

type Stylist = KpiDetail['byStylist'][number];

/** How far a stylist is from their goal, as a share of it. Positive is behind. */
function shortfallOf(row: Stylist, higherIsBetter: boolean): number | null {
  if (row.value === null || !row.target) return null;
  return (higherIsBetter ? row.target - row.value : row.value - row.target) / row.target;
}

/** The stylists furthest behind their goal, or for good news, the one doing best. */
function moversOf(detail: AttentionDetail, working: boolean): CauseMover[] {
  const measured = detail.byStylist.filter((row) => row.value !== null);
  const rows = working
    ? [...measured].sort((a, b) => (detail.higherIsBetter ? b.value! - a.value! : a.value! - b.value!)).slice(0, 1)
    : measured
        .filter((row) => (shortfallOf(row, detail.higherIsBetter) ?? 0) > 0)
        .sort((a, b) => shortfallOf(b, detail.higherIsBetter)! - shortfallOf(a, detail.higherIsBetter)!)
        .slice(0, 2);
  const unit = detail.unit === 'CURRENCY' ? 'currency' : detail.unit === 'PERCENT' ? 'percent' : 'count';
  return rows.map((row) => ({
    label: row.name,
    now: formatKpiValue(row.value, unit, detail.currency),
    before: null,
    rank: working ? 'Highest' : 'Largest opportunity',
    stylist: true,
  }));
}

type Point = AttentionDetail['trend'][number] & { expected?: boolean; comparison?: { start: string; end: string; value: number | null } };

/** One day picked gets two bars, the day it's compared with and then itself, as on the sample card. */
function barsOf(detail: AttentionDetail, view: AttentionView): AttentionPoint[] {
  const label = view.each === 'day' ? formatDayLabel : formatWeekLabel;
  const points = detail.trend as Point[];
  const rows: Point[] = view.oneDay && points.length === 1 && points[0]!.comparison ? [points[0]!.comparison, points[0]!] : points;
  return rows.map(({ start, end, value, expected }) => ({ start, end, label: label(start), name: formatSpan(start, end), value, amounts: null, ...(expected ? { expected } : {}) }));
}

/** The week's open quest for this number, which is the step the API already suggests. */
function questFor(key: KpiKey, quests: QuestWeek | null) {
  return quests?.items.find((item) => item.kpi === key && item.status === 'OPEN') ?? null;
}

const sentence = (text: string) => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

function readOf(kpi: PulseKpi, detail: AttentionDetail, line: ReturnType<typeof lineFor>, movers: CauseMover[], quests: QuestWeek | null): StellaKpiRead {
  const quest = questFor(kpi.key, quests);
  const nextStep = quest ? [sentence(quest.title), quest.detail ? sentence(quest.detail) : ''].filter(Boolean).join(' ') : sentence(MOVES[kpi.key]);
  const headline = `${kpi.label} is ${line.value}, ${line.change}${line.against ? ` ${line.against}` : ''}.`;
  const body = detail.insight ?? '';
  return { headline, body, summary: body, nextStep, driver: null, facts: [], movers, who: movers[0]?.label ?? null };
}

/**
 * "Needs attention" from the live numbers: the ones furthest behind goal, each with its bars and the stylists behind
 * it. Null until every number it shows has loaded.
 */
export function liveAttention(
  dashboard: Dashboard,
  view: AttentionView,
  detailFor: (key: KpiKey) => AttentionDetail | null,
  quests: QuestWeek | null,
): AttentionBrief | null {
  const revenue = dashboard.kpis.find((kpi) => kpi.key === 'REVENUE');
  const brief: AttentionBrief = { currency: dashboard.currency, period: dashboard.period, each: view.each, tooFew: !revenue || revenue.value === null, needs: [], working: null, rest: [] };
  if (brief.tooFew) return brief;

  const kpiOf = (key: KpiKey) => dashboard.kpis.find((kpi) => kpi.key === key && kpi.value !== null);
  const kpis = ORDER.map(kpiOf).filter((kpi): kpi is PulseKpi => Boolean(kpi));
  const flagged = dashboard.attention.filter((key) => key !== 'REVENUE').map(kpiOf).filter((kpi): kpi is PulseKpi => Boolean(kpi));
  const needs = (
    flagged.length ? flagged : kpis.filter((kpi) => urgencyOf(kpi) !== null).sort((a, b) => urgencyOf(a)! - urgencyOf(b)!)
  ).slice(0, 2);
  const others = kpis.filter((kpi) => !needs.includes(kpi));
  const improved = others.filter((kpi) => gainOf(kpi) !== null).sort((a, b) => gainOf(b)! - gainOf(a)!)[0];
  const working = improved ?? others.find((kpi) => kpi.status === 'ON_TRACK');

  const lineOf = (kpi: PulseKpi) => lineFor(kpi, dashboard.currency, view.against, null);
  const details = [...needs, ...(working ? [working] : [])].map((kpi) => detailFor(kpi.key));
  if (details.some((detail) => !detail)) return null;

  const itemFor = (kpi: PulseKpi, detail: AttentionDetail): AttentionItem => {
    const isWorking = kpi === working;
    const line = lineOf(kpi);
    const movers = moversOf(detail, isWorking);
    const lead = movers[0];
    const cause = lead ? (isWorking ? `Led by ${firstNameOf(lead.label)}` : `Review with ${firstNameOf(lead.label)}`) : 'Ask Stella what’s behind it';
    return {
      ...line,
      trend: barsOf(detail, view),
      oneDay: view.oneDay,
      cause,
      causeAmounts: lead ? lead.now : null,
      short: isWorking && isBehind(kpi),
      read: readOf(kpi, detail, line, movers, quests),
    };
  };

  return {
    ...brief,
    needs: needs.map((kpi, i) => itemFor(kpi, details[i]!)),
    working: working ? itemFor(working, details[needs.length]!) : null,
    rest: others.filter((kpi) => kpi !== working).map(lineOf),
  };
}
