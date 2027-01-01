import { api, dataOf, succeeded } from '../../api/backend';
import type { Schemas } from '../../api/client';
import { addDays, utcToday } from '../../lib/dates';
import type { Absence } from '../../lib/types';
import type { NewAbsence } from '../../mock/timeOffChat';

/** Stella marks what she saved, so the Absences list can say "Told to Stella". */
const STELLA_NOTE = 'Told to Stella';

function absenceOf(row: Schemas['AbsenceDto'], salonId: string): Absence {
  return {
    id: row.id,
    salonId,
    stylistId: row.stylist.id,
    stylistName: row.stylist.displayName,
    type: row.type,
    date: row.date,
    minutes: row.minutes,
    reason: row.reason ?? (row.type === 'CALL_OUT' ? 'Call-out' : 'Absence'),
    manual: row.editable,
    source: row.note === STELLA_NOTE ? 'STELLA' : undefined,
  };
}

/** Every range the Absences screen offers, from the start of last year to a few weeks ahead. */
export async function loadAbsences(salonId: string, branchId: string | undefined): Promise<Absence[]> {
  const today = utcToday();
  const from = `${Number(today.slice(0, 4)) - 1}-01-01`;
  const data = await dataOf(api.GET('/api/v1/absences', { params: { query: { range: 'CUSTOM', from, to: addDays(today, 60), branchId } } }));
  return data.items.map((row) => absenceOf(row, salonId));
}

/** Time off starts at 9am on its day, in this phone's time, and lasts the minutes given. */
export async function createAbsence(item: NewAbsence, salonId: string, fromStella = false): Promise<Absence> {
  const startsAt = new Date(`${item.date}T09:00:00`);
  const endsAt = new Date(startsAt.getTime() + Math.max(1, item.minutes) * 60_000);
  const row = await dataOf(
    api.POST('/api/v1/absences', {
      body: {
        type: item.type,
        stylistId: item.stylistId,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        reason: item.reason.slice(0, 200),
        ...(fromStella ? { note: STELLA_NOTE } : {}),
      },
    }),
  );
  return absenceOf(row, salonId);
}

export async function deleteAbsence(id: string): Promise<void> {
  await succeeded(api.DELETE('/api/v1/absences/{id}', { params: { path: { id } } }));
}
