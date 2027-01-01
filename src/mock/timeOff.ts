import { addDays, dayCount, formatDayLabel, formatSpan, utcToday } from '../lib/dates';
import { formatDayMonth } from '../lib/format';
import type { Absence, PulseKpi, ShiftRecord } from '../lib/types';

/** Less than this is a long lunch, not time away. */
const LEAST_MINUTES = 15;
/** A day this long with nothing booked is worth asking about. */
const LEAST_ROSTERED = 180;

/** Main cause from half of a fall, and part of it from 15%. */
const MAIN_SHARE = 0.5;
const PART_SHARE = 0.15;

export interface AwayPerson {
  stylistId: string;
  name: string;
  /** Earliest first. */
  dates: string[];
  minutes: number;
}

/** Who was away in some dates, and what it did to utilisation. */
export interface Away {
  /** Longest away first. */
  people: AwayPerson[];
  /** As recorded. */
  minutes: number;
  /** The part of it that still counts as open time. */
  counted: number;
  /** Utilisation with that open time left out. Null when nobody else was on the roster. */
  without: number | null;
  /** The dates are a week or less, so a weekday is enough to say when. */
  short: boolean;
}

const firstNameOf = (name: string) => name.split(/\s+/)[0] ?? name;
const sum = <T>(rows: T[], pick: (row: T) => number) => rows.reduce((all, row) => all + pick(row), 0);
const percent = (booked: number, available: number) => (available > 0 ? Math.round((booked / available) * 1000) / 10 : null);

/** Time recorded for this shift, and how much of it is still on the roster as open. */
function awayOn(shift: ShiftRecord, absences: Absence[]): { minutes: number; counted: number } {
  const minutes = sum(
    absences.filter((item) => item.stylistId === shift.stylistId && item.date === shift.date),
    (item) => item.minutes,
  );
  // Time off Phorest has already taken out of the shift isn't open, so it is never taken out twice.
  const counted = Math.max(0, Math.min(minutes - shift.timeOffMinutes, shift.availableMinutes - shift.bookedMinutes));
  return { minutes, counted };
}

/** Unbooked time on a shift that someone was there to fill. */
export function openMinutes(shift: ShiftRecord, absences: Absence[] = []): number {
  return Math.max(0, shift.availableMinutes - shift.bookedMinutes - awayOn(shift, absences).counted);
}

/** The same shifts with time away taken off the roster. */
export function withoutAway(shifts: ShiftRecord[], absences: Absence[] = []): ShiftRecord[] {
  return shifts
    .map((shift) => ({ ...shift, availableMinutes: shift.availableMinutes - awayOn(shift, absences).counted }))
    .filter((shift) => shift.availableMinutes > 0);
}

/** The share of their rostered time someone was there for. 1 when they were never away. */
export function presentShare(shifts: ShiftRecord[], absences: Absence[] = []): number {
  const available = sum(shifts, (shift) => shift.availableMinutes);
  return available ? 1 - sum(shifts, (shift) => awayOn(shift, absences).counted) / available : 1;
}

/** Null when nobody was away. */
export function awayDuring(shifts: ShiftRecord[], absences: Absence[] = [], days = 7): Away | null {
  const people = new Map<string, AwayPerson>();
  let counted = 0;
  for (const shift of shifts) {
    const found = awayOn(shift, absences);
    if (found.minutes < LEAST_MINUTES) continue;
    counted += found.counted;
    const person = people.get(shift.stylistId) ?? { stylistId: shift.stylistId, name: firstNameOf(shift.stylistName), dates: [], minutes: 0 };
    people.set(shift.stylistId, { ...person, dates: [...person.dates, shift.date].sort(), minutes: person.minutes + found.minutes });
  }
  if (!people.size) return null;
  const list = [...people.values()].sort((a, b) => b.minutes - a.minutes);
  return {
    people: list,
    minutes: sum(list, (person) => person.minutes),
    counted,
    without: percent(
      sum(shifts, (shift) => shift.bookedMinutes),
      sum(shifts, (shift) => shift.availableMinutes) - counted,
    ),
    short: days <= 7,
  };
}

/** Recorded time off, one row for each person. Longest away first. */
export function groupAway(absences: Absence[]): AwayPerson[] {
  const people = new Map<string, AwayPerson>();
  for (const item of absences) {
    const person = people.get(item.stylistId) ?? { stylistId: item.stylistId, name: firstNameOf(item.stylistName), dates: [], minutes: 0 };
    people.set(item.stylistId, { ...person, dates: [...new Set([...person.dates, item.date])].sort(), minutes: person.minutes + item.minutes });
  }
  return [...people.values()].sort((a, b) => b.minutes - a.minutes);
}

/** People off on days of these dates that haven't come yet. */
export function awayAhead(absences: Absence[], { start, end }: { start: string; end: string }, today = utcToday()): AwayPerson[] {
  return groupAway(absences.filter((item) => item.date > today && item.date >= start && item.date <= end));
}

/* How she says it */

export function hoursText(minutes: number): string {
  const hours = Math.round((minutes / 60) * 10) / 10;
  return `${hours} hour${hours === 1 ? '' : 's'}`;
}

const weekday = (date: string) => new Intl.DateTimeFormat('en-AU', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00.000Z`));

/** "24 Dec". The year shows only when it would be unclear. */
const dated = (date: string, today = utcToday()) => (date < addDays(today, -300) ? formatSpan(date, date) : formatDayMonth(date));

/** "on Tuesday", "from Tuesday to Thursday" or "on 24 Dec", to finish "Kai was away". */
export function whenAway(dates: string[], short: boolean, today = utcToday()): string {
  const [first, last] = [dates[0]!, dates[dates.length - 1]!];
  const name = (date: string) => (short ? weekday(date) : dated(date));
  if (dates.length === 1) return first === today ? 'today' : `on ${name(first)}`;
  if (dates.length === 2) return `on ${name(first)} and ${name(last)}`;
  return dayCount(first, last) === dates.length ? `from ${name(first)} to ${name(last)}` : `on ${dates.length} days`;
}

/** "Kai was away on Tuesday", or for more people "Mia was away on Thursday and Jules on Friday". Names two at most. */
export function whoWasAway(people: AwayPerson[], short: boolean, verbs: readonly [string, string] = ['was away', 'were away']): string {
  const [a, b] = people;
  if (!a) return '';
  const when = (person: AwayPerson) => whenAway(person.dates, short);
  if (!b) return `${a.name} ${verbs[0]} ${when(a)}`;
  const more = people.length - 2;
  if (!more && when(a) === when(b)) return `${a.name} and ${b.name} ${verbs[1]} ${when(a)}`;
  return `${a.name} ${verbs[0]} ${when(a)}${more ? ',' : ' and'} ${b.name} ${when(b)}${more ? ` and ${more} more` : ''}`;
}

/** "Kai was away on Tuesday, 7.1 hours." */
export function awaySentence({ people, minutes, short }: Pick<Away, 'people' | 'minutes' | 'short'>): string {
  return `${whoWasAway(people, short)}, ${hoursText(minutes)}${people.length > 1 ? ' in all' : ''}.`;
}

/** The same in a few words, for a tile: "Kai was away Tue". */
export function awayLabel({ people, short }: Pick<Away, 'people' | 'short'>): string {
  const [a, b] = people;
  if (!a) return '';
  if (people.length > 2) return `${people.length} people were away`;
  if (b) return `${a.name} and ${b.name} were away`;
  return `${a.name} was away ${daysShort(a.dates, short)}`;
}

/** "Tue", "24 Dec" or "3 days". */
export function daysShort(dates: string[], short: boolean): string {
  if (dates.length > 1) return `${dates.length} days`;
  return short ? formatDayLabel(dates[0]!) : dated(dates[0]!);
}

/** What the time away does to the number, which itself never changes. */
export function effectSentence(away: Away, value: number | null): string {
  const { counted, minutes, without } = away;
  if (counted < LEAST_MINUTES || without === null || value === null) return 'None of that time counts as open, so utilisation is the same either way.';
  const all = minutes - counted < LEAST_MINUTES;
  const hours = hoursText(counted);
  const open = all ? 'That time still counts as open' : `${hours} of that still ${hours === '1 hour' ? 'counts' : 'count'} as open`;
  return `${open}, so utilisation reads ${value.toFixed(1)}%. Without ${all ? 'it' : 'that'}, ${without.toFixed(1)}%.`;
}

export const BLOCK_STEP = 'Block the time out on the Phorest roster, so it stops counting as open.';

/* What it explains */

export interface AwayEffect {
  away: Away;
  /** Both periods with time away left out. */
  value: number;
  previousValue: number | null;
  /** How much of a fall it explains, or null when utilisation didn't fall. */
  part: 'main' | 'part' | 'little' | null;
  /** Time away is the first thing to say: it explains most of a fall, or is all that keeps the number below goal. */
  leads: boolean;
  meetsGoal: boolean;
  /** Who, when, how long and what it did to the number. */
  sentence: string;
}

/** How time away bears on utilisation. Null when it makes no difference to these dates. */
export function awayEffect(
  kpi: Pick<PulseKpi, 'value' | 'previousValue' | 'target'>,
  now: ShiftRecord[],
  before: ShiftRecord[],
  absences: Absence[] = [],
  days = 7,
): AwayEffect | null {
  const away = awayDuring(now, absences, days);
  if (!away || away.counted < LEAST_MINUTES || away.without === null || kpi.value === null) return null;
  const { without } = away;
  const earlier = awayDuring(before, absences, days);
  const previousValue = kpi.previousValue === null ? null : earlier ? earlier.without : kpi.previousValue;
  const fall = kpi.previousValue === null ? 0 : kpi.previousValue - kpi.value;
  const fell = fall >= 0.5;
  // Time away in the earlier dates lowered that number too, so it is left out of both.
  const share = fell && previousValue !== null ? (fall - (previousValue - without)) / fall : 0;
  const part = !fell ? null : share >= MAIN_SHARE ? 'main' : share >= PART_SHARE ? 'part' : 'little';
  const meetsGoal = kpi.target === null || without >= kpi.target;
  return {
    away,
    value: without,
    previousValue,
    part,
    leads: part === 'main' || (kpi.target !== null && kpi.value < kpi.target && meetsGoal),
    meetsGoal,
    sentence: `${awaySentence(away)} ${effectSentence(away, kpi.value)}`,
  };
}

/** Set when utilisation rose mostly because people were away in the earlier dates. */
export function awayBefore(kpi: Pick<PulseKpi, 'value' | 'previousValue'>, now: ShiftRecord[], before: ShiftRecord[], absences: Absence[] = []): string | null {
  const earlier = awayDuring(before, absences, Infinity);
  if (!earlier || earlier.without === null || kpi.value === null || kpi.previousValue === null) return null;
  const rise = kpi.value - kpi.previousValue;
  const fair = (awayDuring(now, absences)?.without ?? kpi.value) - earlier.without;
  if (rise < 0.5 || (rise - fair) / rise < MAIN_SHARE) return null;
  return `${whoWasAway(earlier.people, false)}, so the earlier number was low. Without that time it was ${earlier.without.toFixed(1)}%.`;
}

/* Days to ask about */

export interface EmptyDay {
  key: string;
  stylistId: string;
  stylistName: string;
  date: string;
  minutes: number;
  question: string;
}

/** Past days when someone was on the roster with nothing booked while the team had bookings, and nobody has said why. Latest first. */
export function emptyDays(salonId: string, shifts: ShiftRecord[], absences: Absence[] = [], answered: string[] = [], days = 7, today = utcToday()): EmptyDay[] {
  return shifts
    .filter((shift) => {
      if (shift.date >= today || shift.bookedMinutes > 0 || shift.availableMinutes < LEAST_ROSTERED || shift.timeOffMinutes > 0) return false;
      return awayOn(shift, absences).minutes === 0 && shifts.some((other) => other.date === shift.date && other.bookedMinutes > 0);
    })
    .map((shift) => {
      const name = firstNameOf(shift.stylistName);
      return {
        key: [salonId, shift.stylistId, shift.date].join(':'),
        stylistId: shift.stylistId,
        stylistName: shift.stylistName,
        date: shift.date,
        minutes: shift.availableMinutes,
        question: `${name} had nothing booked ${whenAway([shift.date], days <= 7)}. Was ${name} away?`,
      };
    })
    .filter((day) => !answered.includes(day.key))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/* What the Team page shows */

export interface TimeOffNote {
  /** Null when nobody was away. */
  text: string | null;
  ask: EmptyDay | null;
  start: string;
  end: string;
}

/** `shifts` are the days so far. `range` also covers the days still to come. */
export function timeOffNote(
  salonId: string,
  shifts: ShiftRecord[],
  absences: Absence[],
  answered: string[],
  range: { start: string; end: string },
): TimeOffNote | null {
  const days = dayCount(range.start, range.end);
  const away = awayDuring(shifts, absences, days);
  const value = percent(
    sum(shifts, (shift) => shift.bookedMinutes),
    sum(shifts, (shift) => shift.availableMinutes),
  );
  const ahead = awayAhead(absences, range);
  const text = [away && `${awaySentence(away)} ${effectSentence(away, value)}`, ahead.length > 0 && `${whoWasAway(ahead, days <= 7, ['will be away', 'will be away'])}.`]
    .filter(Boolean)
    .join(' ');
  const ask = emptyDays(salonId, shifts, absences, answered, days)[0] ?? null;
  return text || ask ? { text: text || null, ask, start: range.start, end: range.end } : null;
}

/** So an answer kept for these dates is worked out again once time off changes. */
export function absencesKey(absences: Absence[] = []): string {
  return absences.map((item) => `${item.stylistId}${item.date}${item.minutes}`).join(',');
}
