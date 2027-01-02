import type { ReactNode } from 'react';
import { formatDate, formatDayMonth, formatValue } from '../lib/format';
import type { CancelledAppointmentRecord, RevenueLine, RevenueTransaction, ShiftRecord, VisitRecord } from '../lib/types';
import { Collapse } from './Collapse';
import { ContactActions } from './ContactActions';
import { Icons } from './Icons';
import { shortName } from './ui';

interface ListProps {
  title: string;
  currency: string;
  openId: string | null;
  onOpen: (id: string | null) => void;
  onBack?: () => void;
  /** Leaves the stylist's name out of each row, for lists about one person. */
  hideStylist?: boolean;
}

interface Row {
  name: string;
  /** What it was, such as the service. */
  what: string;
  time: string;
  value: string;
  /** Short lines shown once the row is open. */
  details: Array<string | null>;
  /** Starts a text or email to the client. Leave out when the row isn't about a client. */
  message?: string;
}

/** Newest first. A closed row says who, what and when; opening it adds only what the row can't show. */
function RecordList<T extends { id: string; date: string; stylistName: string }>({
  title,
  records,
  empty,
  openId,
  onOpen,
  onBack,
  hideStylist,
  toRow,
}: Omit<ListProps, 'currency'> & { records: T[]; empty: string; toRow: (record: T) => Row }): ReactNode {
  const sorted = [...records].sort((a, b) => b.date.localeCompare(a.date));
  const oneDay = new Set(records.map((record) => record.date)).size <= 1;

  return (
    <div className="fade-in" style={{ marginTop: 16 }}>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
        <div className="caption muted">{title}</div>
        {onBack ? (
          <button type="button" className="caption" style={{ border: 0, background: 'transparent', color: 'var(--accent)' }} onClick={onBack}>
            Back
          </button>
        ) : null}
      </div>
      {records.length === 0 ? <p className="caption muted">{empty}</p> : null}
      {sorted.map((record) => {
        const open = openId === record.id;
        const row = toRow(record);
        const stylist = shortName(record.stylistName);
        const showStylist = !hideStylist && title !== stylist && row.name !== stylist;
        const details = [oneDay ? null : row.time, ...row.details].filter(Boolean);
        return (
          <div key={record.id} className="tx-item">
            <button type="button" className="tx-row" aria-expanded={open} onClick={() => onOpen(open ? null : record.id)}>
              <span className="row" style={{ width: '100%', alignItems: 'flex-start' }}>
                <span className="grow">
                  <span className="body-strong">{row.name}</span>
                  <span className="caption muted" style={{ display: 'block' }}>
                    {[row.what, showStylist ? stylist : null, oneDay ? row.time : formatDayMonth(record.date)].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="caption">{row.value}</span>
                <Icons.chevron size={14} className="tx-chevron" />
              </span>
              <Collapse inline open={open}>
                {open && details.length ? (
                  <span className="caption muted" style={{ display: 'block', marginTop: 4 }}>
                    {details.join(row.message && details.length <= 3 ? ' · ' : '\n')}
                  </span>
                ) : null}
              </Collapse>
            </button>
            {row.message ? <Collapse open={open}>{open ? <ContactActions name={row.name} message={row.message} /> : null}</Collapse> : null}
          </div>
        );
      })}
    </div>
  );
}

export function TransactionList({
  kpiKey,
  transactions,
  amountOf,
  lead,
  currency,
  ...list
}: ListProps & {
  kpiKey: 'REVENUE' | 'AVERAGE_TICKET' | 'RETAIL_PERCENTAGE';
  transactions: RevenueTransaction[];
  /** Shows part of each bill, such as one service, in place of its total. */
  amountOf?: (bill: RevenueTransaction) => number;
  /** Which line names the bill, when it isn't the first. */
  lead?: (line: RevenueLine) => boolean;
}) {
  const money = (amount: number) => formatValue(amount, 'currency', currency);
  return (
    <RecordList
      {...list}
      records={transactions}
      empty="No transactions in this range."
      toRow={(tx) => {
        const retail = kpiKey === 'RETAIL_PERCENTAGE';
        const main = (lead ? tx.lines.find(lead) : retail ? tx.lines.find((line) => line.kind !== 'SERVICE') : null) ?? tx.lines[0];
        const more = tx.lines.length - 1;
        return {
          name: tx.clientName,
          what: `${main?.name ?? 'Bill'}${more > 0 ? ` +${more}` : ''}`,
          time: tx.time,
          value: amountOf ? money(amountOf(tx)) : retail ? `${tx.total > 0 ? Math.round((tx.retailAmount / tx.total) * 100) : 0}%` : money(tx.total),
          details: [
            ...(more > 0 || retail ? tx.lines.map((line) => `${line.name} ${money(line.amount)}`) : []),
            tx.discountAmount > 0 ? `Discount ${money(tx.discountAmount)}` : null,
            tx.tipAmount > 0 ? `Tip ${money(tx.tipAmount)}` : null,
          ],
          message: 'Thanks for coming in. Would you like to book your next visit?',
        };
      }}
    />
  );
}

export function VisitList({
  kpiKey,
  visits,
  currency,
  ...list
}: ListProps & { kpiKey: 'REBOOKING_RATE' | 'NEW_CLIENT_RETENTION' | 'NEW_CLIENTS'; visits: VisitRecord[] }) {
  return (
    <RecordList
      {...list}
      records={visits}
      empty="No client visits in this range."
      toRow={(visit) => ({
        name: visit.clientName,
        what: visit.serviceName,
        time: visit.time,
        value: kpiKey === 'REBOOKING_RATE' ? (visit.rebooked ? 'Rebooked' : 'Not rebooked') : visit.retained ? 'Retained' : 'Awaiting',
        details: [
          `Spent ${formatValue(visit.totalRevenue, 'currency', currency)}`,
          visit.nextAppointmentDate ? `Next visit ${formatDayMonth(visit.nextAppointmentDate)}` : null,
        ],
        message: visit.nextAppointmentDate
          ? `We’ll see you on ${formatDate(visit.nextAppointmentDate)}. Reply if you need to change it.`
          : `Would you like to book your next ${visit.serviceName.toLowerCase()}?`,
      })}
    />
  );
}

const hours = (minutes: number) => Math.round((minutes / 60) * 10) / 10;

export function ShiftList({ shifts, currency, ...list }: ListProps & { shifts: ShiftRecord[] }) {
  return (
    <RecordList
      {...list}
      records={shifts}
      empty="No rostered shifts in this range."
      toRow={(shift) => ({
        name: list.hideStylist ? shift.windowLabel : shortName(shift.stylistName),
        what: `${hours(shift.bookedMinutes)} of ${hours(shift.availableMinutes)} hours booked`,
        time: list.hideStylist ? '' : shift.windowLabel,
        value: formatValue(shift.utilisation, 'percent', currency),
        details: [
          shift.timeOffMinutes > 0 ? `${shift.timeOffPolicyName ?? 'Time off'}, ${hours(shift.timeOffMinutes)} hours` : null,
          ...[...shift.appointments].sort((a, b) => a.time.localeCompare(b.time)).map((appt) => `${appt.time} ${appt.clientName}, ${appt.serviceName}`),
        ],
      })}
    />
  );
}

/** How much warning the salon had. */
function cancelNotice({ date, cancelledOn }: CancelledAppointmentRecord): string {
  const days = Math.round((Date.parse(date) - Date.parse(cancelledOn)) / 86_400_000);
  if (days <= 0) return 'Cancelled on the day';
  return days === 1 ? 'Cancelled the day before' : `Cancelled ${days} days before`;
}

export function CancellationList({ cancellations, currency, ...list }: ListProps & { cancellations: CancelledAppointmentRecord[] }) {
  return (
    <RecordList
      {...list}
      records={cancellations}
      empty="No cancelled appointments in this range."
      toRow={(item) => ({
        name: item.clientName,
        what: item.serviceName,
        time: item.startTime,
        value: formatValue(item.price, 'currency', currency),
        details: [cancelNotice(item)],
        message: `Sorry we missed you for your ${item.serviceName.toLowerCase()}. Would you like to pick a new time?`,
      })}
    />
  );
}
