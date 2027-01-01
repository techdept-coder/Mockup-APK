import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

import type { Quest } from '../lib/types';
import { useStore } from '../mock/store';
import { Icons } from './Icons';

/** How long a ticked quest stays before the next one takes its place. Tapping it again in that time undoes it. */
const TICKED_MS = 1100;

/** Quests still to do, with the ones for now first. */
export function openQuests(items: Quest[]): Quest[] {
  const open = items.filter((quest) => quest.status === 'OPEN');
  return [...open.filter((quest) => quest.urgency === 'NOW'), ...open.filter((quest) => quest.urgency !== 'NOW')];
}

/** A quest with a circle to tick it off. */
export function QuestRow({ quest, onToggle, children }: { quest: Quest; onToggle: () => void; children?: ReactNode }) {
  const done = quest.status === 'DONE';
  return (
    <div className={`quest-row ${done ? 'done' : ''}`}>
      <button type="button" role="checkbox" aria-checked={done} aria-label={quest.title} className="quest-tick" onClick={onToggle}>
        <span>
          <Icons.check size={16} />
        </span>
      </button>
      <div className="quest-text" key={quest.id}>
        <strong>{quest.title}</strong>
        {quest.detail ? <p>{quest.detail}</p> : null}
        {children}
      </div>
    </div>
  );
}

/** On Pulse: the most urgent quest, to tick off there, and the way to the rest. */
export function QuestCard() {
  const navigate = useNavigate();
  const { questWeek: week, setQuestStatus } = useStore();
  const [tickedId, setTickedId] = useState<string | null>(null);

  useEffect(() => {
    if (!tickedId) return;
    const timer = setTimeout(() => setTickedId(null), TICKED_MS);
    return () => clearTimeout(timer);
  }, [tickedId]);

  if (!week) return null;
  const quest = week.items.find((item) => item.id === tickedId && item.status === 'DONE') ?? openQuests(week.items)[0];

  return (
    <section className="quest-card" data-dev="pulse.quests" aria-label="Quests">
      <div className="quest-head">
        <h2>Quests</h2>
        {week.total ? (
          <span aria-live="polite">
            {week.done} of {week.total} done
          </span>
        ) : null}
        <button type="button" aria-label="See all quests" onClick={() => navigate('/quests')}>
          See all
          <Icons.chevron size={16} />
        </button>
      </div>
      {quest ? (
        <QuestRow
          quest={quest}
          onToggle={() => {
            const done = quest.status === 'DONE';
            setQuestStatus(quest.id, done ? 'OPEN' : 'DONE');
            setTickedId(done ? null : quest.id);
          }}
        />
      ) : (
        <p className="quest-none">{week.total ? 'All done. New ones arrive Monday.' : 'No quests yet. New ones arrive Monday.'}</p>
      )}
    </section>
  );
}
