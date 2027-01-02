import { useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

import { labelStep } from '../lib/dates';
import { formatExpected, formatGapToGoal, formatGoal, formatKpiValue } from '../lib/format';
import { canAddQuests } from '../lib/roles';
import { questFrom, type AttentionBrief, type AttentionItem, type AttentionLine, type AttentionPoint } from '../mock/attention';
import { concernQuestion } from '../mock/stella';
import { useStore } from '../mock/store';
import { HairLoader } from './HairLoader';
import { Icons } from './Icons';
import { SparkStar } from './SparkMark';
import { StellaStar } from './StellaStar';

/** What needs the owner and what is working. Reads every record in both periods, so only when what it reads changes. */
export function useAttention(): AttentionBrief | null {
  const { activeSalon, pulseRange, compareTo, attention, live } = useStore();
  // Live numbers arrive after the first draw, so finishing a load counts as a change too.
  return useMemo(attention, [activeSalon, pulseRange, compareTo, live?.loading]);
}

/** "↓ 9.8 pts vs. last week". Screen readers also hear whether that is better or worse, which the colour shows. */
export function StateLine({ line }: { line: AttentionLine }) {
  return (
    <span className="attn-state">
      {line.better === null ? null : <span className="sr-only">{line.better ? 'Better, ' : 'Worse, '}</span>}
      <b>{line.change}</b>
      {line.against ? (
        <>
          {' '}
          <span>{line.against}</span>
        </>
      ) : null}
    </span>
  );
}

/** The bar that was tapped, or null for the whole of the chosen dates. */
export interface BarPick {
  picked: number | null;
  onPick: (index: number | null) => void;
}

/** What one bar stands for. A day still to come is only an estimate, so it is rounded. */
function readingOf({ value, expected }: AttentionPoint, { kpi }: AttentionItem, currency: string): string {
  return expected && value !== null ? formatExpected(value, kpi.unit, currency) : formatKpiValue(value, kpi.unit, currency);
}

/** The number and how it is going, or the value and dates of the bar that was tapped. */
export function Reading({ item, picked, currency }: { item: AttentionItem; picked: number | null; currency: string }) {
  const point = picked === null ? undefined : item.trend[picked];
  return (
    <>
      <span className="attn-value">{point ? readingOf(point, item, currency) : item.value}</span>
      {/* A bar without amounts keeps the line, so nothing below it moves. */}
      <span className="attn-amounts">{(point ? point.amounts : item.amounts) ?? '\u00a0'}</span>
      {/* Every line it can show shares one space, so tapping a bar never moves what is below. */}
      <span className="attn-swap">
        <span className={point ? 'off' : ''}>
          <StateLine line={item} />
        </span>
        {item.trend.map((row, i) => (
          <span key={row.start} className={`attn-state ${i === picked ? '' : 'off'}`}>
            {row.name}
            {row.expected ? ', expected' : ''}
          </span>
        ))}
      </span>
    </>
  );
}

const topOf = (values: (number | null)[]) => Math.max(...values.map((value) => value ?? 0), 1);

/** The best bar, for Spark's star. */
function bestOf({ kpi, trend }: AttentionItem): number {
  const values = trend.flatMap(({ value, expected }) => (value === null || expected ? [] : [value]));
  const best = kpi.higherIsBetter ? Math.max(...values) : Math.min(...values);
  return trend.findIndex(({ value, expected }) => value === best && !expected);
}

interface BarsProps {
  item: AttentionItem;
  currency: string;
  /** Left out where the bars sit inside another button. */
  pick?: BarPick;
  /** The value a full-height bar stands for, when it isn't the highest bar. */
  scale?: number;
}

/**
 * The same bars as the revenue chart. Good news puts Spark's star on the best one. One day stands out from the day it is
 * compared with. Tapping a bar picks it out, and so does sliding across, since a month's bars are too thin to tap exactly.
 */
export function MiniBars({ item, pick, currency, scale }: BarsProps) {
  const { kpi, trend, tone } = item;
  const max = scale ?? topOf(trend.map((point) => point.value));
  const picked = pick?.picked ?? null;
  const active = picked ?? (item.oneDay ? 1 : tone === 'good' ? bestOf(item) : null);
  const pressed = useRef<number | null>(null);
  const barAt = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(trend.length - 1, Math.floor(((event.clientX - box.left) / box.width) * trend.length)));
  };
  const slide = pick && {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      pressed.current = barAt(event);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const over = barAt(event);
      if (!event.buttons || over === pressed.current) return;
      pressed.current = null;
      if (over !== picked) pick.onPick(over);
    },
  };
  return (
    <span
      className={`attn-mini ${active === null ? '' : 'picked'} ${trend.length > 10 ? 'dense' : ''}`}
      {...(pick ? { role: 'group', 'aria-label': `${kpi.label} in these dates`, ...slide } : { 'aria-hidden': true })}
    >
      {trend.map((point, i) => {
        const { start, name, value, expected } = point;
        const bar = (
          <i className={`${i === active ? 'active' : ''} ${expected ? 'expected' : ''}`} style={{ height: `${((value ?? 0) / max) * 100}%` }}>
            {tone === 'good' && i === active && !expected ? <SparkStar /> : null}
          </i>
        );
        return pick ? (
          <button
            key={start}
            type="button"
            aria-label={`${name}, ${value === null ? 'no visits' : `${expected ? 'about ' : ''}${readingOf(point, item, currency)}${expected ? ' expected' : ''}`}`}
            aria-pressed={picked === i}
            onClick={() => pick.onPick(picked === i ? null : i)}
          >
            {bar}
          </button>
        ) : (
          <span key={start}>{bar}</span>
        );
      })}
    </span>
  );
}

/** The same bars, larger, with their dates and the goal. Tapping one says how far it was from the goal. */
export function TrendBarsWithGoal({ item, each, currency, pick }: { item: AttentionItem; each: AttentionBrief['each']; currency: string; pick: BarPick }) {
  const { kpi, trend } = item;
  // A goal for a count is for all the dates together, so it can't be drawn across single bars.
  const line = kpi.unit === 'count' ? null : kpi.target;
  const max = topOf([...trend.map((point) => point.value), line]);
  const point = pick.picked === null ? undefined : trend[pick.picked];
  const step = labelStep(trend.length, each);
  const gap = point && formatGapToGoal({ ...kpi, value: point.value }, currency);
  const note = !point || point.expected || point.value === null || line === null ? null : gap ? `${gap} ${kpi.higherIsBetter ? 'below' : 'over'} goal` : 'Goal met';
  return (
    <figure className="attn-trend">
      <figcaption>
        <span aria-live="polite">{note}</span>
        {!note && trend.some((row) => row.expected) ? <span className="expected-key">Expected</span> : null}
        {kpi.target === null ? null : (
          <span className={line === null ? '' : 'attn-goal-key'}>
            Goal {kpi.higherIsBetter ? '' : 'under '}
            {formatGoal(kpi.target, kpi.unit, currency)}
          </span>
        )}
      </figcaption>
      <div className="attn-bars" style={{ '--goal': line === null ? undefined : `${(line / max) * 100}%` } as CSSProperties}>
        <MiniBars item={item} pick={pick} currency={currency} scale={max} />
        {line === null ? null : <i className="attn-goal" />}
      </div>
      <div className="attn-dates" aria-hidden="true">
        {trend.map(({ start, label }, i) => (
          <span key={start}>{i % step ? null : label}</span>
        ))}
      </div>
    </figure>
  );
}

function Tile({ item, currency }: { item: AttentionItem; currency: string }) {
  const [picked, onPick] = useState<number | null>(null);
  return (
    <li className={`attn-tile ${item.tone}`}>
      <strong>{item.kpi.label}</strong>
      <Reading item={item} picked={picked} currency={currency} />
      <MiniBars item={item} pick={{ picked, onPick }} currency={currency} />
      <span className="attn-cause">
        {item.cause.replace(/ (?=pts|each)/g, '\u00a0')}
        {item.causeAmounts ? <span>{item.causeAmounts}</span> : null}
        {item.short ? <span>Still short of goal</span> : null}
      </span>
    </li>
  );
}

/** Just the step itself. The reasoning is on the number's own page. */
export const firstSentence = (text: string) => text.match(/^.*?\.(?= |$)/)?.[0] ?? text;

/** Adds an item's next step to Quests, or shows it is already there. `otherwise` is for people who can't add quests. */
export function QuestButton({ item, urgent, otherwise = null }: { item: AttentionItem; urgent: boolean; otherwise?: ReactNode }) {
  const navigate = useNavigate();
  const { session, activeSalon, questWeek, addQuest } = useStore();
  if (!canAddQuests(session?.user.role ?? null, activeSalon?.memberRole)) return otherwise;
  const quest = questFrom(item);
  // The API suggests its own quests, with their own titles, for the same numbers.
  const added = questWeek?.items.some((row) => row.status !== 'DISMISSED' && (row.title === quest.title || (row.kpi === item.kpi.key && row.status === 'OPEN')));
  return added ? (
    <button type="button" className="btn btn-secondary" onClick={() => navigate('/quests')}>
      <Icons.check size={18} />
      Added. View quests
    </button>
  ) : (
    <button type="button" className="btn btn-primary" onClick={() => addQuest(quest.title, quest.detail, urgent ? 'NOW' : 'THIS_WEEK', item.kpi.key)}>
      Add to Quests
    </button>
  );
}

/** Stella speaks first: what to start with, and one thing to do about it. */
function StellaNudge({ item }: { item: AttentionItem }) {
  const navigate = useNavigate();
  const name = item.kpi.label.toLowerCase();
  return (
    <div className="stella-nudge" role="group" aria-label="Stella suggests" data-dev="pulse.stella">
      <StellaStar className="stella-nudge-star" />
      <h3>Start with {name}</h3>
      <p>{firstSentence(item.read.nextStep)}</p>
      <QuestButton
        item={item}
        urgent
        otherwise={
          <button type="button" className="btn btn-secondary" onClick={() => navigate(`/stella?kpi=${item.kpi.key}&q=${encodeURIComponent(concernQuestion(item.kpi.label))}`)}>
            Ask Stella
          </button>
        }
      />
    </div>
  );
}

/** On Pulse: the two numbers that need the owner most and the one going best. A bar shows its own period, and tapping anywhere else opens the details. */
export function AttentionCard() {
  const navigate = useNavigate();
  const { live } = useStore();
  const brief = useAttention();
  if (!brief)
    return live?.loading ? (
      <section className="attn-card" aria-labelledby="attn-title">
        <h2 id="attn-title">Needs attention</h2>
        <HairLoader label="Reading your numbers…" />
      </section>
    ) : null;
  const { needs, working, tooFew, currency } = brief;

  return (
    <section className="attn-card" data-dev="pulse.attention" aria-labelledby="attn-title">
      <h2 id="attn-title">
        {tooFew ? (
          'Needs attention'
        ) : (
          <button type="button" onClick={() => navigate('/dashboard/attention')}>
            Needs attention
            <span>
              Explore insights
              <Icons.chevron size={16} />
            </span>
          </button>
        )}
      </h2>
      {tooFew ? (
        <p>Too few visits to see a trend yet. Choose longer dates.</p>
      ) : (
        <>
          {needs.length ? (
            <ul className={needs.length === 1 ? 'single' : ''}>
              {needs.map((item) => (
                <Tile key={item.kpi.key} item={item} currency={currency} />
              ))}
            </ul>
          ) : (
            <p>Nothing needs you right now.</p>
          )}
          {needs[0] ? <StellaNudge item={needs[0]} /> : null}
          <h3>Performing well</h3>
          {working ? (
            <ul className="single">
              <Tile item={working} currency={currency} />
            </ul>
          ) : (
            <p>Nothing improved in these dates.</p>
          )}
        </>
      )}
    </section>
  );
}
