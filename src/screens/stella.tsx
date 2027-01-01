import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useSearchParams } from 'react-router-dom';

import { Icons } from '../components/Icons';
import { StellaCall } from '../components/StellaCall';
import { StellaStar } from '../components/StellaStar';
import type { VoiceCall, VoiceTurn } from '../lib/voiceCall';
import { createVoicePreview } from '../mock/voicePreview';
import { periodWords } from '../lib/dates';
import { KPI_KEYS } from '../lib/kpis';
import { prefersReducedMotion } from '../lib/motion';
import type { KpiKey } from '../lib/types';
import { useStore } from '../mock/store';
import { GOAL_QUESTION } from '../mock/businessContext';
import type { StellaHighlight } from '../mock/stella';
import type { EmptyDay } from '../mock/timeOff';
import { yesOrNo, type NewAbsence, type TimeOffDraft } from '../mock/timeOffChat';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  highlights?: StellaHighlight[];
  followUps?: string[];
  /** Time off to save or drop. */
  offer?: NewAbsence[];
  /** What she is still asking about. */
  draft?: TimeOffDraft;
  emptyDay?: EmptyDay;
}

interface HomeCard {
  question: string;
  title: string;
  body: string;
  icon: 'chart' | 'flag';
}

function isKpiKey(value: string | null): value is KpiKey {
  return Boolean(value && KPI_KEYS.includes(value as KpiKey));
}

function homeCards(suggestions: string[], periodLabel: string, kpiKey: KpiKey | null, hasGoal: boolean): HomeCard[] {
  const first = suggestions[0] ?? 'Why is revenue down?';
  const second = suggestions[1] ?? 'What needs me first?';
  if (kpiKey) {
    return [
      {
        question: first,
        title: first.replace(/\?$/, ''),
        body: `Read ${periodLabel.toLowerCase()} against goal and the driver behind it.`,
        icon: 'chart',
      },
      {
        question: second,
        title: second.replace(/\?$/, ''),
        body: 'See who is carrying this number, then pick the next move.',
        icon: 'flag',
      },
    ];
  }
  const sales = (question: string): HomeCard => ({
    question,
    title: question.replace(/\?$/, ''),
    body: `See what moved sales ${periodWords(periodLabel)} and what to protect.`,
    icon: 'chart',
  });
  // Something needs the owner, so Stella raises it before being asked.
  const raised = !/revenue/i.test(first);
  return [
    ...(raised
      ? [{ question: first, title: first.replace(/\?$/, ''), body: 'This needs you most. See what to do next.', icon: 'flag' as const }, sales(second)]
      : [
          sales(first),
          {
            question: second,
            title: 'What needs me first',
            body: 'See which number is furthest from goal, then who to talk to.',
            icon: 'flag' as const,
          },
        ]),
    ...(hasGoal ? [{ question: GOAL_QUESTION, title: 'My 90-day goal', body: 'See where you are now and what to do next.', icon: 'flag' as const }] : []),
  ];
}

/** Long enough to read as a thought, short enough not to hold anyone up. */
const THINKING_MS = 1600;
/** The welcome page moves on after 3.5 seconds, so its question is asked and answered well within that. */
const DEMO_THINKING_MS = 900;

/** With `demo`, types and asks the first suggestion by itself, for the preview on the welcome page. */
export function StellaScreen({ demo = false }: { demo?: boolean }) {
  const [params] = useSearchParams();
  const { live, session, activeSalon, contextForSalon, pulseDashboard, pulseRange, compareTo, teamRange, teamCompareTo, analytics, stellaAsk, stellaAnswer, stellaSuggestions, noteTimeOff, answerEmptyDay } = useStore();
  const data = pulseDashboard();
  const kpiParam = params.get('kpi');
  const dayParam = params.get('day');
  const stylistParam = params.get('stylist');
  const seed = params.get('q');
  const context = useMemo(
    () => ({
      kpiKey: isKpiKey(kpiParam) ? kpiParam : null,
      focusDay: dayParam,
      stylistId: stylistParam,
      bpm: params.get('from') === 'bpm',
      analytics: params.get('from') === 'analytics' ? { start: params.get('start'), end: params.get('end'), stylistId: params.get('who') } : null,
    }),
    [kpiParam, dayParam, stylistParam, params],
  );
  // Finding what needs the owner reads every record, so not on every letter typed.
  // Live suggestions arrive after the first draw, so finishing a load counts as a change too.
  const suggestions = useMemo(() => stellaSuggestions(context), [context, activeSalon, pulseRange, compareTo, teamRange, teamCompareTo, analytics, live?.loading]);
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const thinking = pending !== null;
  const voiceBtn = useRef<HTMLButtonElement | null>(null);
  const calledFrom = useRef<HTMLButtonElement | null>(null);
  const callRef = useRef<VoiceCall | null>(null);
  const seeded = useRef(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const [inCall, setInCall] = useState(false);
  const firstName = session?.user.name.split(' ')[0] ?? 'there';
  const inThread = messages.length > 0;
  const cards = data ? homeCards(suggestions, data.period.label, context.kpiKey, !demo && Boolean(contextForSalon(activeSalon?.id ?? null).finishedOn)) : [];

  const last = messages.at(-1);

  /** Answers what she just asked. Only Save, or a typed yes, keeps anything. */
  function settle(yes: boolean, words: string) {
    if (thinking || !last) return;
    const said = last.offer
      ? yes
        ? noteTimeOff(last.offer)
        : 'OK. I haven’t saved that.'
      : last.emptyDay
        ? answerEmptyDay(last.emptyDay, yes)
        : last.draft
          ? 'OK. Nothing noted.'
          : 'OK. Ask me anything else about the salon.';
    const at = Date.now();
    setMessages((prev) => [...prev, { id: `u_${at}`, role: 'user', text: words }, { id: `a_${at}`, role: 'assistant', text: said }]);
  }

  function ask(question: string) {
    const trimmed = question.trim();
    if (!trimmed || thinking) return;
    const typed = last ? yesOrNo(trimmed) : null;
    // A yes only means something when there is something to save. A no always ends it.
    if (typed === 'no' || (typed && (last?.offer || last?.emptyDay))) {
      settle(typed === 'yes', trimmed);
      setDraft('');
      return;
    }
    setMessages((prev) => [...prev, { id: `u_${Date.now()}`, role: 'user', text: trimmed }]);
    setPending(trimmed);
    setDraft('');
  }

  useEffect(() => {
    if (pending === null) return;
    let current = true;
    const thinkFor = Date.now() + (demo ? DEMO_THINKING_MS : THINKING_MS);
    void stellaAnswer(pending, { ...context, waiting: messages.at(-2)?.draft }).then(async (reply) => {
      const wait = thinkFor - Date.now();
      if (wait > 0) await new Promise((resolve) => window.setTimeout(resolve, wait));
      if (!current) return;
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: reply?.answer ?? 'I need a salon selected before I can read the numbers.',
          highlights: reply?.highlights,
          followUps: reply?.followUps,
          offer: reply?.offer,
          draft: reply?.draft,
          emptyDay: demo ? undefined : reply?.emptyDay,
        },
      ]);
      setPending(null);
    });
    return () => {
      current = false;
    };
    // One answer per question, whatever else re-renders while she thinks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  useEffect(() => {
    if (seeded.current || demo) return;
    seeded.current = true;
    if (seed) {
      ask(seed);
      return;
    }
    if ((context.kpiKey || context.stylistId) && suggestions[0]) {
      ask(suggestions[0]);
    }
    // Seed once from the opening context.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // The shorter question, so the answer has time to be read.
    const question = suggestions.find((item) => /revenue/i.test(item)) ?? suggestions[0];
    if (!demo || !question) return;
    const quick = prefersReducedMotion();
    let typed = quick ? question.length : -6;
    const timer = window.setInterval(() => {
      typed += 1;
      setDraft(question.slice(0, Math.max(0, typed)));
      if (typed < question.length + (quick ? 0 : 4)) return;
      window.clearInterval(timer);
      ask(question);
    }, 34);
    return () => window.clearInterval(timer);
    // Plays once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // Would scroll the page around the preview too.
    if (!inThread || demo) return;
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [inThread, demo, messages.length, thinking]);

  useEffect(() => {
    return () => {
      callRef.current?.end();
      callRef.current = null;
      setInCall(false);
    };
  }, [activeSalon?.id]);

  // The large button goes once a call leaves a chat behind, so focus moves to the one in the message box.
  useEffect(() => {
    if (!inCall && inThread && calledFrom.current && !calledFrom.current.isConnected) voiceBtn.current?.focus({ preventScroll: true });
  }, [inCall, inThread]);

  function startCall(event: MouseEvent<HTMLButtonElement>) {
    if (demo || thinking || inCall) return;
    // Safari doesn't focus a tapped button, and the call returns focus to whatever had it.
    calledFrom.current = event.currentTarget;
    event.currentTarget.focus({ preventScroll: true });
    const preview = createVoicePreview({
      firstName,
      questions: suggestions,
      ask: (question) => stellaAsk(question, context),
    });
    callRef.current = preview;
    setInCall(true);
    preview.start();
  }

  function finishCall(turns: VoiceTurn[]) {
    const next = turns.flatMap((turn, index) => [
      { id: `vu_${Date.now()}_${index}`, role: 'user' as const, text: turn.question },
      { id: `va_${Date.now()}_${index}`, role: 'assistant' as const, text: turn.answer, highlights: turn.highlights, followUps: turn.followUps },
    ]);
    if (next.length) setMessages((prev) => [...prev, ...next]);
  }

  function closeCall() {
    callRef.current = null;
    setInCall(false);
  }

  if (!data) return <div className="empty">No salon selected.</div>;

  const star = (
    <>
      <span className="stella-star-glow" />
      <StellaStar thinking={thinking} className="stella-star-mark" />
    </>
  );

  return (
    <div className={`stella-home ${inThread ? 'is-thread' : ''}`}>
      <div className="stella-hero">
        {demo ? (
          <div className="stella-star">{star}</div>
        ) : (
          <button type="button" className="stella-star" aria-label="Talk to Stella" disabled={thinking} onClick={startCall}>
            {star}
          </button>
        )}
        <p className="stella-hello">Hello, {firstName}</p>
        <h2 className="stella-prompt">How can I help you?</h2>
        {demo || inThread ? null : (
          <button type="button" className="stella-talk" disabled={thinking} onClick={startCall}>
            <Icons.voice size={24} className="stella-talk-bars" />
            Talk to Stella
          </button>
        )}
      </div>

      <span role="status" className="sr-only">
        {thinking ? 'Stella is thinking' : messages.length ? messages[messages.length - 1]?.text : ''}
      </span>

      {inThread ? (
        <div className="stella-thread" data-dev="stella.chat">
          {messages.map((message) => (
            <div key={message.id} className={`stella-bubble ${message.role}`}>
              <div className="body">{message.text}</div>
              {message.highlights?.length ? (
                <div className="stella-highlights">
                  {message.highlights.map((item) => (
                    <span key={`${item.label}-${item.value}`} className="chip" style={{ background: 'var(--accent-soft)' }}>
                      {item.label} · {item.value}
                    </span>
                  ))}
                </div>
              ) : null}
              {message.emptyDay ? <p className="body stella-asks">{message.emptyDay.question}</p> : null}
              {message === last && (message.offer || message.emptyDay) ? (
                <div className="stella-choices">
                  <button type="button" className="btn btn-primary" onClick={() => settle(true, message.offer ? 'Save' : 'Yes, note it')}>
                    {message.offer ? 'Save' : 'Yes, note it'}
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => settle(false, message.offer ? 'Not now' : 'No')}>
                    {message.offer ? 'Not now' : 'No'}
                  </button>
                </div>
              ) : null}
              {message.role === 'assistant' && message.followUps?.length ? (
                <div className="stella-followups">
                  {message.followUps.map((item) => (
                    <button key={item} type="button" disabled={thinking} onClick={() => ask(item)}>
                      {item}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
          {thinking ? (
            <div className="stella-thinking">
              <span className="insight-beat">
                <StellaStar thinking className="insight-star" />
              </span>
              <span className="body">Thinking…</span>
            </div>
          ) : null}
          <div ref={endRef} className="stella-thread-end" />
        </div>
      ) : (
        <div className="stella-actions-grid" data-dev="stella.home">
          {cards.map((card) => {
            const Icon = card.icon === 'chart' ? Icons.chart : Icons.flag;
            return (
              <button key={card.question} type="button" className="stella-action-card" data-dev={card.question === GOAL_QUESTION ? 'stella.goal' : undefined} onClick={() => ask(card.question)}>
                <span className="stella-action-top">
                  <span className="stella-action-icon">
                    <Icon size={16} />
                  </span>
                  <Icons.chevron size={14} />
                </span>
                <span className="stella-action-title">{card.title}</span>
                <span className="stella-action-body">{card.body}</span>
              </button>
            );
          })}
        </div>
      )}

      <form
        className="stella-composer"
        data-dev="stella.knowledge"
        onSubmit={(event) => {
          event.preventDefault();
          ask(draft);
        }}
      >
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Ask anything about the salon…"
          aria-label="Ask Stella"
        />
        {demo || draft.trim() ? (
          <button type="submit" className="stella-send" aria-label="Send to Stella" disabled={thinking || !draft.trim()}>
            <Icons.send size={18} />
          </button>
        ) : (
          <button type="button" className={`stella-send ${inThread ? 'is-talk' : ''}`} aria-label="Talk to Stella" disabled={thinking} ref={voiceBtn} onClick={startCall}>
            <Icons.voice size={18} />
            {inThread ? 'Talk' : null}
          </button>
        )}
      </form>
      {inCall && callRef.current ? <StellaCall call={callRef.current} onEnd={finishCall} onClosed={closeCall} /> : null}
    </div>
  );
}
