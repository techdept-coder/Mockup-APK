import type { Schemas } from '../../api/client';
import { categoryFor } from '../../lib/serviceCategory';
import type { RevenueLine, RevenueTransaction, VisitRecord } from '../../lib/types';
import type { Records } from './computed';

type Ticket = Schemas['TicketDto'];
type Visit = Schemas['VisitDto'];

export interface LiveRecords {
  transactions: RevenueTransaction[];
  visits: VisitRecord[];
}

const clientName = (client: { firstName?: string; lastName?: string } | null | undefined) =>
  [client?.firstName, client?.lastName].filter(Boolean).join(' ').trim() || 'Walk-in';

const clocks = new Map<string, Intl.DateTimeFormat>();

/** "14:05" in the salon's time zone. */
function timeOf(iso: string | undefined, timezone: string): string {
  if (!iso) return '';
  let clock = clocks.get(timezone);
  if (!clock) {
    try {
      clock = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    } catch {
      clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    }
    clocks.set(timezone, clock);
  }
  return clock.format(new Date(iso));
}

const sum = (lines: RevenueLine[], kind?: RevenueLine['kind']) => lines.reduce((total, line) => total + (!kind || line.kind === kind ? line.amount : 0), 0);

/** The lines that count toward revenue, each its share of the ticket's revenue, so they add up to it. */
function linesOf(ticket: Ticket): RevenueLine[] {
  const items = ticket.items.filter((item) => item.category !== 'EXCLUDED');
  const whole = items.reduce((total, item) => total + item.total, 0);
  return items.map((item) => ({
    kind: item.category === 'RETAIL' ? 'RETAIL' : 'SERVICE',
    name: item.description || (item.category === 'RETAIL' ? 'Retail' : 'Service'),
    amount: whole ? (item.total / whole) * ticket.revenue : ticket.revenue / items.length,
    quantity: item.quantity,
    stylistId: item.stylist?.id,
  }));
}

function toTransaction(ticket: Ticket, timezone: string, lines = linesOf(ticket)): RevenueTransaction {
  const stylist = ticket.stylists[0];
  return {
    id: ticket.id,
    date: ticket.date,
    time: timeOf(ticket.purchasedAt, timezone),
    clientName: clientName(ticket.client),
    stylistId: stylist?.id ?? '',
    stylistName: stylist?.displayName ?? '',
    total: sum(lines),
    serviceAmount: sum(lines, 'SERVICE'),
    retailAmount: sum(lines, 'RETAIL'),
    itemCount: lines.length,
    discountAmount: ticket.discount,
    tipAmount: ticket.tip,
    lines,
  };
}

function toVisit(visit: Visit, timezone: string): VisitRecord {
  return {
    id: visit.id,
    date: visit.date,
    time: timeOf(visit.startsAt, timezone),
    clientName: clientName(visit.client),
    stylistId: visit.stylist?.id ?? '',
    stylistName: visit.stylist?.displayName ?? '',
    serviceName: visit.services.join(', ') || 'Visit',
    serviceCategory: '',
    durationMinutes: visit.bookedMinutes,
    totalRevenue: visit.totalRevenue,
    serviceRevenue: visit.serviceRevenue,
    retailRevenue: visit.retailRevenue,
    firstVisit: visit.firstVisit,
    rebooked: visit.rebooked,
    retained: visit.retained,
    staffRequested: false,
    // The API sends neither, so the rows leave them out.
    source: 'In salon',
    nextAppointmentDate: null,
    nextServiceName: null,
  };
}

/** A ticket that adds nothing to revenue, such as a gift card sale, isn't a bill, the same as in the totals. */
const counts = (ticket: Ticket) => !ticket.voided && ticket.revenue !== 0;

const salonWide = new WeakMap<Records, LiveRecords>();

/** Every bill and completed visit in the records, as the lists show them. */
export function toRecords(records: Records, timezone: string): LiveRecords {
  const known = salonWide.get(records);
  if (known) return known;
  const made = {
    transactions: records.tickets.filter(counts).map((ticket) => toTransaction(ticket, timezone)),
    visits: records.visits.filter((visit) => visit.status === 'COMPLETED').map((visit) => toVisit(visit, timezone)),
  };
  salonWide.set(records, made);
  return made;
}

const perStylist = new WeakMap<Records, Map<string, LiveRecords>>();

/**
 * One stylist's bills, each cut down to their own lines, and their visits. A ticket whose lines name no stylist counts
 * whole for everyone on it. Service lines are matched to the report's categories by name.
 */
export function forStylist(records: Records, timezone: string, stylistId: string, categories: string[]): LiveRecords {
  let known = perStylist.get(records);
  if (!known) perStylist.set(records, (known = new Map()));
  const key = `${stylistId}|${categories.join('|')}`;
  const found = known.get(key);
  if (found) return found;
  const transactions: RevenueTransaction[] = [];
  for (const ticket of records.tickets) {
    if (!counts(ticket)) continue;
    const lines = linesOf(ticket);
    const named = lines.some((line) => line.stylistId);
    const mine = named ? lines.filter((line) => line.stylistId === stylistId) : ticket.stylists.some((stylist) => stylist.id === stylistId) ? lines : [];
    if (!mine.length) continue;
    const labelled = mine.map((line) => ({ ...line, mixLabel: line.kind === 'RETAIL' ? 'Retail' : categoryFor(line.name, categories) }));
    transactions.push({ ...toTransaction(ticket, timezone, labelled), stylistId, stylistName: ticket.stylists.find((item) => item.id === stylistId)?.displayName ?? '' });
  }
  const visits = records.visits
    .filter((visit) => visit.status === 'COMPLETED' && visit.stylist?.id === stylistId)
    .map((visit) => ({ ...toVisit(visit, timezone), serviceCategory: visit.services[0] ? categoryFor(visit.services[0], categories) : '' }));
  const made = { transactions, visits };
  known.set(key, made);
  return made;
}
