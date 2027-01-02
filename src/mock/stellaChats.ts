import type { StellaHighlight } from './stella';
import type { EmptyDay } from './timeOff';
import type { NewAbsence, TimeOffDraft } from './timeOffChat';

export interface ChatMessage {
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
  /** Still typing out. Only an answer that has just arrived does. */
  typing?: boolean;
}

/** One line in History. */
export interface StellaChatSummary {
  id: string;
  title: string;
  updatedAt: string;
  lastMessage: string | null;
}

export interface StellaChat {
  id: string;
  title: string;
  updatedAt: string;
  messages: ChatMessage[];
}

/** The chat on screen, kept while the app runs so going back to Stella shows it as it was left. */
export interface OpenChat {
  /** Null until the first question is answered, when Stella gives it an ID. */
  id: string | null;
  messages: ChatMessage[];
}

/** How many chats the sample build keeps on the phone. */
export const MAX_SAVED_CHATS = 50;

/** A chat is named after its first question, as ChatGPT does until it has something better. */
export function titleOf(messages: ChatMessage[]): string {
  const first = messages.find((message) => message.role === 'user')?.text.trim() ?? 'New chat';
  return first.length > 60 ? `${first.slice(0, 57).trimEnd()}…` : first;
}

export function summaryOf(chat: StellaChat): StellaChatSummary {
  return { id: chat.id, title: chat.title, updatedAt: chat.updatedAt, lastMessage: chat.messages.at(-1)?.text ?? null };
}

/** Most recent first, matching the search against the title and every message. */
export function searchChats(chats: StellaChat[], search: string): StellaChatSummary[] {
  const words = search.trim().toLowerCase();
  return [...chats]
    .filter((chat) => !words || chat.title.toLowerCase().includes(words) || chat.messages.some((message) => message.text.toLowerCase().includes(words)))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(summaryOf);
}

/**
 * Saves the chat on screen, keeping only the most recent. It moves to the top only when it gains messages, so opening
 * one from History leaves the order alone. Nothing is kept for a chat without a question.
 */
export function saveChat(chats: StellaChat[], id: string, messages: ChatMessage[], now = new Date().toISOString()): StellaChat[] {
  if (!messages.some((message) => message.role === 'user')) return chats;
  const kept = messages.map(({ typing: _typing, ...message }) => message);
  const known = chats.find((row) => row.id === id);
  if (known && known.messages.length === kept.length) return chats;
  const chat: StellaChat = { id, title: known?.title ?? titleOf(kept), updatedAt: now, messages: kept };
  return [chat, ...chats.filter((row) => row.id !== id)].slice(0, MAX_SAVED_CHATS);
}
