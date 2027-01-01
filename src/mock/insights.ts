import { computeDelta } from '../lib/format';
import type { Absence, Dashboard, KpiBreakdownData, KpiKey } from '../lib/types';
import { firstNameOf } from './stylists';
import { openMinutes } from './timeOff';

/** Something the metric cards can't show on their own, because it takes two or more numbers to see. */
export interface HiddenInsight {
  id: string;
  /** The number to read first, for example "4 of 10" or "$147". */
  figure: string;
  /** "/hr" when the number is an hourly rate. */
  unit?: string;
  title: string;
  detail: string;
  /** The metric to open for more. */
  kpi: KpiKey;
}

const LIMIT = 3;

/** A name with its takings and booked minutes. */
interface Earner {
  name: string;
  revenue: number;
  minutes: number;
  count: number;
}

const perHour = ({ revenue, minutes }: Pick<Earner, 'revenue' | 'minutes'>) => (minutes ? (revenue / minutes) * 60 : 0);
const total = <T,>(rows: T[], value: (row: T) => number) => rows.reduce((sum, row) => sum + value(row), 0);

function group<T>(rows: T[], read: (row: T) => Omit<Earner, 'count'>): Map<string, Earner> {
  const groups = new Map<string, Earner>();
  for (const row of rows) {
    const { name, revenue, minutes } = read(row);
    const found = groups.get(name) ?? { name, revenue: 0, minutes: 0, count: 0 };
    groups.set(name, { name, revenue: found.revenue + revenue, minutes: found.minutes + minutes, count: found.count + 1 });
  }
  return groups;
}

/**
 * Up to three observations for the whole salon, the least visible first. Each needs enough records and a clear gap,
 * so an empty list means there is nothing worth saying yet.
 */
export function mockHiddenInsights(data: Dashboard, current: KpiBreakdownData, previous: KpiBreakdownData, absences: Absence[] = []): HiddenInsight[] {
  const money = (value: number) =>
    new Intl.NumberFormat('en-AU', { style: 'currency', currency: data.currency, maximumFractionDigits: 0 }).format(value);
  const found = [
    hourlyAgainstSales(data, current, previous, money),
    spendersLeaving(current, money),
    bestHourlyStylist(current, money),
    emptyChairs(data, current, money, absences),
    sameDayCancellations(current, money),
    bestHourlyService(current, money),
  ];
  return found.filter((item): item is HiddenInsight => item !== null).slice(0, LIMIT);
}

type Money = (value: number) => string;

const salonHours = (data: KpiBreakdownData) => ({
  revenue: total(data.transactions, (bill) => bill.total),
  minutes: total(data.shifts, (shift) => shift.bookedMinutes),
});

/** Sales went one way while each booked hour went the other. */
function hourlyAgainstSales(data: Dashboard, current: KpiBreakdownData, previous: KpiBreakdownData, money: Money): HiddenInsight | null {
  const revenue = data.kpis.find((kpi) => kpi.key === 'REVENUE');
  const delta = revenue ? computeDelta(revenue) : null;
  const [now, before] = [perHour(salonHours(current)), perHour(salonHours(previous))];
  if (!delta || delta.direction === 'flat' || !now || !before) return null;
  const change = (now - before) / before;
  const fell = delta.direction === 'down';
  if (Math.abs(change) < 0.03 || change > 0 !== fell) return null;
  return {
    id: 'hourly',
    figure: money(now),
    unit: '/hr',
    title: `Each hour earned ${fell ? 'more' : 'less'}`,
    detail: `Was ${money(before)}. ${fell ? 'Fewer hours cut sales.' : 'More hours lifted sales.'}`,
    kpi: 'UTILISATION',
  };
}

/** The clients who spent most, going by whether their latest visit ended with another one booked. */
function spendersLeaving(current: KpiBreakdownData, money: Money): HiddenInsight | null {
  const clients = new Map<string, { spent: number; latest: string; booked: boolean }>();
  for (const visit of current.visits) {
    const at = `${visit.date}${visit.time}`;
    const client = clients.get(visit.clientName) ?? { spent: 0, latest: '', booked: false };
    const newer = at >= client.latest;
    clients.set(visit.clientName, {
      spent: client.spent + visit.totalRevenue,
      latest: newer ? at : client.latest,
      booked: newer ? visit.nextAppointmentDate !== null : client.booked,
    });
  }
  if (clients.size < 20) return null;
  const top = [...clients.values()].sort((a, b) => b.spent - a.spent).slice(0, 10);
  const leaving = top.filter((client) => !client.booked);
  if (leaving.length < 3) return null;
  return {
    id: 'spenders',
    figure: `${leaving.length} of 10`,
    title: 'Top clients not rebooked',
    detail: `They spent ${money(total(leaving, (client) => client.spent))}. Call them first.`,
    kpi: 'REBOOKING_RATE',
  };
}

/** Someone other than the top seller earns more from each booked hour. */
function bestHourlyStylist(current: KpiBreakdownData, money: Money): HiddenInsight | null {
  const minutes = group(current.shifts, (shift) => ({ name: shift.stylistName, revenue: 0, minutes: shift.bookedMinutes }));
  const team = [...group(current.transactions, (bill) => ({ name: bill.stylistName, revenue: bill.total, minutes: 0 })).values()]
    .map((stylist) => ({ ...stylist, minutes: minutes.get(stylist.name)?.minutes ?? 0 }))
    .filter((stylist) => stylist.count >= 8 && stylist.minutes >= 8 * 60);
  const seller = [...team].sort((a, b) => b.revenue - a.revenue)[0];
  const best = [...team].sort((a, b) => perHour(b) - perHour(a))[0];
  if (!seller || !best || best === seller || perHour(best) < perHour(seller) * 1.08) return null;
  return {
    id: 'stylist',
    figure: money(perHour(best)),
    unit: '/hr',
    title: `${firstNameOf(best.name)} earns most`,
    detail: `Top seller ${firstNameOf(seller.name)} earns ${money(perHour(seller))}.`,
    kpi: 'UTILISATION',
  };
}

/** What the unbooked hours would bring in at the salon's own hourly rate. Hours when someone was away can't be filled. */
function emptyChairs(data: Dashboard, current: KpiBreakdownData, money: Money, absences: Absence[]): HiddenInsight | null {
  const open = total(current.shifts, (shift) => openMinutes(shift, absences));
  const hours = Math.round(open / 60);
  const worth = perHour(salonHours(current)) * (open / 60);
  const revenue = data.kpis.find((kpi) => kpi.key === 'REVENUE');
  if (hours < 4 || !worth || !revenue?.value) return null;
  const gap = (revenue.target ?? 0) - revenue.value;
  const share = Math.ceil((gap / worth) * 20) * 5;
  return {
    id: 'chairs',
    figure: money(Math.round(worth / 50) * 50),
    title: 'Empty chair value',
    detail: `${hours.toLocaleString('en-AU')} open hours.${gap > 0 && share < 100 ? ` Fill ${share}% to hit goal.` : ''}`,
    kpi: 'UTILISATION',
  };
}

/** The service that earns most from the time it takes, against the one that earns least. */
function bestHourlyService(current: KpiBreakdownData, money: Money): HiddenInsight | null {
  const services = [
    ...group(current.visits, (visit) => ({ name: visit.serviceName, revenue: visit.serviceRevenue, minutes: visit.durationMinutes })).values(),
  ]
    .filter((service) => service.count >= 5)
    .sort((a, b) => perHour(b) - perHour(a));
  const [best, worst] = [services[0], services[services.length - 1]];
  if (!best || !worst || perHour(best) < perHour(worst) * 1.3) return null;
  return {
    id: 'service',
    figure: money(perHour(best)),
    unit: '/hr',
    title: `${best.name} earns most`,
    detail: `${worst.name} earns ${money(perHour(worst))}.`,
    kpi: 'AVERAGE_TICKET',
  };
}

/** Cancellations made on the day, when there is little time to refill the chair. */
function sameDayCancellations(current: KpiBreakdownData, money: Money): HiddenInsight | null {
  const all = current.cancellations;
  const late = all.filter((item) => item.cancelledOn === item.date);
  if (all.length < 4 || late.length / all.length < 0.4) return null;
  return {
    id: 'late',
    figure: `${late.length} of ${all.length}`,
    title: 'Cancelled on the day',
    detail: `Worth ${money(total(late, (item) => item.price))}. Keep a waitlist.`,
    kpi: 'CANCELLATIONS',
  };
}
