import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { AnalyticsChart } from '../components/AnalyticsChart';
import { SPARK_STAR } from '../components/BpmRing';
import { Collapse } from '../components/Collapse';
import { Icons } from '../components/Icons';
import { NoNumbersYet } from '../components/PulseNotices';
import { StellaStar } from '../components/StellaStar';
import { SampleBadge } from '../components/LiveStatus';
import { Button, Card, ScreenHeader } from '../components/ui';
import { formatSpan } from '../lib/dates';
import { formatDayMonth } from '../lib/format';
import { useTween } from '../lib/motion';
import { canAddQuests } from '../lib/roles';
import {
  BPM_DAYS,
  BPM_QUESTION,
  BPM_STATUS_LABELS,
  bpmQuest,
  bpmRead,
  byLost,
  changeText,
  isScored,
  lostBy,
  partGoal,
  partValue,
  pendingText,
  type Bpm,
  type BpmPart,
  type BpmPending,
  type BpmScore,
} from '../mock/bpm';
import { useStore } from '../mock/store';

/** Everything behind the score: the gauge, the points for each metric, Stella's reasons, and the last 12 weeks. */
export function BpmScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const { activeSalon, bpm } = useStore();
  const backTo = (location.state as { from?: string } | null)?.from ?? '/trends';
  const found = bpm();
  const back = () => navigate(backTo);

  if (!activeSalon) return <div className="empty">No salon selected.</div>;
  if (!found) {
    return (
      <div>
        <ScreenHeader title="Pulse breakdown" onBack={back} />
        <NoNumbersYet />
      </div>
    );
  }
  return (
    <div className="wide bpm-page">
      <ScreenHeader title="Pulse breakdown" subtitle={isScored(found) ? formatSpan(found.now.start, found.now.end) : undefined} onBack={back} />
      <SampleBadge />
      {isScored(found) ? <Breakdown key={activeSalon.id} bpm={found} /> : <NotYet pending={found} />}
    </div>
  );
}

function NotYet({ pending }: { pending: BpmPending }) {
  const navigate = useNavigate();
  const goals = pending.pending === 'GOALS';
  return (
    <Card data-dev="bpm.score">
      <div className="heading">{pendingText(pending)}</div>
      <p className="body muted bpm-gap">
        {goals
          ? `Your Pulse needs goals for at least ${pending.need} of its five numbers.`
          : pending.pending === 'DAYS'
            ? `Your Pulse appears after ${pending.need} days of records.`
            : 'Your Pulse appears once there is more to measure.'}
      </p>
      {goals ? <Button label="Set weekly goals" onClick={() => navigate('/customise/goals')} /> : null}
    </Card>
  );
}

function Breakdown({ bpm }: { bpm: Bpm }) {
  const navigate = useNavigate();
  const { now, change, currency } = bpm;
  const moved = changeText(change);
  return (
    <div className="cols">
      <div>
        <section className="hero bpm-panel" data-dev="bpm.score">
          <Gauge score={now.score} />
          <h2>{BPM_STATUS_LABELS[now.status]}</h2>
          <p className="hero-ink-muted">{moved ? `${moved} in ${BPM_DAYS} days` : `Last ${BPM_DAYS} days`}</p>
          <button type="button" className="btn a-ask" onClick={() => navigate(`/stella?from=bpm&q=${encodeURIComponent(BPM_QUESTION)}`)}>
            {BPM_QUESTION}
          </button>
        </section>

        <Card data-dev="bpm.points">
          <h2 className="body-strong">Points</h2>
          <ul className="bpm-parts">
            {byLost(now.parts).map((part) => (
              <Part key={part.key} part={part} currency={currency} />
            ))}
          </ul>
          {now.leftOut.length ? (
            <p className="caption muted bpm-left-out">
              Not counted: {now.leftOut.map((item) => `${item.label} (${item.why.toLowerCase()})`).join(', ')}. Its points are shared among the rest.
            </p>
          ) : null}
        </Card>
      </div>
      <div>
        <Insights bpm={bpm} />
        <History history={bpm.history} />
        <HowItWorks now={now} />
      </div>
    </div>
  );
}

/** Degrees from one end of the gauge to the other, opening at the bottom. */
const SWEEP = 240;

function Gauge({ score }: { score: number }) {
  const [shown = score] = useTween([score], { duration: 1200, fromZero: true });
  const turn = 270 - SWEEP / 2 + (shown / 100) * SWEEP;
  return (
    <div className="bpm-gauge" role="img" aria-label={`Your Pulse is ${score} of 100`}>
      <svg viewBox="0 0 200 156" aria-hidden="true">
        <g transform={`rotate(${270 - SWEEP / 2} 100 100)`}>
          <circle className="bpm-gauge-track" cx="100" cy="100" r="84" pathLength="360" strokeDasharray={`${SWEEP} 360`} />
          <circle className="bpm-gauge-wave" cx="100" cy="100" r="84" pathLength="360" strokeDasharray={`${SWEEP} 360`} />
          {shown > 0 ? <circle className="bpm-gauge-value" cx="100" cy="100" r="84" pathLength="360" strokeDasharray={`${(shown / 100) * SWEEP} 360`} /> : null}
        </g>
        {/* Spark's star marks the score, upright wherever it lands. */}
        <g transform={`rotate(${turn} 100 100) translate(184 100) rotate(${-turn}) translate(-16 -16)`}>
          <path className="bpm-gauge-star" d={SPARK_STAR} />
        </g>
      </svg>
      <div aria-hidden="true">
        <strong>{Math.round(shown)}</strong>
        <span>Your Pulse</span>
      </div>
    </div>
  );
}

function Part({ part, currency }: { part: BpmPart; currency: string }) {
  const lost = lostBy(part);
  const retention = part.key === 'NEW_CLIENT_RETENTION';
  return (
    <li>
      <span className="bpm-line">
        <strong>{part.label}</strong>
        <strong>
          {part.points}
          <span className="muted"> / {part.outOf}</span>
        </strong>
      </span>
      <span className="track">
        <span style={{ width: `${(part.exact / part.outOf) * 100}%` }} />
      </span>
      <span className="bpm-line caption muted">
        <span>
          {partValue(part, currency)} · Goal {partGoal(part, currency)}
        </span>
        <span>{lost ? `${lost} lost` : part.value >= part.goal ? 'Goal met' : 'Nearly there'}</span>
      </span>
      {retention ? <span className="caption muted">First visits {formatSpan(part.start, part.end)}</span> : null}
    </li>
  );
}

function Insights({ bpm }: { bpm: Bpm }) {
  const navigate = useNavigate();
  const { session, activeSalon, questWeek, addQuest } = useStore();
  const read = bpmRead(bpm);
  const quest = bpmQuest(bpm);
  const open = quest ? questWeek?.items.find((item) => item.status === 'OPEN' && item.kpi === quest.kpi) : undefined;
  const canAdd = canAddQuests(session?.user.role ?? null, activeSalon?.memberRole);
  return (
    <section className="bpm-insights" data-dev="bpm.insights" aria-labelledby="bpm-insights-title">
      <h2 id="bpm-insights-title" className="body-strong">
        <span className="insight-beat">
          <StellaStar className="insight-star" />
        </span>
        Stella’s Insights
      </h2>
      <p>{read.moved}</p>
      <p>{read.holding}</p>
      {quest ? (
        <div className="bpm-quest" aria-live="polite">
          <span>
            <small>{open ? 'On your quests' : 'Quest'}</small>
            <b>{open?.title ?? quest.title}</b>
          </span>
          {open ? (
            <button type="button" className="btn btn-secondary" onClick={() => navigate('/quests')}>
              See quests
            </button>
          ) : canAdd ? (
            <button type="button" className="btn btn-primary" onClick={() => addQuest(quest.title, quest.detail, 'THIS_WEEK', quest.kpi)}>
              Add quest
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function History({ history }: { history: BpmScore[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  if (history.length < 2) return null;
  const point = history.find((item) => item.day === picked) ?? history.at(-1)!;
  return (
    <Card className="bpm-history" data-dev="bpm.history">
      <h2 className="body-strong">Pulse history</h2>
      <p className="bpm-line" aria-live="polite">
        <strong>
          {point.score} · {BPM_STATUS_LABELS[point.status]}
        </strong>
        <span className="caption muted">{formatSpan(point.start, point.end)}</span>
      </p>
      <AnalyticsChart
        points={history.map((item, i) => ({
          key: item.day,
          label: (history.length - 1 - i) % 4 === 0 ? formatDayMonth(item.end) : '',
          name: `28 days to ${formatDayMonth(item.end)}, ${item.score}, ${BPM_STATUS_LABELS[item.status].toLowerCase()}`,
          value: item.score,
          mark: null,
        }))}
        goal={{ value: 90, label: 'On track 90' }}
        unit="count"
        currency=""
        line
        selected={point.day}
        onSelect={setPicked}
        label="Your Pulse each week for 12 weeks"
      />
    </Card>
  );
}

function HowItWorks({ now }: { now: BpmScore }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const kept = now.parts.find((part) => part.key === 'NEW_CLIENT_RETENTION');
  return (
    <Card className="bpm-how" data-dev="bpm.score">
      <button type="button" className={`bpm-how-head ${open ? 'open' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="body-strong">How it works</span>
        <Icons.chevron size={18} />
      </button>
      <Collapse open={open}>
        <ul className="caption">
          <li>Each number is measured against your goal. 100 means every goal was met.</li>
          <li>90 and up is on track. 70 to 89 needs focus. Under 70 is falling behind.</li>
          {kept ? <li>Retention looks at older first visits, so everyone has had 8 weeks to return. It can differ from the card on Pulse.</li> : null}
          <li>A new goal counts from the day you save it, so past scores stay as they were.</li>
        </ul>
        <button type="button" className="btn btn-secondary" onClick={() => navigate('/customise/goals')}>
          See weekly goals
        </button>
      </Collapse>
    </Card>
  );
}
