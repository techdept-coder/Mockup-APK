import { formatSpan, formatWeekLabel } from '../../lib/dates';
import { formatKpiValue } from '../../lib/format';
import type { Dashboard, Granularity, KpiKey, PulseKpi, QuestWeek } from '../../lib/types';
import { ORDER, gainOf, isBehind, lineFor, urgencyOf, type AttentionBrief, type AttentionItem, type AttentionPoint } from '../../mock/attention';
import type { CauseMover } from '../../mock/causes';
import { MOVES } from '../../mock/quests';
import type { StellaKpiRead } from '../../mock/stella';
import { firstNameOf } from '../../mock/stylists';
import type { KpiDetail } from './kpis';

const AGAINST: Record<Granularity, string> = { WEEK: 'vs. the week before', FOUR_WEEKS: 'vs. the 4 weeks before', TWELVE_WEEKS: 'vs. the 12 weeks before' };

type Stylist = KpiDetail['byStylist'][number];

/** How far a stylist is from their goal, as a share of it. Positive is behind. */
function shortfallOf(row: Stylist, higherIsBetter: boolean): number | null {
  if (row.value === null || !row.target) return null;
  return (higherIsBetter ? row.target - row.value : row.value - row.target) / row.target;
}

/** The stylists furthest behind their goal, or for good news, the one doing best. */
function moversOf(detail: KpiDetail, working: boolean): CauseMover[] {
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

function barsOf(detail: KpiDetail): AttentionPoint[] {
  return detail.trend.map(({ start, end, value }) => ({ start, end, label: formatWeekLabel(start), name: formatSpan(start, end), value, amounts: null }));
}

/** The week's open quest for this number, which is the step the API already suggests. */
function questFor(key: KpiKey, quests: QuestWeek | null) {
  return quests?.items.find((item) => item.kpi === key && item.status === 'OPEN') ?? null;
}

const sentence = (text: string) => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

function readOf(kpi: PulseKpi, detail: KpiDetail, line: ReturnType<typeof lineFor>, movers: CauseMover[], quests: QuestWeek | null): StellaKpiRead {
  const quest = questFor(kpi.key, quests);
  const nextStep = quest ? [sentence(quest.title), quest.detail ? sentence(quest.detail) : ''].filter(Boolean).join(' ') : sentence(MOVES[kpi.key]);
  const headline = `${kpi.label} is ${line.value}, ${line.change}${line.against ? ` ${line.against}` : ''}.`;
  const body = detail.insight ?? '';
  return { headline, body, summary: body, nextStep, driver: null, facts: [], movers, who: movers[0]?.label ?? null };
}

/**
 * "Needs attention" from the API: the numbers it lists as furthest behind goal, each with its last eight periods and
 * the stylists behind it. Null until every number it shows has loaded.
 */
export function liveAttention(
  dashboard: Dashboard,
  granularity: Granularity,
  detailFor: (key: KpiKey) => KpiDetail | null,
  quests: QuestWeek | null,
): AttentionBrief | null {
  const revenue = dashboard.kpis.find((kpi) => kpi.key === 'REVENUE');
  const brief: AttentionBrief = { currency: dashboard.currency, period: dashboard.period, each: 'week', tooFew: !revenue || revenue.value === null, needs: [], working: null, rest: [] };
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

  const against = AGAINST[granularity];
  const lineOf = (kpi: PulseKpi) => lineFor(kpi, dashboard.currency, against, null);
  const details = [...needs, ...(working ? [working] : [])].map((kpi) => detailFor(kpi.key));
  if (details.some((detail) => !detail)) return null;

  const itemFor = (kpi: PulseKpi, detail: KpiDetail): AttentionItem => {
    const isWorking = kpi === working;
    const line = lineOf(kpi);
    const movers = moversOf(detail, isWorking);
    const lead = movers[0];
    const cause = lead ? (isWorking ? `Led by ${firstNameOf(lead.label)}` : `Review with ${firstNameOf(lead.label)}`) : 'Ask Stella what’s behind it';
    return {
      ...line,
      trend: barsOf(detail),
      oneDay: false,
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
