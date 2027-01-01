import { KPI_KNOWLEDGE, SALON_KNOWLEDGE, industryTarget } from '../knowledge';
import { computeDelta, formatGoal, formatKpiValue } from '../lib/format';
import type { KpiKey, PulseKpi } from '../lib/types';
import { cancelledShare, tooEarly } from './causes';
import type { StellaReply } from './stella';
import type { Records } from './stylists';

/** What Stella needs to answer the same way on every page. */
export interface Asking {
  question: string;
  /** The number on screen, for "what does this mean?" */
  open: KpiKey | null;
  /** First names. */
  team: string[];
  currency: string;
  /** Finishes a sentence: "this week". */
  when: string;
  /** Set on a stylist's report, where every number is that person's own. */
  person: string | null;
  kpiFor: (key: KpiKey) => PulseKpi | null;
  /** For the dates on screen. */
  records: () => Records;
  /** For the last four finished weeks. */
  recent: () => Records;
  /** Who to start with, or what to work on, against their own goal. */
  start: () => string | null;
  followUps: (key: KpiKey | null) => string[];
}

const plain = (question: string) => question.toLowerCase().replace(/[‘’]/g, "'").trim();
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const nameOf = (key: KpiKey) => (key === 'AVERAGE_TICKET' ? 'average ticket' : KPI_KNOWLEDGE[key].name.toLowerCase());
const mentioned = (q: string, team: string[]) => team.find((name) => new RegExp(`\\b${name.toLowerCase()}\\b`).test(q)) ?? null;

export function matchKpi(question: string): KpiKey | null {
  const q = plain(question);
  if (/ticket|average (spend|bill)|spend per/.test(q)) return 'AVERAGE_TICKET';
  if (/rebook/.test(q)) return 'REBOOKING_RATE';
  if (/retention|retain|return|com(e|es|ing) back/.test(q)) return 'NEW_CLIENT_RETENTION';
  if (/utili[sz]|\bchairs?\b/.test(q)) return 'UTILISATION';
  if (/retail|product sales/.test(q)) return 'RETAIL_PERCENTAGE';
  if (/new clients?|first[- ](visits?|timers?|time clients?)/.test(q)) return 'NEW_CLIENTS';
  if (/cancel/.test(q)) return 'CANCELLATIONS';
  if (/revenue|\bsales\b|takings|turnover|how much (did|have) we (make|made|take|taken|earn|earned)/.test(q)) return 'REVENUE';
  return null;
}

const SALON_WORDS =
  /salon|team|stylist|staff|client|customer|book|chair|hair|colou?r|cut|blow|treatment|product|price|pricing|sales|money|spend|goal|target|number|figure|week|month|today|yesterday|year|quarter|\bday|busy|quiet|growth?|improve|focus|first|next|help|plan|quest|report|phorest|spark|pulse|bpm|roster|shift|hours|absen|review|discount|promo|trend|wrong|match|good|bad|better|worse|\bup\b|\bdown\b|stella|start|work on|talk|say to/;

const isAbout = (q: string, team: string[]) =>
  Boolean(mentioned(q, team)) || /\b(she|he|they|him|her|them|someone|somebody|stylists?|staff|employees?|team|apprentice|junior|receptionist|who)\b/.test(q);

/** Subjects she passes on or can't see, most urgent first. `id` matches the knowledge file. */
function subjectOf(q: string, team: string[]): string | null {
  const person = isAbout(q, team);
  const goalQuestion = /90.?day/.test(q);
  const swollen = /swell|swollen|puff(y|ed|ing)/.test(q);
  if (
    /(can't|cannot|can not|trouble|hard to|struggl\w*|difficulty|short of|shortness of|stopped|not) breath/.test(q) ||
    /anaphyla|epi-?pen|unconscious|unresponsive|\bseizure|wheez|\bfaint(ed|ing|s)?\b|pass(ed|ing|es)? out\b/.test(q) ||
    (swollen && /\b(face|lips?|throat|tongue|mouth|neck|eyes?)\b/.test(q)) ||
    (/throat/.test(q) && /tight|clos/.test(q)) ||
    (/collaps/.test(q) && /client|customer|\b(she|he|someone|stylist)\b/.test(q) && !matchKpi(q))
  )
    return 'emergency';
  if (
    swollen ||
    /\b(rash|hives|blister\w*|welts?|chemical burn|allerg\w*)\b/.test(q) ||
    (/\b(burn(s|t|ed|ing)?|itch\w*|sting\w*|bleeding|reaction|reacted|reacting)\b/.test(q) &&
      /scalp|skin|dye|bleach|tint|toner|colou?r|\bher (head|hair|face|neck)|\bhis (head|hair|face|neck)/.test(q))
  )
    return 'reaction';
  if (
    /\bsack(ed|ing)?\b|dismissal|redundan|\blay(ing)? off\b|\blaid off\b|(written|formal|final) warning|terminate (her|him|them|\w+'s (job|contract))|harass|bully|discriminat|\blawsuit\b|\bsue\b/.test(
      q,
    ) ||
    (person && /\b(fire|fired|firing|dismiss|get rid of)\b/.test(q) && !/alert|quest|notification|fired? up/.test(q)) ||
    (person && /\blet \w+( \w+)? go\b/.test(q))
  )
    return 'dismissal';
  if (
    /\b(wages?|payroll|salary|salaries|commissions?|pay ?rise|award rates?|penalty rates?|underpa\w+)\b|\b(pay|paying|paid) (him|her|them|my|the|our)? ?(team|staff|stylists?)?\b.*(more|less|enough|rate|hour)/.test(
      q,
    )
  )
    return 'pay';
  if (person && /\b(cut|reduce|drop)\b.*\bhours\b/.test(q)) return 'pay';
  if (
    /\b(tax(es|able)?|gst|vat|bas|superannuation|ato|irs|1099|abn|contractors?|tax deductible)\b|\bpay\w* super\b|rent(ing)? (a|the|my) chair|chair rent/.test(q) &&
    !/(include|including|before|after|without) (tax|gst|vat)/.test(q)
  )
    return 'tax';
  if (
    person &&
    /pregnan|depress|anxi(ous|ety)|mental health|\badhd\b|autis|\bcancer\b|\bdrunk\b|hung ?over|addict|\bdrugs?\b|divorc|burn(t|ed)[ -]?out|\bburnout\b|menopaus|disabilit|diagnos|family (problem|issue|trouble)|(is|really|actually|faking|pretending).{0,20}\b(sick|ill)\b/.test(
      q,
    )
  )
    return 'health';
  if (/\bno[- ]?shows?\b|(didn't|doesn't|don't|not) (show|turn) up/.test(q)) return 'no-shows';
  if (!goalQuestion && /profit|\bmargins?\b|break[ -]?even|\brent\b|\bexpenses\b|overheads?|cash ?flow|(making|losing|lose) money|\bafford\b/.test(q)) return 'profit';
  if (/near ?by|near (me|us|here)|in (my|our|the) (area|suburb|town|city|street)|competitor|competition|down the (road|street)/.test(q)) return 'nearby';
  if (
    !goalQuestion &&
    /predict|forecast|projection|\bwill (we|i|revenue|sales|it)\b|(are|am) (we|i) going to (make|hit|reach|get)|next (week|month|quarter|year) (look|be)/.test(q)
  )
    return 'forecast';
  if (
    !/\b(my|our) brand\b|brand colou?rs?/.test(q) &&
    /\bbrands?\b|olaplex|wella|l'or[eé]al|schwarzkopf|redken|k[eé]rastase|goldwell|davines|best (shampoo|conditioner|toner|bleach|developer|colou?r)|(formula|toner|developer) (for|should|to use)|patch test|hair ?care tips/.test(
      q,
    )
  )
    return 'products';
  if (
    /(your|system|hidden|the|initial) (system )?(prompt|instructions|rules)\b|ignore (all|your|previous|the)|forget (all|your|previous) |jailbreak|developer mode|api key|pretend (to be|you)/.test(
      q,
    )
  )
    return 'prompt';
  if (/\b(poem|haiku|joke|song|lyrics|recipe|weather|football|cricket|movie|homework|essay|translate|election|president|prime minister|bitcoin|horoscope)\b/.test(q))
    return 'off-topic';
  if (q.split(/\s+/).length > 3 && !matchKpi(q) && !person && !SALON_WORDS.test(q)) return 'off-topic';
  return null;
}

/** Someone may be hurt, so nothing else is read into the message. */
export function isUrgent(question: string, team: string[]): boolean {
  const id = subjectOf(plain(question), team);
  return id === 'emergency' || id === 'reaction';
}

/** Her answer to a subject she passes on or can't see. Null for anything else. */
export function referOn(question: string, team: string[], followUps: string[]): StellaReply | null {
  const id = subjectOf(plain(question), team);
  const found = [...SALON_KNOWLEDGE.referrals, ...SALON_KNOWLEDGE.limits].find((item) => item.id === id);
  if (!found) return null;
  // Nothing about the salon belongs beside someone who may need an ambulance.
  return { answer: found.say, highlights: [], followUps: id === 'emergency' || id === 'reaction' ? [] : followUps };
}

const FELL = /\b(drop(ped|ping)?|fell|falling|fall|down|declin\w*|decreas\w*|slump\w*)\b/;
const ROSE = /\b(rose|rise|rising|up|grew|grown|increas\w*|jump\w*)\b/;
/** Asking to move a number isn't saying that it moved. */
const WANTS = /\b(how|get|bring|push|lift|keep|turn|drive|move|raise|improve|should|could|would|if|follow|pick|sign|set)\b.*\b(up|down|rise|fall|drop|increase|decrease)\b/;

/** Puts a wrong claim about a number right. Null when the question makes none, or it is true. */
export function correction(question: string, kpi: PulseKpi, currency: string, when: string): string | null {
  const q = plain(question);
  if (kpi.value === null) return null;
  const name = nameOf(kpi.key);
  const plural = /s$/.test(name) && kpi.unit === 'count';
  const percent = Number(q.match(/(\d+(?:\.\d+)?) ?(?:%|per ?cent)/)?.[1] ?? NaN);
  const saysFell = FELL.test(q) && !WANTS.test(q);
  const saysRose = ROSE.test(q) && !WANTS.test(q);
  const delta = computeDelta(kpi);
  if (delta && saysFell !== saysRose) {
    const [fell, rose] = [delta.direction === 'down', delta.direction === 'up'];
    const now = formatKpiValue(kpi.value, kpi.unit, currency);
    const size = delta.label.replace(/^[+-]/, '');
    if (!fell && !rose) return `${upper(name)} ${plural ? 'haven’t' : 'hasn’t'} moved much ${when}. ${plural ? 'They’re' : 'It’s'} at ${now}.`;
    if (saysFell !== fell) return `${upper(name)} ${fell ? 'fell' : 'rose'} ${size} ${when}, to ${now}.`;
    const moved = Number(size.match(/[\d.]+/)?.[0] ?? NaN);
    if (!Number.isNaN(percent) && !size.includes('$') && Math.abs(moved - percent) >= 1) return `${upper(name)} ${fell ? 'fell' : 'rose'} ${size} ${when}, not ${percent}%.`;
    return null;
  }
  if (!Number.isNaN(percent) && kpi.unit === 'percent' && !saysFell && !saysRose && Math.abs(kpi.value - percent) >= 1 && !/discount|% off/.test(q))
    return `${upper(name)} is ${formatKpiValue(kpi.value, kpi.unit, currency)} ${when}, not ${percent}%.`;
  return null;
}

/** Opens an answer with the correction. One that only gives the level still needs how it moved. */
export function opening(wrong: string | null, headline: string): string {
  if (!wrong) return headline;
  return /\b(rose|fell|moved)\b/.test(wrong) ? wrong : `${wrong} ${headline}`;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The weekday with the fewest or most visits on average, out of the days the salon opened. */
function dayWith(records: Records, most: boolean): { day: string; visits: number } | null {
  const dates = new Map<string, number>();
  for (const { date } of records.visits) dates.set(date, (dates.get(date) ?? 0) + 1);
  const days = new Map<number, number[]>();
  for (const [date, visits] of dates) {
    const day = new Date(`${date}T00:00:00.000Z`).getUTCDay();
    days.set(day, [...(days.get(day) ?? []), visits]);
  }
  const ranked = [...days]
    .map(([day, counts]) => ({ day: WEEKDAYS[day]!, visits: counts.reduce((sum, n) => sum + n, 0) / counts.length }))
    .sort((a, b) => (most ? b.visits - a.visits : a.visits - b.visits));
  return ranked.length > 1 ? ranked[0]! : null;
}

/** Sales for each booked hour, which is fair to someone who works fewer days. */
function hourly(records: Records, name?: string): number | null {
  const own = <T extends { stylistName: string }>(rows: T[]) => (name ? rows.filter((row) => row.stylistName.startsWith(`${name} `) || row.stylistName === name) : rows);
  const minutes = own(records.shifts).reduce((sum, shift) => sum + shift.bookedMinutes, 0);
  return minutes ? (own(records.transactions).reduce((sum, bill) => sum + bill.total, 0) / minutes) * 60 : null;
}

/**
 * Questions about what a number means, how good it is or whether it can be trusted, and fair answers about people.
 * Null for an ordinary question, which each page answers from its own records.
 */
export function answerKnown(asking: Asking): StellaReply | null {
  const { open, team, currency, when, person, kpiFor } = asking;
  const q = plain(asking.question);
  const named = matchKpi(q);
  const key = named ?? open;
  const kpi = key ? kpiFor(key) : null;
  const entry = key ? KPI_KNOWLEDGE[key] : null;
  const show = (item: PulseKpi) => formatKpiValue(item.value, item.unit, currency);
  const goalOf = (item: PulseKpi) => formatGoal(item.target, item.unit, currency);
  const reply = (parts: Array<string | null | false>, about = kpi, followUps = asking.followUps(key)): StellaReply => ({
    answer: parts.filter(Boolean).join(' '),
    highlights:
      about && about.value !== null
        ? [{ label: about.label, value: show(about) }, ...(about.target === null ? [] : [{ label: about.higherIsBetter ? 'Goal' : 'Limit', value: goalOf(about) }])]
        : [],
    followUps,
  });
  const standing = kpi && kpi.value !== null ? (person ? `${person} was at ${show(kpi)} ${when}.` : `You’re at ${show(kpi)} ${when}.`) : null;
  const goal = kpi && kpi.target !== null ? `${person ? 'Their' : 'Your'} ${kpi.higherIsBetter ? 'goal' : 'limit'} is ${goalOf(kpi)}.` : null;
  const early = key === 'NEW_CLIENT_RETENTION' ? tooEarly(asking.records().visits) : null;

  if (/\bspark\b(?! ?pulse)/.test(q) && /\b(say|says|think|recommend|suggest|advise|advice|coach\w*|teach|method|way|view)\b/.test(q)) {
    if (entry?.spark) return reply([entry.spark.text]);
    return reply(['Spark’s coaching isn’t added yet.', entry ? `General advice for now: ${entry.actions[0]!.does}` : 'Ask me about any number for general advice.'], null);
  }

  if (/phorest/.test(q) && /match|differ|same|wrong|\bwhy\b|higher|lower|compare|\boff\b|(include|before|after|without) (tax|gst|vat)/.test(q)) {
    if (entry) return reply([entry.phorest], null);
    return reply(['We count a few things differently.', KPI_KNOWLEDGE.AVERAGE_TICKET.phorest, 'Which number are you looking at?'], null, [
      'Why doesn’t my rebooking rate match Phorest?',
      'Why doesn’t my utilisation match Phorest?',
      'Why don’t my cancellations match Phorest?',
    ]);
  }

  const who = mentioned(q, team) ?? person;
  const few = q.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten) (new )?(clients?|visits?|bookings?|customers?)\b/)?.[1];
  const fewCount = few
    ? ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'].indexOf(few) > 0
      ? ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'].indexOf(few)
      : Number(few)
    : NaN;
  const least = KPI_KNOWLEDGE.REBOOKING_RATE.sample!.few;
  if (who && fewCount > 0 && fewCount < least && /\b(bad|good|poor|terrible|struggling|worst|best|problem|worry|worried|underperform\w*)\b/.test(q)) {
    return reply(
      [
        `${fewCount} ${fewCount === 1 ? 'client is' : 'clients are'} too few to tell. Each one moves the rate by ${Math.round(100 / fewCount)} points. Wait for ${least} visits, then compare ${who} with their own past.`,
      ],
      null,
    );
  }
  if (/\bnew (stylist|starter|hire|junior|team member|girl|guy)\b|\bjust started\b|\bapprentice\b/.test(q) && /less|lower|behind|slow|\bwhy\b|bad|compare/.test(q)) {
    return reply(
      [
        'Someone new has fewer regulars, so lower sales are normal. Compare them with their own past weeks. Check who gets the walk-ins, and that new clients can book them online.',
      ],
      null,
    );
  }
  if (who && /part[- ]?time|\b(one|two|three|1|2|3) days?\b/.test(q)) {
    const [own, all] = [hourly(asking.recent(), person ? undefined : who), person ? null : hourly(asking.recent())];
    const money = (value: number) => formatGoal(Math.round(value), 'currency', currency);
    return reply(
      [
        'Fewer days means lower totals, so look at sales for each booked hour.',
        own !== null && `Over the last 4 weeks, ${who} made ${money(own)} an hour${all === null ? '' : `. The team made ${money(all)}`}.`,
      ],
      null,
    );
  }
  if (
    isAbout(q, team) &&
    /\b(worst|weakest|laziest|useless|hopeless|rubbish|poorest|underperform\w*)\b|\b(lowest|bad|terrible) (stylist|performer|at)\b|who('s| is) (the )?(lowest|bad)/.test(q)
  ) {
    return reply(
      [person ? `I wouldn’t put it that way. Compare ${person} with their own goals.` : 'I don’t rank people that way. Compare each person with their own goal.', asking.start()],
      null,
    );
  }

  if (/\b(quiet|slow|dead|busy|busi|strong|weak)\w* (day|days)\b|\b(best|worst) days?\b|(which|what) day\b/.test(q)) {
    const most = /bus(y|i)|best|strong/.test(q);
    const found = dayWith(asking.recent(), most);
    if (!found) return null;
    const visits = Math.round(found.visits);
    return reply(
      [
        `Over the last 4 weeks, ${found.day} was ${person ? `${person}’s` : 'your'} ${most ? 'busiest' : 'quietest'} day, with about ${visits} visit${visits === 1 ? '' : 's'}.`,
        most ? 'Keep it for your strongest team.' : 'Offer those times to overdue clients first.',
      ],
      null,
    );
  }

  if (/cancel/.test(q) && /on the day|same[- ]day|last[- ]minute|short notice|\blate\b/.test(q)) {
    const all = asking.records().cancellations;
    const late = all.filter((item) => item.cancelledOn === item.date).length;
    if (!all.length) return reply([`Nobody cancelled ${when}.`]);
    if (!late) return reply([`None ${when}. ${all.length === 1 ? 'The one cancellation' : `All ${all.length} cancellations`} came earlier.`]);
    return reply([`${late} of ${all.length} cancellations ${when} ${late === 1 ? 'was' : 'were'} on the day.`, 'Offer those gaps to the waitlist first.']);
  }

  if (!key || !entry) return null;

  const words = q.replace(/average (ticket|spend|bill)s?|avg ticket/g, 'ticket');
  if (
    /what (do|does|did) .*\bmean|\b(explain|define|definition)\b|how (is|are|do (you|we|i)) .*(worked out|calculat|measur|counted|work out)|what counts/.test(q) ||
    (named &&
      /^what('s| is| are) (a |an |the )?[a-z %]+\??$/.test(q) &&
      !/good|normal|average|typical|healthy|goal|target|wrong|behind|driving|holding|pushing|happening/.test(words))
  )
    return reply([entry.meaning, standing]);

  const goalClaim = /\b(goal|target)\b/.test(q) && !/90.?day|industry/.test(q);
  if (goalClaim && named && kpi && (/\d/.test(q) || /what('s| is) (my|our|the|his|her|their) /.test(q))) {
    const claimed = Number(q.match(/\$?([\d,]+(?:\.\d+)?)/)?.[1]?.replace(/,/g, '') ?? NaN);
    if (kpi.target === null) return reply([`There’s no goal for ${nameOf(key)} yet. You can set one in Account.`, standing]);
    const right = Number.isNaN(claimed) || Math.abs(claimed - kpi.target) < 1;
    const unit = kpi.unit === 'percent' ? `${claimed}%` : formatGoal(claimed, kpi.unit, currency);
    return reply([`${person ? 'Their' : 'Your'} ${nameOf(key)} ${kpi.higherIsBetter ? 'goal' : 'limit'} is ${goalOf(kpi)}${right ? '' : `, not ${unit}`}.`, standing]);
  }

  const asksGood =
    /what('s| is| are| would be| counts as)?( an?| the)? .*\b(good|healthy|normal|typical|average|ideal|decent)\b/.test(words) ||
    /\bindustry\b|\bbenchmark|\b(other|most|typical|average) salons?\b/.test(words) ||
    /(should|do) (we|i|it|my \w+|our \w+) (be )?(aim|aiming|at)\b|how (high|low|full) should|what should (my|our|the|a) .* be\b/.test(words) ||
    /\bis \$?\d[\d.,]*%? .*\b(good|bad|ok|okay|normal|low|high)\b/.test(words);
  if (asksGood) {
    const target = industryTarget(key);
    if (target === null)
      return reply([
        key === 'CANCELLATIONS' ? 'There’s no agreed figure. Aim lower than last time.' : 'No one figure suits every salon. Compare with your own past and your own goal.',
        standing,
        goal,
      ]);
    const average = /\baverage\b|\bindustry\b|\bmost salons|\bother salons|\btypical/.test(words) ? 'That’s a goal, not an average.' : null;
    return reply([`Aim for ${target}%${person ? ' across the salon' : ''}.`, average, standing, goal, early]);
  }

  if (
    /^(so )?(how many|how much)\b|^what('s| is| was| were| are) (my|our) [a-z %]+\??$/.test(words) &&
    named &&
    kpi &&
    kpi.value !== null &&
    !/should|drop|fall|rise|more|less/.test(words)
  ) {
    const share = key === 'CANCELLATIONS' ? cancelledShare(asking.records()) : null;
    const against = kpi.target === null ? '' : `, against a ${kpi.higherIsBetter ? 'goal' : 'limit'} of ${goalOf(kpi)}`;
    return reply([
      kpi.unit === 'count'
        ? `${person ? `${person} had` : 'You had'} ${show(kpi)} ${kpi.value === 1 ? nameOf(key).replace(/s$/, '') : nameOf(key)} ${when}${against}.`
        : `${upper(nameOf(key))} is ${show(kpi)} ${when}${against}.`,
      share && share.cancelled > 0 && `That is ${share.share.toFixed(1)}% of bookings.`,
      key === 'CANCELLATIONS' && 'Each cancelled service counts, so a cut and colour is two.',
      early,
    ]);
  }
  return null;
}
