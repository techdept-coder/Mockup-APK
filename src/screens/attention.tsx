import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useNavigate } from 'react-router-dom';

import { MiniBars, QuestButton, Reading, StateLine, TrendBarsWithGoal, firstSentence, useAttention } from '../components/Attention';
import { Collapse } from '../components/Collapse';
import { Icons } from '../components/Icons';
import { StellaStar } from '../components/StellaStar';
import { ScreenHeader } from '../components/ui';
import { formatPeriod } from '../lib/format';
import { prefersReducedMotion } from '../lib/motion';
import type { KpiKey } from '../lib/types';
import type { AttentionBrief, AttentionItem } from '../mock/attention';
import { whyQuestion } from '../mock/stella';

const PAGE = '/dashboard/attention';
/** A little longer than Collapse takes, so the last frame is measured once everything has settled. */
const SETTLE_MS = 380;
const GAP = 12;
/** Room for the list and the chosen item side by side. The same number is in adaptive.css. */
const TWO_COLUMNS = 608;

/** Whether the page has room for two columns. Opening a Duo or turning an iPad changes it without leaving the page. */
function useTwoColumns(pageRef: RefObject<HTMLDivElement | null>): boolean {
  const [two, setTwo] = useState(false);
  useLayoutEffect(() => {
    const page = pageRef.current;
    if (!page) return;
    const read = () => setTwo(page.offsetWidth >= TWO_COLUMNS);
    read();
    const observer = new ResizeObserver(read);
    observer.observe(page);
    return () => observer.disconnect();
  }, [pageRef]);
  return two;
}

/**
 * Brings an item to the top of the screen while it opens and the one above it closes, in one movement. Without this,
 * the item just tapped would slide out of view. Returns a way to stop it.
 */
function bringToTop(item: HTMLElement): () => void {
  const screen = item.closest<HTMLElement>('.screen');
  if (!screen) return () => undefined;
  // The phone is scaled down on short windows, and positions are measured after that.
  const offset = () => (item.getBoundingClientRect().top - screen.getBoundingClientRect().top) / (screen.getBoundingClientRect().width / screen.offsetWidth || 1);
  const from = offset();
  const to = Math.min(from, GAP);
  const started = performance.now();
  const length = prefersReducedMotion() ? 0 : SETTLE_MS;
  let frame = requestAnimationFrame(function step(now) {
    const progress = length ? Math.min(1, Math.max(0, now - started) / length) : 1;
    screen.scrollTop += offset() - (to + (from - to) * (1 - progress) ** 3);
    if (progress < 1) frame = requestAnimationFrame(step);
  });
  const stop = () => cancelAnimationFrame(frame);
  // Scrolling by hand always wins.
  screen.addEventListener('wheel', stop, { once: true, passive: true });
  screen.addEventListener('touchmove', stop, { once: true, passive: true });
  return () => {
    stop();
    screen.removeEventListener('wheel', stop);
    screen.removeEventListener('touchmove', stop);
  };
}

interface ItemProps {
  item: AttentionItem;
  currency: string;
}

/** The trend, the reason and one next step. */
function ItemDetail({
  item,
  each,
  currency,
  urgent,
  pick,
}: ItemProps & { each: AttentionBrief['each']; urgent: boolean; pick: { picked: number | null; onPick: (index: number | null) => void } }) {
  const navigate = useNavigate();
  const { kpi, read } = item;
  return (
    <>
      <TrendBarsWithGoal item={item} each={each} currency={currency} pick={pick} />
      <div className="attn-body">
        {read.movers?.length ? (
          <ul>
            {read.movers.map(({ label, now, before, rank }) => (
              <li key={label}>
                <span className="grow">{label}</span>
                {before === null ? (
                  <span>{rank}</span>
                ) : (
                  <>
                    <span className="sr-only">from</span>
                    <span>{before}</span>
                    <Icons.chevron size={14} />
                    <span className="sr-only">to</span>
                  </>
                )}
                <strong>{now}</strong>
              </li>
            ))}
          </ul>
        ) : null}
        {/* The rest of Stella's reasoning is on the number's own page. */}
        <p>{firstSentence(read.nextStep)}</p>
        <QuestButton item={item} urgent={urgent} />
        <button type="button" className="attn-link" onClick={() => navigate(`/dashboard/${kpi.key}`, { state: { from: PAGE } })}>
          {`See ${kpi.label.toLowerCase()}`}
          <Icons.chevron size={16} />
        </button>
      </div>
    </>
  );
}

function ItemCard({
  item,
  each,
  currency,
  open,
  urgent,
  onToggle,
}: ItemProps & {
  each: AttentionBrief['each'];
  open: boolean;
  urgent: boolean;
  onToggle: (card: HTMLElement | null) => void;
}) {
  const cardRef = useRef<HTMLElement | null>(null);
  const [picked, onPick] = useState<number | null>(null);
  // Closing it goes back to all the chosen dates.
  if (!open && picked !== null) onPick(null);
  const { kpi } = item;
  const bodyId = `attn-${kpi.key}`;

  return (
    <article ref={cardRef} className={`attn-item ${item.tone}`}>
      <h3>
        <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={() => onToggle(cardRef.current)}>
          <span className="grow">
            <strong>{kpi.label}</strong>
            <Reading item={item} picked={picked} currency={currency} />
          </span>
          {open ? null : <MiniBars item={item} currency={currency} />}
          <Icons.chevron size={18} />
        </button>
      </h3>
      <Collapse open={open} id={bodyId}>
        <ItemDetail item={item} each={each} currency={currency} urgent={urgent} pick={{ picked, onPick }} />
      </Collapse>
    </article>
  );
}

const PANE_ID = 'attn-chosen';

/** In two columns, an item in the list. Choosing it shows it alongside. */
function ItemChoice({ item, currency, chosen, onChoose }: ItemProps & { chosen: boolean; onChoose: () => void }) {
  return (
    <article className={`attn-item ${item.tone}`}>
      <h3>
        <button type="button" aria-current={chosen ? 'true' : undefined} aria-controls={PANE_ID} onClick={onChoose}>
          <span className="grow">
            <strong>{item.kpi.label}</strong>
            <Reading item={item} picked={null} currency={currency} />
          </span>
          <MiniBars item={item} currency={currency} />
          <Icons.chevron size={18} />
        </button>
      </h3>
    </article>
  );
}

function ItemPane({ item, each, currency, urgent }: ItemProps & { each: AttentionBrief['each']; urgent: boolean }) {
  const [picked, onPick] = useState<number | null>(null);
  return (
    <article className={`attn-item ${item.tone}`}>
      <h3>
        <span className="grow">
          <strong>{item.kpi.label}</strong>
          <Reading item={item} picked={picked} currency={currency} />
        </span>
      </h3>
      <ItemDetail item={item} each={each} currency={currency} urgent={urgent} pick={{ picked, onPick }} />
    </article>
  );
}

/** Behind the card on Pulse: each item with its trend, the reason and one next step. Only one shows at a time. */
export function AttentionScreen() {
  const navigate = useNavigate();
  const brief = useAttention();
  const first = brief?.needs[0] ?? brief?.working;
  const [openKey, setOpenKey] = useState<KpiKey | null>(first?.kpi.key ?? null);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const two = useTwoColumns(pageRef);
  const stopMoving = useRef<() => void>(() => undefined);
  useEffect(() => () => stopMoving.current(), []);

  const header = (subtitle?: string) => <ScreenHeader title="Needs attention" subtitle={subtitle} onBack={() => navigate('/dashboard')} />;
  if (!brief) {
    return (
      <div data-dev="attention.page">
        {header()}
        <div className="empty">
          <h2 className="heading">Nothing to show yet</h2>
          <p className="body muted">This starts once your numbers are in.</p>
        </div>
      </div>
    );
  }

  const { needs, working, rest, each, currency } = brief;
  const subtitle = formatPeriod(brief.period);
  if (brief.tooFew) {
    return (
      <div data-dev="attention.page">
        {header(subtitle)}
        <div className="empty">
          <h2 className="heading">Too few visits to see a trend yet</h2>
          <p className="body muted">Choose longer dates on Pulse.</p>
        </div>
      </div>
    );
  }

  // Side by side there is always one to show, even after closing them all on a narrower screen.
  const chosen = two ? ([...needs, working].find((item) => item?.kpi.key === openKey) ?? first) : undefined;
  const card = (item: AttentionItem) =>
    two ? (
      <ItemChoice key={item.kpi.key} item={item} currency={currency} chosen={item === chosen} onChoose={() => setOpenKey(item.kpi.key)} />
    ) : (
      <ItemCard
        key={item.kpi.key}
        item={item}
        each={each}
        currency={currency}
        open={openKey === item.kpi.key}
        urgent={item === needs[0]}
        onToggle={(element) => {
          stopMoving.current();
          const opening = openKey !== item.kpi.key;
          setOpenKey(opening ? item.kpi.key : null);
          if (opening && element) stopMoving.current = bringToTop(element);
        }}
      />
    );
  const [start, ...next] = needs;

  return (
    <div className="wide attn-page" data-dev="attention.page" ref={pageRef}>
      {header(subtitle)}
      <div className="cols">
        <div>
          {start ? (
            <section>
              <h2>Start here</h2>
              {card(start)}
            </section>
          ) : (
            <p className="attn-clear">Nothing needs you right now.</p>
          )}
          {next.length ? (
            <section>
              <h2>Next</h2>
              {next.map(card)}
            </section>
          ) : null}
          <section>
            <h2>Performing well</h2>
            {working ? card(working) : <p className="attn-clear">Nothing improved in these dates.</p>}
          </section>
          {rest.length ? (
            <section>
              <h2>Everything else</h2>
              <ul className="attn-rest">
                {rest.map((line) => (
                  <li key={line.kpi.key}>
                    <button type="button" className={line.tone} onClick={() => navigate(`/dashboard/${line.kpi.key}`, { state: { from: PAGE } })}>
                      <span className="grow">
                        <strong>{line.kpi.label}</strong>
                        {line.amounts ? <span className="attn-amounts">{line.amounts}</span> : null}
                        <StateLine line={line} />
                      </span>
                      <strong>{line.value}</strong>
                      <Icons.chevron size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
        <div>
          {chosen ? (
            <section id={PANE_ID} aria-label={chosen.kpi.label}>
              <ItemPane key={chosen.kpi.key} item={chosen} each={each} currency={currency} urgent={chosen === needs[0]} />
            </section>
          ) : null}
          {first ? (
            <button
              type="button"
              className="btn btn-secondary attn-ask"
              onClick={() => navigate(`/stella?kpi=${first.kpi.key}&q=${encodeURIComponent(whyQuestion(first.kpi.label))}`)}
            >
              <StellaStar className="attn-ask-star" />
              Ask Stella
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
