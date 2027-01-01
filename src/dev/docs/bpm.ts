import { build, change, live, type SectionDoc } from '../types';

const EVERYONE = ['owner', 'admin', 'member'];

const SCORE_RESPONSE =
  '{\n  score: number | null          // 0 to 100\n  status: ON_TRACK | NEEDS_FOCUS | FALLING_BEHIND | null\n  change: number | null         // against 28 days earlier\n  from: date\n  to: date                      // yesterday, in the branch’s time zone\n  version: string\n  metrics: [{\n    key, value, goal, points, outOf, from, to\n  }]\n  leftOut: [{ key, reason: NO_GOAL | TOO_FEW_RECORDS }]\n  progress: { have, need } | null   // when there is no score yet\n}';

const SNAPSHOT =
  'Add a bpm_snapshot table: one row per branch per day, with the score, the points for each metric, the goals used and the scoring version. Never recalculate an old row when a goal changes.';

const SCORE_FILES = ['kpi/kpi.math.ts', 'kpi/kpi.service.ts', 'pulse/pulse.scheduler.ts'];

/** The row on Pulse. */
export const PULSE_BPM: SectionDoc[] = [
  {
    id: 'pulse.bpm',
    area: 'Pulse',
    title: 'Your Pulse',
    routes: ['/dashboard'],
    open: '/dashboard',
    when: 'Shows once the salon has numbers.',
    purpose: 'One score for the last 28 finished days, so an owner knows how the salon is doing before reading anything else.',
    who: 'Everyone in the salon.',
    actions: [{ on: 'Anywhere on the row', does: 'Opens the Pulse breakdown.' }],
    frontend: {
      files: ['components/BpmWidget.tsx', 'components/BpmRing.tsx', 'mock/bpm.ts', 'bpm.css'],
      rules: [
        '64px tall with a 44px ring. Only the score, status, change and dates. No other words or pictures.',
        'Always the last 28 finished days, whatever dates Pulse shows.',
        'The ring beats like a resting heart: two quick beats and a rest, in time with Stella’s star. Rings of the salon’s colour spread out with each beat. No heart shape.',
        'The score itself counts up or down only when it differs from the one last seen on this device.',
        'With reduced motion everything stays still. Without a score there is no beat.',
      ],
      states: [
        'Under 28 days of records: “3 of 28 days so far”, and no score.',
        'Fewer than three metrics with a goal: “2 of 3 goals set”.',
        'No numbers yet: hidden, because Pulse asks for them instead.',
      ],
    },
    backend: {
      files: SCORE_FILES,
      tables: ['organization_kpi', 'kpi_goal'],
      rules: [SNAPSHOT, 'Read the latest row here. Pulse should never wait for a score to be worked out.'],
      roles: EVERYONE,
    },
    endpoints: [build('GET /bpm', 'Today’s score and how it got there.', SCORE_RESPONSE, '// query\n{\n  branchId?: string\n}')],
    stella: null,
  },
];

export const BPM: SectionDoc[] = [
  {
    id: 'analytics.bpm',
    area: 'Analytics',
    title: 'Analytics: Your Pulse ring',
    routes: ['/trends'],
    open: '/trends',
    when: 'Shows once the salon has a score.',
    purpose: 'The way from Analytics to the Pulse breakdown, without taking any height.',
    who: 'Everyone in the salon.',
    actions: [{ on: 'The ring', does: 'Opens the Pulse breakdown.' }],
    frontend: {
      files: ['components/BpmWidget.tsx', 'components/BpmRing.tsx', 'screens/trends.tsx'],
      rules: ['The same score as Pulse. Analytics’ own dates and filters don’t change it.', 'The tap area is 44px, and reaches past the title’s line.'],
      states: ['No score yet: hidden.'],
    },
    backend: {
      files: ['kpi/kpi.service.ts'],
      tables: ['organization_kpi', 'kpi_goal'],
      rules: ['The same call as the row on Pulse, so the two can’t disagree.'],
      roles: EVERYONE,
    },
    endpoints: [build('GET /bpm', 'Only score and status are used here.', SCORE_RESPONSE, '// query\n{\n  branchId?: string\n}')],
    stella: null,
  },
  {
    id: 'bpm.score',
    area: 'Analytics',
    title: 'Pulse breakdown: score',
    routes: ['/trends/bpm'],
    open: '/trends/bpm',
    purpose: 'Shows the score, its status, how it changed in 28 days, and how it works.',
    who: 'Everyone in the salon.',
    actions: [
      { on: '“Why did my Pulse change?”', does: 'Opens Stella with that question already asked.' },
      { on: 'How it works', does: 'Opens the rules in four short lines, with the way to Weekly goals.' },
    ],
    frontend: {
      files: ['screens/bpm.tsx', 'mock/bpm.ts', 'lib/motion.ts'],
      rules: [
        'Points for a metric are its weight × (result ÷ goal), and never more than its weight. So one great number can’t hide a weak one.',
        'Weights: revenue 25, average ticket 15, rebooking 20, new client retention 20, utilisation 20.',
        '100 shows only when every goal is met. 99.6 with one goal missed shows as 99.',
        '90 and up is On track, 70 to 89 is Needs focus, under 70 is Falling behind.',
        'The weights and these levels are provisional until they are tested on real salons.',
      ],
      states: ['No score yet: how far along it is, and Set weekly goals when goals are what is missing.', 'No numbers yet: “Your numbers go here”.'],
    },
    backend: {
      files: [...SCORE_FILES, 'goal/goal.service.ts'],
      tables: ['organization_kpi', 'kpi_goal', 'visit'],
      rules: [
        'organization_kpi already holds the daily totals for revenue, tickets, rebooking and chair time, so past scores can be worked out from existing records.',
        SNAPSHOT,
        'Write the row in a daily step beside the hourly job in pulse.scheduler.ts, once the day before has synced, in the branch’s own time zone.',
        'kpi_goal keeps only the latest goal. Give goals a start date, so a change counts from the day it is saved.',
        'Retention needs its own calculation: first visits from a 28-day group, counted once 8 full weeks have passed, and only when the client came back. Today a client also counts as retained when a next visit is only booked.',
        'Keep the weights and levels in one place with a version. A new version starts a new line in the history.',
      ],
      roles: EVERYONE,
    },
    endpoints: [build('GET /bpm', 'Today’s score and how it got there.', SCORE_RESPONSE, '// query\n{\n  branchId?: string\n}')],
    stella: null,
  },
  {
    id: 'bpm.points',
    area: 'Analytics',
    title: 'Pulse breakdown: points',
    routes: ['/trends/bpm'],
    open: '/trends/bpm',
    purpose: 'Shows the points each metric earned and lost, with the most to win back first.',
    who: 'Everyone in the salon.',
    actions: [],
    frontend: {
      files: ['screens/bpm.tsx', 'mock/bpm.ts'],
      rules: [
        'Whole points, which always add up to the score.',
        'Retention shows the dates of its first visits, because it can differ from the retention card on Pulse.',
        'A goal for a total is weekly, so it is multiplied by four here.',
      ],
      states: [
        'A metric with no goal, or nothing to measure, is left out and named under the list. Its weight is shared among the rest in proportion.',
        'A result of zero counts as zero points. It isn’t left out.',
      ],
    },
    backend: {
      files: ['kpi/kpi.math.ts', 'goal/goal.service.ts'],
      tables: ['organization_kpi', 'kpi_goal'],
      rules: ['Add up the parts over the 28 days, then divide. Never average daily rates.', 'Round on the server, so every screen shows the same points.'],
      roles: EVERYONE,
    },
    endpoints: [build('GET /bpm', 'metrics and leftOut.', SCORE_RESPONSE, '// query\n{\n  branchId?: string\n}')],
    stella: null,
  },
  {
    id: 'bpm.insights',
    area: 'Analytics',
    title: 'Pulse breakdown: Stella’s Insights',
    routes: ['/trends/bpm'],
    open: '/trends/bpm',
    purpose: 'Says what moved the score, what has most to win back, and one thing to do about it.',
    who: 'Everyone in the salon can read it. Owners, managers and Spark staff can add the quest.',
    actions: [
      { on: 'Add quest', does: 'Adds it to this week’s quests, linked to its metric.' },
      { on: 'See quests', does: 'Shows when an open quest already helps that metric. Opens Quests.' },
    ],
    frontend: {
      files: ['screens/bpm.tsx', 'mock/bpm.ts', 'mock/quests.ts'],
      rules: ['Two sentences and one quest at most.', 'It never promises how many points a quest will bring.'],
      states: ['Every goal met: says so, and offers no quest.', 'No score from 28 days ago: says there is nothing to compare with yet.'],
    },
    backend: {
      files: ['quest/quest.service.ts', 'stella/stella.context.ts'],
      tables: ['quest', 'organization_kpi', 'kpi_goal'],
      rules: ['Save the metric with each quest, so it can say what it helps.', 'Compare the two saved scores metric by metric. Don’t recalculate the older one.'],
      roles: EVERYONE,
    },
    endpoints: [
      build('GET /bpm', 'metrics, for today and 28 days ago.', SCORE_RESPONSE, '// query\n{\n  branchId?: string\n}'),
      change('POST /quests', 'Adds the quest.', 'Accept kpi, and return it with every quest.'),
      change('POST /stella/ask', '“Why did my Pulse change?”', 'Add context: { bpm: true }, and answer from the two saved scores only.'),
    ],
    stella: {
      reads: ['Today’s score and the one from 28 days ago, with the points and result for each metric', 'The goals in force on each day'],
      file: 'mock/bpm.ts',
      rules: [
        'Names the metric whose points moved most in the same direction as the score.',
        'Says so when goals changed in that time, or when the goal moved the points rather than the result.',
        'Names the metric with the most points to win back, with its result and goal.',
        'Answers three questions: why it changed, what would raise it, and how it is worked out.',
      ],
      agent: ['Work the reasons out in code on the server, then let the model word them.', 'Drop its version if any number changed.', 'Never estimate a future score.'],
      example: 'Your Pulse rose 2 points to 82 in 28 days. Revenue helped most, up from $66,900 to $71,351.',
      tooLittle: 'With no score, says what is missing: days of records, or goals.',
    },
  },
  {
    id: 'bpm.history',
    area: 'Analytics',
    title: 'Pulse breakdown: Pulse history',
    routes: ['/trends/bpm'],
    open: '/trends/bpm',
    when: 'Shows from the second weekly score.',
    purpose: 'Shows the score once a week for the last 12 weeks.',
    who: 'Everyone in the salon.',
    actions: [{ on: 'A point', does: 'Shows its score, status and the 28 days it covers.' }],
    frontend: {
      files: ['screens/bpm.tsx', 'components/AnalyticsChart.tsx'],
      rules: ['Each point uses the goals in force that day, so changing a goal never moves the past.', 'Starts on the latest point.'],
      states: ['A new salon’s line starts when its first score does.'],
    },
    backend: {
      files: SCORE_FILES,
      tables: ['organization_kpi'],
      rules: ['Read the saved daily rows. Send one a week, ending today.', 'Fill in past scores once from existing records when this launches, marked as worked out later.'],
      roles: EVERYONE,
    },
    endpoints: [
      build(
        'GET /bpm/history',
        'One score a week.',
        '[{\n  day: date\n  from: date\n  to: date\n  score: number\n  status: ON_TRACK | NEEDS_FOCUS | FALLING_BEHIND\n  version: string\n}]',
        '// query\n{\n  weeks: number   // 12\n  branchId?: string\n}',
      ),
      live('GET /goals', 'The current goals, for the way to Weekly goals.'),
    ],
    stella: null,
  },
];
