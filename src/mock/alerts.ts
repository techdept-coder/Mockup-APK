import { addDays, formatWeekLabel, resolveRange, startOfWeek, utcToday } from '../lib/dates';
import { computeDelta, formatChairHours, formatKpiValue } from '../lib/format';
import { scheduleLabel } from '../lib/notifications';
import type { DateRangeSelection, KpiKey, NotificationPrefs, NotificationType, PulseKpi, QuestUrgency, Salon } from '../lib/types';
import { mockDashboardForRange, mockKpiBreakdown } from './fixtures';
import { openMinutes } from './timeOff';

export interface PulseAlert {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  schedule: string;
  rows?: Array<{ id: string; name: string; detail: string }>;
  action?: { label: string; to: string; range: DateRangeSelection };
  quest?: { title: string; detail: string; urgency: QuestUrgency; kpi: KpiKey };
}

interface WinBackClient {
  name: string;
  lastVisit: string;
  service: string;
}

/** Longest gap the sample data leaves between a visit and the next booking. */
const BOOKING_WINDOW_DAYS = 56;

/** Last month's clients who have not been back since and have nothing booked, longest away first. */
function winBackClients(salon: Salon, today: string): WinBackClient[] {
  const lastMonth = resolveRange({ key: 'LAST_MONTH' }, today);
  const windowStart = addDays(today, -BOOKING_WINDOW_DAYS);
  const start = windowStart < lastMonth.start ? windowStart : lastMonth.start;
  const { visits } = mockKpiBreakdown(salon.id, 'REBOOKING_RATE', { key: 'TODAY' }, { start, end: today }, salon);

  const latest = new Map<string, WinBackClient>();
  const booked = new Set<string>();
  for (const visit of visits) {
    if (visit.nextAppointmentDate && visit.nextAppointmentDate >= today) booked.add(visit.clientName);
    const known = latest.get(visit.clientName);
    if (!known || visit.date > known.lastVisit) {
      latest.set(visit.clientName, { name: visit.clientName, lastVisit: visit.date, service: visit.serviceName });
    }
  }
  return [...latest.values()]
    .filter((client) => client.lastVisit >= lastMonth.start && client.lastVisit <= lastMonth.end && !booked.has(client.name))
    .sort((a, b) => a.lastVisit.localeCompare(b.lastVisit) || a.name.localeCompare(b.name));
}

function seatAlert(
  salon: Salon,
  window: { start: string; end: string; label: string },
  clients: WinBackClient[],
  schedule: string,
): PulseAlert | null {
  const { shifts } = mockKpiBreakdown(salon.id, 'UTILISATION', { key: 'TODAY' }, window, salon);
  const open = new Map<string, { name: string; minutes: number }>();
  for (const shift of shifts) {
    const minutes = openMinutes(shift, salon.absences);
    const row = open.get(shift.stylistId) ?? { name: shift.stylistName, minutes: 0 };
    open.set(shift.stylistId, { ...row, minutes: row.minutes + minutes });
  }
  const rows = [...open.entries()].filter(([, row]) => row.minutes >= 15).sort((a, b) => b[1].minutes - a[1].minutes);
  if (!rows.length) return null;

  const hours = formatChairHours(rows.reduce((sum, [, row]) => sum + row.minutes, 0));
  const names = clients.slice(0, 3).map((client) => client.name);
  return {
    id: `seats:${window.start}:${window.end}`,
    type: 'seats',
    title: `${hours} open ${window.label}`,
    body: names.length ? `Try clients with no next booking: ${names.join(', ')}.` : 'Offer the open times to your waitlist.',
    schedule,
    rows: rows.map(([id, row]) => ({ id, name: row.name, detail: `${formatChairHours(row.minutes)} open` })),
    quest: {
      title: `Fill ${hours} ${window.label}`,
      detail: names.length ? `Start with ${names.join(', ')}.` : '',
      urgency: 'NOW',
      kpi: 'UTILISATION',
    },
  };
}

function seatAlerts(salon: Salon, prefs: NotificationPrefs, today: string, clients: WinBackClient[]): PulseAlert[] {
  if (prefs.seats === 'OFF') return [];
  const tomorrow = addDays(today, 1);
  const sunday = addDays(startOfWeek(today), 6);
  const windows =
    prefs.seats === 'INSTANT'
      ? [
          { start: today, end: today, label: 'today' },
          { start: tomorrow, end: tomorrow, label: 'tomorrow' },
        ]
      : prefs.seats === 'DAILY'
        ? [{ start: today, end: tomorrow, label: 'today and tomorrow' }]
        : [{ start: today, end: sunday, label: today === sunday ? 'today' : 'from today to Sunday' }];
  const schedule = scheduleLabel(prefs.seats, prefs.sendTime);
  return windows.map((window) => seatAlert(salon, window, clients, schedule)).filter((alert): alert is PulseAlert => alert !== null);
}

function attentionAlerts(salon: Salon, prefs: NotificationPrefs): PulseAlert[] {
  if (prefs.attention === 'OFF') return [];
  const range: DateRangeSelection = { key: prefs.attention === 'WEEKLY' ? 'LAST_WEEK' : 'THIS_WEEK' };
  const data = mockDashboardForRange(salon.id, range, salon);
  const behind = data.attention.map((key) => data.kpis.find((kpi) => kpi.key === key)).filter((kpi): kpi is PulseKpi => Boolean(kpi));
  if (!behind.length) return [];

  const period = data.period.label.toLowerCase();
  const schedule = scheduleLabel(prefs.attention, prefs.sendTime);
  const format = (kpi: PulseKpi, value: number | null) => formatKpiValue(value, kpi.unit, data.currency);

  if (prefs.attention === 'INSTANT') {
    return behind.map((kpi) => ({
      id: `attention:${data.period.start}:${kpi.key}`,
      type: 'attention',
      title: `${kpi.label} ${kpi.higherIsBetter ? 'below' : 'over'} goal`,
      body: `${format(kpi, kpi.value)} ${period}. Goal ${format(kpi, kpi.target)}.`,
      schedule,
      action: { label: `View ${kpi.label.toLowerCase()}`, to: `/dashboard/${kpi.key}`, range },
    }));
  }
  return [
    {
      id: `attention:${prefs.attention}:${data.period.start}`,
      type: 'attention',
      title: `${behind.length} number${behind.length === 1 ? '' : 's'} behind goal ${period}`,
      body: behind.length > 3 ? 'The three furthest behind:' : 'Furthest behind first:',
      schedule,
      rows: behind.slice(0, 3).map((kpi) => ({
        id: kpi.key,
        name: kpi.label,
        detail: `${format(kpi, kpi.value)}, goal ${format(kpi, kpi.target)}`,
      })),
      action: { label: 'View key metrics', to: '/dashboard/all', range },
    },
  ];
}

function winBackAlerts(prefs: NotificationPrefs, today: string, clients: WinBackClient[]): PulseAlert[] {
  if (prefs.winBack === 'OFF' || !clients.length) return [];
  const count = `${clients.length} client${clients.length === 1 ? '' : 's'}`;
  return [
    {
      id: `winBack:${resolveRange({ key: 'LAST_MONTH' }, today).start}`,
      type: 'winBack',
      title: `${count} to win back`,
      body: 'They came in last month and have no next booking. Longest away first.',
      schedule: scheduleLabel(prefs.winBack, prefs.sendTime),
      rows: clients.map((client) => ({
        id: client.name,
        name: client.name,
        detail: `${client.service}, ${formatWeekLabel(client.lastVisit)}`,
      })),
      quest: {
        title: `Win back ${count} from last month`,
        detail: `Start with ${clients.slice(0, 3).map((client) => client.name).join(', ')}.`,
        urgency: 'THIS_WEEK',
        kpi: 'REVENUE',
      },
    },
  ];
}

function salesAlerts(salon: Salon, prefs: NotificationPrefs): PulseAlert[] {
  if (prefs.sales === 'OFF') return [];
  const range: DateRangeSelection = {
    key: prefs.sales === 'DAILY' ? 'YESTERDAY' : prefs.sales === 'MONTHLY' ? 'LAST_MONTH' : 'LAST_WEEK',
  };
  const data = mockDashboardForRange(salon.id, range, salon);
  const revenue = data.kpis.find((kpi) => kpi.key === 'REVENUE');
  if (!revenue || revenue.value === null) return [];
  const delta = computeDelta(revenue);
  const before = `the ${(data.comparisonLabel ?? 'period before').toLowerCase()}`;
  return [
    {
      id: `sales:${range.key}:${data.period.start}`,
      type: 'sales',
      title: `${data.period.label}: ${formatKpiValue(revenue.value, revenue.unit, data.currency)} in sales`,
      body: !delta
        ? 'Nothing to compare it with yet.'
        : delta.direction === 'flat'
          ? `About the same as ${before}.`
          : `${delta.direction === 'up' ? 'Up' : 'Down'} ${Math.abs(delta.amount)}% on ${before}.`,
      schedule: scheduleLabel(prefs.sales, prefs.sendTime),
      action: { label: 'View revenue', to: '/dashboard/REVENUE', range },
    },
  ];
}

/** Alerts for one salon, most time-sensitive first. A salon without Phorest data has none. */
export function mockAlerts(salon: Salon, prefs: NotificationPrefs, today = utcToday()): PulseAlert[] {
  if (salon.syncStatus === 'not_connected') return [];
  const clients = prefs.seats === 'OFF' && prefs.winBack === 'OFF' ? [] : winBackClients(salon, today);
  return [
    ...seatAlerts(salon, prefs, today, clients),
    ...attentionAlerts(salon, prefs),
    ...winBackAlerts(prefs, today, clients),
    ...salesAlerts(salon, prefs),
  ];
}
