import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { HairLoader } from '../components/HairLoader';
import { Button, Card, Field, ScreenHeader, SegmentedControl } from '../components/ui';
import { QuestRow, openQuests } from '../components/Quests';
import { canAddQuests } from '../lib/roles';
import type { QuestUrgency } from '../lib/types';
import { helpsText } from '../mock/quests';
import { useStore } from '../mock/store';

export function QuestsScreen() {
  const navigate = useNavigate();
  const { session, activeSalon, questWeek, setQuestStatus, addQuest } = useStore();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [urgency, setUrgency] = useState<QuestUrgency>('THIS_WEEK');
  const week = questWeek;
  const canAdd = canAddQuests(session?.user.role ?? null, activeSalon?.memberRole);

  if (!week) return <HairLoader label="Loading this week’s quests…" />;

  const visible = week.items.filter((q) => q.status !== 'DISMISSED');
  const ordered = [...openQuests(visible), ...visible.filter((q) => q.status === 'DONE')];
  const reset = new Intl.DateTimeFormat('en-AU', { weekday: 'long', timeZone: 'UTC' }).format(new Date(week.resetsOn));

  return (
    <div>
      <ScreenHeader title="Quests" subtitle="Small moves, big week" onBack={() => navigate('/dashboard')} />

      <div className="hero" style={{ marginBottom: 12 }} data-dev="quests.list">
        <div className="title">{week.total === 0 ? 'No quests yet' : `${week.done} of ${week.total} done`}</div>
        <div className="body hero-ink-muted" style={{ marginTop: 8 }}>
          Resets {reset}
          {week.streakWeeks > 0 ? ` · ${week.streakWeeks} week streak` : ''}
        </div>
      </div>

      {ordered.length === 0 ? (
        <Card muted>
          <p className="caption muted">
            Each Monday a few quests arrive, picked from the numbers furthest behind goal. They need a week of Phorest
            data to work from.
          </p>
        </Card>
      ) : (
        <div className="quest-card quest-list" data-dev="quests.list">
          {ordered.map((quest) => {
            const done = quest.status === 'DONE';
            const when = done ? 'Done' : quest.urgency === 'NOW' ? 'Now' : 'This week';
            return (
              <QuestRow key={quest.id} quest={quest} onToggle={() => setQuestStatus(quest.id, done ? 'OPEN' : 'DONE')}>
                <div className="quest-meta">
                  <span>{[when, helpsText(quest.kpi), quest.stylistName?.split(' ')[0]].filter(Boolean).join(' · ')}</span>
                  {done ? null : (
                    <button
                      type="button"
                      aria-label={`Drop ${quest.title}`}
                      onClick={() => {
                        if (window.confirm(`Drop "${quest.title}" from this week's list?`)) setQuestStatus(quest.id, 'DISMISSED');
                      }}
                    >
                      Drop
                    </button>
                  )}
                </div>
              </QuestRow>
            );
          })}
        </div>
      )}

      {canAdd ? (
        open ? (
          <Card data-dev="quests.add">
            <div className="heading">Add a quest</div>
            <div className="stack" style={{ marginTop: 12 }}>
              <Field label="Quest" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Call 9 first-time guests" />
              <Field
                label="Why (optional)"
                value={detail}
                onChange={(e) => setDetail(e.target.value)}
                placeholder="New-client retention 26.4% vs. 40% goal."
              />
              <SegmentedControl
                options={[
                  { value: 'NOW', label: 'Now' },
                  { value: 'THIS_WEEK', label: 'This week' },
                ]}
                value={urgency}
                onChange={setUrgency}
              />
              <Button
                label="Add quest"
                disabled={!title.trim()}
                onClick={() => {
                  addQuest(title.trim(), detail.trim(), urgency);
                  setTitle('');
                  setDetail('');
                  setOpen(false);
                }}
              />
              <Button label="Cancel" variant="ghost" onClick={() => setOpen(false)} />
            </div>
          </Card>
        ) : (
          <div style={{ marginTop: 8 }} data-dev="quests.add">
            <Button label="+  Add a quest" variant="secondary" onClick={() => setOpen(true)} />
          </div>
        )
      ) : null}
    </div>
  );
}
