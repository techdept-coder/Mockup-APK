import type { StellaHighlight } from '../mock/stella';

export type VoicePhase = 'connecting' | 'listening' | 'thinking' | 'speaking';

/** One finished question and Stella's answer, ready to drop into the chat. */
export interface VoiceTurn {
  question: string;
  answer: string;
  highlights: StellaHighlight[];
  followUps: string[];
}

export interface VoiceCallState {
  phase: VoicePhase;
  muted: boolean;
  caption: string;
}

/**
 * The call screen talks only to this. A later ElevenLabs call can replace the preview
 * without changing the screen.
 */
export interface VoiceCall {
  phase: VoicePhase;
  muted: boolean;
  caption: string;
  level: () => number;
  start: () => void;
  end: () => VoiceTurn[];
  setMuted: (muted: boolean) => void;
  interrupt: () => void;
  pause: () => void;
  resume: () => void;
  subscribe: (listener: () => void) => () => void;
}
