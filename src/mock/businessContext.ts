import { contextSteps, optionLabel } from '../lib/businessContext';
import { DEFAULT_PULSE_RANGE, addDays, startOfWeek, utcToday } from '../lib/dates';
import { formatDate, formatGoal, formatValue } from '../lib/format';
import type { BusinessAnswers, Goal, KpiKey, KpiUnit, Salon } from '../lib/types';
import { mockDashboardForRange, mockKpiBreakdown } from './fixtures';
import { MOVES } from './quests';
import { mockRankings } from './stylists';

export interface CatalogItem {
  name: string;
  kind: 'SERVICE' | 'RETAIL';
  sold: number;
}

export interface TargetChoice {
  value: number | string;
  label: string;
  detail?: string;
}

/** How a priority is measured, where it stands now, and targets worth offering. */
export interface TargetPlan {
  /** "Weekly revenue", for the number field and the read. */
  label: string;
  hint: string;
  choices: TargetChoice[];
  /** Null when the answer is a milestone rather than a number. */
  unit: KpiUnit | null;
  max?: number;
  now: number | null;
  /** What Stella would aim for, and why. */
  suggested: { value: number | null; why: string };
  show: (value: number) => string;
}

export interface ContextRead {
  headline: string;
  priority: string;
  target: {
    label: string;
    now: string | null;
    goal: string | null;
    /** With "a week", for a sentence. */ goalText: string | null;
    by: string;
    why: string | null;
    milestone: boolean;
  };
  obstacle: string;
  move: { title: string; detail: string };
  roles: Array<{ label: string; value: string }>;
  serviceNote: string;
  meaning: Array<{ label: string; text: string }>;
}

const WEEKS = 4;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function lastWeeks(salon: Salon) {
  const monday = startOfWeek(utcToday());
  return mockKpiBreakdown(salon.id, 'REVENUE', DEFAULT_PULSE_RANGE, { start: addDays(monday, -7 * WEEKS), end: addDays(monday, -1) }, salon);
}

/** Everything sold in the last four full weeks, most sold first. Empty until a booking system or report is added. */
export function salonCatalog(salon: Salon): CatalogItem[] {
  const items = new Map<string, CatalogItem>();
  for (const line of lastWeeks(salon).transactions.flatMap((bill) => bill.lines)) {
    const item = items.get(line.name) ?? { name: line.name, kind: line.kind, sold: 0 };
    item.sold += line.quantity ?? 1;
    items.set(line.name, item);
  }
  return [...items.values()].sort((a, b) => b.sold - a.sold);
}

/** Each of the last eight full weeks, latest first. */
function weeklyValues(salon: Salon, key: KpiKey): number[] {
  const monday = startOfWeek(utcToday());
  return Array.from({ length: 8 }, (_, i) => {
    const start = addDays(monday, -7 * (i + 1));
    const data = mockDashboardForRange(salon.id, { key: 'CUSTOM', customStart: start, customEnd: addDays(start, 6) }, salon);
    return data.kpis.find((kpi) => kpi.key === key)?.value ?? null;
  }).filter((value): value is number => value !== null);
}

interface Measure {
  key: KpiKey;
  label: string;
  per: string;
  /** Two steps up: a share of the current number, or points for a percentage. */
  steps: [number, number];
}

const MEASURES: Record<string, Measure> = {
  revenue: { key: 'REVENUE', label: 'Weekly revenue', per: ' a week', steps: [5, 10] },
  clients: { key: 'NEW_CLIENTS', label: 'New clients a week', per: ' a week', steps: [15, 30] },
  retention: { key: 'NEW_CLIENT_RETENTION', label: 'New-client retention', per: '', steps: [3, 6] },
  fill: { key: 'UTILISATION', label: 'Utilisation', per: '', steps: [3, 6] },
  retail: { key: 'RETAIL_PERCENTAGE', label: 'Retail share of sales', per: '', steps: [1, 2] },
};

const UNITS: Partial<Record<KpiKey, KpiUnit>> = { REVENUE: 'currency', NEW_CLIENTS: 'count' };

const MILESTONES: TargetChoice[] = [
  { value: 'hire', label: 'Hire another team member' },
  { value: 'chair', label: 'Add a chair or treatment room' },
  { value: 'services', label: 'Launch a new service' },
  { value: 'location', label: 'Open another location' },
];

export function targetPlan(salon: Salon, priority: string | undefined, goals: Goal[]): TargetPlan {
  const money = (value: number) => formatGoal(value, 'currency', salon.currency);

  if (priority === 'expand') {
    return {
      label: 'Milestone',
      hint: 'Pick the one to reach in 90 days.',
      choices: MILESTONES,
      unit: null,
      now: null,
      suggested: { value: null, why: 'Work out what each option costs a month, then pick the one your current bookings can already pay for.' },
      show: String,
    };
  }

  if (priority === 'team') {
    const team = mockRankings(salon, { key: 'LAST_WEEK' }, 'PREVIOUS').items;
    const size = team.length;
    const now = size ? team.filter((row) => row.goal !== null && row.revenue >= row.goal).length : null;
    const show = (value: number) => (size ? `${value} of ${size}` : formatValue(value, 'count'));
    const next = now === null ? null : Math.min(size, now + 1);
    return {
      label: 'Stylists reaching their goal',
      hint: now === null ? 'How many stylists should reach their weekly goal?' : `${show(now)} stylists reached their revenue goal last week.`,
      choices:
        now === null
          ? []
          : [...new Set([next ?? size, size])].map((value) => ({
              value,
              label: value === size ? `All ${size} stylists` : `${show(value)} stylists`,
              detail: value === now ? 'Keep it there' : `${value - now} more than last week`,
            })),
      unit: 'count',
      max: size || undefined,
      now,
      suggested: {
        value: next,
        why:
          now === null
            ? 'Add your numbers and I can see who is close to goal.'
            : now === size
              ? 'Everyone is there now, so the aim is to hold it.'
              : 'One more person at goal is a clear next step.',
      },
      show,
    };
  }

  if (priority === 'profit' || priority === 'costs') {
    const profit = priority === 'profit';
    return {
      label: profit ? 'Profit margin' : 'Monthly savings',
      hint: profit ? 'The profit margin you want to reach.' : 'How much to take off your monthly costs.',
      choices: [],
      unit: profit ? 'percent' : 'currency',
      max: profit ? 100 : undefined,
      now: null,
      suggested: { value: null, why: 'I can’t see your costs yet. Start with last month’s total, and we can set a number from there.' },
      show: (value) => (profit ? formatGoal(value, 'percent') : `${money(value)} a month`),
    };
  }

  const measure = MEASURES[priority ?? ''] ?? MEASURES.revenue!;
  const unit = UNITS[measure.key] ?? 'percent';
  const show = (value: number) => `${formatGoal(value, unit, salon.currency)}${measure.per}`;
  const weeks = weeklyValues(salon, measure.key);
  if (!weeks.length) {
    return {
      label: measure.label,
      hint: 'What should an average week look like?',
      choices: [],
      unit,
      max: unit === 'percent' ? 100 : undefined,
      now: null,
      suggested: { value: null, why: 'Add your numbers and I can suggest one from your own weeks.' },
      show,
    };
  }

  const recent = weeks.slice(0, WEEKS);
  const round = (value: number) => (unit === 'currency' ? Math.round(value / 100) * 100 : Math.round(value));
  const mean = recent.reduce((sum, value) => sum + value, 0) / recent.length;
  const now = unit === 'percent' ? Math.round(mean * 10) / 10 : Math.round(mean);
  const best = Math.max(...weeks);
  const above = (value: number) => (round(value) > now ? round(value) : now + (unit === 'currency' ? 100 : 1));
  const suggested = above((now + best) / 2);

  const goal = goals.find((row) => row.kpi === measure.key)?.weeklyTarget;
  const choices: TargetChoice[] = measure.steps.map((step) => {
    const value = above(unit === 'percent' ? now + step : now * (1 + step / 100));
    const more = unit === 'percent' ? `${Math.round((value - now) * 10) / 10} points more` : unit === 'count' ? `${value - now} more a week` : `${step}% more`;
    return { value, label: show(value), detail: more };
  });
  if (goal && goal > now) {
    const same = choices.find((choice) => choice.value === goal);
    if (same) same.detail = 'Your weekly goal in Pulse';
    else choices.push({ value: goal, label: show(goal), detail: 'Your weekly goal in Pulse' });
  }

  return {
    label: measure.label,
    hint: `${measure.label.replace(' a week', '')} averaged ${show(now)} over the last four weeks.`,
    choices: choices.filter((choice, i) => choices.findIndex((other) => other.value === choice.value) === i).sort((a, b) => Number(a.value) - Number(b.value)),
    unit,
    max: unit === 'percent' ? 100 : undefined,
    now,
    suggested: { value: suggested, why: `Your best week of the last eight was ${show(best).replace(' a week', '')}. This is about halfway there from your average.` },
    show,
  };
}

const POSITION: Record<string, { name: string; text: string }> = {
  affordable: { name: 'An affordable salon', text: 'Volume matters most. Full chairs beat higher prices.' },
  mid: { name: 'A mid-market salon', text: 'You sit between price and prestige, so good service is what brings people back.' },
  premium: { name: 'A premium salon', text: 'Protect your price. Add value before you discount.' },
  luxury: { name: 'A luxury salon', text: 'Clients pay for the experience. Fewer, longer visits suit you better than filling every gap.' },
  niche: { name: 'A specialist salon', text: 'Being known for one thing brings the right clients. Say it everywhere.' },
};

const TEAM: Record<string, { name: string; label: string; text: string }> = {
  commission: { name: 'with a commission team', label: 'Commission', text: 'A bigger bill also lifts your team’s pay, so extras are an easy conversation.' },
  hourly: { name: 'with an hourly or salaried team', label: 'Hourly or salary', text: 'Wages stay the same on quiet days, so empty chairs cost you most.' },
  rental: { name: 'with rented chairs', label: 'Chair rental', text: 'Your income is rent. Keeping chairs let matters more than each stylist’s sales.' },
  mix: { name: 'with mixed team pay', label: 'Mixed pay', text: 'People earn in different ways, so compare each with their own goal, not with each other.' },
  solo: { name: 'run by you alone', label: 'Owner-operator', text: 'Your hours are the limit, so the value of each hour matters most.' },
};

function list(names: string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** Stella's note on how popular, signature, profitable and wanted services line up. The most useful one wins. */
function serviceNote(signature: string | undefined, sellMore: string[], margins: string[], popular: string | undefined): string {
  const both = sellMore.filter((name) => margins.includes(name));
  if (both.length) return `Lead with ${list(both)}. You want to sell more, and the margin is there.`;
  if (sellMore.length && margins.length) return `${list(sellMore)} ${sellMore.length > 1 ? 'aren’t' : 'isn’t'} among your best margins. Check the price before you push.`;
  if (sellMore.length) return `Find the margin on ${list(sellMore)} before you push. More sales only help if you keep some of it.`;
  if (signature && margins.includes(signature)) return `${signature} is both your name and your margin. Give it your best hours.`;
  if (signature && popular && signature !== popular) return `${popular} brings people in. ${signature} is what they should remember, so mention it at every visit.`;
  if (margins.length) return `${list(margins)} ${margins.length > 1 ? 'leave' : 'leaves'} you the most from each sale, so start there.`;
  return 'Start with your margins. Once you know them, it is clear what to sell more of.';
}

function obstacleRead(salon: Salon, answers: BusinessAnswers): { text: string; move: { title: string; detail: string } } {
  const { obstacle, team } = answers;
  const best = answers.margins?.[0] ?? answers.signature?.[0];
  const data = mockDashboardForRange(salon.id, { key: 'LAST_WEEK' }, salon);
  const value = (key: KpiKey) => {
    const kpi = data.kpis.find((row) => row.key === key);
    return kpi && kpi.value !== null ? `${kpi.label}: ${formatGoal(kpi.value, kpi.unit, data.currency)} last week.` : null;
  };

  if (obstacle === 'demand') {
    const sales = new Map<number, number>();
    for (const bill of lastWeeks(salon).transactions) {
      const day = new Date(bill.date).getUTCDay();
      sales.set(day, (sales.get(day) ?? 0) + bill.total);
    }
    const quietest = [...sales].sort((a, b) => a[1] - b[1])[0];
    return {
      text: 'You need more people through the door, so start where there is most room.',
      move: quietest
        ? { title: `Fill ${WEEKDAYS[quietest[0]]} first`, detail: 'Your quietest day over the last four weeks.' }
        : { title: 'Fill your quietest day', detail: 'Pick one day and offer it to regulars.' },
    };
  }
  if (obstacle === 'retention')
    return { text: 'Clients you already have are the quickest win.', move: { title: MOVES.REBOOKING_RATE, detail: value('REBOOKING_RATE') ?? 'Before each client leaves.' } };
  if (obstacle === 'capacity')
    return {
      text: 'With little room to add visits, each one has to be worth more.',
      move: { title: `Keep peak hours for ${best ?? 'your best-paid service'}`, detail: value('UTILISATION') ?? 'Move shorter visits to quiet times.' },
    };
  if (obstacle === 'costs')
    return { text: 'Sales alone won’t fix this. Look at what goes out first.', move: { title: 'List your five biggest monthly costs', detail: 'Then pick one to bring down.' } };
  if (obstacle === 'team') {
    if (team === 'rental')
      return {
        text: 'Your renters run their own books, so help works better than targets.',
        move: { title: 'Ask each renter what would fill their chair', detail: 'One short chat each this week.' },
      };
    const behind = mockRankings(salon, { key: 'LAST_WEEK' }, 'PREVIOUS')
      .items.filter((row) => row.goal)
      .sort((a, b) => a.revenue / a.goal! - b.revenue / b.goal!)[0];
    return {
      text: 'Lift the person furthest from goal and the whole week moves.',
      move: behind
        ? { title: `Sit down with ${behind.stylist.displayName.split(' ')[0]} this week`, detail: `At ${Math.floor((behind.revenue / behind.goal!) * 100)}% of goal last week.` }
        : { title: 'Have one short chat with each stylist', detail: 'Agree one goal each for the week.' },
    };
  }
  if (obstacle === 'marketing')
    return { text: 'Word of mouth costs nothing, and happy clients do it best.', move: { title: MOVES.NEW_CLIENTS, detail: value('NEW_CLIENTS') ?? 'Ask at checkout this week.' } };
  if (obstacle === 'visibility')
    return { text: 'Two minutes in Pulse each Monday covers most of this.', move: { title: 'Check Pulse on Monday morning', detail: 'Start with the number furthest from goal.' } };

  const key = MEASURES[answers.priority ?? '']?.key;
  return {
    text: answers.obstacleOther ? `You said: ${answers.obstacleOther.replace(/[.!?]*$/, '.')}` : '',
    move: key
      ? { title: MOVES[key], detail: value(key) ?? 'A first step towards your goal.' }
      : { title: 'Pick one thing you can change this week', detail: 'Small and finished beats big and planned.' },
  };
}

/** The target in words: the owner's own, or the one Stella suggests. Null when there is nothing to base one on. */
export function targetText(plan: TargetPlan, target: BusinessAnswers['target']): string | null {
  const value = target ?? plan.suggested.value;
  if (value === null) return null;
  return typeof value === 'number' ? plan.show(value) : (plan.choices.find((choice) => choice.value === value)?.label ?? value);
}

/** What Stella makes of the answers, beside the salon's own bookings. */
export function readContext(salon: Salon, answers: BusinessAnswers, goals: Goal[], finishedOn: string): ContextRead {
  const plan = targetPlan(salon, answers.priority, goals);
  const popular = salonCatalog(salon).find((item) => item.kind === 'SERVICE');
  const signature = answers.signature?.[0];
  const position = POSITION[answers.position ?? ''] ?? POSITION.mid!;
  const team = TEAM[answers.team ?? ''] ?? TEAM.mix!;
  const { text, move } = obstacleRead(salon, answers);
  const goalText = targetText(plan, answers.target);
  // The label already says how often.
  const short = (text: string) => text.replace(/ a (week|month)$/, '');
  const priorityStep = contextSteps(answers).find((step) => step.id === 'priority');

  return {
    headline: `${position.name} ${team.name}${signature ? `, known for ${signature}` : ''}.`,
    priority: priorityStep && answers.priority ? optionLabel(priorityStep, answers.priority) : '',
    target: {
      label: plan.label,
      now: plan.now === null ? null : short(plan.show(plan.now)),
      goal: goalText && short(goalText),
      goalText,
      by: formatDate(addDays(finishedOn, 90)),
      why: answers.target === null ? plan.suggested.why : null,
      milestone: plan.unit === null,
    },
    obstacle: text,
    move,
    roles: [
      ...(popular ? [{ label: 'Most booked', value: popular.name }] : []),
      { label: 'Signature', value: signature ?? 'Not yet' },
      { label: 'Best margin', value: answers.margins?.length ? list(answers.margins) : 'Not sure yet' },
      { label: 'Sell more', value: answers.sellMore?.length ? list(answers.sellMore) : 'No preference' },
    ],
    serviceNote: serviceNote(signature, answers.sellMore ?? [], answers.margins ?? [], popular?.name),
    meaning: [
      {
        label: answers.position === 'niche' && answers.niche ? answers.niche : position.name.replace(/^An? | salon$/g, '').replace(/^./, (letter) => letter.toUpperCase()),
        text: position.text,
      },
      { label: team.label, text: team.text },
    ],
  };
}

/** Stella's answer to "How is my 90-day goal going?" */
export function goalAnswer(read: ContextRead): { answer: string; highlights: Array<{ label: string; value: string }> } {
  const { now, goal, goalText, by, why, label } = read.target;
  const aim = goal
    ? now
      ? `You are at ${now} and aiming for ${goalText} by ${by}.`
      : read.target.milestone && goalText
        ? `Your goal is to ${goalText.replace(/^./, (letter) => letter.toLowerCase())} by ${by}.`
        : `You are aiming for ${goalText} by ${by}.`
    : `Your priority is to ${read.priority.toLowerCase()} by ${by}, but it has no number yet. ${why ?? ''}`;
  return {
    answer: [aim.trim(), read.obstacle, `Next: ${read.move.title}.`].filter(Boolean).join(' '),
    highlights: [...(now ? [{ label: `${label} now`, value: now }] : []), ...(goal ? [{ label: 'Goal', value: goal }] : [])],
  };
}

export const GOAL_QUESTION = 'How is my 90-day goal going?';
