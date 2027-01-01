import type { CSSProperties } from 'react';

import { dayCount, formatDayLabel, formatSpan, formatWeekLabel } from '../lib/dates';
import { computeDelta, formatChairHours, formatGoal, formatKpiValue, formatOfGoal, formatPeriod, formatShortCurrency, formatWholePercent, goalProgress } from '../lib/format';
import { goalColor } from '../lib/kpis';
import type { OwnerNote, StylistReport } from '../lib/types';
import { firstNameOf } from '../mock/stylists';
import { ownerNoteTitle } from './OwnerNoteCard';
import { StellaStar } from './StellaStar';
import { shortName } from './ui';

const MIX_COLORS = ['var(--periwinkle)', 'var(--fuchsia)', 'var(--gold)', 'var(--lilac)', 'var(--navy)'];

function plural(n: number, one: string) {
  return `${n} ${one}${n === 1 ? '' : 's'}`;
}

/** One A4 sheet, used for printing and for the short link. It never shows client names. */
export function StylistReportPage({ report, includeNote, ownerNote }: { report: StylistReport; includeNote: boolean; ownerNote: OwnerNote | null }) {
  const { currency, kpis, clients, attendance, read } = report;
  const name = firstNameOf(report.stylist.displayName);
  const goal = kpis.find((kpi) => kpi.key === 'REVENUE')?.target ?? null;
  const revenue = kpis.find((kpi) => kpi.key === 'REVENUE');
  // One week sits beside the weeks before it. Any other dates sit beside what they are compared with.
  const bars = report.weeks.length
    ? report.weeks.map((week) => ({ key: week.start, value: week.revenue, label: `${formatWeekLabel(week.start)}${week.start === report.start && dayCount(report.start, report.end) < 7 ? ' so far' : ''}` }))
    : [
        { key: 'before', value: revenue?.previousValue ?? 0, label: formatSpan(report.comparison.start, report.comparison.end) },
        { key: 'now', value: revenue?.value ?? 0, label: formatSpan(report.start, report.end) },
      ];
  const top = Math.max(goal ?? 0, ...bars.map((bar) => bar.value)) * 1.12 || 1;

  return (
    <article className={`a4 ${ownerNote ? 'has-owner-note' : ''}`}>
      <header className="a4-head">
        <img className="a4-art" src="/art/scissors.png" alt="" />
        <div className="a4-brand">
          <span className="a4-logo">
            <StellaStar still tone="white" />
          </span>
          <div>
            <strong>Spark Pulse</strong>
            <span>{report.weeks.length ? 'Weekly stylist report' : 'Stylist report'}</span>
          </div>
        </div>
        <h1>{shortName(report.stylist.displayName)}</h1>
        <p>
          {report.stylist.title} · {report.salonName} · {formatPeriod(report)}
        </p>
        <dl className="a4-stats">
          {kpis.slice(0, 4).map((kpi) => (
            <div key={kpi.key}>
              <dd>{formatKpiValue(kpi.value, kpi.unit, currency)}</dd>
              <dt>{kpi.label}</dt>
              <span>
                {kpi.value === null ? 'No visits' : [computeDelta(kpi)?.arrowLabel.replace('No change', 'Steady'), `${formatOfGoal(kpi.value, kpi.target)} of goal`].filter(Boolean).join(' · ')}
              </span>
            </div>
          ))}
        </dl>
        <p className="a4-compared">
          Changes are {report.comparison.text}, {formatPeriod({ ...report.comparison, label: '' })}
        </p>
      </header>

      <div className="a4-body">
        <section className="a4-box tint">
          <h2>Against {name}’s goals</h2>
          {kpis.map((kpi) => (
            <div key={kpi.key} className="a4-goal">
              <strong>{kpi.label}</strong>
              <span>
                {formatKpiValue(kpi.value, kpi.unit, currency)} / {formatGoal(kpi.target, kpi.unit, currency)}
              </span>
              <i className="a4-track">
                <i style={{ width: `${Math.round((goalProgress(kpi) ?? 0) * 100)}%`, background: goalColor(kpi.status) }} />
              </i>
            </div>
          ))}
        </section>

        <section className="a4-box">
          <h2>{report.weeks.length ? `Revenue over ${report.weeks.length} weeks` : 'Revenue compared'}</h2>
          <div className="a4-chart">
            {goal !== null ? (
              <div className="a4-goal-line" style={{ bottom: `${(goal / top) * 100}%` }}>
                <span>Goal {formatShortCurrency(goal, currency)}</span>
              </div>
            ) : null}
            {bars.map((bar, i) => (
              <div key={bar.key} className={i === bars.length - 1 ? 'current' : ''} style={{ height: `${(bar.value / top) * 100}%` }} />
            ))}
          </div>
          <div className="a4-chart-labels">
            {bars.map((bar) => (
              <div key={bar.key}>
                <strong>{formatShortCurrency(bar.value, currency)}</strong>
                <span>{bar.label}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="a4-box">
          <h2>{name}’s clients</h2>
          <dl className="a4-tiles">
            <div className="visits">
              <dd>{clients.visits}</dd>
              <dt>Visits</dt>
            </div>
            <div className="firsts">
              <dd>{clients.firstVisits}</dd>
              <dt>First-timers</dt>
            </div>
            <div className="missed">
              <dd>{clients.notRebooked}</dd>
              <dt>Didn’t rebook</dt>
            </div>
          </dl>
        </section>

        <section className="a4-box">
          <h2>Attendance</h2>
          <p className="a4-lead">
            {plural(attendance.callOuts, 'call-out')} · {plural(attendance.absences, 'absence')}
          </p>
          <p>{attendance.latest ? `${formatDayLabel(attendance.latest)} · ${formatChairHours(attendance.minutes)} lost` : 'No chair time lost.'}</p>
          {report.away ? <p>{report.away.effect}</p> : null}
        </section>

        <section className="a4-box wide-left">
          <h2>Service mix</h2>
          <div className="a4-mix">
            {report.mix.map((item, i) => (
              <i key={item.label} style={{ flexGrow: item.share, background: MIX_COLORS[i % MIX_COLORS.length] }} />
            ))}
          </div>
          <ul className="a4-legend">
            {report.mix.map((item, i) => (
              <li key={item.label} style={{ '--dot': MIX_COLORS[i % MIX_COLORS.length] } as CSSProperties}>
                <strong>{item.label}</strong>
                <span>
                  {formatWholePercent(item.share * 100)} · {formatGoal(Math.round(item.amount), 'currency', currency)}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="a4-box a4-stella">
          <h2>
            <StellaStar still onPanel className="a4-star" />
            Stella’s read
          </h2>
          <p>
            {[read.headline, read.moved, read.facts[0] ? `${read.facts[0].title} (${read.facts[0].detail}).` : null, read.aside].filter(Boolean).join(' ')}
          </p>
        </section>

        {includeNote ? (
          <section className="a4-next">
            <h2>One next step</h2>
            <p>{read.nextStep}</p>
          </section>
        ) : null}

        {ownerNote ? (
          <section className={`a4-owner ${includeNote ? '' : 'alone'}`}>
            <h2>{ownerNoteTitle(ownerNote, report.salonName)}</h2>
            <p>{ownerNote.text}</p>
          </section>
        ) : null}
      </div>

      <footer className="a4-foot">
        <span>Spark Pulse prototype · made from sample data</span>
        <span>Page 1 of 1</span>
      </footer>
    </article>
  );
}
