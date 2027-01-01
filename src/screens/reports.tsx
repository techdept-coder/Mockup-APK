import { useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { BreakdownPie } from '../components/BreakdownPie';
import { DeltaText } from '../components/DeltaText';
import { HairLoader } from '../components/HairLoader';
import { Icons } from '../components/Icons';
import { NotedByStella } from '../components/NotedByStella';
import { StellaPulseCard } from '../components/StellaPulseCard';
import { TeamDates } from '../components/TeamDates';
import {
  Button,
  Card,
  Field,
  ScreenHeader,
  SegmentedControl,
  StatusBadge,
  StylistAvatar,
  shortName,
} from '../components/ui';
import { absenceWindow, formatSpan } from '../lib/dates';
import { formatChairHours, formatDate, formatGoal, formatOfGoal, formatShortCurrency, formatShortDay, formatValue, formatWholePercent, goalProgress } from '../lib/format';
import { goalColor, statusOf } from '../lib/kpis';
import { canLogAbsences } from '../lib/roles';
import type { AbsenceRange, AbsenceType, PulseKpi } from '../lib/types';
import { useStaff, useStore } from '../mock/store';
import { absencesKey } from '../mock/timeOff';
import { useCalendar } from '../shell/TabShell';

const asRevenue = (row: { revenue: number; previousRevenue: number }) => ({
  value: row.revenue,
  previousValue: row.previousRevenue,
  higherIsBetter: true,
  unit: 'currency' as const,
});

/** Stella on the whole team, for the dates on screen. */
function TeamPulse() {
  const navigate = useNavigate();
  const { teamRead } = useStore();
  // Reads every stylist's records, so work it out once. The parent remounts this when the dates or comparison change.
  const [read] = useState(teamRead);
  if (!read) return null;
  return (
    <StellaPulseCard data-dev="team.stella" body={read.body} nextStep={read.nextStep}>
      <button type="button" className="btn btn-primary" onClick={() => navigate(`/reports/stylist/${read.stylistId}`)}>
        {read.firstName}’s report
      </button>
      <button type="button" className="btn btn-secondary" onClick={() => navigate(`/stella?stylist=${read.stylistId}&q=${encodeURIComponent(read.question)}`)}>
        Ask Stella
      </button>
    </StellaPulseCard>
  );
}

export function ReportsScreen() {
  const [params, setParams] = useSearchParams();
  // Kept in the address, so coming back from a weekly report lands on the same list.
  const view = params.get('view') === 'salon' ? 'salon' : 'stylist';
  const navigate = useNavigate();
  const staff = useStaff();
  const { live, activeSalon, reportsForSalon, absencesForSalon, rankings: loadRankings, teamCompareTo } = useStore();
  const reports = reportsForSalon(activeSalon?.id ?? null, staff);
  const rankings = loadRankings();
  const month = absenceWindow('THIS_MONTH');
  const { setCalendarOpen } = useCalendar();
  const monthLost = absencesForSalon(activeSalon?.id ?? null)
    .filter((a) => a.date >= month.start && a.date <= month.end)
    .reduce((sum, a) => sum + a.minutes, 0);

  return (
    <div className="wide">
      <div className="title">Team</div>
      <div className="caption muted">{view === 'salon' ? 'Approved weekly summaries' : 'Sales and goals for each stylist'}</div>
      <div style={{ margin: '16px 0' }}>
        <SegmentedControl
          options={[
            { value: 'stylist', label: 'By stylist' },
            { value: 'salon', label: 'Salon' },
          ]}
          value={view}
          onChange={(next: 'salon' | 'stylist') => {
            setCalendarOpen(false);
            setParams(next === 'salon' ? { view: next } : {}, { replace: true });
          }}
        />
      </div>

      {view === 'stylist' && rankings?.items.length ? <TeamDates /> : null}

      {view === 'salon' ? (
        reports.length === 0 ? (
          <div className="empty" data-dev="team.reports">
            <div className="heading">No reports yet</div>
            <p className="caption muted">Your first weekly report arrives after Spark checks your first week of Phorest data.</p>
          </div>
        ) : (
          <div className="cols">
              <div>
                <LatestCard report={reports[0]!} />
              </div>
              <div>
                {reports.length > 1 ? <div className="heading" style={{ margin: '24px 0 12px' }}>Earlier</div> : null}
                {reports.slice(1).map((report, i) => {
                  const previous = reports[i + 2] ?? null;
                  const change =
                    report.headlineRevenue !== null && previous?.headlineRevenue
                      ? ((report.headlineRevenue - previous.headlineRevenue) / previous.headlineRevenue) * 100
                      : null;
                  return (
                    <Card key={report.id} data-dev="team.reports" onClick={() => navigate(`/reports/${report.id}`)}>
                      <div className="row">
                        <div className="avatar" style={{ background: 'var(--accent-soft)', color: 'var(--accent)', borderRadius: 14 }}>
                          <Icons.report />
                        </div>
                        <div className="grow">
                          <div className="body-strong">{report.label}</div>
                          <div className="caption muted">
                            {report.headlineRevenue !== null
                              ? `Revenue ${formatValue(report.headlineRevenue, 'currency', report.currency)}`
                              : 'No revenue yet'}
                            {change !== null ? ` · ${Math.abs(change) < 0.05 ? 'no change' : `${change > 0 ? 'up' : 'down'} ${Math.abs(change).toFixed(1)}%`}` : ''}
                          </div>
                          {report.status !== 'PUBLISHED' ? <StatusBadge status={report.status} /> : null}
                        </div>
                        <Icons.chevron size={18} />
                      </div>
                    </Card>
                  );
                })}
              </div>
          </div>
        )
      ) : rankings && rankings.items.length > 0 ? (
        <div className="cols">
            <div>
              <Card data-dev="team.revenue">
                <h2 className="heading">Revenue by stylist</h2>
                <p className="caption muted">
                  {formatSpan(rankings.range.start, rankings.range.end)}
                  {rankings.team.utilisation === null ? '' : ` · ${formatWholePercent(rankings.team.utilisation)} of chair time booked`}
                  {rankings.note ? <span className="worked-out">{rankings.note}</span> : null}
                </p>
                <p className="team-change">
                  <strong>{formatValue(Math.round(rankings.team.revenue), 'currency', rankings.currency)}</strong>
                  <DeltaText kpi={asRevenue(rankings.team)} />
                  <span className="caption muted">{rankings.comparedWith}</span>
                </p>
                <BreakdownPie
                  items={rankings.items.map((item) => ({
                    id: item.stylist.id,
                    label: shortName(item.stylist.displayName),
                    weight: item.revenue,
                    displayValue: formatShortCurrency(item.revenue, rankings.currency),
                  }))}
                  total={rankings.team.revenue}
                  centerValue={formatShortCurrency(rankings.team.revenue, rankings.currency)}
                  centerLabel="Team total"
                  onSelect={(id) => navigate(`/reports/stylist/${id}`)}
                />
              </Card>
              <NotedByStella key={[activeSalon?.id, rankings.range.start, rankings.range.end].join(':')} />
              <TeamPulse key={[activeSalon?.id, rankings.range.start, rankings.range.end, teamCompareTo, absencesKey(activeSalon?.absences)].join(':')} />
            </div>
            <div>
              <h2 className="heading" style={{ margin: '24px 0 12px' }}>
                Against their goals
              </h2>
              {rankings.items.map((item, i) => (
                <Card
                  key={item.stylist.id}
                  data-dev="team.goals"
                  onClick={() => navigate(`/reports/stylist/${item.stylist.id}`)}
                >
                  <div className="row">
                    <StylistAvatar id={item.stylist.id} name={item.stylist.displayName} slice={i} />
                    <div className="grow">
                      <div className="row">
                        <div className="body-strong">{shortName(item.stylist.displayName)}</div>
                        {item.rank === 1 ? (
                          <span className="chip" style={{ background: 'var(--warning-soft)', color: 'var(--warning)' }}>
                            Top
                          </span>
                        ) : null}
                      </div>
                      <div className="caption muted">
                        {item.rebookingRate !== null ? `${formatWholePercent(item.rebookingRate)} rebooking` : ''}
                        {item.averageTicket !== null ? ` · ${formatValue(item.averageTicket, 'currency', rankings.currency)} ticket` : ''}
                      </div>
                      {item.away ? <div className="caption team-away">{item.away}</div> : null}
                    </div>
                    <div className="team-amount">
                      <div className="heading">{formatValue(Math.round(item.revenue), 'currency', rankings.currency)}</div>
                      <DeltaText kpi={asRevenue(item)} />
                    </div>
                  </div>
                  <div className="track" style={{ marginTop: 12 }}>
                    <span style={{ width: `${Math.min(100, item.goal ? (item.revenue / item.goal) * 100 : 0)}%`, background: goalColor(statusOf({ value: item.revenue, target: item.goal, higherIsBetter: true })) }} />
                  </div>
                  {item.goal !== null ? (
                    <div className="caption muted" style={{ marginTop: 6 }}>
                      {formatOfGoal(item.revenue, item.goal)} of {formatGoal(item.goal, 'currency', rankings.currency)} goal
                    </div>
                  ) : null}
                </Card>
              ))}
              <Card onClick={() => navigate('/reports/absences')}>
                <div className="row">
                  <div
                    className="avatar"
                    style={{ background: 'linear-gradient(135deg,#FF6FC4,#E42DA4)', width: 44, height: 44, borderRadius: 14 }}
                  >
                    <Icons.personRemove color="#fff" />
                  </div>
                  <div className="grow">
                    <div className="body-strong">Absences & call-outs</div>
                    <div className="caption muted">{formatChairHours(monthLost)} lost this month</div>
                  </div>
                  <Icons.chevron size={18} />
                </div>
              </Card>
            </div>
        </div>
      ) : live?.loading && !live.error ? (
        <HairLoader label="Loading your team…" />
      ) : (
        <div className="empty">
          <div className="heading">No stylist numbers yet</div>
          <p className="caption muted">Your stylists appear here once your numbers are in.</p>
        </div>
      )}
    </div>
  );
}

function LatestCard({ report }: { report: { id: string; label: string; status: string; snapshot?: { kpis: unknown[]; attention: unknown[]; clients: { newClients: number } } } }) {
  const navigate = useNavigate();
  const { reportById } = useStore();
  const detail = reportById(report.id);
  return (
    <div className="hero" data-dev="team.reports">
      <img className="hero-art" src="/art/scissors.png" alt="" />
      <span className="chip" style={{ background: 'var(--hero-chip)' }}>
        {report.status === 'PUBLISHED' ? 'Approved' : report.status === 'PENDING_REVIEW' ? 'Awaiting review' : report.status}
      </span>
      <div className="title" style={{ marginTop: 12, paddingRight: 84 }}>
        {report.label}
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        {[
          { value: detail?.snapshot.kpis.length ?? '–', label: 'metrics' },
          { value: detail?.snapshot.attention.length ?? '–', label: 'need you' },
          { value: detail?.snapshot.clients.newClients ?? '–', label: 'new clients' },
        ].map((tile) => (
          <div key={tile.label} style={{ flex: 1, background: 'var(--hero-chip)', borderRadius: 14, padding: 12 }}>
            <div className="heading">{tile.value}</div>
            <div className="caption hero-ink-muted">{tile.label}</div>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 16 }}>
        <Button label="Open report  →" variant="inverse" onClick={() => navigate(`/reports/${report.id}`)} />
      </div>
    </div>
  );
}

export function ReportDetailScreen() {
  const { reportId } = useParams();
  const { reportById, activeSalon } = useStore();
  const report = reportId ? reportById(reportId) : undefined;
  if (!report) return <div className="empty">Report not found.</div>;
  const currency = report.currency;
  const byKey = new Map(report.snapshot.kpis.map((k) => [k.key, k]));
  const headline: PulseKpi['key'][] = ['REVENUE', 'REBOOKING_RATE', 'AVERAGE_TICKET', 'NEW_CLIENT_RETENTION'];

  return (
    <div className="wide" data-dev="report.weekly">
      <ScreenHeader title="Weekly report" subtitle={report.label} />
      <div className="cols">
        <div>
          <div className="hero" style={{ marginBottom: 16 }}>
            <img className="hero-art" src="/art/scissors.png" alt="" />
            <span className="chip" style={{ background: 'var(--hero-chip)' }}>
              {report.publishedAt ? `Approved · ${formatDate(report.publishedAt)}` : 'Not published yet'}
            </span>
            <div className="overline hero-ink-muted" style={{ marginTop: 16 }}>
              WEEKLY SALON REPORT
            </div>
            <div className="title" style={{ paddingRight: 84 }}>
              {activeSalon?.name ?? report.salonName}
            </div>
            <div className="caption hero-ink-muted">Week of {report.label}</div>
            <div className="grid-2" style={{ marginTop: 16 }}>
              {headline.map((key) => {
                const kpi = byKey.get(key);
                if (!kpi) return null;
                const ofGoal = kpi.value !== null && kpi.target ? Math.round((kpi.value / kpi.target) * 100) : null;
                return (
                  <div key={key} style={{ background: 'var(--hero-chip)', borderRadius: 14, padding: 12 }}>
                    <div className="heading">{kpi.value !== null ? formatValue(kpi.value, kpi.unit, currency) : '—'}</div>
                    <div className="caption">{kpi.label}</div>
                    <div className="caption hero-ink-muted">{ofGoal !== null ? `${ofGoal}% of goal` : 'No goal'}</div>
                  </div>
                );
              })}
            </div>
          </div>

          <Card>
            <div className="overline" style={{ color: 'var(--accent)' }}>
              AGAINST YOUR GOALS
            </div>
            {report.snapshot.kpis
              .filter((k) => k.target !== null)
              .map((kpi) => (
                <div key={kpi.key} style={{ marginTop: 12 }}>
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <span className="body-strong">{kpi.label}</span>
                    <span className="caption muted">
                      {kpi.value !== null ? formatValue(kpi.value, kpi.unit, currency) : '—'} / {formatValue(kpi.target!, kpi.unit, currency)}
                    </span>
                  </div>
                  <div className="track" style={{ marginTop: 4 }}>
                    <span style={{ width: `${Math.round((goalProgress(kpi) ?? 0) * 100)}%`, background: goalColor(kpi.status) }} />
                  </div>
                </div>
              ))}
          </Card>

        </div>
        <div>
          <Card>
            <div className="overline" style={{ color: 'var(--accent)' }}>
              YOUR CLIENTS
            </div>
            <div className="row" style={{ marginTop: 12 }}>
              <div style={{ flex: 1, background: 'var(--accent-soft)', borderRadius: 14, padding: 12 }}>
                <div className="metric">{report.snapshot.clients.newClients}</div>
                <div className="caption muted">New clients</div>
              </div>
              <div style={{ flex: 1, background: 'var(--negative-soft)', borderRadius: 14, padding: 12 }}>
                <div className="metric">{report.snapshot.clients.awaitingReturn}</div>
                <div className="caption muted">Due back</div>
              </div>
            </div>
          </Card>

          <Card>
            <div className="overline" style={{ color: 'var(--accent)' }}>
              ATTENDANCE
            </div>
            <div className="row" style={{ marginTop: 12 }}>
              <div className="logo-tile">
                <Icons.star size={22} color="#fff" />
              </div>
              <div>
                <div className="body-strong">
                  {report.snapshot.attendance.callOuts} call-out{report.snapshot.attendance.callOuts === 1 ? '' : 's'} ·{' '}
                  {report.snapshot.attendance.absences} absence{report.snapshot.attendance.absences === 1 ? '' : 's'}
                </div>
                <div className="caption muted">{(report.snapshot.attendance.minutesLost / 60).toFixed(1)} chair-hours lost</div>
              </div>
            </div>
          </Card>

          {report.notes ? (
            <div className="hero" style={{ marginBottom: 16 }}>
              <div className="body-strong">Spark&apos;s read</div>
              <p className="body hero-ink-muted" style={{ marginTop: 8 }}>
                {report.notes}
              </p>
            </div>
          ) : null}

          {report.nextStep ? (
            <div
              style={{
                borderRadius: 24,
                padding: 16,
                marginBottom: 16,
                background: 'linear-gradient(135deg, var(--next-from), var(--next-to))',
                color: 'var(--navy)',
              }}
            >
              <div className="overline">ONE NEXT STEP</div>
              <div className="body-strong" style={{ marginTop: 8 }}>
                {report.nextStep}
              </div>
            </div>
          ) : null}

        </div>
      </div>
      <p className="caption faint" style={{ textAlign: 'center' }}>
        Spark Pulse · made from Phorest data
        {report.publishedAt ? `, approved by Spark Pro Global on ${formatDate(report.publishedAt)}` : ''}
      </p>
    </div>
  );
}

const RANGES: Array<{ value: AbsenceRange; label: string }> = [
  { value: 'THIS_WEEK', label: 'This week' },
  { value: 'LAST_WEEK', label: 'Last week' },
  { value: 'THIS_MONTH', label: 'This month' },
  { value: 'LAST_MONTH', label: 'Last month' },
  { value: 'THIS_YEAR', label: 'This year' },
];

export function AbsencesScreen() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { session, activeSalon, absencesForSalon, deleteAbsence, stylists } = useStore();
  const asked = params.get('range');
  const from = params.get('from');
  const to = params.get('to');
  // A stylist report passes its own dates, which may match none of the buttons.
  const exact = !asked && from && to ? { start: from, end: to } : null;
  const range = exact ? null : (RANGES.find((item) => item.value === asked)?.value ?? 'THIS_MONTH');
  const dates = exact ?? absenceWindow(range ?? 'THIS_MONTH');
  const stylistId = params.get('stylistId');
  const items = absencesForSalon(activeSalon?.id ?? null)
    .filter((a) => (!stylistId || a.stylistId === stylistId) && a.date >= dates.start && a.date <= dates.end)
    .sort((a, b) => b.date.localeCompare(a.date));
  const stylist = stylists().find((item) => item.id === stylistId);
  const absences = items.filter((a) => a.type === 'ABSENCE');
  const callOuts = items.filter((a) => a.type === 'CALL_OUT');
  const minutes = items.reduce((sum, a) => sum + a.minutes, 0);
  const canLog = canLogAbsences(session?.user.role ?? null, activeSalon?.memberRole);

  const byStylist = useMemo(() => {
    const map = new Map<string, { name: string; minutes: number; count: number }>();
    for (const item of items) {
      const row = map.get(item.stylistId) ?? { name: item.stylistName, minutes: 0, count: 0 };
      row.minutes += item.minutes;
      row.count += 1;
      map.set(item.stylistId, row);
    }
    return [...map.entries()];
  }, [items]);

  return (
    <div data-dev="team.absences">
      <ScreenHeader
        title="Absences & call-outs"
        subtitle={`${stylist ? `${shortName(stylist.displayName)} · ` : ''}${range === 'THIS_YEAR' ? dates.start.slice(0, 4) : formatSpan(dates.start, dates.end)}`}
        action={canLog ? { label: '+', onClick: () => navigate('/reports/log-absence') } : undefined}
      />
      <div className="salon-pills">
        {RANGES.map((item) => (
          <button key={item.value} type="button" className={range === item.value ? 'selected' : ''} aria-pressed={range === item.value}
            onClick={() =>
              setParams(
                (prev) => {
                  prev.set('range', item.value);
                  return prev;
                },
                { replace: true },
              )
            }>
            {item.label}
          </button>
        ))}
      </div>
      <div className="row">
        <div className="hero panel-pink" style={{ flex: 1 }}>
          <div className="numeral">{absences.length}</div>
          <div className="caption">{absences.length === 1 ? 'absence' : 'absences'}</div>
        </div>
        <div className="hero" style={{ flex: 1, background: 'linear-gradient(135deg,#FFC86B,#FFA41B)', color: '#121672' }}>
          <div className="numeral">{callOuts.length}</div>
          <div className="caption">{callOuts.length === 1 ? 'call-out' : 'call-outs'}</div>
        </div>
      </div>
      <div className="hero panel-lilac" style={{ marginTop: 12 }}>
        <div className="heading">{formatChairHours(minutes)} lost</div>
        <div className="caption hero-ink-muted">Estimated from rostered chair time</div>
      </div>
      {items.length === 0 ? (
        <p className="caption muted" style={{ margin: '24px 0', textAlign: 'center' }}>
          Nothing logged for these dates.
        </p>
      ) : null}
      {!stylistId && items.length ? (
        <>
          <div className="heading" style={{ margin: '24px 0 12px' }}>
            By stylist
          </div>
          {byStylist.map(([id, row]) => (
            <Card key={id} onClick={() => navigate(`/reports/absences?stylistId=${id}&${range ? `range=${range}` : `from=${dates.start}&to=${dates.end}`}`)}>
              <div className="row">
                <StylistAvatar id={id} name={row.name} />
                <div className="grow">
                  <div className="body-strong">{shortName(row.name)}</div>
                  <div className="caption muted">
                    {row.count} {row.count === 1 ? 'entry' : 'entries'} · {formatChairHours(row.minutes)}
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </>
      ) : null}
      {stylistId
        ? items.map((item) => (
            <div key={item.id} style={{ marginTop: 12 }}>
            <Card>
              <div className="body-strong">
                {item.type === 'CALL_OUT' ? 'Call-out' : 'Absence'} · {formatShortDay(item.date)}
              </div>
              <div className="caption muted">
                {formatChairHours(item.minutes)} · {item.reason}
                {item.source === 'STELLA' ? ' · Told to Stella' : ''}
              </div>
              {item.manual ? (
                <button type="button" className="caption" style={{ marginTop: 8, border: 0, background: 'transparent', color: 'var(--negative)' }} onClick={() => deleteAbsence(item.id)}>
                  Delete
                </button>
              ) : null}
            </Card>
            </div>
          ))
        : null}
    </div>
  );
}

export function LogAbsenceScreen() {
  const navigate = useNavigate();
  const { addAbsence, stylists: team } = useStore();
  const stylists = team();
  const [type, setType] = useState<AbsenceType>('ABSENCE');
  const [picked, setStylistId] = useState(stylists[0]?.id ?? '');
  // The live team can arrive after the form opens.
  const stylistId = picked || (stylists[0]?.id ?? '');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [hours, setHours] = useState('3');
  const [reason, setReason] = useState('');

  return (
    <div data-dev="team.log-absence">
      <ScreenHeader title="Log an absence" subtitle="Chair time lost" />
      {stylists.length === 0 ? (
        <Card muted>
          <p className="caption muted">Your stylists appear here once your numbers are in. Then you can log their time off.</p>
        </Card>
      ) : (
        <div className="stack">
          <SegmentedControl
            options={[
              { value: 'ABSENCE', label: 'Absence' },
              { value: 'CALL_OUT', label: 'Call-out (sick)' },
            ]}
            value={type}
            onChange={setType}
          />
          <label className="field">
            <span>Stylist</span>
            <select value={stylistId} onChange={(e) => setStylistId(e.target.value)}>
              {stylists.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.displayName}
                </option>
              ))}
            </select>
          </label>
          <Field label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <Field label="Hours lost" value={hours} onChange={(e) => setHours(e.target.value)} />
          <Field label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button
            label="Save"
            onClick={() => {
              const stylist = stylists.find((s) => s.id === stylistId);
              if (!stylist) return;
              addAbsence({
                stylistId: stylist.id,
                stylistName: stylist.displayName,
                type,
                date,
                minutes: Math.round(Number(hours) * 60) || 0,
                reason: reason || 'Logged in the app',
              });
              navigate('/reports/absences');
            }}
          />
        </div>
      )}
    </div>
  );
}
