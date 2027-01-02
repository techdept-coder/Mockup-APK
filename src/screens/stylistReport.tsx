import { useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { DeltaText } from '../components/DeltaText';
import { Icons } from '../components/Icons';
import { OwnerNoteCard, writtenNote } from '../components/OwnerNoteCard';
import { ShiftList, TransactionList, VisitList } from '../components/RecordLists';
import { ShareSheet, newShareDraft, type ShareDraft } from '../components/ShareSheet';
import { StellaStar } from '../components/StellaStar';
import { StylistReportPage } from '../components/StylistReportPage';
import { TeamDates } from '../components/TeamDates';
import { Button, Card, ScreenHeader, SegmentedControl, shortName } from '../components/ui';
import { brandVars } from '../lib/brand';
import { formatDayLabel, formatSpan, periodWords } from '../lib/dates';
import {
  formatChairHours,
  formatGoal,
  formatKpiValue,
  formatOfGoal,
  formatWholePercent,
  goalProgress,
} from '../lib/format';
import { goalColor } from '../lib/kpis';
import { printReport } from '../lib/share';
import type { PulseKpi, StylistGoalKey, StylistKpiRead, StylistReport } from '../lib/types';
import { useStore } from '../mock/store';
import { amountToward, countsToward, firstNameOf, stylistQuestions } from '../mock/stylists';
import { OTHER_SERVICES } from '../lib/serviceCategory';

const KPI_PATHS: Record<StylistGoalKey, string> = {
  REVENUE: 'revenue',
  REBOOKING_RATE: 'rebooking',
  AVERAGE_TICKET: 'avg-ticket',
  NEW_CLIENT_RETENTION: 'new-retention',
  UTILISATION: 'utilisation',
};

const pathOf = (kpi: PulseKpi) => KPI_PATHS[kpi.key as StylistGoalKey];
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

function MissingStylist() {
  const navigate = useNavigate();
  return (
    <div>
      <ScreenHeader title="Stylist report" onBack={() => navigate('/reports')} />
      <div className="empty">
        <div className="heading">No report for this stylist</div>
        <p className="caption muted">Reports appear once your numbers are in.</p>
      </div>
    </div>
  );
}

function Facts({ facts, label }: { facts: StylistKpiRead['facts']; label: string }) {
  if (!facts.length) return null;
  return (
    <ul className={`insight-facts ${facts.length === 1 ? 'single' : ''}`} aria-label={label}>
      {facts.map((fact) => (
        <li key={fact.title} className={fact.tone === 'bad' ? 'fell' : fact.tone === 'good' ? 'grew' : 'bills'}>
          <strong>{fact.title}</strong>
          <span>{fact.detail}</span>
        </li>
      ))}
    </ul>
  );
}

function GoalBar({ kpi }: { kpi: PulseKpi }) {
  return (
    <span className="track">
      <span style={{ width: `${Math.round((goalProgress(kpi) ?? 0) * 100)}%`, background: goalColor(kpi.status) }} />
    </span>
  );
}

export function StylistScreen() {
  const { stylistId = '' } = useParams();
  const { stylistReport } = useStore();
  const report = stylistReport(stylistId);
  if (!report) return <MissingStylist />;
  const { start, end, comparison } = report;
  // New dates start a new share draft, so an old message never goes out with them.
  return <StylistReportView draftKey={[report.salonId, stylistId, start, end, comparison.compareTo].join(':')} report={report} />;
}

function StylistReportView({ report, draftKey }: { report: StylistReport; draftKey: string }) {
  const navigate = useNavigate();
  const { themeForSalon, ownerNoteFor } = useStore();
  const [sharing, setSharing] = useState(false);
  const [saved, setSaved] = useState<{ key: string; draft: ShareDraft }>(() => ({ key: draftKey, draft: newShareDraft(report) }));
  const draft = saved.key === draftKey ? saved.draft : newShareDraft(report);
  const { stylist, currency, kpis, clients, attendance, read } = report;
  const revenue = kpis.find((kpi) => kpi.key === 'REVENUE');
  const others = kpis.filter((kpi) => kpi !== revenue);
  const name = firstNameOf(stylist.displayName);
  const ownerNote = writtenNote(ownerNoteFor(report));
  const when = periodWords(report.label);
  const open = (detail: string) => navigate(`/reports/stylist/${stylist.id}/${detail}`);
  const away = [
    attendance.callOuts ? plural(attendance.callOuts, 'call-out') : null,
    attendance.absences ? plural(attendance.absences, 'absence') : null,
  ].filter(Boolean);

  return (
    <div className="wide stylist-report">
      <header className="report-who">
        <button type="button" className="icon-btn" aria-label="Back to team" onClick={() => navigate('/reports')}>
          <Icons.back />
        </button>
        <div className="grow">
          <h2>{shortName(stylist.displayName)}</h2>
          <p className="caption muted">
            {stylist.title} · {formatSpan(report.start, report.end)}
          </p>
        </div>
        <button type="button" className="icon-btn" aria-label="Share report" onClick={() => setSharing(true)}>
          <Icons.share size={20} />
        </button>
      </header>

      <TeamDates compact />

      <div className="cols">
        <div>
          {revenue ? (
            <button type="button" className="report-hero" data-dev="stylist.summary" onClick={() => open(pathOf(revenue))}>
              <span className="report-hero-top">
                Revenue
                <Icons.chevron size={16} />
              </span>
              <span className="report-hero-number">
                <strong>{formatKpiValue(revenue.value, revenue.unit, currency)}</strong>
                <DeltaText kpi={revenue} onPanel />
              </span>
              <span className="track">
                <span style={{ width: `${Math.round((goalProgress(revenue) ?? 0) * 100)}%` }} />
              </span>
              <span>
                {formatOfGoal(revenue.value, revenue.target)} of {formatGoal(revenue.target, revenue.unit, currency)} goal
              </span>
            </button>
          ) : null}

          <Card data-dev="stylist.summary">
            <h2 className="heading">{name}’s other goals</h2>
            <div className="report-rows">
              {others.map((kpi) => (
                <button key={kpi.key} type="button" className="report-row" onClick={() => open(pathOf(kpi))}>
                  <span className="report-row-top">
                    <strong>{kpi.label}</strong>
                    <b>{formatKpiValue(kpi.value, kpi.unit, currency)}</b>
                    <Icons.chevron size={14} />
                  </span>
                  <GoalBar kpi={kpi} />
                  <span className="report-row-foot">
                    <DeltaText kpi={kpi} />
                    <span>Goal {formatGoal(kpi.target, kpi.unit, currency)}</span>
                  </span>
                </button>
              ))}
            </div>
          </Card>

        </div>
        <div>
          <Card data-dev="stylist.stella">
            <h2 className="heading report-stella">
              <StellaStar className="report-star" />
              Stella’s read
            </h2>
            <p className="body-strong">
              {read.headline} {read.moved}
            </p>
            <Facts facts={read.facts} label={`What moved ${name}’s number`} />
            {read.summary ? <p className="body muted">{read.summary}</p> : null}
            {read.aside ? <p className="caption muted">{read.aside}</p> : null}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => navigate(`/stella?stylist=${stylist.id}&q=${encodeURIComponent(stylistQuestions(report)[0]!)}`)}
            >
              Ask Stella about {name}
            </button>
          </Card>

          <section className="report-next" data-dev="stylist.stella">
            <h2>One next step</h2>
            <p>{read.nextStep}</p>
          </section>

          <OwnerNoteCard key={draftKey} report={report} />
        </div>
      </div>

      <div className="cols report-clients">
        <Card data-dev="stylist.clients">
          <h2 className="heading">Clients</h2>
          <div className="report-tiles">
            <button type="button" className="visits" onClick={() => open('visits')}>
              <strong>{clients.visits}</strong>
              <span>Visits</span>
            </button>
            <button type="button" className="firsts" onClick={() => open('first-timers')}>
              <strong>{clients.firstVisits}</strong>
              <span>First-timers</span>
            </button>
            <button type="button" className="missed" onClick={() => open('not-rebooked')}>
              <strong>{clients.notRebooked}</strong>
              <span>Didn’t rebook</span>
            </button>
          </div>
        </Card>

        <Card data-dev="stylist.clients">
          <h2 className="heading">Service mix</h2>
          <div className="report-rows">
            {report.mix.map((item) => (
              <button key={item.label} type="button" className="report-row" onClick={() => open(`service?name=${encodeURIComponent(item.label)}`)}>
                <span className="report-row-top">
                  <strong>{item.label}</strong>
                  <span>{formatGoal(Math.round(item.amount), 'currency', currency)}</span>
                  <b>{formatWholePercent(item.share * 100)}</b>
                  <Icons.chevron size={14} />
                </span>
                <span className="track">
                  <span style={{ width: `${Math.round(item.share * 100)}%`, background: 'var(--accent)' }} />
                </span>
              </button>
            ))}
          </div>
        </Card>

        <Card data-dev="stylist.clients" onClick={() => navigate(`/reports/absences?stylistId=${stylist.id}&from=${report.start}&to=${report.end}`)}>
          <span className="row">
            <span className="logo-tile">
              <Icons.personRemove size={22} color="#4a2800" />
            </span>
            <span className="grow">
              <span className="body-strong">{away.length ? `${away.join(' · ')} ${when}` : `No absences ${when}`}</span>
              <span className="caption muted">
                {attendance.latest ? `${formatDayLabel(attendance.latest)} · ${formatChairHours(attendance.minutes)} lost` : 'No chair time lost'}
              </span>
              {report.away ? <span className="caption muted">{report.away.effect}</span> : null}
            </span>
            <Icons.chevron size={18} />
          </span>
        </Card>

      </div>

      <div className="report-actions" data-dev="stylist.share">
        <Button label="Share" onClick={() => setSharing(true)} />
        <button type="button" className="btn btn-ghost" onClick={() => printReport(report)}>
          Print A4
        </button>
      </div>

      {sharing ? (
        <ShareSheet
          report={report}
          ownerNote={ownerNote}
          draft={draft}
          onChange={(patch) => setSaved((prev) => ({ key: draftKey, draft: { ...(prev.key === draftKey ? prev.draft : newShareDraft(report)), ...patch } }))}
          onPrint={() => printReport(report)}
          onClose={() => setSharing(false)}
        />
      ) : null}

      {createPortal(
        <div className="print-root" style={brandVars(themeForSalon(report.salonId)) as CSSProperties} aria-hidden="true">
          <StylistReportPage report={report} includeNote={!sharing || draft.includeNote} ownerNote={!sharing || draft.includeOwnerNote ? ownerNote : null} />
        </div>,
        document.body,
      )}
    </div>
  );
}

type Outcome = 'all' | 'no' | 'yes';

/** One number from the report, with the bills, visits or shifts that add up to it. */
export function StylistDetailScreen() {
  const { stylistId = '', detail = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { activeSalon, stylistReport, stylistRecords } = useStore();
  const [openId, setOpenId] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome>('all');
  const report = stylistReport(stylistId);
  if (!report || !activeSalon) return <MissingStylist />;

  const { currency } = report;
  const subtitle = `${shortName(report.stylist.displayName)} · ${formatSpan(report.start, report.end)}`;
  const back = () => navigate(`/reports/stylist/${stylistId}`);
  const records = stylistRecords(stylistId, report);
  if (!records) {
    return (
      <div className="stylist-detail" data-dev="stylist.detail">
        <ScreenHeader title={report.stylist.displayName} subtitle={subtitle} onBack={back} />
        <Card>
          <p className="body muted">Loading bills…</p>
        </Card>
      </div>
    );
  }
  const { transactions, visits, shifts } = records;
  const firsts = visits.filter((visit) => visit.firstVisit);
  const list = { currency, openId, onOpen: setOpenId, hideStylist: true };
  const kpi = report.kpis.find((item) => pathOf(item) === detail);

  if (kpi) {
    const own = report.reads[kpi.key as StylistGoalKey];
    const isRate = kpi.key === 'REBOOKING_RATE' || kpi.key === 'NEW_CLIENT_RETENTION';
    const all = kpi.key === 'REBOOKING_RATE' ? visits : firsts;
    const done = (visit: (typeof visits)[number]) => (kpi.key === 'REBOOKING_RATE' ? visit.rebooked : visit.retained);
    const shown = all.filter((visit) => outcome === 'all' || done(visit) === (outcome === 'yes'));
    const yes = all.filter(done).length;
    const share = formatOfGoal(kpi.value, kpi.target);

    return (
      <div className="stylist-detail" data-dev="stylist.detail">
        <ScreenHeader title={kpi.label} subtitle={subtitle} onBack={back} />
        <Card>
          <div className="metric">{formatKpiValue(kpi.value, kpi.unit, currency)}</div>
          {kpi.previousValue !== null ? (
            <p className="detail-change">
              <DeltaText kpi={kpi} />
              <span className="caption muted">
                {report.comparison.text} · was {formatKpiValue(kpi.previousValue, kpi.unit, currency)}
              </span>
            </p>
          ) : null}
          <p className="caption muted">
            Goal {formatGoal(kpi.target, kpi.unit, currency)}
            {share ? ` · ${share} of goal` : ''}
          </p>
          <GoalBar kpi={kpi} />
        </Card>
        <Card>
          <h2 className="heading report-stella">
            <StellaStar className="report-star" />
            Stella’s read
          </h2>
          <p className="body-strong">{own.moved}</p>
          <Facts facts={own.facts} label={`What moved ${kpi.label.toLowerCase()}`} />
          {own.summary ? <p className="body muted">{own.summary}</p> : null}
          {own.nextStep ? (
            <p className="body stella-next">
              <strong>Next:</strong> {own.nextStep}
            </p>
          ) : null}
        </Card>
        <Card>
          {isRate && all.length ? (
            <SegmentedControl<Outcome>
              compact
              options={[
                { value: 'all', label: `All ${all.length}` },
                { value: 'no', label: `${kpi.key === 'REBOOKING_RATE' ? 'Not booked' : 'Awaiting'} ${all.length - yes}` },
                { value: 'yes', label: `${kpi.key === 'REBOOKING_RATE' ? 'Rebooked' : 'Retained'} ${yes}` },
              ]}
              value={outcome}
              onChange={(next) => {
                setOutcome(next);
                setOpenId(null);
              }}
            />
          ) : null}
          {isRate ? (
            <VisitList {...list} kpiKey={kpi.key as 'REBOOKING_RATE' | 'NEW_CLIENT_RETENTION'} title={plural(shown.length, 'visit')} visits={shown} />
          ) : kpi.key === 'UTILISATION' ? (
            <ShiftList {...list} title={plural(shifts.length, 'shift')} shifts={shifts} />
          ) : (
            <TransactionList {...list} kpiKey={kpi.key as 'REVENUE' | 'AVERAGE_TICKET'} title={plural(transactions.length, 'bill')} transactions={transactions} />
          )}
        </Card>
      </div>
    );
  }

  const service = params.get('name') ?? '';
  const mix = detail === 'service' ? report.mix.find((item) => item.label === service) : undefined;
  if (mix) {
    const bills = transactions.filter((bill) => amountToward(bill, mix.label) > 0);
    const matched = mix.label !== 'Retail' && transactions.some((bill) => bill.lines.some((line) => line.mixLabel));
    const unmatched = transactions.filter((bill) => !bills.includes(bill) && bill.lines.some((line) => line.mixLabel === OTHER_SERVICES)).length;
    return (
      <div className="stylist-detail" data-dev="stylist.detail">
        <ScreenHeader title={mix.label} subtitle={subtitle} onBack={back} />
        <Card>
          <div className="metric">{formatGoal(Math.round(mix.amount), 'currency', currency)}</div>
          <p className="caption muted">{formatWholePercent(mix.share * 100)} of {firstNameOf(report.stylist.displayName)}’s sales</p>
          {matched ? (
            <p className="caption muted">
              Matched by service name.
              {unmatched ? ` ${plural(unmatched, 'bill')} with other services ${unmatched === 1 ? 'isn’t' : 'aren’t'} shown.` : ''}
            </p>
          ) : null}
          <TransactionList
            {...list}
            kpiKey="REVENUE"
            title={plural(bills.length, 'bill')}
            transactions={bills}
            amountOf={(bill) => amountToward(bill, mix.label)}
            lead={(line) => countsToward(line, mix.label)}
          />
        </Card>
      </div>
    );
  }

  const groups = {
    visits: { title: 'Visits', rows: visits, note: `Everyone seen ${periodWords(report.label)}` },
    'first-timers': { title: 'First-timers', rows: firsts, note: 'Clients on their first visit' },
    'not-rebooked': { title: 'Didn’t rebook', rows: visits.filter((visit) => !visit.rebooked), note: 'Left without a next booking' },
  };
  const group = groups[detail as keyof typeof groups];
  if (!group) return <MissingStylist />;
  return (
    <div className="stylist-detail" data-dev="stylist.detail">
      <ScreenHeader title={group.title} subtitle={subtitle} onBack={back} />
      <Card>
        <div className="metric">{group.rows.length}</div>
        <p className="caption muted">{group.note}</p>
        <VisitList {...list} kpiKey="REBOOKING_RATE" title={plural(group.rows.length, 'visit')} visits={group.rows} />
      </Card>
    </div>
  );
}
