import { api, pageOf } from '../../api/backend';
import type { Schemas } from '../../api/client';
import { chartGrainFor, comparedWords, comparisonWindow, eachDay, matchingSlice, slicesOf, soFar } from '../../lib/dates';
import type { CompareTo, Dashboard, DateRangeKey, DateWindow, KpiBreakdownData, KpiKey, PulseKpi, RevenueBar, Salon } from '../../lib/types';
import { KPI_KEYS, statusOf } from '../../lib/kpis';
import { attentionOf, goalOn, kpiFromTotals, sumDays, type DayTotals } from '../../mock/fixtures';
import type { AttentionDetail } from './attention';
import type { Rankings } from './team';

type Ticket = Schemas['TicketDto'];
type Visit = Schemas['VisitDto'];

/** Every ticket and visit between two dates. `partial` when there were more than the page limit allows. */
export interface Records {
  tickets: Ticket[];
  visits: Visit[];
  partial: boolean;
}

/** The records for a span of dates, or null while they load. */
export type RecordsFor = (start: string, end: string) => Records | null;

export const COMPUTED_NOTE = 'Worked out from visits and tickets';
export const UNAVAILABLE = 'Not available for these dates';

/** Utilisation needs the roster, and the API counts cancellations in a way the visit list can't reproduce. */
const NOT_COMPUTED = new Set<KpiKey>(['UTILISATION', 'CANCELLATIONS']);
const TOTALS = new Set<KpiKey>(['REVENUE', 'NEW_CLIENTS', 'CANCELLATIONS']);

const PAGE_SIZE = 100;
/** 4,000 records, a few months for a busy salon. */
const MAX_PAGES = 40;
/** Pages asked for at once, so a long range doesn't flood the API. */
const AT_ONCE = 6;

async function everyPage<T>(load: (page: number) => Promise<{ data: T[]; meta: { totalPages: number } }>): Promise<{ rows: T[]; partial: boolean }> {
  const first = await load(1);
  const pages = Math.min(first.meta.totalPages, MAX_PAGES);
  const rows = [...first.data];
  for (let page = 2; page <= pages; page += AT_ONCE) {
    const batch = Array.from({ length: Math.min(AT_ONCE, pages - page + 1) }, (_, i) => load(page + i));
    for (const result of await Promise.all(batch)) rows.push(...result.data);
  }
  return { rows, partial: first.meta.totalPages > MAX_PAGES };
}

export async function loadRecords(branchId: string | undefined, from: string, to: string): Promise<Records> {
  const query = { from, to, branchId, limit: PAGE_SIZE, order: 'asc' as const };
  const [tickets, visits] = await Promise.all([
    everyPage((page) => pageOf(api.GET('/api/v1/tickets', { params: { query: { ...query, page } } }))),
    everyPage((page) => pageOf(api.GET('/api/v1/visits', { params: { query: { ...query, page } } }))),
  ]);
  return { tickets: tickets.rows, visits: visits.rows, partial: tickets.partial || visits.partial };
}

/** A ticket's revenue shared between retail and its stylists, in proportion to the lines that count toward revenue. */
function splitOf(ticket: Ticket): { retail: number; stylists: Map<string, number> } {
  const lines = ticket.items.filter((item) => item.category !== 'EXCLUDED');
  const sum = lines.reduce((total, item) => total + item.total, 0);
  const stylists = new Map<string, number>();
  if (!sum) {
    const each = ticket.stylists.length ? ticket.revenue / ticket.stylists.length : 0;
    ticket.stylists.forEach((stylist) => stylists.set(stylist.id, each));
    return { retail: 0, stylists };
  }
  let retail = 0;
  for (const item of lines) {
    const share = (item.total / sum) * ticket.revenue;
    if (item.category === 'RETAIL') retail += share;
    if (item.stylist) stylists.set(item.stylist.id, (stylists.get(item.stylist.id) ?? 0) + share);
  }
  return { retail, stylists };
}

function emptyDay(date: string): DayTotals {
  return { date, revenue: 0, retail: 0, tickets: 0, newClients: 0, cancellations: 0, visits: 0, rebooked: 0, firstVisits: 0, retained: 0, bookedMinutes: 0, availableMinutes: 0, stylists: {} };
}

/** Each day's totals, the same shape the sample salon is built from. Only one stylist's share when `stylistId` is given. */
function daysOf(records: Records, start: string, end: string, stylistId?: string): DayTotals[] {
  const days = new Map(eachDay(start, end).map((date) => [date, emptyDay(date)]));
  for (const ticket of records.tickets) {
    const day = days.get(ticket.date);
    // A ticket that adds nothing to revenue, such as a gift card sale, isn't a bill.
    if (!day || ticket.voided || ticket.revenue === 0) continue;
    const split = splitOf(ticket);
    if (stylistId) {
      const mine = split.stylists.get(stylistId) ?? 0;
      if (!mine) continue;
      day.revenue += mine;
      day.retail += ticket.revenue ? split.retail * (mine / ticket.revenue) : 0;
    } else {
      day.revenue += ticket.revenue;
      day.retail += split.retail;
      split.stylists.forEach((amount, id) => (day.stylists[id] = (day.stylists[id] ?? 0) + amount));
    }
    day.tickets += 1;
  }
  for (const visit of records.visits) {
    const day = days.get(visit.date);
    if (!day || (stylistId && visit.stylist?.id !== stylistId)) continue;
    if (visit.status === 'CANCELED') day.cancellations += 1;
    if (visit.status !== 'COMPLETED') continue;
    day.visits += 1;
    day.bookedMinutes += visit.bookedMinutes;
    if (visit.rebooked) day.rebooked += 1;
    if (visit.firstVisit) {
      day.firstVisits += 1;
      day.newClients += 1;
      if (visit.retained) day.retained += 1;
    }
  }
  return [...days.values()];
}

type Totals = ReturnType<typeof sumDays>;

/** A rate with nothing to divide by has no value, rather than 0%. */
function measurable(key: KpiKey, totals: Totals): boolean {
  if (key === 'AVERAGE_TICKET' || key === 'RETAIL_PERCENTAGE') return totals.tickets > 0;
  if (key === 'REBOOKING_RATE') return totals.visits > 0;
  if (key === 'NEW_CLIENT_RETENTION') return totals.firstVisits > 0;
  return true;
}

function valueOf(key: KpiKey, totals: Totals): number | null {
  if (NOT_COMPUTED.has(key) || !measurable(key, totals)) return null;
  const value = kpiFromTotals(key, totals, totals, 1, false, null).value;
  return value === null ? null : Math.round(value * 100) / 100;
}

function kpiOf(salon: Salon, key: KpiKey, now: Totals, before: Totals, days: number, end: string): PulseKpi {
  const kpi = kpiFromTotals(key, now, before, days, false, goalOn(salon, key, end));
  if (NOT_COMPUTED.has(key)) return { ...kpi, value: null, previousValue: null, status: 'NO_DATA', unavailable: UNAVAILABLE };
  const next = { ...kpi, value: valueOf(key, now), previousValue: valueOf(key, before) };
  return { ...next, status: statusOf(next) };
}

/** The dates measured and what they are measured against. A week still under way is measured so far. */
function windowsOf(range: DateWindow, compareTo: CompareTo, focus?: { start: string; end: string } | null) {
  if (!focus) return soFar(range, compareTo);
  const now: DateWindow = { ...focus, label: range.label, comparisonLabel: focus.start === focus.end ? 'Day before' : 'Previous period', days: eachDay(focus.start, focus.end).length };
  return { now, before: comparisonWindow(now, compareTo) };
}

/** Remembers a result until its records change, so screens get the same object on every render. */
const remembered = new Map<string, { records: Records[]; value: unknown }>();
function remember<T>(key: string, records: Records[], make: () => T): T {
  const known = remembered.get(key);
  if (known && known.records.length === records.length && known.records.every((item, i) => item === records[i])) return known.value as T;
  const value = make();
  remembered.set(key, { records, value });
  return value;
}

function noteOf(...records: Records[]): string {
  return records.some((item) => item.partial) ? `${COMPUTED_NOTE}, the first ${(PAGE_SIZE * MAX_PAGES).toLocaleString('en-AU')} of each` : COMPUTED_NOTE;
}

export function computedDashboard(salon: Salon, range: DateWindow, compareTo: CompareTo, recordsFor: RecordsFor): Dashboard | null {
  const { now, before } = windowsOf(range, compareTo);
  const current = recordsFor(now.start, now.end);
  const previous = recordsFor(before.start, before.end);
  if (!current || !previous) return null;
  return remember(`dash|${salon.id}|${now.start}|${now.end}|${compareTo}|${JSON.stringify(salon.goals)}`, [current, previous], () => {
    const nowTotals = sumDays(daysOf(current, now.start, now.end));
    const beforeTotals = sumDays(daysOf(previous, before.start, before.end));
    const kpis = KPI_KEYS.map((key) => kpiOf(salon, key, nowTotals, beforeTotals, now.days, now.end));
    return {
      salonId: salon.id,
      currency: salon.currency,
      period: { start: now.start, end: now.end, granularity: 'WEEK', label: range.label },
      comparisonLabel: before.comparisonLabel,
      comparison: { start: before.start, end: before.end, label: before.comparisonLabel, compareTo },
      kpis,
      attention: attentionOf(kpis.filter((kpi) => kpi.value !== null)),
      note: noteOf(current, previous),
    };
  });
}

/** Every number for one day picked on a chart, against the matching day. */
export function computedDayKpis(salon: Salon, day: string, compareTo: CompareTo, recordsFor: RecordsFor): { kpis: PulseKpi[]; comparisonLabel: string } | null {
  const { now, before } = windowsOf({ start: day, end: day, label: day, comparisonLabel: 'Day before', days: 1 }, compareTo, { start: day, end: day });
  const current = recordsFor(now.start, now.end);
  const previous = recordsFor(before.start, before.end);
  if (!current || !previous) return null;
  return remember(`day|${salon.id}|${day}|${compareTo}|${JSON.stringify(salon.goals)}`, [current, previous], () => {
    const nowTotals = sumDays(daysOf(current, now.start, now.end));
    const beforeTotals = sumDays(daysOf(previous, before.start, before.end));
    return { kpis: KPI_KEYS.map((key) => kpiOf(salon, key, nowTotals, beforeTotals, 1, day)), comparisonLabel: before.comparisonLabel };
  });
}

/** Who sold what, from the stylists named on tickets. */
function stylistNames(records: Records): Map<string, string> {
  const names = new Map<string, string>();
  for (const ticket of records.tickets) {
    for (const item of ticket.items) if (item.stylist) names.set(item.stylist.id, item.stylist.displayName);
    for (const stylist of ticket.stylists) names.set(stylist.id, stylist.displayName);
  }
  for (const visit of records.visits) if (visit.stylist) names.set(visit.stylist.id, visit.stylist.displayName);
  return names;
}

export function computedBreakdown(
  salon: Salon,
  key: KpiKey,
  range: DateWindow,
  rangeKey: DateRangeKey,
  compareTo: CompareTo,
  recordsFor: RecordsFor,
  focus?: { start: string; end: string } | null,
): KpiBreakdownData | null {
  const { now, before } = windowsOf(range, compareTo, focus);
  const current = recordsFor(now.start, now.end);
  const previous = recordsFor(before.start, before.end);
  if (!current || !previous) return null;
  return remember(`kpi|${salon.id}|${key}|${now.start}|${now.end}|${compareTo}|${rangeKey}`, [current, previous], () => {
    const days = daysOf(current, now.start, now.end);
    const previousDays = daysOf(previous, before.start, before.end);
    const grain = focus ? (focus.start === focus.end ? 'none' : 'day') : chartGrainFor(range, rangeKey);
    const view = focus ? now : range;
    const slice = (from: DayTotals[], start: string, end: string) => sumDays(from.filter((day) => day.date >= start && day.date <= end));
    // Days still to come have no records, so the bars stop at today.
    const bars: RevenueBar[] =
      grain === 'none' || NOT_COMPUTED.has(key)
        ? []
        : slicesOf({ start: now.start, end: now.end }, grain).map((part) => {
            const match = matchingSlice(part, view, compareTo);
            return {
              key: part.start,
              start: part.start,
              end: part.end,
              label: part.label,
              value: valueOf(key, slice(days, part.start, part.end)) ?? 0,
              grain,
              compare: { ...match, value: valueOf(key, slice(previousDays, match.start, match.end)) ?? 0 },
            };
          });
    const totals = sumDays(days);
    const names = stylistNames(current);
    const shares = new Map<string, number>();
    days.forEach((day) => Object.entries(day.stylists).forEach(([id, amount]) => shares.set(id, (shares.get(id) ?? 0) + amount)));
    return {
      key,
      start: now.start,
      end: now.end,
      value: valueOf(key, totals),
      previousValue: valueOf(key, sumDays(previousDays)),
      comparison: { start: before.start, end: before.end, label: before.comparisonLabel, compareTo },
      bars,
      grain,
      // Only revenue adds up across stylists, so only revenue gets shares, as from the API.
      stylists:
        key === 'REVENUE' && totals.revenue > 0
          ? [...shares]
              .map(([id, revenue]) => ({ id, name: names.get(id) ?? 'Stylist', revenue, share: revenue / totals.revenue }))
              .sort((a, b) => b.revenue - a.revenue)
          : [],
      transactions: [],
      visits: [],
      shifts: [],
      cancellations: [],
    };
  });
}

/** Fewer completed visits than this and a stylist's rate says more about luck than habit. */
const FEWEST_VISITS = 3;

/**
 * What "Needs attention" reads for one number: its bars, and each stylist against the salon's goal. A total such as
 * revenue has no goal per stylist, so only rates are measured against it.
 */
export function computedDetail(
  salon: Salon,
  kpi: PulseKpi,
  range: DateWindow,
  rangeKey: DateRangeKey,
  compareTo: CompareTo,
  recordsFor: RecordsFor,
): AttentionDetail | null {
  const breakdown = computedBreakdown(salon, kpi.key, range, rangeKey, compareTo, recordsFor);
  const { now, before } = windowsOf(range, compareTo);
  const current = recordsFor(now.start, now.end);
  if (!breakdown || !current) return null;
  return remember(`detail|${salon.id}|${kpi.key}|${now.start}|${now.end}|${compareTo}|${kpi.target}`, [current], () => {
    const trend =
      breakdown.grain === 'none'
        ? [
            { start: before.start, end: before.end, value: breakdown.previousValue },
            { start: now.start, end: now.end, value: breakdown.value },
          ]
        : breakdown.bars.map((bar) => ({ start: bar.start, end: bar.end, value: bar.value }));
    const byStylist = [...stylistNames(current)].flatMap(([id, name]) => {
      const totals = sumDays(daysOf(current, now.start, now.end, id));
      if (!TOTALS.has(kpi.key) && totals.visits < FEWEST_VISITS) return [];
      const value = valueOf(kpi.key, totals);
      return value === null ? [] : [{ id, name, value, target: TOTALS.has(kpi.key) ? null : kpi.target, status: 'NO_TARGET' as const }];
    });
    return {
      trend,
      byStylist,
      higherIsBetter: kpi.higherIsBetter,
      unit: kpi.unit === 'currency' ? 'CURRENCY' : kpi.unit === 'percent' ? 'PERCENT' : 'COUNT',
      currency: salon.currency,
      insight: null,
    };
  });
}

export function computedRankings(salon: Salon, range: DateWindow, compareTo: CompareTo, recordsFor: RecordsFor): Rankings | null {
  const { now, before } = windowsOf(range, compareTo);
  const current = recordsFor(now.start, now.end);
  const previous = recordsFor(before.start, before.end);
  if (!current || !previous) return null;
  return remember(`rank|${salon.id}|${now.start}|${now.end}|${compareTo}`, [current, previous], () => {
    const revenue = sumDays(daysOf(current, now.start, now.end)).revenue;
    const previousRevenue = sumDays(daysOf(previous, before.start, before.end)).revenue;
    const items = [...stylistNames(current)]
      .map(([id, displayName]) => {
        const mine = sumDays(daysOf(current, now.start, now.end, id));
        return {
          rank: 0,
          stylist: { id, displayName },
          revenue: mine.revenue,
          previousRevenue: sumDays(daysOf(previous, before.start, before.end, id)).revenue,
          rebookingRate: valueOf('REBOOKING_RATE', mine),
          averageTicket: valueOf('AVERAGE_TICKET', mine),
          share: revenue ? mine.revenue / revenue : 0,
          goal: null,
          away: null,
          visits: mine.visits,
        };
      })
      .filter((item) => item.revenue > 0 || item.visits > 0)
      .sort((a, b) => b.revenue - a.revenue)
      .map(({ visits: _visits, ...item }, i) => ({ ...item, rank: i + 1 }));
    return {
      currency: salon.currency,
      range: now,
      comparedWith: comparedWords(range, compareTo),
      team: { stylists: items.length, revenue, previousRevenue, utilisation: null },
      items,
      note: noteOf(current, previous),
    };
  });
}
