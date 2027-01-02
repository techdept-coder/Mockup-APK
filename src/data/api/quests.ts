import { api, dataOf } from '../../api/backend';
import type { Schemas } from '../../api/client';
import type { KpiKey, Quest, QuestUrgency, QuestWeek } from '../../lib/types';

function weekOf(data: Schemas['QuestWeekDto'], salonId: string): QuestWeek {
  return {
    salonId,
    done: data.done,
    total: data.total,
    resetsOn: data.resetsOn,
    streakWeeks: data.streakWeeks,
    items: data.items.map(
      (row): Quest => ({
        id: row.id,
        salonId,
        title: row.title,
        detail: row.detail,
        urgency: row.urgency,
        status: row.status,
        stylistName: row.stylist?.displayName ?? null,
        kpi: row.kpi,
      }),
    ),
  };
}

export async function loadQuests(salonId: string): Promise<QuestWeek> {
  return weekOf(await dataOf(api.GET('/api/v1/quests')), salonId);
}

/** Marks a quest done, dismissed or open again, then reads the week back, since its counts and streak move too. */
export async function setQuestStatus(id: string, status: Quest['status'], salonId: string): Promise<QuestWeek> {
  const path = { params: { path: { id } } };
  if (status === 'DONE') await dataOf(api.POST('/api/v1/quests/{id}/complete', path));
  else if (status === 'DISMISSED') await dataOf(api.POST('/api/v1/quests/{id}/dismiss', path));
  else await dataOf(api.POST('/api/v1/quests/{id}/reopen', path));
  return loadQuests(salonId);
}

export async function addQuest(title: string, detail: string, urgency: QuestUrgency, kpi: KpiKey | null, salonId: string): Promise<QuestWeek> {
  await dataOf(
    api.POST('/api/v1/quests', {
      body: { title: title.slice(0, 120), urgency, ...(detail ? { detail: detail.slice(0, 500) } : {}), ...(kpi ? { kpi } : {}) },
    }),
  );
  return loadQuests(salonId);
}
