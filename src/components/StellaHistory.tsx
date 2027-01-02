import { useEffect, useState } from 'react';

import { useStore } from '../mock/store';
import type { StellaChatSummary } from '../mock/stellaChats';
import { HairLoader } from './HairLoader';
import { Icons } from './Icons';
import { Sheet } from './Sheet';

/** Waits for typing to pause, so searching asks the API once rather than on every letter. */
const SEARCH_PAUSE_MS = 300;
const DAY_MS = 86_400_000;

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** Today, Yesterday, Previous 7 days and Older, as ChatGPT lists them. */
function groupOf(updatedAt: string, today: number): string {
  const days = Math.round((today - startOfDay(new Date(updatedAt))) / DAY_MS);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return 'Previous 7 days';
  return 'Older';
}

/** A time today, a weekday this week, otherwise the date. */
function whenOf(updatedAt: string, group: string): string {
  const date = new Date(updatedAt);
  if (group === 'Today' || group === 'Yesterday') return new Intl.DateTimeFormat('en-AU', { hour: 'numeric', minute: '2-digit' }).format(date);
  if (group === 'Previous 7 days') return new Intl.DateTimeFormat('en-AU', { weekday: 'short' }).format(date);
  return new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short' }).format(date);
}

function grouped(chats: StellaChatSummary[]): [string, StellaChatSummary[]][] {
  const today = startOfDay(new Date());
  const groups = new Map<string, StellaChatSummary[]>();
  for (const chat of chats) {
    const group = groupOf(chat.updatedAt, today);
    groups.set(group, [...(groups.get(group) ?? []), chat]);
  }
  return [...groups];
}

/** Every chat with Stella, to pick one up again or delete it. */
export function StellaHistory({ openId, onOpen, onDelete, onClose }: { openId: string | null; onOpen: (id: string) => Promise<boolean>; onDelete: (id: string) => void; onClose: () => void }) {
  const { stellaChats, deleteStellaChat } = useStore();
  const [search, setSearch] = useState('');
  const [asked, setAsked] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setAsked(search), SEARCH_PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [search]);

  const chats = stellaChats(asked);

  return (
    <Sheet title="History" subtitle="Your chats with Stella" onClose={onClose} data-dev="stella.history">
      {(close) => (
        <div className="sheet-body stella-history">
          <label className="stella-history-search">
            <Icons.search size={18} />
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search chats" aria-label="Search chats" />
          </label>
          {failed ? (
            <p className="sheet-error" role="alert">
              That chat couldn’t be opened. Try again.
            </p>
          ) : null}
          {chats === null ? (
            <HairLoader label="Finding your chats…" />
          ) : chats.length === 0 ? (
            <p className="stella-history-empty">{asked.trim() ? 'No chats match that.' : 'No chats yet. Ask Stella something and it will be kept here.'}</p>
          ) : (
            grouped(chats).map(([group, rows]) => (
              <section key={group} className="stella-history-group" aria-label={group}>
                <h3 className="sheet-label">{group}</h3>
                <ul>
                  {rows.map((chat) => (
                    <li key={chat.id} className={chat.id === openId ? 'is-open' : ''}>
                      {confirming === chat.id ? (
                        <div className="stella-history-confirm" role="group" aria-label={`Delete ${chat.title}?`}>
                          <span className="grow">Delete this chat?</span>
                          <button type="button" className="btn btn-secondary" onClick={() => setConfirming(null)}>
                            Keep
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger"
                            onClick={() => {
                              deleteStellaChat(chat.id);
                              onDelete(chat.id);
                              setConfirming(null);
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="stella-history-row"
                            aria-current={chat.id === openId ? 'true' : undefined}
                            disabled={opening !== null}
                            onClick={async () => {
                              setOpening(chat.id);
                              setFailed(false);
                              const opened = await onOpen(chat.id);
                              setOpening(null);
                              if (opened) close();
                              else setFailed(true);
                            }}
                          >
                            <span className="stella-history-top">
                              <strong>{chat.title}</strong>
                              <span>{opening === chat.id ? 'Opening…' : whenOf(chat.updatedAt, group)}</span>
                            </span>
                            {chat.lastMessage ? <span className="stella-history-last">{chat.lastMessage}</span> : null}
                          </button>
                          <button type="button" className="stella-history-delete" aria-label={`Delete ${chat.title}`} onClick={() => setConfirming(chat.id)}>
                            <Icons.trash size={18} />
                          </button>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
      )}
    </Sheet>
  );
}
