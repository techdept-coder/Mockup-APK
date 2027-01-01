import { api, dataOf } from '../../api/backend';
import { dayCount } from '../../lib/dates';
import { computeDelta, formatKpiValue } from '../../lib/format';
import type { Granularity, PulseKpi, Salon, StylistGoalKey, StylistKpiRead, StylistRanking, StylistRead, StylistReport } from '../../lib/types';
import type { mockRankings } from '../../mock/stylists';
import { COMPARISON_LABELS, PERIOD_LABELS, datesQuery, kpiOf, type CompareQuery } from './kpis';

export type Rankings = ReturnType<typeof mockRankings>;

const GOAL_KEYS: StylistGoalKey[] = ['REVENUE', 'REBOOKING_RATE', 'AVERAGE_TICKET', 'NEW_CLIENT_RETENTION', 'UTILISATION'];

const COMPARED_WITH: Record<Granularity, string> = { WEEK: 'on the week before', FOUR_WEEKS: 'on the four weeks before', TWELVE_WEEKS: 'on the twelve weeks before' };


/**
 * Stylists ranked by revenue for the last whole period. The API gives no stylist's revenue for the period before, so
 * each stylist shows no change, and no goal of their own. The team's previous revenue comes from the salon dashboard.
 */
export async function loadRankings(branchId: string | undefined, granularity: Granularity, teamPreviousRevenue: number | null, dates?: CompareQuery): Promise<Rankings> {
  const data = await dataOf(api.GET('/api/v1/stylists/rankings', { params: { query: { branchId, sort: 'REVENUE', ...datesQuery(granularity, dates, 'rankings') } } }));
  const items: StylistRanking[] = data.items.map((row) => ({
    rank: row.rank,
    stylist: { id: row.stylist.id, displayName: row.stylist.displayName },
    revenue: row.revenue,
    previousRevenue: 0,
    rebookingRate: row.rebookingRate,
    averageTicket: row.averageTicket,
    share: row.share,
    goal: null,
    away: null,
  }));
  return {
    currency: data.currency,
    range: {
      start: data.period.start,
      end: data.period.end,
      label: PERIOD_LABELS[data.period.granularity],
      comparisonLabel: COMPARISON_LABELS[data.period.granularity],
      days: dayCount(data.period.start, data.period.end),
    },
    comparedWith: COMPARED_WITH[data.period.granularity],
    team: { stylists: data.team.stylists, revenue: data.team.revenue, previousRevenue: teamPreviousRevenue ?? 0, utilisation: data.team.utilisation },
    items,
  };
}

function movedText(kpi: PulseKpi, currency: string, comparedWith: string): string {
  const delta = computeDelta(kpi);
  if (!delta) return `${kpi.label} came to ${formatKpiValue(kpi.value, kpi.unit, currency)}.`;
  if (delta.direction === 'flat') return `${kpi.label} held steady ${comparedWith}.`;
  return `${kpi.label} was ${delta.direction} ${delta.label.slice(1)} ${comparedWith}.`;
}

/** Without the stylist's own bills and visits there is nothing to explain a number with, so the read only says how it moved. */
function readOf(kpi: PulseKpi, currency: string, comparedWith: string): StylistKpiRead {
  return { moved: movedText(kpi, currency, comparedWith), facts: [], summary: '', nextStep: 'Ask Stella what is behind it.', tooFew: kpi.value === null };
}

const behind = (kpi: PulseKpi) => (kpi.status === 'BELOW' ? 2 : kpi.status === 'WATCH' ? 1 : 0);

export async function loadStylistReport(salon: Salon, stylistId: string, branchId: string | undefined, granularity: Granularity, rank: number): Promise<StylistReport> {
  const data = await dataOf(api.GET('/api/v1/stylists/{id}/report', { params: { path: { id: stylistId }, query: { granularity, branchId, periods: 5 } } }));
  const comparedWith = COMPARED_WITH[data.period.granularity];
  const kpis = data.kpis.map(kpiOf);
  const goalKpis = GOAL_KEYS.map((key) => kpis.find((kpi) => kpi.key === key)).filter((kpi): kpi is PulseKpi => Boolean(kpi));
  const reads = Object.fromEntries(GOAL_KEYS.map((key) => [key, readOf(goalKpis.find((kpi) => kpi.key === key) ?? { ...kpis[0]!, key, value: null }, data.currency, comparedWith)])) as Record<StylistGoalKey, StylistKpiRead>;
  const focus = [...goalKpis].sort((a, b) => behind(b) - behind(a))[0];
  const focusKey = (focus?.key ?? 'REVENUE') as StylistGoalKey;
  const read: StylistRead = {
    ...reads[focusKey],
    kpi: focusKey,
    headline: focus && behind(focus) ? `${focus.label} is ${focus.status === 'BELOW' ? 'below' : 'just short of'} goal.` : 'Every number is on track.',
    aside: null,
  };
  const revenue = kpis.find((kpi) => kpi.key === 'REVENUE');
  const previous = revenue?.trend.at(-2);
  const mixTotal = data.serviceMix.reduce((sum, item) => sum + item.revenue, 0);
  const latest = data.attendance.items.map((item) => item.date).sort().at(-1) ?? null;
  return {
    stylist: { id: data.stylist.id, displayName: data.stylist.displayName, title: data.stylist.title ?? 'Stylist' },
    salonId: salon.id,
    salonName: salon.location ? `${salon.name}, ${salon.location}` : salon.name,
    currency: data.currency,
    start: data.period.start,
    end: data.period.end,
    label: PERIOD_LABELS[data.period.granularity],
    comparison: { start: previous?.start ?? data.period.start, end: previous?.end ?? data.period.end, compareTo: 'PREVIOUS', text: `vs. ${COMPARISON_LABELS[data.period.granularity].toLowerCase()}` },
    rank,
    kpis,
    clients: { visits: data.clients.seen, firstVisits: data.clients.firstTimers, notRebooked: data.clients.didNotRebook },
    mix: data.serviceMix.map((item) => ({ label: item.category, amount: item.revenue, share: mixTotal ? item.revenue / mixTotal : item.share })),
    weeks: data.period.granularity === 'WEEK' ? (revenue?.trend ?? []).filter((point) => point.value !== null).map((point) => ({ start: point.start, revenue: point.value! })) : [],
    attendance: { callOuts: data.attendance.callOuts, absences: data.attendance.absences, minutes: data.attendance.minutesLost, latest },
    away: null,
    reads,
    read,
  };
}
