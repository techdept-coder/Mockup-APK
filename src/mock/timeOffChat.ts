import { absenceWindow, addDays, dayCount, eachDay, resolveRange, startOfWeek, utcToday } from '../lib/dates';
import { formatShortDay } from '../lib/format';
import type { Absence, AbsenceType, Salon, Stylist } from '../lib/types';
import { rosteredMinutes, teamOf } from './fixtures';
import type { StellaReply } from './stella';
import { matchKpi } from './stellaKnowledge';
import { recordsBetween } from './stylists';
import { groupAway, hoursText, whoWasAway, type EmptyDay } from './timeOff';

const MOST_DAYS = 14;
const FURTHEST_AHEAD = 28;

/** What she has understood so far. An empty list, or null minutes, is something she still needs to ask. */
export interface TimeOffDraft {
  people: Array<{ id: string; name: string }>;
  dates: string[];
  /** Minutes each day. Null when they were there for part of it and haven't said how long they missed. */
  time: number | 'SHIFT' | 'HALF' | null;
  /** Nothing more than this is kept, whatever else was typed. */
  kind: 'Sick' | 'Leave' | 'Away';
  /** Someone named who isn't on the team. */
  unknown?: string;
  /** Others named with days of their own, to take one at a time. */
  later?: string[];
}

export type NewAbsence = Pick<Absence, 'stylistId' | 'stylistName' | 'type' | 'date' | 'minutes' | 'reason'>;

const plain = (text: string) => text.toLowerCase().replace(/[‘’]/g, "'").trim();
const firstNameOf = (name: string) => name.split(/\s+/)[0] ?? name;

/* Reading what was typed */

const WEEKDAY = '(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tues|tue|wed|thurs|thur|thu|fri|sat)';
const DAY_STARTS = ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa'];
const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NUMBER = '(\\d+(?:\\.\\d+)?|an?|one|two|three|four|five|six|seven|eight|nine|ten)';
const NUMBERS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

const toNumber = (text: string) => (/^an?$/.test(text) ? 1 : NUMBERS.includes(text) ? NUMBERS.indexOf(text) : Number(text));

const WEEKDAY_OFF = `\\boff (on |this |last |next |for |from |since |all |until )?(today|yesterday|tomorrow|work|sick|the (day|week)|a (day|week)|week|${NUMBER} days?|${WEEKDAY}|\\d)`;
const AWAY = new RegExp(
  [
    '\\b(away|absent|awol)\\b',
    "\\b(on|annual|sick|personal|parental|maternity|paternity|carer'?s|family|unpaid|paid|took|take|takes|taking|has|had|having|for) leave\\b",
    '\\bon (a )?(holidays?|vacation)\\b',
    '\\b(off sick|call(ed|ing)? (in )?sick|call(ed|ing)? out|sick days?)\\b',
    "\\b(is|was|'s|were|are|been|being|got|getting|home) (off )?(really |very )?(sick|ill|unwell)\\b",
    "\\b(was|were|is|are|'s|been|be|has|had|having|taking|took) (\\w+ ){0,2}off\\b(?! (goal|target|track|peak|trend|to)\\b)",
    '\\b(days?|time|week|morning|afternoon) off\\b',
    WEEKDAY_OFF,
    `\\b${WEEKDAY} off\\b`,
    "\\b(didn't|did not|won't|will not|couldn't|can't) (come in|come to work|make it in|make it|work|be in|be working|be here|show up|show|turn up)\\b",
    "\\b(wasn't|was not|isn't|is not|not) (in|working|here|at work)\\b",
    '\\b(went|gone|sent|going) home\\b',
    '\\b(left|finish(ed|ing)?|knocked off) early\\b',
    '\\b(came in|was|started|running) late\\b',
  ].join('|'),
);
const EARLY = /\b(went|gone|sent|going) home\b|\b(left|finish(ed|ing)?|knocked off) early\b|\b(came in|was|started|running) late\b/;
const NOT_AWAY = /\b(wasn't|was not|isn't|is not|weren't|never) (really |actually )?(away|off|absent|sick|on leave)\b/;
/** "Kai wasn't away", name and all, so the rest of the message can still be read. */
const DENIAL = new RegExp(`(\\w+ )?${NOT_AWAY.source}( (on |last |this )*${WEEKDAY}| yesterday| today)?`, 'g');
/** A habit isn't a day off she can note. */
const HABIT = /\b(always|usually|often|keeps?|every|normally|regularly|constantly)\b|\b(sun|mon|tues|wednes|thurs|fri|satur)days\b/;
const NOT_TIME_OFF = /\bright away\b|\bsick of\b|\btook off\b|\b(%|percent|\$\d+) off\b|\bput(ting)? (it )?off\b|\bgive away|giveaway|\bstraight away\b|walk(ed|ing)? away/;
const COMMAND = /^(please |can you |could you |hey |stella,? )*(note|log|record|add|save|remember|mark|put|jot)\b/;
const QUESTION = /^(so |and |but |ok |okay |hey |hi |stella,? )*(who|what|when|where|why|how|which|was|were|is|are|am|did|does|do|has|have|had|can|could|should|would|will|any)\b/;
const SOMEONE = /\b(someone|somebody|she|he|they|one of (my|the|our)|a stylist|my (stylist|junior|senior|apprentice)|the (junior|apprentice|new (girl|guy|stylist)))\b/;
const NOT_NAMES = new Set(
  'the it she he they this that there these those we our my your i who what when why how everyone everybody nobody someone somebody one revenue utilisation utilization business sales retail phorest stella spark pulse clients client today yesterday tomorrow monday tuesday wednesday thursday friday saturday sunday last next note log record add please also and but so because yes no ok okay half'.split(
    ' ',
  ),
);

/** The day a weekday means: the last one for the past, and the next one for what is still to come. */
function nearest(weekday: number, today: string, ahead: boolean, strict = false): string {
  const now = new Date(`${today}T00:00:00.000Z`).getUTCDay();
  const gap = ahead ? (weekday - now + 7) % 7 : (now - weekday + 7) % 7;
  const days = strict && gap === 0 ? 7 : gap;
  return addDays(today, ahead ? days : -days);
}

function calendarDay(day: number, month: number, year: number | null, today: string, ahead: boolean): string | null {
  const of = (y: number) => {
    const date = new Date(Date.UTC(y, month - 1, day));
    return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.toISOString().slice(0, 10) : null;
  };
  if (year) return of(year < 100 ? 2000 + year : year);
  const thisYear = Number(today.slice(0, 4));
  const found = [thisYear - 1, thisYear, thisYear + 1].map(of).filter((date): date is string => date !== null);
  // A date just ahead is ahead, whatever the tense: nobody means the same day last year.
  const soon = found.find((date) => date > today && date <= addDays(today, FURTHEST_AHEAD));
  return soon ?? (ahead ? found.find((date) => date >= today) : found.filter((date) => date <= today).pop()) ?? null;
}

interface Point {
  at: number;
  end: number;
  start: string;
  last: string;
  weekday?: boolean;
}

/** Every day named, in order. `week` alone means all of it. */
export function readDates(text: string, today = utcToday(), ahead = false): string[] {
  const q = plain(text);
  const points: Point[] = [];
  const add = (match: RegExpMatchArray, start: string | null, last = start, weekday = false) => {
    const at = match.index!;
    const end = at + match[0].length;
    if (!start || !last || points.some((point) => at < point.end && end > point.at)) return;
    points.push({ at, end, start, last, weekday });
  };
  const each = (pattern: string, found: (match: RegExpMatchArray) => void) => [...q.matchAll(new RegExp(pattern, 'g'))].forEach(found);
  const numbered = (day: string | undefined, month: number, year?: string) => calendarDay(Number(day), month, year ? Number(year) : null, today, ahead);
  const monthOf = (name: string) => MONTHS.indexOf(name.slice(0, 3)) + 1;

  each('\\b(\\d{4})-(\\d{2})-(\\d{2})\\b', (m) => add(m, calendarDay(Number(m[3]), Number(m[2]), Number(m[1]), today, ahead)));
  each('\\b(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?\\b', (m) => add(m, numbered(m[1], Number(m[2]), m[3])));
  each(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:-|–|to|and|&)\\s*(\\d{1,2})(?:st|nd|rd|th)? (?:of )?${MONTH}\\b(?: (\\d{4}))?`, (m) => {
    const [first, last] = [numbered(m[1], monthOf(m[3]!), m[4]), numbered(m[2], monthOf(m[3]!), m[4])];
    if (!/and|&/.test(m[0])) return add(m, first, last);
    add({ ...m, index: m.index, 0: m[1]! } as RegExpMatchArray, first);
    add({ ...m, index: m.index! + m[1]!.length, 0: m[0].slice(m[1]!.length) } as RegExpMatchArray, last);
  });
  each(`\\b(\\d{1,2})(?:st|nd|rd|th)? (?:of )?${MONTH}\\b(?: (\\d{4}))?`, (m) => add(m, numbered(m[1], monthOf(m[2]!), m[3])));
  each(`\\b${MONTH} (\\d{1,2})(?:st|nd|rd|th)?\\b`, (m) => add(m, numbered(m[2], monthOf(m[1]!))));
  each('\\bday before yesterday\\b', (m) => add(m, addDays(today, -2)));
  each('\\bday after tomorrow\\b', (m) => add(m, addDays(today, 2)));
  each('\\b(today|tonight|this (?:morning|afternoon|arvo|evening))\\b', (m) => add(m, today));
  each('\\b(yesterday|last night)\\b', (m) => add(m, addDays(today, -1)));
  each('\\b(tomorrow|tmrw|tmw)\\b', (m) => add(m, addDays(today, 1)));
  each(`\\b${NUMBER} days? ago\\b`, (m) => add(m, addDays(today, -Math.round(toNumber(m[1]!)))));

  const week = q.match(/\b(last|next|this) week\b/);
  const monday = week ? addDays(startOfWeek(today), week[1] === 'last' ? -7 : week[1] === 'next' ? 7 : 0) : null;
  each(`\\b(?:(last|next|this|coming) )?${WEEKDAY}\\b`, (m) => {
    const weekday = DAY_STARTS.indexOf(m[2]!.slice(0, 2));
    if (monday) return add(m, addDays(monday, (weekday + 6) % 7), undefined, true);
    if (m[1] === 'last') return add(m, nearest(weekday, today, false, true), undefined, true);
    if (m[1] === 'next' || m[1] === 'coming') return add(m, nearest(weekday, today, true, true), undefined, true);
    if (m[1] === 'this') return add(m, addDays(startOfWeek(today), (weekday + 6) % 7), undefined, true);
    add(m, nearest(weekday, today, ahead), undefined, true);
  });
  // "This week" on its own could be any part of it, so she asks.
  if (week && monday && !points.length && (week[1] !== 'this' || /\b(all|whole) (of )?(this )?week\b/.test(q))) return eachDay(monday, addDays(monday, 6));
  points.sort((a, b) => a.at - b.at);

  const dates = new Set<string>();
  for (let i = 0; i < points.length; i += 1) {
    const point = points[i]!;
    const next = points[i + 1];
    if (next && /^\s*(to|until|till|til|through|thru|-|–)\s*$/.test(q.slice(point.end, next.at))) {
      let [start, last] = [point.start, next.last];
      if (last < start && next.weekday && ahead) last = addDays(last, 7);
      else if (last < start && point.weekday) start = addDays(start, -7);
      if (start <= last) eachDay(start, last).slice(0, 62).forEach((date) => dates.add(date));
      i += 1;
    } else eachDay(point.start, point.last).slice(0, 62).forEach((date) => dates.add(date));
  }
  const only = points.length === 1 ? points[0]! : null;
  if (only && /\bsince\b/.test(q.slice(0, only.at)) && only.start < today) return eachDay(only.start, today).slice(0, 62);
  const length = q.match(new RegExp(`\\b${NUMBER} (day|week)s?\\b(?! ago)`));
  if (only && only.start === only.last && length && !/\bhalf\b/.test(q)) {
    const days = Math.round(toNumber(length[1]!)) * (length[2] === 'week' ? 7 : 1);
    if (days > 1) return eachDay(only.start, addDays(only.start, Math.min(days, 62) - 1));
  }
  return [...dates].sort();
}

function readTime(q: string): TimeOffDraft['time'] | undefined {
  const hours = q.match(new RegExp(`\\b${NUMBER}(?: and a half)?[ -]?(?:hours?|hrs?|h)\\b`));
  if (hours) return Math.round((toNumber(hours[1]!) + (/and a half/.test(hours[0]) ? 0.5 : 0)) * 60);
  if (/\bhalf (an )?hour\b/.test(q)) return 30;
  if (/\bhalf[- ](a )?(the )?(day|shift)\b|\b(morning|afternoon|arvo)\b/.test(q)) return 'HALF';
  if (/\b(all|whole|full|entire) (the )?(day|shift)\b/.test(q)) return 'SHIFT';
  return undefined;
}

const readKind = (q: string): TimeOffDraft['kind'] | undefined =>
  /\bsick|\bill\b|unwell|call(ed|ing)? (in|out)\b|\bflu\b|covid|gastro|migraine|hospital|injur/.test(q)
    ? 'Sick'
    : /\bleave\b|holiday|vacation|\b(days?|time|week) off\b/.test(q)
      ? 'Leave'
      : undefined;

/** Everyone named as away. Leaves out "not Kai" and whoever covered. */
function readPeople(q: string, team: Stylist[]): TimeOffDraft['people'] {
  if (/\b(everyone|everybody|the whole team|all (of )?(the|my) (team|stylists))\b/.test(q)) return team.map((item) => ({ id: item.id, name: firstNameOf(item.displayName) }));
  return team
    .map((item) => ({ id: item.id, name: firstNameOf(item.displayName) }))
    .filter(({ name }) => {
      const n = name.toLowerCase();
      if (!new RegExp(`\\b${n}\\b`).test(q)) return false;
      return !new RegExp(`\\b(not|instead of) ${n}\\b|\\b${n} (and \\w+ )?(covered|filled in|stepped in|worked)\\b|\\bcovered by ${n}\\b|\\b${n} (is |was )?covering\\b`).test(q);
    });
}

const isAhead = (q: string) =>
  !/\b(has|have|had|'s|was|were) been\b/.test(q) &&
  (/\b(will|won't|going to|tomorrow|next|upcoming|coming)\b|'ll\b/.test(q) || (/\b(is|are|has|taking|takes|isn't|can't)\b|\w's\b/.test(q) && !/\b(was|were|had|did|didn't|called|took|wasn't|yesterday|last|ago)\b/.test(q)));

export const asksSomething = (sentence: string) => !COMMAND.test(sentence) && (sentence.endsWith('?') || QUESTION.test(sentence));

/**
 * Reads time off out of a message. `waiting` is what she has so far, so "Thursday" or "make it half a day" adds to it.
 * Null when the message is about something else.
 */
export function readTimeOff(text: string, team: Stylist[], { waiting = null, person = null, today = utcToday() }: { waiting?: TimeOffDraft | null; person?: Stylist | null; today?: string } = {}): TimeOffDraft | null {
  const sentences = plain(text)
    .replace(DENIAL, ' ')
    .replace(/\b(did you know( that)?|by the way|btw|fyi),?/g, '')
    .split(/(?<=[.?!])\s+|\n+/)
    .map((item) => item.trim())
    .filter(Boolean);
  const told = sentences.filter((item) => !asksSomething(item) && AWAY.test(item) && !NOT_TIME_OFF.test(item) && !HABIT.test(item));
  const all = told.join(' ');
  // "Kai was away Tuesday and Mia was sick yesterday" is two people with a day each, not both on both days.
  const own = all.split(/,\s*|\s+and\s+|\.\s+/).filter((part) => readPeople(part, team).length && readDates(part, today, isAhead(part)).length);
  const q = own.length > 1 ? own[0]! : all;
  const later = own.slice(1).flatMap((part) => readPeople(part, team).map(({ name }) => name));

  if (told.length) {
    const named = readPeople(q, team);
    const onScreen = person && !named.length && SOMEONE.test(q) ? [{ id: person.id, name: firstNameOf(person.displayName) }] : [];
    const people = named.length ? named : onScreen;
    const stranger = text.replace(/[‘’]/g, "'").match(/(?:^|[.,]\s+|\bthat\s+)([A-Z][a-z]+)(?:'s)? (?:was|is|has|had|called|took|didn't|will|won't|went|left|off)\b/)?.[1];
    const unknown = !people.length && stranger && !NOT_NAMES.has(stranger.toLowerCase()) ? stranger : undefined;
    // Without a name it has to be about someone, or any mention of "away" would start this.
    if (!people.length && !unknown && !SOMEONE.test(q) && !COMMAND.test(q)) return null;
    const time = readTime(q);
    return { people, dates: readDates(q, today, isAhead(q)), time: time ?? (EARLY.test(q) ? null : 'SHIFT'), kind: readKind(q) ?? 'Away', unknown, ...(later.length ? { later } : {}) };
  }

  const short = plain(text);
  if (!waiting || asksSomething(short) || short.split(/\s+/).length > 8) return null;
  const people = readPeople(short, team);
  const dates = readDates(short, today, isAhead(short));
  const time = readTime(short);
  const kind = readKind(short);
  if (!people.length && !dates.length && time === undefined && !kind) return null;
  return { people: people.length ? people : waiting.people, dates: dates.length ? dates : waiting.dates, time: time === undefined ? waiting.time : time, kind: kind ?? waiting.kind };
}

/* Answering */

const VERBS = {
  Sick: ['was off sick', 'will be off sick'],
  Leave: ['was on leave', 'will be on leave'],
  Away: ['was away', 'will be away'],
} as const;
const TYPES: Record<TimeOffDraft['kind'], AbsenceType> = { Sick: 'CALL_OUT', Leave: 'ABSENCE', Away: 'ABSENCE' };

const list = (items: string[]) => (items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

/** "on Thu, 24 Dec", or "from Thu, 24 Dec to Sat, 26 Dec". */
function onDates(dates: string[]): string {
  const [first, last] = [dates[0]!, dates[dates.length - 1]!];
  if (dates.length > 2 && dayCount(first, last) === dates.length) return `from ${formatShortDay(first)} to ${formatShortDay(last)}`;
  return `on ${dates.length > 3 ? `${dates.length} days from ${formatShortDay(first)}` : list(dates.map(formatShortDay))}`;
}

const say = (answer: string, more: Partial<StellaReply> = {}): StellaReply => ({ answer, highlights: [], followUps: [], ...more });

/** Asks for what is missing, or reads back what she would note. Nothing is saved here. */
export function offerTimeOff(draft: TimeOffDraft, salon: Salon, canSave: boolean, today = utcToday(), team: Stylist[] = teamOf(salon)): StellaReply {
  if (!canSave) return say('Only an owner or manager can note time off. Ask one of them to tell me.');
  if (!team.length) return say('I can’t see your team yet. Add your numbers first, then tell me who was away.');
  const { people, dates, kind } = draft;
  if (!people.length) {
    return say(`${draft.unknown ? `I can’t see ${draft.unknown} on your team. ` : ''}Who was away?`, { draft, followUps: team.map((item) => firstNameOf(item.displayName)).slice(0, 4) });
  }
  const names = list(people.map(({ name }) => name));
  if (!dates.length) return say(`Which day ${people.length > 1 ? 'were' : 'was'} ${names} away?`, { draft, followUps: ['Today', 'Yesterday'] });
  if (dates.length > MOST_DAYS) return say(`I can note up to ${MOST_DAYS} days at a time. Which dates should I start with?`, { draft: { ...draft, dates: [] } });
  if (dates[dates.length - 1]! > addDays(today, FURTHEST_AHEAD)) return say('I can note time off up to 4 weeks ahead. Tell me again closer to the day.');
  if (draft.time === null) return say(`How many hours did ${names} miss?`, { draft, followUps: ['Half a day', '2 hours'] });

  const { shifts } = recordsBetween(salon, { start: dates[0]!, end: dates[dates.length - 1]! });
  const items: NewAbsence[] = [];
  const known: string[] = [];
  const full: string[] = [];
  let [cut, toMove] = [0, 0];
  for (const { id, name } of people) {
    for (const date of dates) {
      if (salon.absences?.some((item) => item.stylistId === id && item.date === date)) {
        known.push(`${name} ${onDates([date])}`);
        continue;
      }
      const shift = shifts.find((item) => item.stylistId === id && item.date === date);
      const rostered = shift?.availableMinutes ?? rosteredMinutes(salon, id, date);
      const asked = draft.time === 'SHIFT' ? rostered : Math.min(rostered, draft.time === 'HALF' ? Math.round(rostered / 2) : draft.time);
      const booked = shift?.bookedMinutes ?? 0;
      const open = Math.max(0, rostered - booked);
      // A finished day with bookings was partly worked. One still to come has bookings to move.
      const minutes = date > today ? asked : Math.min(asked, open);
      if (minutes < 15) {
        full.push(`${name} ${onDates([date])}`);
        continue;
      }
      if (date > today) toMove += Math.max(0, asked - open);
      else if (minutes < asked) cut += booked;
      items.push({ stylistId: id, stylistName: team.find((item) => item.id === id)!.displayName, type: TYPES[kind], date, minutes, reason: kind });
    }
  }

  const already = known.length ? `I already have ${list(known)}.` : '';
  const busy = full.length ? `${full.length > 1 ? 'These days were' : 'This day was'} fully booked, so there’s no open time to note: ${list(full)}.` : '';
  const next = draft.later?.length ? `Then tell me about ${list(draft.later)}.` : '';
  if (!items.length) return say([already, busy, next.replace('Then tell', 'Now tell')].filter(Boolean).join(' '));

  const minutes = items.reduce((all, item) => all + item.minutes, 0);
  const noted = [...new Set(items.map((item) => item.date))].sort();
  const who = list(people.filter(({ id }) => items.some((item) => item.stylistId === id)).map(({ name }) => name));
  const several = new Set(items.map((item) => item.stylistId)).size > 1;
  const verb = VERBS[kind][noted[0]! > today ? 1 : 0].replace(/^was/, several ? 'were' : 'was');
  const inAll = items.length > 1 ? ' in all' : '';
  const readBack = cut
    ? `${who} had ${hoursText(cut)} booked ${onDates(noted)}. I can note the ${hoursText(minutes)} that ${hoursText(minutes) === '1 hour' ? 'was' : 'were'} open.`
    : `${who} ${verb} ${onDates(noted)}, ${hoursText(minutes)}${inAll}.`;
  const move = toMove >= 15 ? `${hoursText(toMove)} of that ${hoursText(toMove) === '1 hour' ? 'is' : 'are'} already booked, so move those clients first.` : '';
  return say([already, busy, readBack, move, 'Should I note it?', next].filter(Boolean).join(' '), { offer: items, draft });
}

/** Said once it is saved. */
export function notedText(items: NewAbsence[], today = utcToday()): string {
  const dates = [...new Set(items.map((item) => item.date))].sort();
  const names = [...new Set(items.map((item) => firstNameOf(item.stylistName)))];
  const kind = items[0]!.reason as TimeOffDraft['kind'];
  const verb = VERBS[kind][dates[0]! > today ? 1 : 0].replace(/^was/, names.length > 1 ? 'were' : 'was');
  return `Noted. ${list(names)} ${verb} ${onDates(dates)}. I’ll allow for that in utilisation and on the Team page.`;
}

/** One empty day, once the owner says they were away. */
export const absenceFrom = ({ stylistId, stylistName, date, minutes }: EmptyDay): NewAbsence => ({ stylistId, stylistName, type: 'ABSENCE', date, minutes, reason: 'Away' });

/** "Kai wasn't away on Tuesday". Null when nobody says that, or someone else is named instead. */
export function denyTimeOff(text: string, salon: Salon, today = utcToday()): StellaReply | null {
  const q = plain(text);
  if (asksSomething(q) || !NOT_AWAY.test(q)) return null;
  const [person] = readPeople(q, teamOf(salon));
  if (!person) return null;
  const dates = readDates(q, today);
  const found = (salon.absences ?? []).filter((item) => item.stylistId === person.id && (!dates.length || dates.includes(item.date))).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!found) return say(`OK. I have nothing recorded for ${person.name}${dates.length ? ` ${onDates(dates)}` : ''}.`);
  return say(
    `I have ${person.name} down as away ${onDates([found.date])}. ${found.manual ? 'To remove it, open Absences on the Team page and tap Delete.' : 'That came from Phorest, so change it there.'}`,
  );
}

/** "How do I log time off?" */
export function howToNote(text: string, team: Stylist[]): StellaReply | null {
  const q = plain(text);
  if (!/\bhow (do|can|should) (i|we)\b.*\b(log|note|add|record|tell)\b/.test(q) || !/\babsences?\b|\b(time|days?) off\b|\bleave\b|\bwas (away|sick|off)\b/.test(q)) return null;
  return say(`Tell me who and when, such as “${team[0] ? firstNameOf(team[0].displayName) : 'Kai'} was on leave Thursday”. I’ll read it back before I save it.`);
}

export function habitAnswer(text: string, team: Stylist[]): StellaReply | null {
  const q = plain(text);
  if (asksSomething(q) || !HABIT.test(q) || !AWAY.test(q) || NOT_TIME_OFF.test(q) || !readPeople(q, team).length || !/days\b|every (week|sun|mon|tue|wed|thu|fri|sat)/.test(q)) return null;
  return say('I can only note single days. Change a regular day off on the Phorest roster, so it stops counting as open.');
}

/** "Who was away last week?" and "Was Kai off on Tuesday?". Null for any other question. */
export function answerWhoWasAway(
  text: string,
  salon: Salon,
  shown: { start: string; end: string; words: string },
  person: Stylist | null,
  today = utcToday(),
): StellaReply | null {
  const q = plain(text);
  if (!asksSomething(q) || matchKpi(q) || NOT_TIME_OFF.test(q)) return null;
  if (/^(can|could|should|would|why|how come)\b/.test(q)) return null;
  if (!AWAY.test(q) && !/\babsences?\b|\bcall[- ]?outs?\b|\btime off\b|\bwho('s| is| was)? (off|sick|away|missing|on leave)\b|\b(anyone|anybody|who|someone|\w+) (away|off|sick|missing|absent|on leave|call in sick|called in sick|been (away|off|sick|on leave))\b/.test(q)) return null;

  const team = teamOf(salon);
  const named = readPeople(q, team);
  const who = named[0] ?? (person ? { id: person.id, name: firstNameOf(person.displayName) } : null);
  const month = q.match(/\b(last|this) month\b/)?.[1];
  const dates = readDates(/\bthis week\b/.test(q) ? q.replace(/\bthis week\b/, 'all this week') : q, today, isAhead(q) && !/\bbeen\b/.test(q));
  const window = month
    ? { ...(month === 'last' ? resolveRange({ key: 'LAST_MONTH' }, today) : absenceWindow('THIS_MONTH', today)), words: `${month} month` }
    : dates.length
      ? { start: dates[0]!, end: dates[dates.length - 1]!, words: q.match(/\b(last|next|this) week\b/)?.[0] ?? onDates(dates).replace(/^from /, 'from ') }
      : shown;
  const rows = (salon.absences ?? []).filter((item) => item.date >= window.start && item.date <= window.end && (!who || item.stylistId === who.id));
  if (!rows.length) {
    const nothing = who ? `I have no time off recorded for ${who.name} ${window.words}.` : `I have nobody recorded as away ${window.words}.`;
    return say(`${nothing} If someone was, tell me who and when.`);
  }
  const short = dayCount(window.start, window.end) <= 7;
  const [past, next] = [rows.filter((item) => item.date <= today), rows.filter((item) => item.date > today)];
  const sentence = (found: Absence[], verbs?: readonly [string, string]) => {
    const people = groupAway(found);
    return people.length ? `${whoWasAway(people, short, verbs)}, ${hoursText(people.reduce((all, item) => all + item.minutes, 0))}${people.length > 1 ? ' in all' : ''}.` : '';
  };
  const yes = who && /^(was|were|is|has|did|will)\b/.test(q) ? 'Yes.' : '';
  return say([yes, sentence(past), sentence(next, ['will be away', 'will be away'])].filter(Boolean).join(' '), {
    followUps: past.length && !who ? ['What should we do about utilisation this week?'] : [],
  });
}

const YES = /^(yes|yep|yeah|yup|sure|ok|okay|correct|right|save|save it|note it|please do|do it|go ahead|yes please|yes,? (note|save) it|that's right|she was|he was|they were)[.! ]*$/;
const NO = /^(no|nope|nah|not now|no thanks|cancel|don't|stop|never ?mind|leave it|no,? (they|she|he) (wasn't|weren't)|forget it)[.! ]*$/;
/** A typed yes or no to what she just asked. */
export function yesOrNo(text: string): 'yes' | 'no' | null {
  const q = plain(text);
  return YES.test(q) ? 'yes' : NO.test(q) ? 'no' : null;
}
