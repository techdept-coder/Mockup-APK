import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { DATA_MODE } from '../api/config';
import { toUserMessage } from '../api/errors';
import { apiSource } from '../data/api';
import { useLive } from '../data/live';
import { liveStore } from '../data/liveStore';
import { DEFAULT_PULSE_RANGE, DEFAULT_TEAM_RANGE, addDays, dayCount, periodWords, resolveRange, startOfWeek, utcToday } from '../lib/dates';
import { localToday } from '../lib/trial';
import { DEFAULT_NOTIFICATIONS } from '../lib/notifications';
import { KPI_KEYS } from '../lib/kpis';
import { canLogAbsences, canReviewReports } from '../lib/roles';
import type {
  Absence,
  AbsenceType,
  AnalyticsView,
  BusinessContext,
  CompareTo,
  DashboardPreference,
  DateRangeSelection,
  Goal,
  GoalVersion,
  Granularity,
  KpiBreakdownData,
  KpiKey,
  NotificationPrefs,
  PhorestState,
  PulseKpi,
  Quest,
  QuestUrgency,
  QuestWeek,
  ReportDetail,
  ReportStatus,
  Salon,
  SalonTheme,
  SessionState,
  NumbersSource,
  OwnerNote,
  SalonSetup,
  ShareLink,
  Stylist,
  StylistReport,
  UiMode,
  User,
} from '../lib/types';
import { mockAlerts, type PulseAlert } from './alerts';
import { mockAttention, type AttentionBrief } from './attention';
import { BPM_QUESTIONS, mockBpm, mockBpmAsk, type Bpm, type BpmPending } from './bpm';
import { findCause, type StellaCause } from './causes';
import {
  DEFAULT_GOALS,
  DEFAULT_OWNER,
  DEFAULT_PREFS,
  DEFAULT_THEME,
  MOCK_SALONS,
  MOCK_USERS,
  OWNER_SALON_IDS,
  mockDashboard,
  mockDashboardForRange,
  mockDayKpis,
  mockKpiBreakdown,
  mockRevenueBreakdown,
  isSampleAbsence,
  seedAbsences,
  seedQuests,
  seedReports,
  teamOf,
} from './fixtures';
import {
  DEFAULT_ANALYTICS,
  analyticsFollowUps,
  mockAnalytics,
  mockAnalyticsAsk,
  mockAnalyticsBreakdown,
  type AnalyticsData,
  type AnalyticsFocus,
} from './analytics';
import { goalAnswer, readContext } from './businessContext';
import { kpiNamed, starterQuests } from './quests';
import { mockHiddenInsights, type HiddenInsight } from './insights';
import {
  mockRevenueReason,
  mockStellaAsk,
  mockStellaHeadline,
  mockStellaKpiRead,
  mockStellaSuggestions,
  type StellaAskContext,
  type StellaHeadline,
  type StellaKpiRead,
  type StellaReason,
  type StellaReply,
} from './stella';
import { saveChat, searchChats, type OpenChat, type StellaChat, type StellaChatSummary } from './stellaChats';
import { isUrgent, matchKpi, referOn } from './stellaKnowledge';
import {
  firstNameOf,
  mockRankings,
  mockStylistAsk,
  mockStylistReport,
  mockTeamRead,
  recentRecords,
  recordsBetween,
  settledReturns,
  stylistQuestions,
  stylistRecords,
  type StylistRecords,
  type TeamRead,
} from './stylists';
import { absencesKey, awayDuring, emptyDays, timeOffNote, type EmptyDay, type TimeOffNote } from './timeOff';
import { absenceFrom, answerWhoWasAway, denyTimeOff, habitAnswer, howToNote, notedText, offerTimeOff, readTimeOff, type NewAbsence } from './timeOffChat';

const STORAGE_KEY = 'salon-pulse-web-prototype-v2';

export interface Persisted {
  session: SessionState | null;
  activeSalonId: string | null;
  quests: QuestWeek[];
  reports: ReportDetail[];
  absences: Absence[];
  /** Days with nothing booked that the owner has already told Stella about, as `EmptyDay` keys. */
  emptyDaysAnswered: string[];
  goals: Record<string, Goal[]>;
  /** Every set of goals each salon has had, oldest first, once they have been changed. */
  goalHistory: Record<string, GoalVersion[]>;
  /** The score each salon last saw on Pulse, so it only moves when there is something new. */
  bpmSeen: Record<string, number>;
  prefs: Record<string, DashboardPreference>;
  themes: Record<string, SalonTheme>;
  phorest: Record<string, PhorestState>;
  salons: Salon[];
  pulseRange: DateRangeSelection;
  compareTo: CompareTo;
  /** Team and stylist reports keep their own dates, so looking back at a stylist doesn't move Pulse. */
  teamRange: DateRangeSelection;
  teamCompareTo: CompareTo;
  /** Analytics keeps its own dates and choices too. */
  analytics: AnalyticsView;
  uiMode: UiMode;
  darkMode: boolean;
  notifications: Record<string, NotificationPrefs>;
  /** Ids of the alerts already opened, per salon. */
  readAlerts: Record<string, string[]>;
  shareLinks: ShareLink[];
  /** Keyed by `ownerNoteKey`. */
  ownerNotes: Record<string, OwnerNote>;
  /** Salons added in the app, by salon id. */
  setups: Record<string, SalonSetup>;
  /** What each salon's owner has told Stella about the business, by salon id. */
  contexts: Record<string, BusinessContext>;
  /** People who signed up here, by email, so they can sign back in to their own salon. */
  accounts: Record<string, User>;
  /** Stella chats kept on the phone by the sample build, newest first, by salon id. The API keeps its own. */
  savedStellaChats: Record<string, StellaChat[]>;
  /** The chat Stella reopens until New chat is tapped, by salon id. */
  openStellaChats: Record<string, string | null>;
}

function defaults(): Persisted {
  return {
    session: null,
    activeSalonId: null,
    quests: seedQuests(),
    reports: seedReports(),
    absences: seedAbsences(),
    emptyDaysAnswered: [],
    goals: Object.fromEntries(MOCK_SALONS.map((s) => [s.id, DEFAULT_GOALS.map((g) => ({ ...g }))])),
    goalHistory: {},
    bpmSeen: {},
    prefs: Object.fromEntries(MOCK_SALONS.map((s) => [s.id, { ...DEFAULT_PREFS, metrics: [...DEFAULT_PREFS.metrics] }])),
    themes: Object.fromEntries(MOCK_SALONS.map((s) => [s.id, { ...DEFAULT_THEME, applyTo: [...DEFAULT_THEME.applyTo] }])),
    phorest: {
      salon_tantrum: { connected: true, businessId: 'tantrum-demo', lastSyncedAt: MOCK_SALONS[0]!.lastSyncedAt },
      salon_demo_two: { connected: false, businessId: '', lastSyncedAt: null },
      salon_demo_three: { connected: true, businessId: 'demo-three', lastSyncedAt: MOCK_SALONS[2]!.lastSyncedAt },
      salon_tantrum_paddington: { connected: true, businessId: 'tantrum-paddington', lastSyncedAt: MOCK_SALONS[0]!.lastSyncedAt },
      salon_tantrum_bulimba: { connected: true, businessId: 'tantrum-bulimba', lastSyncedAt: MOCK_SALONS[0]!.lastSyncedAt },
    },
    salons: MOCK_SALONS.map((s) => ({ ...s })),
    pulseRange: { ...DEFAULT_PULSE_RANGE },
    compareTo: 'PREVIOUS',
    teamRange: { ...DEFAULT_TEAM_RANGE },
    teamCompareTo: 'PREVIOUS',
    analytics: { ...DEFAULT_ANALYTICS },
    uiMode: 'classic',
    darkMode: false,
    notifications: {},
    readAlerts: {},
    shareLinks: [],
    ownerNotes: {},
    setups: {},
    contexts: {},
    accounts: {},
    savedStellaChats: {},
    openStellaChats: {},
  };
}

/** Goals saved before their dates were kept count as having always been there. */
function goalVersions(state: Persisted, salonId: string): GoalVersion[] {
  return state.goalHistory[salonId] ?? [{ from: '2000-01-01', goals: state.goals[salonId] ?? DEFAULT_GOALS }];
}

/** The salon as every number needs it: with its goals over time, when its records start, and who was away. */
function measuredSalon(state: Persisted, salon: Salon): Salon {
  const setup = state.setups[salon.id];
  // One report or photo covers only the week it was added.
  const recordsFrom = setup?.numbersFrom === 'UPLOAD' || setup?.numbersFrom === 'PHOTO' ? startOfWeek(setup.numbersAddedOn ?? setup.trialStartedOn) : undefined;
  return { ...salon, goals: goalVersions(state, salon.id), recordsFrom, absences: state.absences.filter((item) => item.salonId === salon.id) };
}

const NO_CONTEXT: BusinessContext = { answers: {}, finishedOn: null };

function newSetup(): SalonSetup {
  return { step: 'salon', website: '', coloursReady: false, numbersFrom: null, trialStartedOn: localToday(), done: false };
}

/** Sessions saved before the default owner had a name and photo pick them up here. Sign-ups keep their own name. */
function withDefaultOwner(state: Persisted): Persisted {
  const user = state.session?.user;
  if (!state.session || !user || user.role !== 'salon_client') return state;
  const isDefault = user.id === 'user_client' || user.id === 'user_guest' || user.id.includes('@');
  return isDefault
    ? { ...state, session: { ...state.session, user: { ...user, ...DEFAULT_OWNER, salonIds: withLocations(user.salonIds) } } }
    : state;
}

/** Quests saved before each one named the number it helps gain it here. */
function withKpi(quest: Quest, samples: QuestWeek[]): Quest {
  if (quest.kpi !== undefined) return quest;
  const sample = samples.flatMap((week) => week.items).find((item) => item.id === quest.id);
  return { ...quest, kpi: sample?.kpi ?? KPI_KEYS.find((key) => quest.id.endsWith(`_${key}`)) ?? kpiNamed(quest.title, quest.detail) };
}

function withLocations(salonIds: string[]): string[] {
  return salonIds.includes('salon_tantrum') ? [...new Set([...salonIds, ...OWNER_SALON_IDS])] : salonIds;
}

/** Data saved before the sample locations existed gains them here, in the salon's own brand. Nothing already saved changes. */
function withSampleSalons(saved: Persisted): Persisted {
  const base = defaults();
  const known = new Set(saved.salons.map((salon) => salon.id));
  const isNew = (row: { salonId: string }) => !known.has(row.salonId) && base.salons.some((salon) => salon.id === row.salonId);
  const brand = saved.themes.salon_tantrum;
  const brands = brand ? Object.fromEntries(OWNER_SALON_IDS.map((id) => [id, brand])) : {};
  return {
    ...saved,
    salons: [
      ...saved.salons.map((salon) => {
        const sample = base.salons.find((row) => row.id === salon.id);
        const row = { location: sample?.location, ...salon };
        // The sample salon's first name and suburb. A name the owner chose stays.
        if (row.name === 'Tantrum Hair') row.name = sample?.name ?? row.name;
        if (row.location === 'New Farm') row.location = sample?.location;
        return row;
      }),
      ...base.salons.filter((salon) => !known.has(salon.id)),
    ],
    goals: { ...base.goals, ...saved.goals },
    prefs: { ...base.prefs, ...saved.prefs },
    themes: { ...base.themes, ...brands, ...saved.themes },
    phorest: { ...base.phorest, ...saved.phorest },
    quests: [
      // Salons that added their numbers before quests were made from them get their first ones here.
      ...saved.quests.map((week) => {
        const salon = saved.salons.find((row) => row.id === week.salonId);
        return salon && !week.items.length && saved.setups[salon.id]?.numbersFrom ? starterQuests(salon) : { ...week, items: week.items.map((quest) => withKpi(quest, base.quests)) };
      }),
      ...base.quests.filter(isNew),
    ],
    reports: [...saved.reports, ...base.reports.filter(isNew)],
    // The samples move with the calendar, so saved ones go stale. Everything the owner added stays.
    absences: [...saved.absences.filter((item) => !isSampleAbsence(item.id)), ...base.absences],
    // Links made before reports had a choice of dates were always for one week against the week before.
    shareLinks: saved.shareLinks.map((link) => ({
      ...link,
      report: {
        ...link.report,
        label: link.report.label ?? 'Last week',
        comparison: link.report.comparison ?? {
          start: addDays(link.report.start, -7),
          end: addDays(link.report.end, -7),
          compareTo: 'PREVIOUS',
          text: 'vs. week before',
        },
      },
    })),
  };
}

function load(): Persisted {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults();
    return withDefaultOwner(withSampleSalons({ ...defaults(), ...(JSON.parse(raw) as Persisted) }));
  } catch {
    return defaults();
  }
}

function save(state: Persisted) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function isSameReport(a: StylistReport, b: StylistReport): boolean {
  return a.stylist.id === b.stylist.id && a.salonId === b.salonId && a.start === b.start && a.end === b.end && a.comparison.compareTo === b.comparison.compareTo;
}

/** One note per stylist and dates, whatever they are compared with. */
function ownerNoteKey(report: StylistReport): string {
  return [report.salonId, report.stylist.id, report.start, report.end].join(':');
}

export function isSameNote(a: OwnerNote | null | undefined, b: OwnerNote | null | undefined): boolean {
  return a?.text === b?.text && a?.from === b?.from;
}

/** Four characters, leaving out ones that are easily misread. */
function newShareCode(links: ShareLink[]): string {
  const letters = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  for (;;) {
    const code = Array.from(crypto.getRandomValues(new Uint8Array(4)), (byte) => letters[byte % letters.length]).join('');
    if (!links.some((link) => link.code === code)) return code;
  }
}

export interface StoreValue extends Persisted {
  /** Set with `VITE_DATA=api`: what the live API is still loading, or what failed. */
  live: { checking: boolean; loading: boolean; error: string | null; retry: () => void } | null;
  salonsForUser: Salon[];
  activeSalon: Salon | null;
  /** The live branch the home screen widget follows, null for the whole organisation. Not set for sample salons. */
  widgetBranch?: string | null;
  /** Gives back why it failed, or null once signed in. The sample accounts take any password. */
  signIn: (email: string, password: string) => Promise<string | null>;
  /** Gives back why it failed, such as the email already having an account, or null once signed up. */
  signUp: (name: string, email: string, password: string, salonName: string) => Promise<string | null>;
  /** Who an email signs in as. */
  userFor: (email: string) => User;
  signOut: () => void;
  finishOnboarding: () => void;
  /** Null for the sample salons, which were never set up here. */
  setupForSalon: (salonId: string | null) => SalonSetup | null;
  saveSetup: (patch: Partial<SalonSetup> & { salonName?: string }) => void;
  /** This week's numbers as they will show once added, for confirming first. */
  numbersToAdd: () => PulseKpi[];
  addNumbers: (source: NumbersSource, businessId?: string) => void;
  setActiveSalonId: (id: string) => void;
  dashboard: (granularity?: Granularity) => ReturnType<typeof mockDashboard> | null;
  pulseDashboard: () => ReturnType<typeof mockDashboardForRange> | null;
  setPulseRange: (range: DateRangeSelection) => void;
  setCompareTo: (compareTo: CompareTo) => void;
  setTeamRange: (range: DateRangeSelection) => void;
  setTeamCompareTo: (compareTo: CompareTo) => void;
  setAnalytics: (patch: Partial<AnalyticsView>) => void;
  analyticsData: () => AnalyticsData | null;
  /** Who and what is behind the number, for the whole range or one bar. */
  analyticsBreakdown: (point?: AnalyticsFocus) => ReturnType<typeof mockAnalyticsBreakdown> | null;
  setUiMode: (mode: UiMode) => void;
  setDarkMode: (darkMode: boolean) => void;
  revenueBreakdown: (focus?: { start: string; end: string } | null) => ReturnType<typeof mockRevenueBreakdown> | null;
  kpiBreakdown: (key: KpiKey, focus?: { start: string; end: string } | null) => ReturnType<typeof mockKpiBreakdown> | null;
  dayKpis: (day: string) => ReturnType<typeof mockDayKpis> | null;
  stellaHeadline: () => StellaHeadline | null;
  /** What needs the owner and what is working. Null when the salon has no data. */
  attention: () => AttentionBrief | null;
  /** Null when the salon has no data. */
  hiddenInsights: () => HiddenInsight[] | null;
  stellaKpiRead: (key: KpiKey, focus?: { start: string; end: string } | null, periodLabel?: string) => StellaKpiRead | null;
  stellaSuggestions: (context?: StellaAskContext) => string[];
  stellaAsk: (question: string, context?: StellaAskContext) => StellaReply | null;
  /** The same answer, for the chat. With the live API she can take a while. */
  stellaAnswer: (question: string, context?: StellaAskContext) => Promise<StellaReply | null>;
  /** The chat Stella shows for the active salon until New chat. `loading` while it is read back after a relaunch. */
  stellaChat: OpenChat & { loading: boolean };
  /** Keeps the chat on screen, so going back to Stella shows it. */
  keepStellaChat: (chat: OpenChat) => void;
  newStellaChat: () => void;
  /** Makes a chat from History the open one. Null when it can't be read. */
  openStellaChat: (id: string) => Promise<OpenChat | null>;
  /** History, most recent first. Null while it loads. */
  stellaChats: (search: string) => StellaChatSummary[] | null;
  deleteStellaChat: (id: string) => void;
  /** The active salon's stylists. */
  stylists: () => Stylist[];
  /** The salon Analytics reads. With the live API it is the sample salon, since the API has no analytics. */
  analyticsSalon: Salon | null;
  questWeek: QuestWeek | null;
  setQuestStatus: (id: string, status: Quest['status']) => void;
  /** `kpi` is the number it helps. Without it, the words decide. */
  addQuest: (title: string, detail: string, urgency: QuestUrgency, kpi?: KpiKey | null) => void;
  reportsForSalon: (salonId: string | null, staff: boolean) => ReportDetail[];
  reportById: (id: string) => ReportDetail | undefined;
  updateReport: (id: string, patch: Partial<Pick<ReportDetail, 'notes' | 'nextStep' | 'status' | 'publishedAt'>>) => void;
  generateReport: (salonId: string) => void;
  rankings: () => ReturnType<typeof mockRankings> | null;
  teamRead: () => TeamRead | null;
  stylistReport: (stylistId: string) => StylistReport | null;
  /** The bills, visits and shifts behind a stylist's report. Null while they load. */
  stylistRecords: (stylistId: string, report: StylistReport) => StylistRecords | null;
  /** Adds a working link to this report, unless one like it is already on. */
  createShareLink: (report: StylistReport, includeNote: boolean, ownerNote: OwnerNote | null) => void;
  /** Turns off every link to this stylist's report for these dates and comparison. */
  turnOffShareLinks: (report: StylistReport) => void;
  ownerNoteFor: (report: StylistReport) => OwnerNote | null;
  /** Saves the owner's note, or removes it with null. */
  setOwnerNote: (report: StylistReport, note: OwnerNote | null) => void;
  absencesForSalon: (salonId: string | null) => Absence[];
  addAbsence: (input: { stylistId: string; stylistName: string; type: AbsenceType; date: string; minutes: number; reason: string }) => void;
  deleteAbsence: (id: string) => void;
  /** Saves time off told to Stella, and gives back what she says about it. */
  noteTimeOff: (items: NewAbsence[]) => string;
  /** Who was away on the Team page's dates, and a day worth asking about. Null when there is nothing to say. */
  timeOffNote: () => TimeOffNote | null;
  /** Notes an empty day as time away, or leaves it. Either way she doesn't ask again. */
  answerEmptyDay: (day: EmptyDay, away: boolean) => string;
  contextForSalon: (salonId: string | null) => BusinessContext;
  saveContext: (salonId: string, context: BusinessContext) => void;
  goalsForSalon: (salonId: string | null) => Goal[];
  /** They count from today, so earlier numbers keep the goals they were measured against. */
  saveGoals: (salonId: string, goals: Goal[]) => void;
  /** The salon's score, or what is still missing. Null before there are any numbers. */
  bpm: () => Bpm | BpmPending | null;
  markBpmSeen: (salonId: string, score: number) => void;
  prefsForSalon: (salonId: string | null) => DashboardPreference;
  savePrefs: (salonId: string, prefs: DashboardPreference) => void;
  notificationsForSalon: (salonId: string | null) => NotificationPrefs;
  saveNotifications: (salonId: string, prefs: NotificationPrefs) => void;
  alerts: PulseAlert[];
  unreadAlerts: string[];
  markAlertsRead: () => void;
  themeForSalon: (salonId: string | null) => SalonTheme;
  saveTheme: (salonId: string, theme: SalonTheme) => void;
  phorestForSalon: (salonId: string | null) => PhorestState;
}

/** Finding a cause reads every record in both periods, so each answer is kept until the screen needs a different one. */
const causes = new Map<string, StellaCause | null>();

function causeFor(salon: Salon, state: Persisted, kpi: PulseKpi, breakdown: KpiBreakdownData): StellaCause | null {
  if (kpi.key === 'REVENUE' || kpi.value === null) return null;
  const { start, end } = breakdown.comparison;
  const id = [salon.id, salon.syncStatus, utcToday(), kpi.key, breakdown.start, breakdown.end, start, end, absencesKey(salon.absences)].join('|');
  const known = causes.get(id);
  if (known !== undefined) return known;
  const before = mockKpiBreakdown(salon.id, kpi.key, state.pulseRange, { start, end }, salon);
  const cause = findCause(kpi, breakdown, before, salon.currency, { settled: kpi.key === 'NEW_CLIENT_RETENTION' ? settledReturns(salon) : null, absences: salon.absences });
  if (causes.size >= 60) causes.clear();
  causes.set(id, cause);
  return cause;
}

const reasons = new Map<string, StellaReason | null>();

/** Why revenue moved: the bills and average spend, then the service or retail that changed most. */
function reasonFor(salon: Salon, state: Persisted, kpi: PulseKpi, breakdown: KpiBreakdownData): StellaReason | null {
  if (kpi.key !== 'REVENUE' || kpi.value === null) return null;
  const { start, end } = breakdown.comparison;
  const id = [salon.id, salon.syncStatus, utcToday(), breakdown.start, breakdown.end, start, end, kpi.target, absencesKey(salon.absences)].join('|');
  const known = reasons.get(id);
  if (known !== undefined) return known;
  const before = mockKpiBreakdown(salon.id, 'REVENUE', state.pulseRange, { start, end }, salon);
  const reason = mockRevenueReason({ kpis: [kpi], currency: salon.currency }, breakdown, before, salon.absences);
  if (reasons.size >= 60) reasons.clear();
  reasons.set(id, reason);
  return reason;
}

/** One KPI for the range on screen, or the day, week or month picked inside it, with Stella's read of it. */
function readKpi(
  salon: Salon,
  state: Persisted,
  key: KpiKey,
  focus?: { start: string; end: string } | null,
  periodLabel?: string,
): { kpi: PulseKpi; breakdown: KpiBreakdownData; read: StellaKpiRead } | null {
  const data = mockDashboardForRange(salon.id, state.pulseRange, salon, state.compareTo);
  const day = focus && focus.start === focus.end ? mockDayKpis(salon.id, focus.start, salon, state.compareTo) : null;
  const base = (day?.kpis ?? data.kpis).find((row) => row.key === key);
  if (!base) return null;
  const breakdown = mockKpiBreakdown(salon.id, key, state.pulseRange, focus, salon, state.compareTo);
  const kpi =
    focus && breakdown.value !== null ? { ...base, value: breakdown.value, previousValue: breakdown.previousValue } : base;
  const read = mockStellaKpiRead(kpi, data, periodLabel ?? data.period.label, causeFor(salon, state, kpi, breakdown), reasonFor(salon, state, kpi, breakdown));
  return { kpi, breakdown, read };
}

const StoreContext = createContext<StoreValue | null>(null);

/** Fixed values for a preview of the app. */
export type SampleState = Partial<Persisted>;

/** With `sample`, holds a preview's own state: nothing is read from this browser, and nothing is saved. */
export function StoreProvider({ children, sample }: { children: ReactNode; sample?: SampleState }) {
  const [own, setState] = useState<Persisted>(() => (sample ? defaults() : load()));
  const state = useMemo(() => (sample ? { ...own, ...sample } : own), [own, sample]);
  const isSample = Boolean(sample);
  // Previews always show the sample salons, whatever the build reads.
  const live = useLive(DATA_MODE === 'api' && !isSample);

  const commit = useCallback((updater: (prev: Persisted) => Persisted) => {
    setState((prev) => {
      const next = updater(prev);
      if (!isSample) save(next);
      return next;
    });
  }, [isSample]);

  // The chat on screen for each salon, as it was left, while the app runs.
  const [openChats, setOpenChats] = useState<Record<string, OpenChat>>({});

  // Keeps other tabs in step, so a link turned off here also closes where it is open.
  useEffect(() => {
    if (isSample) return;
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) setState(load());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [isSample]);

  const salonsForUser = useMemo(() => {
    if (!state.session) return [];
    return state.salons.filter((s) => state.session!.user.salonIds.includes(s.id)).map((s) => measuredSalon(state, s));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.salons, state.session, state.goals, state.goalHistory, state.setups, state.absences]);

  const activeSalon = salonsForUser.find((s) => s.id === state.activeSalonId) ?? salonsForUser[0] ?? null;

  const activeNotifications = (activeSalon && state.notifications[activeSalon.id]) ?? DEFAULT_NOTIFICATIONS;
  const alerts = useMemo(
    () => (activeSalon ? mockAlerts(activeSalon, activeNotifications) : []),
    [activeSalon, activeNotifications],
  );
  const readIds = activeSalon ? (state.readAlerts[activeSalon.id] ?? []) : [];
  const unreadAlerts = alerts.map((alert) => alert.id).filter((id) => !readIds.includes(id));

  function userFor(email: string): User {
    const trimmed = email.trim();
    const key = trimmed.toLowerCase();
    return (
      state.accounts[key] ??
      MOCK_USERS.find((user) => user.email.toLowerCase() === key) ?? {
        id: `user_${key || 'guest'}`,
        email: trimmed || 'guest@salon.example',
        ...DEFAULT_OWNER,
        role: 'salon_client',
        salonIds: [...OWNER_SALON_IDS],
      }
    );
  }

  /** What needs the owner and what is working, for the dates on screen. */
  const attention = () =>
    activeSalon
      ? mockAttention(
          activeSalon,
          state.pulseRange,
          state.compareTo,
          (key, pulseRange) => readKpi(activeSalon, { ...state, pulseRange }, key)?.read ?? null,
        )
      : null;

  function noteTimeOff(items: NewAbsence[]): string {
    if (!activeSalon || !items.length || !canNote) return 'That wasn’t saved.';
    const saved = items.map((item, i): Absence => ({ ...item, id: `abs_${Date.now()}_${i}`, salonId: activeSalon.id, manual: true, source: 'STELLA' }));
    commit((prev) => ({ ...prev, absences: [...saved, ...prev.absences] }));
    // What it does to the number on Pulse, when it falls in those dates.
    const kpi = mockDashboardForRange(activeSalon.id, state.pulseRange, activeSalon, state.compareTo).kpis.find((row) => row.key === 'UTILISATION');
    const { shifts, start, end } = mockKpiBreakdown(activeSalon.id, 'UTILISATION', state.pulseRange, null, activeSalon, state.compareTo);
    const without = awayDuring(shifts, [...saved, ...(activeSalon.absences ?? [])])?.without;
    const shown = kpi?.value && without && without > kpi.value && saved.some((item) => item.date >= start && item.date <= end && item.date <= utcToday());
    return [notedText(items), shown && `Utilisation still reads ${kpi.value!.toFixed(1)}% ${periodWords(resolveRange(state.pulseRange).label)}. Without time away, ${without.toFixed(1)}%.`].filter(Boolean).join(' ');
  }

  const canNote = canLogAbsences(state.session?.user.role ?? null, activeSalon?.memberRole);

  function answerQuestion(question: string, context?: StellaAskContext): StellaReply | null {
      if (!activeSalon) return null;
      const stylists = teamOf(activeSalon);
      const team = stylists.map((stylist) => firstNameOf(stylist.displayName));
      const person = stylists.find((stylist) => stylist.id === (context?.stylistId ?? context?.analytics?.stylistId)) ?? null;
      // Time off comes before the rest of what she passes on, or "Kai was off sick" would read as a question about his health.
      if (!isUrgent(question, team)) {
        const denied = denyTimeOff(question, activeSalon);
        const told = readTimeOff(question, stylists, { waiting: context?.waiting, person });
        if (told && (!denied || told.people.length)) return offerTimeOff(told, activeSalon, canNote);
        const other = denied ?? habitAnswer(question, stylists) ?? howToNote(question, stylists);
        if (other) return other;
      }
      const referred = referOn(question, team, value.stellaSuggestions(context));
      if (referred) return referred;
      const shown = resolveRange(context?.stylistId ? state.teamRange : state.pulseRange);
      const wasAway = answerWhoWasAway(question, activeSalon, { ...shown, words: periodWords(shown.label) }, person);
      if (wasAway) return wasAway;
      const report = context?.stylistId ? mockStylistReport(activeSalon, context.stylistId, state.teamRange, state.teamCompareTo) : null;
      if (!report && /\b(pulse|bpm)\b/i.test(question)) return mockBpmAsk(question, mockBpm(activeSalon));
      if (report) {
        return mockStylistAsk(
          question,
          report,
          mockRankings(activeSalon, state.teamRange, state.teamCompareTo).items,
          () => recentRecords(activeSalon, report.stylist.id),
          () => stylistRecords(activeSalon, report.stylist.id, report),
        );
      }
      if (context?.analytics) return mockAnalyticsAsk(question, activeSalon, state.analytics, context.kpiKey ?? null, context.analytics);
      const data = mockDashboardForRange(activeSalon.id, state.pulseRange, activeSalon, state.compareTo);
      const told = state.contexts[activeSalon.id];
      if (told?.finishedOn && /90.?day/i.test(question)) {
        const read = readContext(activeSalon, told.answers, state.goals[activeSalon.id] ?? DEFAULT_GOALS, told.finishedOn);
        return { ...goalAnswer(read), followUps: mockStellaSuggestions(data) };
      }
      const day = context?.focusDay;
      const focus = day ? { start: day, end: day } : null;
      return mockStellaAsk(
        question,
        data,
        (key) => readKpi(activeSalon, state, key, focus, day ?? undefined),
        context ?? {},
        {
          team,
          records: () => mockKpiBreakdown(activeSalon.id, 'REVENUE', state.pulseRange, focus, activeSalon, state.compareTo),
          recent: () => recentRecords(activeSalon),
          concern: attention()?.needs.find((item) => !item.read.early)?.kpi.key ?? null,
          teamRead: () => mockTeamRead(activeSalon, state.teamRange, state.teamCompareTo),
        },
      );
  }

  const value: StoreValue = {
    ...state,
    live: null,
    salonsForUser,
    activeSalon,
    userFor,
    signIn: async (email) => {
      const own = state.accounts[email.trim().toLowerCase()];
      const user = userFor(email);
      commit((prev) => ({
        ...prev,
        session: { user, isOnboarding: Boolean(own) && !prev.setups[user.salonIds[0] ?? '']?.done },
        activeSalonId: user.salonIds[0] ?? null,
      }));
      return null;
    },
    signUp: async (name, email) => {
      const key = email.trim().toLowerCase();
      if (state.accounts[key] || MOCK_USERS.some((user) => user.email.toLowerCase() === key)) return 'This email already has an account. Sign in instead.';
      const salon: Salon = {
        id: `salon_${Date.now()}`,
        name: '',
        timezone: 'Australia/Brisbane',
        currency: 'AUD',
        syncStatus: 'not_connected',
        lastSyncedAt: null,
        memberRole: 'owner',
      };
      const user: User = {
        id: `user_${Date.now()}`,
        email: email.trim(),
        name,
        role: 'salon_client',
        salonIds: [salon.id],
      };
      commit((prev) => ({
        ...prev,
        salons: [...prev.salons, salon],
        session: { user, isOnboarding: true },
        activeSalonId: salon.id,
        accounts: { ...prev.accounts, [key]: user },
        setups: { ...prev.setups, [salon.id]: newSetup() },
        // The numbers confirmed in setup are this week's, so Pulse opens on them.
        pulseRange: { ...DEFAULT_PULSE_RANGE },
        compareTo: 'PREVIOUS',
        goals: { ...prev.goals, [salon.id]: DEFAULT_GOALS.map((g) => ({ ...g })) },
        prefs: { ...prev.prefs, [salon.id]: { ...DEFAULT_PREFS, metrics: [...DEFAULT_PREFS.metrics] } },
        themes: { ...prev.themes, [salon.id]: { ...DEFAULT_THEME, applyTo: [...DEFAULT_THEME.applyTo] } },
        phorest: { ...prev.phorest, [salon.id]: { connected: false, businessId: '', lastSyncedAt: null } },
        quests: [
          ...prev.quests,
          { salonId: salon.id, done: 0, total: 0, resetsOn: new Date().toISOString().slice(0, 10), streakWeeks: 0, items: [] },
        ],
      }));
      return null;
    },
    signOut: () => {
      setOpenChats({});
      commit((prev) => ({ ...prev, session: null, activeSalonId: null }));
    },
    finishOnboarding: () =>
      commit((prev) => {
        if (!prev.session) return prev;
        const session = { ...prev.session, isOnboarding: false };
        if (!activeSalon) return { ...prev, session };
        const setup = { ...(prev.setups[activeSalon.id] ?? newSetup()), done: true };
        return { ...prev, session, setups: { ...prev.setups, [activeSalon.id]: setup } };
      }),
    setupForSalon: (salonId) => (salonId ? (state.setups[salonId] ?? null) : null),
    saveSetup: ({ salonName, ...patch }) => {
      if (!activeSalon) return;
      const { id } = activeSalon;
      commit((prev) => ({
        ...prev,
        setups: { ...prev.setups, [id]: { ...(prev.setups[id] ?? newSetup()), ...patch } },
        salons: salonName === undefined ? prev.salons : prev.salons.map((salon) => (salon.id === id ? { ...salon, name: salonName } : salon)),
      }));
    },
    numbersToAdd: () =>
      activeSalon ? mockDashboardForRange(activeSalon.id, DEFAULT_PULSE_RANGE, { ...activeSalon, syncStatus: 'ok' }).kpis : [],
    addNumbers: (source, businessId = '') => {
      if (!activeSalon) return;
      const { id } = activeSalon;
      const now = new Date().toISOString();
      commit((prev) => {
        const setup = prev.setups[id];
        return {
          ...prev,
          salons: prev.salons.map((salon) => (salon.id === id ? { ...salon, syncStatus: 'ok', lastSyncedAt: now } : salon)),
          phorest: source === 'PHOREST' ? { ...prev.phorest, [id]: { connected: true, businessId, lastSyncedAt: now } } : prev.phorest,
          setups: setup ? { ...prev.setups, [id]: { ...setup, numbersFrom: source, numbersAddedOn: utcToday() } } : prev.setups,
          quests: prev.quests.map((week) => (week.salonId === id && !week.items.length ? starterQuests(activeSalon) : week)),
        };
      });
    },
    setActiveSalonId: (id) => commit((prev) => ({ ...prev, activeSalonId: id })),
    dashboard: (granularity = 'WEEK') =>
      activeSalon ? mockDashboard(activeSalon.id, granularity, activeSalon) : null,
    pulseDashboard: () =>
      activeSalon ? mockDashboardForRange(activeSalon.id, state.pulseRange, activeSalon, state.compareTo) : null,
    setPulseRange: (range) => commit((prev) => ({ ...prev, pulseRange: range })),
    setCompareTo: (compareTo) => commit((prev) => ({ ...prev, compareTo })),
    setTeamRange: (range) => commit((prev) => ({ ...prev, teamRange: range })),
    setTeamCompareTo: (compareTo) => commit((prev) => ({ ...prev, teamCompareTo: compareTo })),
    setAnalytics: (patch) => commit((prev) => ({ ...prev, analytics: { ...prev.analytics, ...patch } })),
    analyticsData: () => (activeSalon ? mockAnalytics(activeSalon, state.analytics) : null),
    analyticsBreakdown: (point) =>
      activeSalon ? mockAnalyticsBreakdown(activeSalon, state.analytics, { start: point?.start ?? undefined, end: point?.end ?? undefined, stylistId: point?.stylistId }) : null,
    setUiMode: (mode) => commit((prev) => ({ ...prev, uiMode: mode })),
    setDarkMode: (darkMode) => commit((prev) => ({ ...prev, darkMode })),
    revenueBreakdown: (focus) =>
      activeSalon ? mockRevenueBreakdown(activeSalon.id, state.pulseRange, focus, activeSalon, state.compareTo) : null,
    kpiBreakdown: (key, focus) =>
      activeSalon ? mockKpiBreakdown(activeSalon.id, key, state.pulseRange, focus, activeSalon, state.compareTo) : null,
    dayKpis: (day) => (activeSalon ? mockDayKpis(activeSalon.id, day, activeSalon, state.compareTo) : null),
    stellaHeadline: () =>
      activeSalon ? mockStellaHeadline(mockDashboardForRange(activeSalon.id, state.pulseRange, activeSalon, state.compareTo)) : null,
    attention,
    hiddenInsights: () => {
      if (!activeSalon) return null;
      const data = mockDashboardForRange(activeSalon.id, state.pulseRange, activeSalon, state.compareTo);
      if (!data.comparison || data.kpis.every((kpi) => kpi.value === null)) return null;
      const { start, end } = data.comparison;
      return mockHiddenInsights(
        data,
        mockKpiBreakdown(activeSalon.id, 'REVENUE', state.pulseRange, null, activeSalon),
        mockKpiBreakdown(activeSalon.id, 'REVENUE', state.pulseRange, { start, end }, activeSalon),
        activeSalon.absences,
      );
    },
    stellaKpiRead: (key, focus, periodLabel) =>
      activeSalon ? (readKpi(activeSalon, state, key, focus, periodLabel)?.read ?? null) : null,
    stellaSuggestions: (context) => {
      if (!activeSalon) return [];
      if (context?.bpm) return BPM_QUESTIONS;
      if (context?.analytics) return analyticsFollowUps(context.kpiKey ?? state.analytics.metric);
      const report = context?.stylistId ? mockStylistReport(activeSalon, context.stylistId, state.teamRange, state.teamCompareTo) : null;
      if (report) return stylistQuestions(report);
      const concern = context?.kpiKey ? undefined : attention()?.needs[0]?.kpi.key;
      return mockStellaSuggestions(mockDashboardForRange(activeSalon.id, state.pulseRange, activeSalon, state.compareTo), context, concern);
    },
    stellaAnswer: async (question, context) => {
      const reply = value.stellaAsk(question, context);
      return reply && { ...reply, conversationId: context?.conversationId ?? `chat_${Date.now()}` };
    },
    // Set below, once the active salon is known in either build.
    stellaChat: { id: null, messages: [], loading: false },
    keepStellaChat: () => undefined,
    newStellaChat: () => undefined,
    openStellaChat: async () => null,
    stellaChats: () => null,
    deleteStellaChat: () => undefined,
    stylists: () => teamOf(activeSalon),
    analyticsSalon: activeSalon,
    stellaAsk: (question, context) => {
      const reply = answerQuestion(question, context);
      if (!reply || !activeSalon || reply.offer || reply.draft || context?.stylistId || context?.bpm || !canNote) return reply;
      // Worth raising beside utilisation or who was away, and nowhere else.
      const range = resolveRange(state.pulseRange);
      const about = reply.highlights.some((item) => item.label === 'Utilisation') || (matchKpi(question) ?? context?.kpiKey) === 'UTILISATION' || /\b(away|off|absen\w+|leave)\b/i.test(question);
      if (!about || context?.analytics || activeSalon.syncStatus === 'not_connected') return reply;
      const dates = context?.focusDay ? { start: context.focusDay, end: context.focusDay } : range;
      const { shifts } = mockKpiBreakdown(activeSalon.id, 'UTILISATION', state.pulseRange, context?.focusDay ? dates : null, activeSalon, state.compareTo);
      return { ...reply, emptyDay: emptyDays(activeSalon.id, shifts, activeSalon.absences, state.emptyDaysAnswered, dayCount(dates.start, dates.end))[0] };
    },
    questWeek: activeSalon ? (state.quests.find((q) => q.salonId === activeSalon.id) ?? null) : null,
    setQuestStatus: (id, status) =>
      commit((prev) => ({
        ...prev,
        quests: prev.quests.map((week) => {
          const items = week.items.map((q) => (q.id === id ? { ...q, status } : q));
          const visible = items.filter((q) => q.status !== 'DISMISSED');
          return { ...week, items, total: visible.length, done: visible.filter((q) => q.status === 'DONE').length };
        }),
      })),
    addQuest: (title, detail, urgency, kpi) => {
      if (!activeSalon) return;
      const quest: Quest = {
        id: `q_${Date.now()}`,
        salonId: activeSalon.id,
        title,
        detail: detail || null,
        urgency,
        status: 'OPEN',
        stylistName: null,
        kpi: kpi ?? kpiNamed(title, detail),
      };
      commit((prev) => ({
        ...prev,
        quests: prev.quests.map((week) =>
          week.salonId === activeSalon.id
            ? { ...week, items: [quest, ...week.items], total: week.total + 1 }
            : week,
        ),
      }));
    },
    reportsForSalon: (salonId, staff) =>
      state.reports
        .filter((r) => r.salonId === salonId && (staff || r.status === 'PUBLISHED'))
        .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt)),
    reportById: (id) => state.reports.find((r) => r.id === id),
    updateReport: (id, patch) =>
      commit((prev) => ({
        ...prev,
        reports: prev.reports.map((r) => (r.id === id ? { ...r, ...patch } : r)),
      })),
    generateReport: (salonId) => {
      const salon = state.salons.find((s) => s.id === salonId);
      if (!salon) return;
      const dashboard = mockDashboard(salonId, 'WEEK', measuredSalon(state, salon));
      const report: ReportDetail = {
        id: `rep_${Date.now()}`,
        salonId,
        salonName: salon.name,
        label: new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date()),
        status: 'DRAFT' satisfies ReportStatus,
        headlineRevenue: dashboard.kpis.find((k) => k.key === 'REVENUE')?.value ?? null,
        currency: salon.currency,
        publishedAt: null,
        notes: null,
        nextStep: null,
        generatedAt: new Date().toISOString(),
        snapshot: {
          currency: salon.currency,
          kpis: dashboard.kpis,
          attention: dashboard.attention,
          clients: { newClients: 12, awaitingReturn: 7 },
          attendance: { callOuts: 0, absences: 1, minutesLost: 120 },
        },
      };
      commit((prev) => ({ ...prev, reports: [report, ...prev.reports] }));
    },
    rankings: () => (activeSalon ? mockRankings(activeSalon, state.teamRange, state.teamCompareTo) : null),
    teamRead: () => (activeSalon ? mockTeamRead(activeSalon, state.teamRange, state.teamCompareTo) : null),
    stylistReport: (stylistId) => (activeSalon ? mockStylistReport(activeSalon, stylistId, state.teamRange, state.teamCompareTo) : null),
    stylistRecords: (stylistId, report) => (activeSalon ? stylistRecords(activeSalon, stylistId, report) : null),
    createShareLink: (report, includeNote, ownerNote) => {
      const link: ShareLink = { code: newShareCode(state.shareLinks), on: true, includeNote, ownerNote, createdAt: new Date().toISOString(), report };
      commit((prev) =>
        prev.shareLinks.some((item) => item.on && item.includeNote === includeNote && isSameNote(item.ownerNote, ownerNote) && isSameReport(item.report, report))
          ? prev
          : { ...prev, shareLinks: [link, ...prev.shareLinks] },
      );
    },
    turnOffShareLinks: (report) =>
      commit((prev) => ({
        ...prev,
        shareLinks: prev.shareLinks.map((link) => (isSameReport(link.report, report) ? { ...link, on: false } : link)),
      })),
    ownerNoteFor: (report) => state.ownerNotes[ownerNoteKey(report)] ?? null,
    setOwnerNote: (report, note) =>
      commit((prev) => {
        const { [ownerNoteKey(report)]: _, ...others } = prev.ownerNotes;
        return { ...prev, ownerNotes: note ? { ...others, [ownerNoteKey(report)]: note } : others };
      }),
    absencesForSalon: (salonId) => state.absences.filter((a) => a.salonId === salonId),
    addAbsence: (input) => {
      if (!activeSalon) return;
      const absence: Absence = {
        id: `abs_${Date.now()}`,
        salonId: activeSalon.id,
        manual: true,
        ...input,
      };
      commit((prev) => ({ ...prev, absences: [absence, ...prev.absences] }));
    },
    noteTimeOff,
    answerEmptyDay: (day, away) => {
      commit((prev) => ({ ...prev, emptyDaysAnswered: [...new Set([...prev.emptyDaysAnswered, day.key])] }));
      return away ? noteTimeOff([absenceFrom(day)]) : 'OK. I’ll leave that day as it is.';
    },
    timeOffNote: () => {
      const ranked = activeSalon ? mockRankings(activeSalon, state.teamRange, state.teamCompareTo) : null;
      if (!activeSalon || !ranked?.items.length) return null;
      const { shifts } = recordsBetween(activeSalon, ranked.range);
      const note = timeOffNote(activeSalon.id, shifts, activeSalon.absences ?? [], state.emptyDaysAnswered, resolveRange(state.teamRange));
      // Only asks someone who can save the answer.
      return note && !canNote ? (note.text ? { ...note, ask: null } : null) : note;
    },
    deleteAbsence: (id) => commit((prev) => ({ ...prev, absences: prev.absences.filter((a) => a.id !== id) })),
    contextForSalon: (salonId) => (salonId ? state.contexts[salonId] : undefined) ?? NO_CONTEXT,
    saveContext: (salonId, context) => commit((prev) => ({ ...prev, contexts: { ...prev.contexts, [salonId]: context } })),
    goalsForSalon: (salonId) => (salonId ? (state.goals[salonId] ?? DEFAULT_GOALS) : DEFAULT_GOALS),
    saveGoals: (salonId, goals) =>
      commit((prev) => {
        const today = utcToday();
        const versions = goalVersions(prev, salonId);
        const same = JSON.stringify(versions.at(-1)?.goals) === JSON.stringify(goals);
        const history = same ? versions : [...versions.filter((version) => version.from !== today), { from: today, goals }];
        return { ...prev, goals: { ...prev.goals, [salonId]: goals }, goalHistory: { ...prev.goalHistory, [salonId]: history } };
      }),
    bpm: () => (activeSalon ? mockBpm(activeSalon) : null),
    markBpmSeen: (salonId, score) => commit((prev) => ({ ...prev, bpmSeen: { ...prev.bpmSeen, [salonId]: score } })),
    prefsForSalon: (salonId) => (salonId ? (state.prefs[salonId] ?? DEFAULT_PREFS) : DEFAULT_PREFS),
    savePrefs: (salonId, prefs) => commit((prev) => ({ ...prev, prefs: { ...prev.prefs, [salonId]: prefs } })),
    notificationsForSalon: (salonId) => (salonId ? (state.notifications[salonId] ?? DEFAULT_NOTIFICATIONS) : DEFAULT_NOTIFICATIONS),
    saveNotifications: (salonId, prefs) =>
      commit((prev) => ({ ...prev, notifications: { ...prev.notifications, [salonId]: prefs } })),
    alerts,
    unreadAlerts,
    markAlertsRead: () => {
      if (!activeSalon) return;
      const ids = [...new Set([...readIds, ...unreadAlerts])];
      commit((prev) => ({ ...prev, readAlerts: { ...prev.readAlerts, [activeSalon.id]: ids } }));
    },
    themeForSalon: (salonId) => (salonId ? (state.themes[salonId] ?? DEFAULT_THEME) : DEFAULT_THEME),
    // One business, one brand: every location of it changes together.
    saveTheme: (salonId, theme) =>
      commit((prev) => {
        const ids = OWNER_SALON_IDS.includes(salonId) ? OWNER_SALON_IDS : [salonId];
        return { ...prev, themes: { ...prev.themes, ...Object.fromEntries(ids.map((id) => [id, theme])) } };
      }),
    phorestForSalon: (salonId) =>
      salonId
        ? (state.phorest[salonId] ?? { connected: false, businessId: '', lastSyncedAt: null })
        : { connected: false, businessId: '', lastSyncedAt: null },
  };

  if (live) {
    const sampleSalon = state.salons.find((salon) => salon.id === 'salon_tantrum');
    Object.assign(value, {
      ...liveStore({
        live,
        account: live.account,
        state,
        canNote: (salon) => canLogAbsences(live.account?.user.role ?? null, salon?.memberRole),
        sampleSalon: sampleSalon ? measuredSalon(state, sampleSalon) : null,
      }),
      live: { checking: live.status === 'checking', loading: live.loading, error: live.error, retry: live.retry },
      signIn: async (email: string, password: string) => {
        try {
          await live.signIn(email, password);
          return null;
        } catch (error) {
          return toUserMessage(error);
        }
      },
      signUp: async (name: string, email: string, password: string, salonName: string) => {
        try {
          await live.signUp(name, email, password, salonName);
          return null;
        } catch (error) {
          return toUserMessage(error);
        }
      },
      signOut: () => {
        setOpenChats({});
        commit((prev) => ({ ...prev, activeSalonId: null }));
        void live.signOut();
      },
    } satisfies Partial<StoreValue>);
  }

  // Stella's chats. The API keeps them in the live build, and this phone keeps them in the sample build.
  const chatSalon = value.activeSalon?.id ?? '';
  const savedId = state.openStellaChats[chatSalon] ?? null;
  const rememberOpen = (id: string | null) => {
    if ((state.openStellaChats[chatSalon] ?? null) !== id) commit((prev) => ({ ...prev, openStellaChats: { ...prev.openStellaChats, [chatSalon]: id } }));
  };
  const restored = (): OpenChat & { loading: boolean } => {
    const empty = { id: null, messages: [], loading: false };
    if (!savedId) return empty;
    if (!live) {
      const chat = (state.savedStellaChats[chatSalon] ?? []).find((row) => row.id === savedId);
      return chat ? { id: chat.id, messages: chat.messages, loading: false } : empty;
    }
    // A chat deleted elsewhere reads as a new one, not as an error.
    const chat = live.read<StellaChat | false>(`stella-chat|${savedId}`, () => apiSource.loadStellaChat(savedId).catch(() => false as const));
    if (chat === undefined) return { id: savedId, messages: [], loading: true };
    return chat ? { id: chat.id, messages: chat.messages, loading: false } : empty;
  };
  Object.assign(value, {
    stellaChat: openChats[chatSalon] ? { ...openChats[chatSalon], loading: false } : restored(),
    keepStellaChat: (chat) => {
      // Going back to Stella shows every answer in full, never typing again.
      const kept = { id: chat.id, messages: chat.messages.map(({ typing: _typing, ...message }) => message) };
      setOpenChats((prev) => ({ ...prev, [chatSalon]: kept }));
      if (live) {
        rememberOpen(chat.id);
        return;
      }
      if (!chat.id) return;
      const id = chat.id;
      commit((prev) => ({
        ...prev,
        savedStellaChats: { ...prev.savedStellaChats, [chatSalon]: saveChat(prev.savedStellaChats[chatSalon] ?? [], id, chat.messages) },
        openStellaChats: { ...prev.openStellaChats, [chatSalon]: id },
      }));
    },
    newStellaChat: () => {
      setOpenChats((prev) => ({ ...prev, [chatSalon]: { id: null, messages: [] } }));
      rememberOpen(null);
    },
    openStellaChat: async (id) => {
      let chat: OpenChat | null = null;
      if (live) {
        const loaded = await apiSource.loadStellaChat(id).catch(() => null);
        if (loaded) live.put(`stella-chat|${id}`, loaded);
        chat = loaded && { id: loaded.id, messages: loaded.messages };
      } else {
        const saved = (state.savedStellaChats[chatSalon] ?? []).find((row) => row.id === id);
        chat = saved ? { id: saved.id, messages: saved.messages } : null;
      }
      if (!chat) return null;
      const opened = chat;
      setOpenChats((prev) => ({ ...prev, [chatSalon]: opened }));
      rememberOpen(opened.id);
      return opened;
    },
    stellaChats: (search) =>
      live ? (live.read<StellaChatSummary[]>(`stella-chats|${search.trim()}`, () => apiSource.listStellaChats(search)) ?? null) : searchChats(state.savedStellaChats[chatSalon] ?? [], search),
    deleteStellaChat: (id) => {
      const open = openChats[chatSalon]?.id ?? savedId;
      if (open === id) {
        setOpenChats((prev) => ({ ...prev, [chatSalon]: { id: null, messages: [] } }));
        rememberOpen(null);
      }
      if (live) {
        void live.run(async () => {
          await apiSource.deleteStellaChat(id);
          live.drop('stella-chats|');
          live.drop(`stella-chat|${id}`);
        });
        return;
      }
      commit((prev) => ({ ...prev, savedStellaChats: { ...prev.savedStellaChats, [chatSalon]: (prev.savedStellaChats[chatSalon] ?? []).filter((row) => row.id !== id) } }));
    },
  } satisfies Partial<StoreValue>);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext);
  if (!value) throw new Error('StoreProvider missing');
  return value;
}

export function useStaff(): boolean {
  const { session } = useStore();
  return canReviewReports(session?.user.role ?? null);
}

export type { KpiKey };
