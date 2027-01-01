import type { StellaReply } from './stella';
import type { VoiceCall, VoicePhase, VoiceTurn } from '../lib/voiceCall';

const CONNECT_MS = 1200;
const LISTEN_MS = 1100;
const THINK_MS = 1400;
const AUTO_QUESTIONS = 2;

/** Splits an answer into spoken sentences, keeping amounts and initials intact. */
export function splitSentences(text: string): string[] {
  const parts: string[] = [];
  let buf = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    buf += ch;
    if (ch !== '.' && ch !== '?' && ch !== '!') continue;
    const prev = text[i - 1] ?? '';
    const next = text[i + 1] ?? '';
    const decimal = ch === '.' && /\d/.test(prev) && /\d/.test(next);
    const initial = ch === '.' && /(?:^|\s)[A-Z]$/.test(text.slice(0, i));
    if (decimal || initial) continue;
    const sentence = buf.trim();
    if (sentence) parts.push(sentence);
    buf = '';
  }
  if (buf.trim()) parts.push(buf.trim());
  return parts.length ? parts : [text];
}

function speakMs(sentence: string): number {
  const words = sentence.trim().split(/\s+/).filter(Boolean).length;
  return Math.min(4200, Math.max(900, words * 280));
}

/** A short question still needs time to be read. */
const questionMs = (question: string) => Math.max(2000, speakMs(question));

export function createVoicePreview({ firstName, questions, ask }: { firstName: string; questions: string[]; ask: (question: string) => StellaReply | null }): VoiceCall {
  let phase: VoicePhase = 'connecting';
  let muted = false;
  let caption = '';
  let started = false;
  let ended = false;
  let paused = false;
  let asked = 0;
  let waitingForTap = false;
  let currentQuestion = '';
  let currentReply: StellaReply | null = null;
  let sentences: string[] = [];
  let sentenceAt = 0;
  let timer = 0;
  let frame = 0;
  let levelNow = 0.12;
  const turns: VoiceTurn[] = [];
  const listeners = new Set<() => void>();

  const notify = () => listeners.forEach((listener) => listener());

  const set = (next: Partial<{ phase: VoicePhase; muted: boolean; caption: string }>) => {
    if (next.phase) phase = next.phase;
    if (next.muted !== undefined) muted = next.muted;
    if (next.caption !== undefined) caption = next.caption;
    notify();
  };

  const clearTimer = () => {
    if (timer) window.clearTimeout(timer);
    timer = 0;
  };

  const later = (ms: number, fn: () => void) => {
    clearTimer();
    if (ended || paused || muted) return;
    timer = window.setTimeout(() => {
      timer = 0;
      if (!ended && !paused && !muted) fn();
    }, ms);
  };

  const continueFromHere = () => {
    if (ended || paused || muted) return;
    if (phase === 'connecting') later(CONNECT_MS, greet);
    else if (phase === 'listening' && waitingForTap) return;
    else if (phase === 'listening' && caption === 'Listening') later(LISTEN_MS, hearQuestion);
    else if (phase === 'listening') later(questionMs(caption), think);
    else if (phase === 'thinking') later(THINK_MS, speakAnswer);
    else if (phase === 'speaking' && sentences.length) later(speakMs(caption), speakNext);
    else if (phase === 'speaking') later(1400, () => listen(false));
  };

  const remember = () => {
    if (!currentQuestion || !currentReply) return;
    turns.push({
      question: currentQuestion,
      answer: currentReply.answer,
      highlights: currentReply.highlights,
      followUps: currentReply.followUps,
    });
    currentQuestion = '';
    currentReply = null;
  };

  const listen = (waitForTap: boolean) => {
    waitingForTap = waitForTap;
    set({ phase: 'listening', caption: 'Listening' });
    if (waitForTap || muted) return;
    later(LISTEN_MS, hearQuestion);
  };

  const hearQuestion = () => {
    const question = questions[asked] ?? questions[0] ?? 'Why is revenue down?';
    asked += 1;
    currentQuestion = question;
    currentReply = ask(question);
    set({ phase: 'listening', caption: question });
    later(questionMs(question), think);
  };

  const think = () => {
    set({ phase: 'thinking', caption: 'Thinking' });
    later(THINK_MS, speakAnswer);
  };

  const speakAnswer = () => {
    const answer = currentReply?.answer ?? 'I need a salon selected before I can read the numbers.';
    sentences = splitSentences(answer);
    sentenceAt = 0;
    speakNext();
  };

  const speakNext = () => {
    const sentence = sentences[sentenceAt];
    if (!sentence) {
      remember();
      listen(asked >= AUTO_QUESTIONS);
      return;
    }
    sentenceAt += 1;
    set({ phase: 'speaking', caption: sentence });
    later(speakMs(sentence), speakNext);
  };

  const greet = () => {
    set({ phase: 'speaking', caption: `Hi ${firstName}.` });
    later(1400, () => listen(false));
  };

  const call: VoiceCall = {
    get phase() {
      return phase;
    },
    get muted() {
      return muted;
    },
    get caption() {
      return muted ? 'Muted' : caption;
    },
    level: () => levelNow,
    start: () => {
      if (started || ended) return;
      started = true;
      set({ phase: 'connecting', caption: '' });
      later(CONNECT_MS, greet);
    },
    end: () => {
      if (ended) return turns;
      ended = true;
      clearTimer();
      if (frame) window.cancelAnimationFrame(frame);
      remember();
      notify();
      return turns;
    },
    setMuted: (next) => {
      clearTimer();
      set({ muted: next });
      continueFromHere();
    },
    interrupt: () => {
      if (ended || muted) return;
      if (phase === 'speaking' || phase === 'thinking') {
        clearTimer();
        if (currentQuestion) {
          currentReply = currentReply ?? ask(currentQuestion);
          remember();
        }
        sentences = [];
        listen(true);
        return;
      }
      if (phase === 'listening') {
        clearTimer();
        waitingForTap = false;
        if (caption !== 'Listening' && currentQuestion) think();
        else hearQuestion();
      }
    },
    pause: () => {
      paused = true;
      clearTimer();
    },
    resume: () => {
      if (!paused || ended) return;
      paused = false;
      continueFromHere();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };

  const tick = () => {
    if (ended) return;
    const t = performance.now() / 1000;
    if (muted) levelNow = 0.04;
    else if (phase === 'speaking') levelNow = 0.42 + Math.sin(t * 9.2) * 0.22 + Math.sin(t * 17.4) * 0.12;
    else if (phase === 'thinking') levelNow = 0.28 + Math.sin(t * 4.4) * 0.08;
    else if (phase === 'listening') levelNow = 0.16 + Math.sin(t * 1.6) * 0.05;
    else levelNow = 0.22;
    frame = window.requestAnimationFrame(tick);
  };
  frame = window.requestAnimationFrame(tick);

  return call;
}
