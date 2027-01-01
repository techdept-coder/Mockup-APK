import { DEFAULT_PULSE_RANGE, addDays, startOfWeek, utcToday } from '../lib/dates';
import { formatKpiValue } from '../lib/format';
import { KPI_INFO, KPI_KEYS } from '../lib/kpis';
import type { KpiKey, QuestWeek, Salon } from '../lib/types';
import { mockDashboardForRange } from './fixtures';

/** One thing to do about each number, for when it is behind goal. */
export const MOVES: Record<KpiKey, string> = {
  REVENUE: 'Fill the quietest day this week',
  AVERAGE_TICKET: 'Suggest one treatment at every visit',
  REBOOKING_RATE: 'Offer the next booking at checkout',
  NEW_CLIENT_RETENTION: 'Call last week’s first-time clients',
  UTILISATION: 'Offer the empty chair hours to regulars',
  RETAIL_PERCENTAGE: 'Recommend one product at the basin',
  NEW_CLIENTS: 'Ask happy clients to bring a friend',
  CANCELLATIONS: 'Confirm tomorrow’s bookings today',
};

const NAMED: ReadonlyArray<[RegExp, KpiKey]> = [
  [/ticket/, 'AVERAGE_TICKET'],
  [/rebook/, 'REBOOKING_RATE'],
  [/retention/, 'NEW_CLIENT_RETENTION'],
  [/utilis/, 'UTILISATION'],
  [/retail/, 'RETAIL_PERCENTAGE'],
  [/new clients/, 'NEW_CLIENTS'],
  [/cancellation/, 'CANCELLATIONS'],
  [/revenue/, 'REVENUE'],
];

/** The number a quest helps, from its own words. Null when it doesn't name one. */
export function kpiNamed(title: string, detail: string | null = null): KpiKey | null {
  const text = `${title} ${detail ?? ''}`.toLowerCase();
  return KPI_KEYS.find((key) => MOVES[key] === title) ?? NAMED.find(([word]) => word.test(text))?.[1] ?? null;
}

/** "Helps rebooking", for beside a quest. */
export function helpsText(kpi: KpiKey | null | undefined): string | null {
  if (!kpi) return null;
  if (kpi === 'CANCELLATIONS') return 'Cuts cancellations';
  return `Helps ${kpi === 'AVERAGE_TICKET' ? 'average ticket' : kpi === 'REBOOKING_RATE' ? 'rebooking' : kpi === 'RETAIL_PERCENTAGE' ? 'retail' : KPI_INFO[kpi].label.toLowerCase()}`;
}

/** A salon's first quests, from the numbers furthest behind goal. The furthest one comes first, as the one to do now. */
export function starterQuests(salon: Salon): QuestWeek {
  const data = mockDashboardForRange(salon.id, DEFAULT_PULSE_RANGE, { ...salon, syncStatus: 'ok' });
  const items = data.attention.slice(0, 3).flatMap((key, i) => {
    const kpi = data.kpis.find((row) => row.key === key);
    if (!kpi) return [];
    const show = (value: number | null) => formatKpiValue(value, kpi.unit, data.currency);
    return {
      id: `start_${salon.id}_${key}`,
      salonId: salon.id,
      title: MOVES[key],
      detail: `${kpi.label} ${show(kpi.value)}, goal ${show(kpi.target)}.`,
      urgency: i === 0 ? ('NOW' as const) : ('THIS_WEEK' as const),
      status: 'OPEN' as const,
      stylistName: null,
      kpi: key,
    };
  });
  return { salonId: salon.id, done: 0, total: items.length, resetsOn: addDays(startOfWeek(utcToday()), 7), streakWeeks: 0, items };
}
