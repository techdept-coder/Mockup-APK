import { industryTarget } from '../knowledge';
import {
  addDays,
  chartGrainFor,
  comparisonWindow,
  eachDay,
  formatDayLabel,
  formatDayNumber,
  formatMonthLabel,
  formatWeekLabel,
  matchingSlice,
  resolveRange,
  scaleWeeklyTarget,
  soFar,
  startOfWeek,
  utcToday,
} from '../lib/dates';
import { KPI_INFO, KPI_KEYS, KPI_UNIT, LOWER_IS_BETTER, statusOf } from '../lib/kpis';
import type {
  Absence,
  CancelledAppointmentRecord,
  ChartGrain,
  CompareTo,
  Dashboard,
  DashboardPreference,
  DateRangeSelection,
  DateWindow,
  Goal,
  GoalVersion,
  Granularity,
  KpiBreakdownData,
  KpiKey,
  PulseKpi,
  QuestWeek,
  ReportDetail,
  RevenueBar,
  RevenueBreakdown,
  RevenueLine,
  RevenueTransaction,
  Salon,
  SalonTheme,
  ShiftRecord,
  Stylist,
  TrendPoint,
  User,
  VisitRecord,
} from '../lib/types';

function iso(daysAgo: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString();
}

function dateOnly(daysAgo: number): string {
  return iso(daysAgo).slice(0, 10);
}

function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** The salon owner shown for every sign-in that is not a Spark staff account. */
export const DEFAULT_OWNER = { name: 'Heather Harris', photoUrl: '/avatars/heather-harris.png' };

/** The sample owner's locations. Paddington and Bulimba are made up for the prototype. */
export const OWNER_SALON_IDS = ['salon_tantrum', 'salon_tantrum_paddington', 'salon_tantrum_bulimba'];

export const MOCK_USERS: User[] = [
  {
    id: 'user_admin',
    email: 'admin@sparkproglobal.com',
    name: 'Spark Admin',
    role: 'spark_admin',
    salonIds: ['salon_tantrum', 'salon_demo_two', 'salon_demo_three'],
  },
  {
    id: 'user_assistant',
    email: 'assistant@sparkproglobal.com',
    name: 'Spark Assistant',
    role: 'assistant',
    salonIds: ['salon_tantrum', 'salon_demo_three'],
  },
  {
    id: 'user_client',
    email: 'owner@tantrumhair.example',
    ...DEFAULT_OWNER,
    role: 'salon_client',
    salonIds: [...OWNER_SALON_IDS],
  },
];

export const MOCK_SALONS: Salon[] = [
  {
    id: 'salon_tantrum',
    name: 'Tantrum Hair Salon',
    location: 'Mesa',
    timezone: 'Australia/Brisbane',
    currency: 'AUD',
    syncStatus: 'ok',
    lastSyncedAt: iso(0),
    memberRole: 'owner',
  },
  {
    id: 'salon_demo_two',
    name: 'Second Salon (demo)',
    timezone: 'Australia/Sydney',
    currency: 'AUD',
    syncStatus: 'not_connected',
    lastSyncedAt: null,
    memberRole: 'owner',
  },
  {
    id: 'salon_demo_three',
    name: 'Third Salon (demo)',
    timezone: 'Asia/Manila',
    currency: 'PHP',
    syncStatus: 'stale',
    lastSyncedAt: iso(4),
    memberRole: 'admin',
  },
  {
    id: 'salon_tantrum_paddington',
    name: 'Tantrum Hair Salon',
    location: 'Paddington',
    timezone: 'Australia/Brisbane',
    currency: 'AUD',
    syncStatus: 'ok',
    lastSyncedAt: iso(0),
    memberRole: 'owner',
  },
  {
    id: 'salon_tantrum_bulimba',
    name: 'Tantrum Hair Salon',
    location: 'Bulimba',
    timezone: 'Australia/Brisbane',
    currency: 'AUD',
    syncStatus: 'ok',
    lastSyncedAt: iso(0),
    memberRole: 'owner',
  },
];

const TARGETS: Record<KpiKey, number> = {
  REVENUE: 24000,
  AVERAGE_TICKET: 130,
  REBOOKING_RATE: 55,
  NEW_CLIENT_RETENTION: 40,
  UTILISATION: 80,
  RETAIL_PERCENTAGE: 12,
  NEW_CLIENTS: 30,
  CANCELLATIONS: 6,
};

/** Five periods in a row, each `weeks` long, ending yesterday. */
function trendOf(seed: number, weeks: number, value: number, previous: number, spread: number, decimals = 0): TrendPoint[] {
  const rand = seeded(seed);
  const f = 10 ** decimals;
  const earlier = Array.from({ length: 3 }, () => Math.max(0, Math.round((value + (rand() - 0.5) * 2 * spread) * f) / f));
  const values = [...earlier, previous, value];
  return values.map((v, i) => {
    const end = 1 + (4 - i) * 7 * weeks;
    return { start: dateOnly(end + 7 * weeks - 1), end: dateOnly(end), value: v };
  });
}

function buildKpis(salon: Salon, seed: number, weeks: number, empty: boolean): PulseKpi[] {
  const goal = (key: KpiKey) => goalOn(salon, key, utcToday());
  if (empty) {
    return KPI_KEYS.map((key) => ({
      key,
      label: KPI_INFO[key].label,
      unit: KPI_UNIT[key],
      value: null,
      previousValue: null,
      target: goal(key),
      benchmark: industryTarget(key),
      higherIsBetter: !LOWER_IS_BETTER.has(key),
      status: 'NO_DATA',
      trend: trendOf(seed, weeks, 0, 0, 0).map((p) => ({ ...p, value: null })),
    }));
  }

  const rand = seeded(seed);
  const round1 = (n: number) => Math.round(n * 10) / 10;
  const revenue = Math.round((18000 + rand() * 9000) * weeks);
  const revenuePrev = Math.round(revenue * (0.9 + rand() * 0.2));
  const tickets = Math.round(150 + rand() * 90);
  const ticket = Math.round((revenue / weeks / tickets) * 100) / 100;
  const ticketPrev = Math.round(ticket * (0.92 + rand() * 0.16) * 100) / 100;

  const values: Record<KpiKey, { value: number; previous: number; decimals: number; spread: number }> = {
    REVENUE: { value: revenue, previous: revenuePrev, decimals: 0, spread: revenue * 0.12 },
    AVERAGE_TICKET: { value: ticket, previous: ticketPrev, decimals: 2, spread: 12 },
    REBOOKING_RATE: { value: round1(38 + rand() * 24), previous: round1(38 + rand() * 24), decimals: 1, spread: 6 },
    NEW_CLIENT_RETENTION: { value: round1(26 + rand() * 20), previous: round1(26 + rand() * 20), decimals: 1, spread: 5 },
    UTILISATION: { value: round1(68 + rand() * 18), previous: round1(68 + rand() * 18), decimals: 1, spread: 5 },
    RETAIL_PERCENTAGE: { value: round1(6 + rand() * 9), previous: round1(6 + rand() * 9), decimals: 1, spread: 2.5 },
    NEW_CLIENTS: {
      value: Math.round((14 + rand() * 26) * weeks),
      previous: Math.round((14 + rand() * 26) * weeks),
      decimals: 0,
      spread: 7,
    },
    CANCELLATIONS: {
      value: Math.round((4 + rand() * 14) * weeks),
      previous: Math.round((4 + rand() * 14) * weeks),
      decimals: 0,
      spread: 4,
    },
  };

  return KPI_KEYS.map((key, index) => {
    const row = values[key];
    const higherIsBetter = !LOWER_IS_BETTER.has(key);
    const weekly = goal(key);
    const target = weekly === null ? null : scaleWeeklyTarget(key, weekly, weeks * 7);
    const kpi: PulseKpi = {
      key,
      label: KPI_INFO[key].label,
      unit: KPI_UNIT[key],
      value: row.value,
      previousValue: row.previous,
      target,
      benchmark: industryTarget(key),
      higherIsBetter,
      status: 'NO_TARGET',
      trend: trendOf(seed + index + 1, weeks, row.value, row.previous, row.spread, row.decimals),
    };
    kpi.status = statusOf(kpi);
    return kpi;
  });
}

export function attentionOf(kpis: PulseKpi[]): KpiKey[] {
  const shortfall = (k: PulseKpi): number => {
    if (k.value === null || k.target === null || k.target === 0) return 0;
    const gap = k.higherIsBetter ? k.target - k.value : k.value - k.target;
    return gap / k.target;
  };
  return kpis
    .filter((k) => shortfall(k) > 0)
    .sort((a, b) => shortfall(b) - shortfall(a))
    .map((k) => k.key);
}

export function mockDashboard(salonId: string, granularity: Granularity = 'WEEK', salonOverride?: Salon): Dashboard {
  const salon = salonOverride ?? MOCK_SALONS.find((s) => s.id === salonId) ?? MOCK_SALONS[0]!;
  const weeks = granularity === 'WEEK' ? 1 : granularity === 'FOUR_WEEKS' ? 4 : 12;
  const empty = salon.syncStatus === 'not_connected';
  const seed = salon.id.length * 7919 + (weeks - 1) * 131;
  const kpis = buildKpis(salon, seed, weeks, empty);
  return {
    salonId: salon.id,
    currency: salon.currency,
    period: {
      start: dateOnly(7 * weeks),
      end: dateOnly(1),
      granularity,
      label: weeks === 1 ? 'Last 7 days' : `Last ${weeks} weeks`,
    },
    kpis,
    attention: empty ? [] : attentionOf(kpis),
  };
}

export interface DayTotals {
  date: string;
  revenue: number;
  retail: number;
  tickets: number;
  newClients: number;
  cancellations: number;
  visits: number;
  rebooked: number;
  firstVisits: number;
  retained: number;
  bookedMinutes: number;
  availableMinutes: number;
  stylists: Record<string, number>;
  /** Stylists on the roster who didn't work that day. */
  away?: string[];
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

const STYLIST_WEIGHTS = [0.34, 0.27, 0.23, 0.16];
const WEEKDAY_FACTOR = [0.72, 0.86, 0.94, 1, 1.08, 1.22, 0.64];

function rawDay(salonId: string, date: string, stylists: Stylist[]): DayTotals {
  const rand = seeded(hashString(`${salonId}:${date}`));
  const weekday = new Date(`${date}T00:00:00.000Z`).getUTCDay();
  const factor = WEEKDAY_FACTOR[weekday] ?? 1;
  const revenue = Math.round((2100 + rand() * 900) * factor);
  const retailShare = 0.07 + rand() * 0.05;
  const retail = Math.round(revenue * retailShare);
  const tickets = Math.max(8, Math.round(revenue / (92 + rand() * 28)));
  const visits = tickets;
  const firstVisits = Math.max(1, Math.round(2 + rand() * 5 * factor));
  const stylistRevenue: Record<string, number> = {};
  let assigned = 0;
  stylists.forEach((stylist, index) => {
    const weight = STYLIST_WEIGHTS[index] ?? 1 / Math.max(stylists.length, 1);
    const amount = index === stylists.length - 1 ? revenue - assigned : Math.round(revenue * weight * (0.92 + rand() * 0.16));
    stylistRevenue[stylist.id] = Math.max(0, amount);
    assigned += stylistRevenue[stylist.id] ?? 0;
  });
  if (stylists.length) {
    const last = stylists[stylists.length - 1]!;
    const drift = revenue - Object.values(stylistRevenue).reduce((sum, n) => sum + n, 0);
    stylistRevenue[last.id] = Math.max(0, (stylistRevenue[last.id] ?? 0) + drift);
  }
  return {
    date,
    revenue,
    retail,
    tickets,
    newClients: firstVisits,
    cancellations: Math.round(rand() * 3 * factor),
    visits,
    rebooked: Math.round(visits * (0.34 + rand() * 0.18)),
    firstVisits,
    retained: Math.round(firstVisits * (0.24 + rand() * 0.2)),
    bookedMinutes: Math.round((280 + rand() * 80) * factor * stylists.length),
    availableMinutes: Math.round(420 * Math.max(factor, 0.7) * stylists.length),
    stylists: stylistRevenue,
  };
}

function scaleDays(days: DayTotals[], revenueTarget: number): DayTotals[] {
  const current = days.reduce((sum, day) => sum + day.revenue, 0);
  if (!current || current === revenueTarget) return days;
  const factor = revenueTarget / current;
  return days.map((day, index) => {
    const revenue = index === days.length - 1
      ? revenueTarget - days.slice(0, -1).reduce((sum, row) => sum + Math.round(row.revenue * factor), 0)
      : Math.round(day.revenue * factor);
    const retail = Math.min(revenue, Math.round(day.retail * factor));
    const stylists = { ...day.stylists };
    const ids = Object.keys(stylists);
    let assigned = 0;
    ids.forEach((id, i) => {
      const amount = i === ids.length - 1 ? revenue - assigned : Math.round((stylists[id] ?? 0) * factor);
      stylists[id] = Math.max(0, amount);
      assigned += stylists[id] ?? 0;
    });
    return {
      ...day,
      revenue,
      retail,
      tickets: Math.max(1, Math.round(day.tickets * factor)),
      stylists,
    };
  });
}

function distributeInt(weights: number[], target: number, min = 0): number[] {
  if (!weights.length) return [];
  const totalWeight = weights.reduce((sum, w) => sum + Math.max(w, 0.1), 0) || 1;
  const values = weights.map((w) => Math.max(min, Math.round((target * Math.max(w, 0.1)) / totalWeight)));
  let diff = target - values.reduce((sum, n) => sum + n, 0);
  let cursor = values.length - 1;
  while (diff !== 0 && values.length > 0) {
    const idx = ((cursor % values.length) + values.length) % values.length;
    if (diff > 0) {
      values[idx] = (values[idx] ?? 0) + 1;
      diff -= 1;
    } else if ((values[idx] ?? 0) > min) {
      values[idx] = (values[idx] ?? 0) - 1;
      diff += 1;
    } else if (values.every((v) => v <= min)) {
      break;
    }
    cursor -= 1;
  }
  return values;
}

function reconcileWeekToKpis(days: DayTotals[], kpis: PulseKpi[], usePrevious: boolean): DayTotals[] {
  const byKey = new Map(kpis.map((k) => [k.key, usePrevious ? k.previousValue : k.value]));
  const revTarget = byKey.get('REVENUE') ?? days.reduce((s, d) => s + d.revenue, 0);
  const avgTicket = byKey.get('AVERAGE_TICKET') ?? 100;
  const rebookingRate = byKey.get('REBOOKING_RATE') ?? 45;
  const retentionRate = byKey.get('NEW_CLIENT_RETENTION') ?? 35;
  const utilisationRate = byKey.get('UTILISATION') ?? 75;
  const retailPct = byKey.get('RETAIL_PERCENTAGE') ?? 10;
  const newClientsTarget = Math.max(days.length, Math.round(byKey.get('NEW_CLIENTS') ?? 21));
  const cancellationsTarget = Math.max(0, Math.round(byKey.get('CANCELLATIONS') ?? 6));

  const scaled = scaleDays(days, Math.round(revTarget));
  const weights = scaled.map((d) => d.revenue);
  const retailTarget = Math.round((revTarget * retailPct) / 100);
  const ticketsTarget = Math.max(days.length * 4, Math.round(revTarget / Math.max(avgTicket, 20)));
  const rebookedTarget = Math.min(ticketsTarget, Math.round((ticketsTarget * rebookingRate) / 100));
  const retainedTarget = Math.min(newClientsTarget, Math.round((newClientsTarget * retentionRate) / 100));
  const availTotal = scaled.reduce((s, d) => s + d.availableMinutes, 0);
  const bookedTarget = Math.round((availTotal * utilisationRate) / 100);

  const retails = distributeInt(weights, retailTarget, 0);
  const tickets = distributeInt(weights, ticketsTarget, 4);
  const rebooked = distributeInt(tickets, rebookedTarget, 0).map((val, i) => Math.min(val, tickets[i] ?? val));
  const firstVisits = distributeInt(weights, newClientsTarget, 1).map((val, i) => Math.min(val, tickets[i] ?? val));
  const retained = distributeInt(firstVisits, retainedTarget, 0).map((val, i) => Math.min(val, firstVisits[i] ?? val));
  const cancellations = distributeInt(weights, cancellationsTarget, 0);
  const bookedMinutes = distributeInt(scaled.map((d) => d.availableMinutes), bookedTarget, 60);

  return scaled.map((day, i) => ({
    ...day,
    retail: Math.min(day.revenue, retails[i] ?? day.retail),
    tickets: tickets[i] ?? day.tickets,
    visits: tickets[i] ?? day.visits,
    rebooked: rebooked[i] ?? day.rebooked,
    newClients: firstVisits[i] ?? day.newClients,
    firstVisits: firstVisits[i] ?? day.firstVisits,
    retained: retained[i] ?? day.retained,
    cancellations: cancellations[i] ?? day.cancellations,
    bookedMinutes: bookedMinutes[i] ?? day.bookedMinutes,
  }));
}

function scaledWeek(salon: Salon, start: string, end: string, kpis: PulseKpi[], usePrevious: boolean): DayTotals[] {
  const stylists = teamOf(salon);
  const days = eachDay(start, end).map((date) => rawDay(salon.id, date, stylists));
  if (salon.syncStatus === 'not_connected') return days;
  return reconcileWeekToKpis(days, kpis, usePrevious);
}

function daysFor(salon: Salon, start: string, end: string): DayTotals[] {
  const stylists = teamOf(salon);
  const thisWeek = resolveRange({ key: 'THIS_WEEK' });
  const lastWeek = resolveRange({ key: 'LAST_WEEK' });
  const weekBefore = comparisonWindow(lastWeek);
  const weekly = mockDashboard(salon.id, 'WEEK', salon);
  const thisWeekDays = scaledWeek(salon, thisWeek.start, thisWeek.end, weekly.kpis, false);
  const lastWeekDays = scaledWeek(salon, lastWeek.start, lastWeek.end, weekly.kpis, true);
  const earlier = weekly.kpis.map((kpi) => ({ ...kpi, previousValue: kpi.trend[kpi.trend.length - 3]?.value ?? kpi.previousValue }));
  const weekBeforeDays = scaledWeek(salon, weekBefore.start, weekBefore.end, earlier, true);
  const pinned = new Map([...weekBeforeDays, ...lastWeekDays, ...thisWeekDays].map((day) => [day.date, day]));
  const daysAway = sampleDaysAway().filter((item) => item.salonId === salon.id);
  return eachDay(start, end).map((date) => {
    const day = pinned.get(date) ?? rawDay(salon.id, date, stylists);
    const away = daysAway.filter((item) => item.date === date).map((item) => item.stylistId);
    return away.length ? withAway(salon, day, away) : day;
  });
}

/** Whole days the sample stylists were away. Each is a day of this week or last week, so the samples never go stale. */
const SAMPLE_AWAY: ReadonlyArray<Pick<Absence, 'id' | 'salonId' | 'stylistId' | 'type' | 'reason'> & { week: 'this' | 'last'; weekday: number; recorded: boolean }> = [
  { id: 'abs_1', salonId: 'salon_tantrum', stylistId: 'st_kai', week: 'this', weekday: 1, type: 'CALL_OUT', reason: 'Sick leave', recorded: true },
  { id: 'abs_2', salonId: 'salon_tantrum', stylistId: 'st_mia', week: 'last', weekday: 3, type: 'ABSENCE', reason: 'Personal leave', recorded: true },
  // Nobody wrote this one down, so Stella asks about it.
  { id: 'abs_3', salonId: 'salon_tantrum', stylistId: 'st_jules', week: 'last', weekday: 4, type: 'ABSENCE', reason: '', recorded: false },
  { id: 'abs_4', salonId: 'salon_tantrum_paddington', stylistId: 'st_noah', week: 'last', weekday: 2, type: 'ABSENCE', reason: 'Personal leave', recorded: true },
  { id: 'abs_5', salonId: 'salon_tantrum_bulimba', stylistId: 'st_eli', week: 'last', weekday: 1, type: 'CALL_OUT', reason: 'Sick leave', recorded: true },
];

/** `weekday` counts from Monday as 0. A day of this week that hasn't come yet moves to today. */
function sampleDaysAway() {
  const today = utcToday();
  const monday = startOfWeek(today);
  return SAMPLE_AWAY.map((item) => {
    const date = addDays(monday, item.weekday - (item.week === 'last' ? 7 : 0));
    return { ...item, date: date > today ? today : date };
  });
}

/** The day without anyone who was away: their hours stay on the roster, and their bookings, bills and visits go. */
function withAway(salon: Salon, day: DayTotals, away: string[]): DayTotals {
  const team = teamOf(salon);
  const booked = bookedByStylist(salon, day, team);
  const lost = away.reduce((sum, id) => sum + (day.stylists[id] ?? 0), 0);
  const lostMinutes = team.reduce((sum, stylist, i) => sum + (away.includes(stylist.id) ? (booked[i] ?? 0) : 0), 0);
  const kept = (count: number) => Math.round(count * (day.revenue ? 1 - lost / day.revenue : 1));
  const visits = Math.max(1, kept(day.visits));
  const firstVisits = Math.min(visits, kept(day.firstVisits));
  return {
    ...day,
    away,
    revenue: day.revenue - lost,
    retail: kept(day.retail),
    tickets: visits,
    visits,
    rebooked: Math.min(visits, kept(day.rebooked)),
    newClients: firstVisits,
    firstVisits,
    retained: Math.min(firstVisits, kept(day.retained)),
    bookedMinutes: day.bookedMinutes - lostMinutes,
    stylists: { ...day.stylists, ...Object.fromEntries(away.map((id) => [id, 0])) },
  };
}

/** Everyone who worked that day. */
const presentOn = (salon: Salon, day: DayTotals): Stylist[] => teamOf(salon).filter((stylist) => !day.away?.includes(stylist.id));

const availableByStylist = (team: Stylist[], availableMinutes: number) => distributeInt(STYLIST_WEIGHTS.slice(0, team.length), availableMinutes, 120);

/** Some weeks a stylist is busier than their roster share, so the team is not equally booked every day. `who` is the whole team, or whoever worked. */
function bookedByStylist(salon: Salon, day: DayTotals, who: Stylist[]): number[] {
  const team = teamOf(salon);
  return distributeInt(
    who.map((stylist) => {
      const lean = seeded(hashString(`${salon.id}:${stylist.id}:${startOfWeek(day.date)}:booked`));
      return (STYLIST_WEIGHTS[team.indexOf(stylist)] ?? 0.2) * (0.88 + lean() * 0.24);
    }),
    day.bookedMinutes,
    60,
  );
}

/** How long a stylist is on the roster for on any day, after breaks. */
export function rosteredMinutes(salon: Pick<Salon, 'id' | 'syncStatus'>, stylistId: string, date: string): number {
  const team = teamOf(salon);
  const index = team.findIndex((stylist) => stylist.id === stylistId);
  return index < 0 ? 0 : (availableByStylist(team, rawDay(salon.id, date, team).availableMinutes)[index] ?? 0);
}

export function sumDays(days: DayTotals[]) {
  return days.reduce(
    (acc, day) => ({
      revenue: acc.revenue + day.revenue,
      retail: acc.retail + day.retail,
      tickets: acc.tickets + day.tickets,
      newClients: acc.newClients + day.newClients,
      cancellations: acc.cancellations + day.cancellations,
      visits: acc.visits + day.visits,
      rebooked: acc.rebooked + day.rebooked,
      firstVisits: acc.firstVisits + day.firstVisits,
      retained: acc.retained + day.retained,
      bookedMinutes: acc.bookedMinutes + day.bookedMinutes,
      availableMinutes: acc.availableMinutes + day.availableMinutes,
    }),
    {
      revenue: 0,
      retail: 0,
      tickets: 0,
      newClients: 0,
      cancellations: 0,
      visits: 0,
      rebooked: 0,
      firstVisits: 0,
      retained: 0,
      bookedMinutes: 0,
      availableMinutes: 0,
    },
  );
}

export function kpiFromTotals(
  key: KpiKey,
  current: ReturnType<typeof sumDays>,
  previous: ReturnType<typeof sumDays>,
  days: number,
  empty: boolean,
  /** The weekly goal in force. */
  weekly: number | null,
): PulseKpi {
  const round1 = (n: number) => Math.round(n * 10) / 10;
  const valueOf = (totals: ReturnType<typeof sumDays>): number | null => {
    if (empty) return null;
    switch (key) {
      case 'REVENUE':
        return totals.revenue;
      case 'AVERAGE_TICKET':
        return totals.tickets ? Math.round((totals.revenue / totals.tickets) * 100) / 100 : 0;
      case 'REBOOKING_RATE':
        return totals.visits ? round1((totals.rebooked / totals.visits) * 100) : 0;
      case 'NEW_CLIENT_RETENTION':
        return totals.firstVisits ? round1((totals.retained / totals.firstVisits) * 100) : 0;
      case 'UTILISATION':
        return totals.availableMinutes ? round1((totals.bookedMinutes / totals.availableMinutes) * 100) : 0;
      case 'RETAIL_PERCENTAGE':
        return totals.revenue ? round1((totals.retail / totals.revenue) * 100) : 0;
      case 'NEW_CLIENTS':
        return totals.newClients;
      case 'CANCELLATIONS':
        return totals.cancellations;
    }
  };
  const kpi: PulseKpi = {
    key,
    label: KPI_INFO[key].label,
    unit: KPI_UNIT[key],
    value: valueOf(current),
    previousValue: valueOf(previous),
    target: empty || weekly === null ? weekly : scaleWeeklyTarget(key, weekly, days),
    benchmark: industryTarget(key),
    higherIsBetter: !LOWER_IS_BETTER.has(key),
    status: 'NO_TARGET',
    trend: [],
  };
  kpi.status = statusOf(kpi);
  return kpi;
}

function salonOf(salonId: string, salonOverride?: Salon): Salon {
  return salonOverride ?? MOCK_SALONS.find((s) => s.id === salonId) ?? MOCK_SALONS[0]!;
}

/** The dates to measure and what to measure them against. Dates picked by hand are taken as they are. */
function measured(selected: DateRangeSelection, focus: { start: string; end: string } | null | undefined, compareTo: CompareTo) {
  const range = resolveRange(selected);
  const view = viewWindow(range, focus);
  return { range, view, ...(focus ? { now: view, before: comparisonWindow(view, compareTo) } : soFar(range, compareTo)) };
}

/** The window on screen: the selected range, or the day, week or month picked inside it. */
function viewWindow(range: DateWindow, focus?: { start: string; end: string } | null): DateWindow {
  if (!focus) return range;
  const comparisonLabel = focus.start === focus.end ? 'Day before' : 'Previous period';
  return { ...focus, label: range.label, comparisonLabel, days: eachDay(focus.start, focus.end).length };
}

export function mockDashboardForRange(
  salonId: string,
  selection: DateRangeSelection,
  salonOverride?: Salon,
  compareTo: CompareTo = 'PREVIOUS',
): Dashboard {
  const salon = salonOf(salonId, salonOverride);
  const { now: range, before: previous } = measured(selection, null, compareTo);
  const empty = salon.syncStatus === 'not_connected';
  const currentTotals = sumDays(daysFor(salon, range.start, range.end));
  const previousTotals = sumDays(daysFor(salon, previous.start, previous.end));
  const kpis = KPI_KEYS.map((key) => kpiFromTotals(key, currentTotals, previousTotals, range.days, empty, goalOn(salon, key, range.end)));
  return {
    salonId: salon.id,
    currency: salon.currency,
    period: { start: range.start, end: range.end, granularity: 'WEEK', label: range.label },
    comparisonLabel: previous.comparisonLabel,
    comparison: { start: previous.start, end: previous.end, label: previous.comparisonLabel, compareTo },
    kpis,
    attention: empty ? [] : attentionOf(kpis),
  };
}

function kpiValueForSlice(key: KpiKey, days: DayTotals[]): number {
  const totals = sumDays(days);
  const kpi = kpiFromTotals(key, totals, totals, Math.max(1, days.length), false, null);
  return kpi.value ?? 0;
}

/** How many weeks an expected day is worked out from. */
const EXPECTED_WEEKS = 4;

/** What a day usually brings: the same weekday over the last four weeks. A rate takes all four together, and a total is averaged. */
function expectedValue(key: KpiKey, date: string, past: Map<string, DayTotals>): number {
  const days = Array.from({ length: EXPECTED_WEEKS }, (_, i) => past.get(addDays(date, -7 * (i + 1)))).filter((day): day is DayTotals => Boolean(day));
  const value = kpiValueForSlice(key, days);
  const isTotal = key === 'REVENUE' || key === 'NEW_CLIENTS' || key === 'CANCELLATIONS';
  return isTotal ? Math.round(value / Math.max(1, days.length)) : value;
}

function barsFor(salon: Salon, start: string, end: string, grain: Exclude<ChartGrain, 'none'>, key: KpiKey = 'REVENUE'): RevenueBar[] {
  if (grain === 'day') {
    const today = utcToday();
    const past = end > today ? new Map(daysFor(salon, addDays(start, -7 * EXPECTED_WEEKS), today).map((day) => [day.date, day])) : null;
    return daysFor(salon, start, end).map((day) => {
      const expected = past !== null && day.date > today;
      return {
        key: day.date,
        start: day.date,
        end: day.date,
        label: dayCountLabel(start, end, day.date),
        value: expected ? expectedValue(key, day.date, past) : kpiValueForSlice(key, [day]),
        grain: 'day',
        ...(expected ? { expected } : {}),
      };
    });
  }
  if (grain === 'week') {
    const bars: RevenueBar[] = [];
    let cursor = startOfWeek(start);
    while (cursor <= end) {
      const weekEnd = addDays(cursor, 6);
      const sliceStart = cursor < start ? start : cursor;
      const sliceEnd = weekEnd > end ? end : weekEnd;
      bars.push({
        key: sliceStart,
        start: sliceStart,
        end: sliceEnd,
        label: formatWeekLabel(sliceStart),
        value: kpiValueForSlice(key, daysFor(salon, sliceStart, sliceEnd)),
        grain: 'week',
      });
      cursor = addDays(cursor, 7);
    }
    return bars;
  }
  const bars: RevenueBar[] = [];
  let cursor = `${start.slice(0, 7)}-01`;
  while (cursor <= end) {
    const monthEnd = addDays(`${addDays(cursor, 32).slice(0, 7)}-01`, -1);
    const sliceStart = cursor < start ? start : cursor;
    const sliceEnd = monthEnd > end ? end : monthEnd;
    bars.push({
      key: sliceStart.slice(0, 7),
      start: sliceStart,
      end: sliceEnd,
      label: formatMonthLabel(sliceStart),
      value: kpiValueForSlice(key, daysFor(salon, sliceStart, sliceEnd)),
      grain: 'month',
    });
    cursor = addDays(monthEnd, 1);
  }
  return bars;
}

/** What a number is made of, in dollars, visits or hours: "$1,858 of $13,974". Null when there was nothing to measure. */
export function amountsBehind(salon: Salon, { start, end }: { start: string; end: string }, key: KpiKey): string | null {
  const totals = sumDays(daysFor(salon, start, end));
  const money = (value: number) => new Intl.NumberFormat('en-AU', { style: 'currency', currency: salon.currency, maximumFractionDigits: 0 }).format(value);
  const count = (value: number, one: string) => `${value.toLocaleString('en-AU')} ${one}${value === 1 ? '' : 's'}`;
  const hours = (minutes: number) => (Math.round(minutes / 6) / 10).toLocaleString('en-AU');
  switch (key) {
    case 'RETAIL_PERCENTAGE':
      return totals.revenue ? `${money(totals.retail)} of ${money(totals.revenue)}` : null;
    case 'REBOOKING_RATE':
      return totals.visits ? `${totals.rebooked.toLocaleString('en-AU')} of ${count(totals.visits, 'visit')}` : null;
    case 'NEW_CLIENT_RETENTION':
      return totals.firstVisits ? `${totals.retained} of ${count(totals.firstVisits, 'new client')}` : null;
    case 'UTILISATION':
      return totals.availableMinutes ? `${hours(totals.bookedMinutes)} of ${hours(totals.availableMinutes)} hours` : null;
    case 'AVERAGE_TICKET':
      return totals.tickets ? `${money(totals.revenue)}, ${count(totals.tickets, 'bill')}` : null;
    case 'CANCELLATIONS':
      return `of ${count(totals.visits + totals.cancellations, 'booking')}`;
    case 'NEW_CLIENTS':
      return `of ${count(totals.visits, 'visit')}`;
    case 'REVENUE':
      return count(totals.tickets, 'bill');
  }
}

/** One number in the same bars as the revenue chart. Null where there was nothing to measure, such as a day with no new clients. */
export function mockTrendBars(salon: Salon, { start, end }: DateWindow, grain: Exclude<ChartGrain, 'none'>, key: KpiKey) {
  const days = daysFor(salon, start, end);
  return barsFor(salon, start, end, grain, key).map((bar) => {
    if (bar.expected) return bar;
    const slice = days.filter((day) => day.date >= bar.start && day.date <= bar.end);
    const totals = sumDays(slice);
    return { ...bar, value: kpiFromTotals(key, totals, totals, slice.length, false, null).value };
  });
}

function dayCountLabel(start: string, end: string, date: string): string {
  return eachDay(start, end).length <= 7 ? formatDayLabel(date) : formatDayNumber(date);
}

const FIRST_NAMES = [
  'Ava', 'Noah', 'Ruby', 'Leo', 'Isla', 'Jack', 'Chloe', 'Henry', 'Grace', 'Oscar', 'Mila', 'Theo',
  'Zoe', 'Ethan', 'Lucy', 'Finn', 'Priya', 'Hugo', 'Sofia', 'Max', 'Hannah', 'Eli', 'Matilda', 'Sam',
];
const LAST_NAMES = [
  'Brooks', 'Patel', 'Walsh', 'Martin', 'Nguyen', 'Turner', 'Adams', 'Cole', 'Kim', 'Reid',
  'Singh', 'Murphy', 'Costa', 'Bennett', 'Tran', 'Hughes', 'Rossi', 'Campbell', 'Lee', 'Fraser',
];
/** Big enough that most clients visit once or twice a month, like a real salon. */
const CLIENTS = FIRST_NAMES.flatMap((first) => LAST_NAMES.map((last) => `${first} ${last}`));
const SERVICES = ['Cut & finish', 'Colour', 'Blow dry', 'Treatment'];
const SERVICE_CATEGORIES: Record<string, string> = {
  'Cut & finish': 'Haircutting',
  Colour: 'Colour Services',
  'Blow dry': 'Styling',
  Treatment: 'Treatments',
};
const SERVICE_MINUTES: Record<string, number> = {
  'Cut & finish': 60,
  Colour: 90,
  'Blow dry': 45,
  Treatment: 30,
};
const RETAIL_ITEMS = ['Repair shampoo', 'Conditioner', 'Heat spray', 'Styling cream'];
const SOURCES: Array<'Online booking' | 'In salon' | 'Phone'> = ['Online booking', 'In salon', 'Phone'];

function splitAmount(total: number, parts: number, rand: () => number): number[] {
  if (parts <= 0) return [];
  if (parts === 1) return [total];
  const weights = Array.from({ length: parts }, () => 0.6 + rand());
  const weightSum = weights.reduce((sum, n) => sum + n, 0);
  const amounts = weights.map((weight) => Math.max(1, Math.round((total * weight) / weightSum)));
  const drift = total - amounts.reduce((sum, n) => sum + n, 0);
  amounts[amounts.length - 1] = (amounts[amounts.length - 1] ?? 0) + drift;
  if ((amounts[amounts.length - 1] ?? 0) < 0) {
    amounts[amounts.length - 1] = 0;
  }
  const leftover = total - amounts.reduce((sum, n) => sum + n, 0);
  amounts[0] = (amounts[0] ?? 0) + leftover;
  return amounts;
}

function enrichTransaction(tx: RevenueTransaction, rand: () => number): RevenueTransaction {
  const serviceAmount = tx.lines.filter((l) => l.kind === 'SERVICE').reduce((sum, l) => sum + l.amount, 0);
  const retailAmount = tx.lines.filter((l) => l.kind === 'RETAIL').reduce((sum, l) => sum + l.amount, 0);
  const itemCount = tx.lines.reduce((sum, l) => sum + (l.quantity ?? 1), 0);
  const discountAmount = rand() > 0.84 ? Math.round(tx.total * 0.1) : 0;
  const tipAmount = rand() > 0.68 ? Math.round(serviceAmount * 0.08) : 0;
  return {
    ...tx,
    transactionExternalId: tx.transactionExternalId ?? `ph_tx_${tx.id.replace(/[^a-zA-Z0-9]/g, '')}`,
    serviceAmount,
    retailAmount,
    itemCount,
    discountAmount,
    tipAmount,
  };
}

function transactionsForDay(salon: Salon, day: DayTotals): RevenueTransaction[] {
  const stylists = presentOn(salon, day);
  if (!stylists.length || day.revenue <= 0) return [];
  const rand = seeded(hashString(`${salon.id}:${day.date}:tx`));
  const retailTarget = Math.min(day.revenue, day.retail);
  const serviceTarget = day.revenue - retailTarget;
  const ticketCount = Math.max(1, day.tickets);
  const serviceAmounts = splitAmount(serviceTarget, ticketCount, rand);
  const retailTickets = Math.min(ticketCount, Math.max(retailTarget > 0 ? 1 : 0, Math.round(ticketCount * 0.35)));
  const retailAmounts = splitAmount(retailTarget, retailTickets, rand);
  const remaining = { ...day.stylists };

  return serviceAmounts
    .map((serviceAmount, index) => {
      const retailAmount = index < retailAmounts.length ? (retailAmounts[index] ?? 0) : 0;
      const total = serviceAmount + retailAmount;
      const stylist =
        stylists
          .slice()
          .sort((a, b) => (remaining[b.id] ?? 0) - (remaining[a.id] ?? 0))
          .find((item) => (remaining[item.id] ?? 0) > 0) ?? stylists[index % stylists.length]!;
      remaining[stylist.id] = Math.max(0, (remaining[stylist.id] ?? 0) - total);
      const hour = 9 + Math.floor(rand() * 8);
      const minute = rand() > 0.5 ? 30 : 0;
      const serviceName = SERVICES[Math.floor(rand() * SERVICES.length)] ?? SERVICES[0]!;
      const lines: RevenueLine[] = [
        {
          kind: 'SERVICE',
          name: serviceName,
          amount: serviceAmount,
          quantity: 1,
          serviceCategory: SERVICE_CATEGORIES[serviceName] ?? 'Services',
        },
      ];
      if (retailAmount > 0) {
        lines.push({
          kind: 'RETAIL' as const,
          name: RETAIL_ITEMS[Math.floor(rand() * RETAIL_ITEMS.length)] ?? RETAIL_ITEMS[0]!,
          amount: retailAmount,
          quantity: 1,
        });
      }
      return enrichTransaction(
        {
          id: `${day.date}-${index + 1}`,
          transactionExternalId: `ph_tx_${day.date.replace(/-/g, '')}_${index + 1}`,
          date: day.date,
          time: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
          clientName: CLIENTS[Math.floor(rand() * CLIENTS.length)] ?? CLIENTS[0]!,
          stylistId: stylist.id,
          stylistName: stylist.displayName,
          total,
          serviceAmount,
          retailAmount,
          itemCount: lines.length,
          discountAmount: 0,
          tipAmount: 0,
          lines,
        },
        rand,
      );
    })
    .map((tx, index, all) => {
      if (index !== all.length - 1) return tx;
      const serviceSum = all.reduce(
        (sum, row) => sum + row.lines.filter((line) => line.kind === 'SERVICE').reduce((n, line) => n + line.amount, 0),
        0,
      );
      const retailSum = all.reduce(
        (sum, row) => sum + row.lines.filter((line) => line.kind === 'RETAIL').reduce((n, line) => n + line.amount, 0),
        0,
      );
      const serviceLine = tx.lines.find((line) => line.kind === 'SERVICE');
      const retailLine = tx.lines.find((line) => line.kind === 'RETAIL');
      if (serviceLine) serviceLine.amount += serviceTarget - serviceSum;
      if (retailLine) retailLine.amount += retailTarget - retailSum;
      else if (retailTarget - retailSum !== 0) {
        tx.lines.push({ kind: 'RETAIL', name: RETAIL_ITEMS[0]!, amount: retailTarget - retailSum, quantity: 1 });
      }
      tx.total = tx.lines.reduce((sum, line) => sum + line.amount, 0);
      return enrichTransaction(tx, rand);
    })
    .map((tx, index, all) => {
      if (index !== all.length - 1) return tx;
      const sum = all.reduce((n, row) => n + row.total, 0);
      const drift = day.revenue - sum;
      if (!drift) return tx;
      const serviceLine = tx.lines.find((line) => line.kind === 'SERVICE');
      if (serviceLine) serviceLine.amount += drift;
      tx.total += drift;
      return enrichTransaction(tx, rand);
    });
}

function visitsForDay(salon: Salon, day: DayTotals, transactions: RevenueTransaction[]): VisitRecord[] {
  const stylists = presentOn(salon, day);
  if (!stylists.length || day.visits <= 0) return [];
  const rand = seeded(hashString(`${salon.id}:${day.date}:visits`));
  const count = Math.max(1, day.visits);
  const firstCount = Math.min(count, Math.max(0, day.firstVisits));
  const retainedCount = Math.min(firstCount, Math.max(0, day.retained));
  const rebookedCount = Math.min(count, Math.max(0, day.rebooked));

  const firstIndices = new Set<number>();
  for (let i = 0; i < firstCount; i += 1) {
    firstIndices.add(Math.min(count - 1, Math.floor((i * count) / Math.max(1, firstCount))));
  }
  while (firstIndices.size < firstCount) {
    firstIndices.add(firstIndices.size);
  }
  const firstList = [...firstIndices];
  const retainedIndices = new Set<number>(firstList.slice(0, retainedCount));

  const rebookedIndices = new Set<number>(firstList.slice(0, Math.min(retainedCount, rebookedCount)));
  let cursor = 0;
  while (rebookedIndices.size < rebookedCount && cursor < count) {
    rebookedIndices.add(cursor);
    cursor += 1;
  }

  return Array.from({ length: count }, (_, index) => {
    const tx = transactions[index % Math.max(1, transactions.length)];
    const stylist = stylists[index % stylists.length]!;
    const serviceLine = tx?.lines.find((l) => l.kind === 'SERVICE');
    const serviceName = serviceLine?.name ?? SERVICES[index % SERVICES.length]!;
    const firstVisit = firstIndices.has(index);
    const retained = firstVisit && retainedIndices.has(index);
    const rebooked = rebookedIndices.has(index);
    const source = SOURCES[Math.floor(rand() * SOURCES.length)] ?? 'In salon';
    const nextWeeks = 4 + Math.floor(rand() * 5);
    const nextAppointmentDate = rebooked || retained ? addDays(day.date, nextWeeks * 7) : null;
    const nextServiceName = nextAppointmentDate ? (SERVICES[(index + 1) % SERVICES.length] ?? serviceName) : null;
    return {
      id: `vis_${day.date}_${index + 1}`,
      date: day.date,
      time: tx?.time ?? `${String(9 + (index % 8)).padStart(2, '0')}:00`,
      clientName: tx?.clientName ?? CLIENTS[index % CLIENTS.length]!,
      stylistId: tx?.stylistId ?? stylist.id,
      stylistName: tx?.stylistName ?? stylist.displayName,
      serviceName,
      serviceCategory: SERVICE_CATEGORIES[serviceName] ?? 'Services',
      durationMinutes: SERVICE_MINUTES[serviceName] ?? 60,
      totalRevenue: tx?.total ?? 95,
      serviceRevenue: tx?.serviceAmount ?? 85,
      retailRevenue: tx?.retailAmount ?? 10,
      firstVisit,
      rebooked,
      retained,
      staffRequested: rand() > 0.38,
      source,
      nextAppointmentDate,
      nextServiceName,
    };
  });
}

function shiftsForDay(salon: Salon, day: DayTotals, visits: VisitRecord[]): ShiftRecord[] {
  const stylists = teamOf(salon);
  if (!stylists.length || day.availableMinutes <= 0) return [];
  const rand = seeded(hashString(`${salon.id}:${day.date}:shifts`));
  const availPerStylist = availableByStylist(stylists, day.availableMinutes);
  const present = presentOn(salon, day);
  const bookedPerStylist = bookedByStylist(salon, day, present);

  return stylists.map((stylist, index) => {
    const availableMinutes = availPerStylist[index] ?? 240;
    const worked = present.indexOf(stylist);
    const bookedMinutes = worked < 0 ? 0 : (bookedPerStylist[worked] ?? 180);
    const breakMinutes = 30;
    const hasTimeOff = index === stylists.length - 1 && rand() > 0.72 && worked >= 0;
    const timeOffMinutes = hasTimeOff ? 60 : 0;
    const timeOffKind = hasTimeOff ? (rand() > 0.5 ? 'PAID' : 'SICK') : null;
    const timeOffPolicyName = timeOffKind === 'SICK' ? 'Sick leave' : timeOffKind === 'PAID' ? 'Personal leave' : null;
    const workingMinutes = availableMinutes + breakMinutes + timeOffMinutes;
    const overtimeMinutes = Math.max(0, bookedMinutes - availableMinutes);
    const utilisation = availableMinutes > 0 ? Math.round((bookedMinutes / availableMinutes) * 1000) / 10 : 0;
    const stylistVisits = visits.filter((v) => v.stylistId === stylist.id).slice(0, 5);
    const appointments = stylistVisits.map((v, idx) => ({
      id: `${day.date}_${stylist.id}_ap_${idx + 1}`,
      time: v.time,
      clientName: v.clientName,
      serviceName: v.serviceName,
      durationMinutes: v.durationMinutes,
      price: v.serviceRevenue,
    }));

    return {
      id: `sh_${day.date}_${stylist.id}`,
      date: day.date,
      stylistId: stylist.id,
      stylistName: stylist.displayName,
      windowLabel: '09:00 – 17:30',
      workingMinutes,
      breakMinutes,
      timeOffMinutes,
      timeOffKind,
      timeOffPolicyName,
      availableMinutes,
      bookedMinutes,
      overtimeMinutes,
      utilisation,
      appointments,
    };
  });
}

function cancellationsForDay(salon: Salon, day: DayTotals): CancelledAppointmentRecord[] {
  const stylists = teamOf(salon);
  if (!stylists.length || day.cancellations <= 0) return [];
  const rand = seeded(hashString(`${salon.id}:${day.date}:cancels`));
  return Array.from({ length: day.cancellations }, (_, index) => {
    const stylist = stylists[Math.floor(rand() * stylists.length)] ?? stylists[0]!;
    const serviceName = SERVICES[Math.floor(rand() * SERVICES.length)] ?? SERVICES[0]!;
    const durationMinutes = SERVICE_MINUTES[serviceName] ?? 60;
    const startHour = 10 + (index % 6);
    const startMin = rand() > 0.5 ? 30 : 0;
    const endTotalMin = startHour * 60 + startMin + durationMinutes;
    const endHour = Math.floor(endTotalMin / 60);
    const endMin = endTotalMin % 60;
    const price = serviceName === 'Colour' ? 165 : serviceName === 'Cut & finish' ? 110 : serviceName === 'Blow dry' ? 75 : 65;
    const source = SOURCES[Math.floor(rand() * SOURCES.length)] ?? 'Online booking';
    const leadDays = 2 + Math.floor(rand() * 10);
    return {
      id: `can_${day.date}_${index + 1}`,
      appointmentExternalId: `ph_ap_${day.date.replace(/-/g, '')}_${index + 1}`,
      date: day.date,
      startTime: `${String(startHour).padStart(2, '0')}:${String(startMin).padStart(2, '0')}`,
      endTime: `${String(endHour).padStart(2, '0')}:${String(endMin).padStart(2, '0')}`,
      durationMinutes,
      price,
      clientName: CLIENTS[Math.floor(rand() * CLIENTS.length)] ?? CLIENTS[0]!,
      stylistId: stylist.id,
      stylistName: stylist.displayName,
      serviceName,
      staffRequested: rand() > 0.45,
      source,
      bookedOn: addDays(day.date, -leadDays),
      cancelledOn: addDays(day.date, -Math.min(leadDays - 1, Math.floor(rand() * 2))),
    };
  });
}

function breakdownFromDays(
  salon: Salon,
  start: string,
  end: string,
  previousStart: string,
  previousEnd: string,
  bars: RevenueBar[],
  grain: ChartGrain,
): RevenueBreakdown {
  const days = daysFor(salon, start, end);
  const totals = sumDays(days);
  const previousRevenue = sumDays(daysFor(salon, previousStart, previousEnd)).revenue;
  const transactions = days.flatMap((day) => transactionsForDay(salon, day)).sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`));
  const stylists = teamOf(salon).map((stylist) => {
    const revenue = transactions
      .filter((tx) => tx.stylistId === stylist.id)
      .reduce((sum, tx) => sum + tx.total, 0);
    return {
      id: stylist.id,
      name: stylist.displayName,
      revenue,
      share: totals.revenue ? revenue / totals.revenue : 0,
    };
  }).sort((a, b) => b.revenue - a.revenue);
  const services = transactions.reduce(
    (sum, tx) => sum + tx.lines.filter((line) => line.kind === 'SERVICE').reduce((n, line) => n + line.amount, 0),
    0,
  );
  const retail = transactions.reduce(
    (sum, tx) => sum + tx.lines.filter((line) => line.kind === 'RETAIL').reduce((n, line) => n + line.amount, 0),
    0,
  );
  return {
    start,
    end,
    revenue: totals.revenue,
    previousRevenue,
    services,
    retail,
    stylists,
    bars,
    grain,
    transactions,
  };
}

export function mockRevenueBreakdown(
  salonId: string,
  selection: DateRangeSelection,
  focus?: { start: string; end: string } | null,
  salonOverride?: Salon,
  compareTo: CompareTo = 'PREVIOUS',
): RevenueBreakdown {
  const salon = salonOf(salonId, salonOverride);
  const { range, view, now, before: previous } = measured(selection, focus, compareTo);
  const grain = focus ? (view.start === view.end ? 'none' : 'day') : chartGrainFor(range, selection.key);
  const bars = grain === 'none' ? [] : barsFor(salon, view.start, view.end, grain, 'REVENUE');
  return breakdownFromDays(salon, now.start, now.end, previous.start, previous.end, bars, grain);
}

export function mockKpiBreakdown(
  salonId: string,
  key: KpiKey,
  selection: DateRangeSelection,
  focus?: { start: string; end: string } | null,
  salonOverride?: Salon,
  compareTo: CompareTo = 'PREVIOUS',
): KpiBreakdownData {
  const salon = salonOf(salonId, salonOverride);
  const { range, view, now, before: previous } = measured(selection, focus, compareTo);
  const grain = focus ? (view.start === view.end ? 'none' : 'day') : chartGrainFor(range, selection.key);
  const days = daysFor(salon, now.start, now.end);
  const previousDays = daysFor(salon, previous.start, previous.end);
  const empty = salon.syncStatus === 'not_connected';
  const currentKpi = kpiFromTotals(key, sumDays(days), sumDays(previousDays), Math.max(1, days.length), empty, null);

  const dayPayloads = empty
    ? []
    : days.map((day) => {
        const txs = transactionsForDay(salon, day);
        const visits = visitsForDay(salon, day, txs);
        const shifts = shiftsForDay(salon, day, visits);
        const cancellations = cancellationsForDay(salon, day);
        return { day, txs, visits, shifts, cancellations };
      });

  const transactions = dayPayloads
    .flatMap((p) => p.txs)
    .sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`));
  const visits = dayPayloads
    .flatMap((p) => p.visits)
    .sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`));
  const shifts = dayPayloads
    .flatMap((p) => p.shifts)
    .sort((a, b) => b.date.localeCompare(a.date));
  const cancellations = dayPayloads
    .flatMap((p) => p.cancellations)
    .sort((a, b) => `${b.date}${b.startTime}`.localeCompare(`${a.date}${a.startTime}`));

  const totalRevenue = transactions.reduce((sum, tx) => sum + tx.total, 0);
  const stylists = teamOf(salon)
    .map((stylist) => {
      const revenue = transactions.filter((tx) => tx.stylistId === stylist.id).reduce((sum, tx) => sum + tx.total, 0);
      return {
        id: stylist.id,
        name: stylist.displayName,
        revenue,
        share: totalRevenue ? revenue / totalRevenue : 0,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  const bars =
    grain === 'none' || empty
      ? []
      : barsFor(salon, view.start, view.end, grain, key).map((bar) => {
          if (bar.expected) return bar;
          const slice = matchingSlice(bar, view, compareTo);
          const matching = previousDays.filter((day) => day.date >= slice.start && day.date <= slice.end);
          return { ...bar, compare: { ...slice, value: kpiValueForSlice(key, matching) } };
        });

  return {
    key,
    start: now.start,
    end: now.end,
    value: currentKpi.value,
    previousValue: currentKpi.previousValue,
    comparison: { start: previous.start, end: previous.end, label: previous.comparisonLabel, compareTo },
    bars,
    grain,
    stylists,
    transactions,
    visits,
    shifts,
    cancellations,
  };
}

export function mockDayKpis(
  salonId: string,
  day: string,
  salonOverride?: Salon,
  compareTo: CompareTo = 'PREVIOUS',
): { kpis: PulseKpi[]; comparisonLabel: string } {
  const salon = salonOf(salonId, salonOverride);
  const empty = salon.syncStatus === 'not_connected';
  const current = sumDays(daysFor(salon, day, day));
  const window = comparisonWindow({ start: day, end: day, label: day, comparisonLabel: 'Day before', days: 1 }, compareTo);
  const previous = sumDays(daysFor(salon, window.start, window.end));
  return {
    kpis: KPI_KEYS.map((key) => kpiFromTotals(key, current, previous, 1, empty, goalOn(salon, key, day))),
    comparisonLabel: window.comparisonLabel,
  };
}

export const DEFAULT_PREFS: DashboardPreference = {
  metrics: [...KPI_KEYS],
  heroMode: 'FURTHEST_FROM_GOAL',
  heroKpi: null,
};

export const DEFAULT_GOALS: Goal[] = KPI_KEYS.map((kpi) => ({ kpi, weeklyTarget: TARGETS[kpi] }));

/** The goals in force on a day. A change counts from the day it was saved, so earlier days keep the goals they had. */
function goalsOn(versions: readonly GoalVersion[], day: string): Goal[] {
  return (versions.filter((version) => version.from <= day).at(-1) ?? versions[0])?.goals ?? [];
}

/** One weekly goal on a day. Null when the salon had none for that number. */
export function goalOn(salon: Salon, key: KpiKey, day: string): number | null {
  const goals = salon.goals ? goalsOn(salon.goals, day) : DEFAULT_GOALS;
  return goals.find((goal) => goal.kpi === key)?.weeklyTarget ?? null;
}

export const DEFAULT_THEME: SalonTheme = {
  mode: 'GRADIENT',
  color: '#5251D4',
  gradient: {
    angle: 135,
    stops: [
      { color: '#5251D4', position: 0 },
      { color: '#121672', position: 100 },
    ],
  },
  applyTo: ['header', 'buttons', 'highlights'],
};

const STYLISTS: Record<string, Stylist[]> = {
  salon_tantrum: [
    { id: 'st_tanya', displayName: 'Tanya Alvarez' },
    { id: 'st_kai', displayName: 'Kai Nguyen' },
    { id: 'st_mia', displayName: 'Mia Chen' },
    { id: 'st_jules', displayName: 'Jules Hart' },
  ],
  salon_demo_three: [
    { id: 'st_ana', displayName: 'Ana Reyes' },
    { id: 'st_leo', displayName: 'Leo Cruz' },
  ],
  salon_demo_two: [],
  salon_tantrum_paddington: [
    { id: 'st_ruby', displayName: 'Ruby Walsh' },
    { id: 'st_noah', displayName: 'Noah Patel' },
    { id: 'st_isla', displayName: 'Isla Brooks' },
  ],
  salon_tantrum_bulimba: [
    { id: 'st_grace', displayName: 'Grace Kim' },
    { id: 'st_eli', displayName: 'Eli Turner' },
    { id: 'st_zoe', displayName: 'Zoe Martin' },
  ],
};

/** For a salon added in the app, once it has numbers. */
const SAMPLE_TEAM: Stylist[] = [
  { id: 'st_amy', displayName: 'Amy Lawson' },
  { id: 'st_ben', displayName: 'Ben Costa' },
  { id: 'st_lily', displayName: 'Lily Tran' },
  { id: 'st_sean', displayName: 'Sean Reid' },
];

export function teamOf(salon: Pick<Salon, 'id' | 'syncStatus'> | null | undefined): Stylist[] {
  if (!salon) return [];
  const known = STYLISTS[salon.id];
  if (known?.length) return known;
  return salon.syncStatus === 'not_connected' ? [] : SAMPLE_TEAM;
}

function reportLabel(weeksAgo: number): string {
  return formatWeek(dateOnly(weeksAgo * 7 + 6));
}

function formatWeek(start: string): string {
  return new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(start),
  );
}

export function seedReports(): ReportDetail[] {
  const seeds: Array<{ id: string; salonId: string; weeksAgo: number; status: ReportDetail['status'] }> = [
    { id: 'rep_1007', salonId: 'salon_tantrum', weeksAgo: 1, status: 'PENDING_REVIEW' },
    { id: 'rep_1006', salonId: 'salon_tantrum', weeksAgo: 2, status: 'PUBLISHED' },
    { id: 'rep_1005', salonId: 'salon_tantrum', weeksAgo: 3, status: 'PUBLISHED' },
    { id: 'rep_1004', salonId: 'salon_demo_three', weeksAgo: 1, status: 'CHANGES_REQUESTED' },
    { id: 'rep_1003', salonId: 'salon_demo_three', weeksAgo: 2, status: 'PUBLISHED' },
    { id: 'rep_1002', salonId: 'salon_tantrum', weeksAgo: 4, status: 'PUBLISHED' },
    { id: 'rep_1001', salonId: 'salon_tantrum', weeksAgo: 5, status: 'DRAFT' },
    { id: 'rep_1102', salonId: 'salon_tantrum_paddington', weeksAgo: 2, status: 'PUBLISHED' },
    { id: 'rep_1101', salonId: 'salon_tantrum_paddington', weeksAgo: 3, status: 'PUBLISHED' },
    { id: 'rep_1202', salonId: 'salon_tantrum_bulimba', weeksAgo: 2, status: 'PUBLISHED' },
    { id: 'rep_1201', salonId: 'salon_tantrum_bulimba', weeksAgo: 3, status: 'PUBLISHED' },
  ];

  return seeds.map((seed) => {
    const salon = MOCK_SALONS.find((s) => s.id === seed.salonId) ?? MOCK_SALONS[0]!;
    const dashboard = mockDashboard(salon.id);
    const published = seed.status === 'PUBLISHED';
    const revenue = dashboard.kpis.find((k) => k.key === 'REVENUE');
    const headlineRevenue = revenue?.value != null ? Math.round(revenue.value * (0.92 + seed.weeksAgo * 0.03)) : null;
    return {
      id: seed.id,
      salonId: salon.id,
      salonName: salon.location ? `${salon.name}, ${salon.location}` : salon.name,
      label: reportLabel(seed.weeksAgo),
      status: seed.status,
      headlineRevenue,
      currency: salon.currency,
      publishedAt: published ? iso(seed.weeksAgo * 7 - 1) : null,
      notes: published
        ? 'Rebooking held steady week on week. Retail is the clearest opportunity — worth a conversation with the team about recommending at the basin.'
        : seed.status === 'PENDING_REVIEW'
          ? 'Draft read: utilisation dipped on Thursday. Call the waitlist before the weekend.'
          : null,
      nextStep: published ? 'Ask every stylist to rebook before the client leaves the chair.' : null,
      generatedAt: iso(seed.weeksAgo * 7),
      snapshot: {
        currency: salon.currency,
        kpis: dashboard.kpis,
        attention: dashboard.attention,
        clients: { newClients: 18, awaitingReturn: 11 },
        attendance: { callOuts: 1, absences: 2, minutesLost: 420 },
      },
    };
  });
}

export function seedQuests(): QuestWeek[] {
  return [
    {
      salonId: 'salon_tantrum',
      done: 1,
      total: 4,
      resetsOn: dateOnly(-((8 - new Date().getUTCDay()) % 7 || 7)),
      streakWeeks: 3,
      items: [
        {
          id: 'q1',
          salonId: 'salon_tantrum',
          title: 'Call 9 first-time guests',
          detail: 'New-client retention 26.4% vs. 40% goal.',
          urgency: 'NOW',
          status: 'OPEN',
          stylistName: null,
          kpi: 'NEW_CLIENT_RETENTION',
        },
        {
          id: 'q2',
          salonId: 'salon_tantrum',
          title: 'Fill Thursday’s 3-hour gap',
          detail: 'Utilisation is just short of 80%.',
          urgency: 'THIS_WEEK',
          status: 'OPEN',
          stylistName: 'Kai Nguyen',
          kpi: 'UTILISATION',
        },
        {
          id: 'q3',
          salonId: 'salon_tantrum',
          title: 'Offer retail at the basin',
          detail: 'Retail is 8.1% against a 12% goal.',
          urgency: 'THIS_WEEK',
          status: 'OPEN',
          stylistName: null,
          kpi: 'RETAIL_PERCENTAGE',
        },
        {
          id: 'q4',
          salonId: 'salon_tantrum',
          title: 'Rebook Tanya’s Saturday colour clients',
          detail: null,
          urgency: 'THIS_WEEK',
          status: 'DONE',
          stylistName: 'Tanya Alvarez',
          kpi: 'REBOOKING_RATE',
        },
      ],
    },
    {
      salonId: 'salon_demo_three',
      done: 0,
      total: 2,
      resetsOn: dateOnly(-7),
      streakWeeks: 0,
      items: [
        {
          id: 'q5',
          salonId: 'salon_demo_three',
          title: 'Confirm tomorrow’s colour bookings',
          detail: 'Cancellations are above goal.',
          urgency: 'NOW',
          status: 'OPEN',
          stylistName: 'Ana Reyes',
          kpi: 'CANCELLATIONS',
        },
        {
          id: 'q6',
          salonId: 'salon_demo_three',
          title: 'Send a rebook text to last week’s new clients',
          detail: null,
          urgency: 'THIS_WEEK',
          status: 'OPEN',
          stylistName: null,
          kpi: 'REBOOKING_RATE',
        },
      ],
    },
    {
      salonId: 'salon_demo_two',
      done: 0,
      total: 0,
      resetsOn: dateOnly(-7),
      streakWeeks: 0,
      items: [],
    },
    {
      salonId: 'salon_tantrum_paddington',
      done: 0,
      total: 2,
      resetsOn: dateOnly(-((8 - new Date().getUTCDay()) % 7 || 7)),
      streakWeeks: 1,
      items: [
        {
          id: 'q7',
          salonId: 'salon_tantrum_paddington',
          title: 'Call last week’s first-time guests',
          detail: null,
          urgency: 'NOW',
          status: 'OPEN',
          stylistName: null,
          kpi: 'NEW_CLIENT_RETENTION',
        },
        {
          id: 'q8',
          salonId: 'salon_tantrum_paddington',
          title: 'Ask every colour client to rebook at the chair',
          detail: null,
          urgency: 'THIS_WEEK',
          status: 'OPEN',
          stylistName: 'Ruby Walsh',
          kpi: 'REBOOKING_RATE',
        },
      ],
    },
    {
      salonId: 'salon_tantrum_bulimba',
      done: 0,
      total: 2,
      resetsOn: dateOnly(-((8 - new Date().getUTCDay()) % 7 || 7)),
      streakWeeks: 1,
      items: [
        {
          id: 'q9',
          salonId: 'salon_tantrum_bulimba',
          title: 'Confirm bookings two days ahead',
          detail: null,
          urgency: 'NOW',
          status: 'OPEN',
          stylistName: null,
          kpi: 'CANCELLATIONS',
        },
        {
          id: 'q10',
          salonId: 'salon_tantrum_bulimba',
          title: 'Offer retail at the basin',
          detail: null,
          urgency: 'THIS_WEEK',
          status: 'OPEN',
          stylistName: 'Grace Kim',
          kpi: 'RETAIL_PERCENTAGE',
        },
      ],
    },
  ];
}

/** Time off as Phorest would have it, so it can't be edited here. */
export function seedAbsences(): Absence[] {
  return sampleDaysAway()
    .filter((item) => item.recorded)
    .flatMap(({ id, salonId, stylistId, type, date, reason }) => {
      const salon = MOCK_SALONS.find((item) => item.id === salonId);
      const stylist = teamOf(salon).find((item) => item.id === stylistId);
      return salon && stylist ? [{ id, salonId, stylistId, stylistName: stylist.displayName, type, date, minutes: rosteredMinutes(salon, stylistId, date), reason, manual: false }] : [];
    });
}

export const isSampleAbsence = (id: string) => SAMPLE_AWAY.some((item) => item.id === id);

export const BRAND_PRESETS = [
  { name: 'Spark', color: '#5251D4' },
  { name: 'Navy', color: '#121672' },
  { name: 'Fuchsia', color: '#E42DA4' },
  { name: 'Gold', color: '#FFA41B' },
  { name: 'Lilac', color: '#8B8AE8' },
];
