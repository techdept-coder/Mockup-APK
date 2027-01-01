import { DATE_RANGE_OPTIONS } from '../lib/dates';
import { DEFAULT_NOTIFICATIONS } from '../lib/notifications';
import type { Absence, DashboardPreference, DateRangeSelection, Goal, KpiKey, ReportDetail, Salon, Stylist, StylistReport } from '../lib/types';
import { mockAlerts } from '../mock/alerts';
import { mockAnalytics, mockAnalyticsBreakdown } from '../mock/analytics';
import { BPM_QUESTIONS, mockBpm } from '../mock/bpm';
import { DEFAULT_GOALS, DEFAULT_PREFS } from '../mock/fixtures';
import { mockStellaHeadline, type StellaAskContext, type StellaReply } from '../mock/stella';
import { isUrgent } from '../mock/stellaKnowledge';
import type { Persisted, StoreValue } from '../mock/store';
import { firstNameOf } from '../mock/stylists';
import { habitAnswer, howToNote, notedText, offerTimeOff, readTimeOff, type NewAbsence } from '../mock/timeOffChat';
import type { Dashboard, KpiBreakdownData, QuestWeek } from '../lib/types';
import { apiSource } from './api';
import { branchOf, type LiveAccount } from './api/account';
import { liveAttention } from './api/attention';
import { breakdownOf, focusOf, granularityFor, loadKpiDetail, type KpiDetail } from './api/kpis';
import { loadReport, loadReports } from './api/reports';
import { loadRankings, loadStylistReport, type Rankings } from './api/team';
import type { Live } from './live';

/** A range saved by the sample build, or the default, may be one the API can't measure. */
const liveRange = (range: DateRangeSelection): DateRangeSelection => (DATE_RANGE_OPTIONS.some((option) => option.value === range.key) ? range : { key: 'LAST_WEEK' });

/** One breakdown per response, so screens get the same object on every render until the numbers change. */
const breakdowns = new WeakMap<KpiDetail, KpiBreakdownData>();

const VOICE_OFF: StellaReply = { answer: 'Talking to Stella isn’t connected to your live numbers yet. Type your question instead.', highlights: [], followUps: [] };

interface Context {
  live: Live;
  account: LiveAccount | null;
  state: Persisted;
  canNote: (salon: Salon | null) => boolean;
  /** The sample salon the Sample areas are drawn from. */
  sampleSalon: Salon | null;
}

/**
 * The store for `VITE_DATA=api`: the same reads and writes as the sample store, answered from the Salon Pulse API.
 * What the API has no data for (Analytics, the Pulse score, alerts) still comes from the sample salon, marked Sample.
 * Stella's reads that explain a number from individual records have nothing to work from, so they return null.
 */
export function liveStore({ live, account, state, canNote, sampleSalon }: Context): Partial<StoreValue> {
  const pulseRange = liveRange(state.pulseRange);
  const teamRange = liveRange(state.teamRange);
  const pulseGrain = granularityFor(pulseRange);
  const teamGrain = granularityFor(teamRange);
  // Nothing to ask the API for before sign-in, and no sample salon stands in for a real one.
  if (!account) return { session: null, salonsForUser: [], activeSalon: null, pulseRange, teamRange };
  const branch = (salon: Salon) => branchOf(salon, account);

  const goals = live.read<Goal[]>('goals', apiSource.loadGoals);
  const absencesOf = (salon: Salon) => live.read<Absence[]>(`absences|${salon.id}`, () => apiSource.loadAbsences(salon.id, branch(salon))) ?? [];
  const salonsForUser: Salon[] = (account?.salons ?? []).map((salon) => ({
    ...salon,
    goals: [{ from: '2000-01-01', goals: goals ?? DEFAULT_GOALS }],
    absences: absencesOf(salon),
  }));
  const activeSalon = salonsForUser.find((salon) => salon.id === state.activeSalonId) ?? salonsForUser[0] ?? null;

  const dashboardFor = (salon: Salon, grain = pulseGrain) =>
    live.read<Dashboard>(`dash|${salon.id}|${grain}`, () => apiSource.loadDashboard(salon.id, branch(salon), grain)) ?? null;
  const detailFor = (salon: Salon, key: KpiKey) =>
    live.read<KpiDetail>(`kpi|${salon.id}|${key}|${pulseGrain}`, () => loadKpiDetail(key, branch(salon), pulseGrain)) ?? null;
  const kpiFor = (salon: Salon, key: KpiKey): KpiBreakdownData | null => {
    const detail = detailFor(salon, key);
    if (!detail) return null;
    const known = breakdowns.get(detail);
    if (known) return known;
    const made = breakdownOf(detail, pulseGrain);
    breakdowns.set(detail, made);
    return made;
  };
  const rankingsFor = (salon: Salon): Rankings | null => {
    const dashboard = dashboardFor(salon, teamGrain);
    if (!dashboard) return null;
    const previous = dashboard.kpis.find((kpi) => kpi.key === 'REVENUE')?.previousValue ?? null;
    return live.read<Rankings>(`rank|${salon.id}|${teamGrain}`, () => loadRankings(branch(salon), teamGrain, previous)) ?? null;
  };
  const stylistsFor = (salon: Salon | null) =>
    salon ? (live.read<Stylist[]>(`stylists|${salon.id}`, () => apiSource.loadStylists(branch(salon))) ?? []) : [];
  const reports = activeSalon ? (live.read<ReportDetail[]>(`reports|${activeSalon.id}`, () => loadReports(activeSalon)) ?? []) : [];

  /** After a change that moves the numbers, everything built from them is fetched again. */
  const refreshNumbers = () => ['dash|', 'kpi|', 'rank|', 'stylist|', 'suggestions'].forEach(live.drop);

  /** Everything Stella says here comes from the API, except noting time off, which she reads and confirms on the phone. */
  async function answer(question: string, context?: StellaAskContext): Promise<StellaReply | null> {
    if (!activeSalon) return null;
    const chat = context?.conversationId ?? null;
    const team = stylistsFor(activeSalon);
    const person = team.find((stylist) => stylist.id === context?.stylistId) ?? null;
    if (!isUrgent(question, team.map((stylist) => firstNameOf(stylist.displayName)))) {
      const told = readTimeOff(question, team, { waiting: context?.waiting, person });
      if (told) return { ...offerTimeOff(told, activeSalon, canNote(activeSalon), undefined, team), conversationId: chat };
      const local = habitAnswer(question, team) ?? howToNote(question, team);
      if (local) return { ...local, conversationId: chat };
    }
    try {
      const { reply, conversationId } = await apiSource.askStella(question, chat);
      live.drop('stella-chats|');
      return { ...reply, conversationId };
    } catch (error) {
      return { answer: error instanceof Error ? error.message : 'Stella couldn’t answer just now. Try again.', highlights: [], followUps: [], conversationId: chat };
    }
  }

  function createAbsences(items: NewAbsence[], salon: Salon, fromStella: boolean) {
    void live.run(async () => {
      for (const item of items) await apiSource.createAbsence(item, salon.id, fromStella);
      live.drop(`absences|${salon.id}`);
    });
  }

  const quests = activeSalon ? (live.read<QuestWeek>(`quests|${activeSalon.id}`, () => apiSource.loadQuests(activeSalon.id)) ?? null) : null;
  const sample = sampleSalon;
  const notifications = (sample && state.notifications[sample.id]) ?? DEFAULT_NOTIFICATIONS;

  return {
    session: account ? { user: account.user, isOnboarding: false } : null,
    salonsForUser,
    activeSalon,
    pulseRange,
    teamRange,
    compareTo: 'PREVIOUS',
    teamCompareTo: 'PREVIOUS',
    setupForSalon: () => null,
    phorestForSalon: () => account?.phorest ?? { connected: false, businessId: '', lastSyncedAt: null },

    pulseDashboard: () => (activeSalon ? dashboardFor(activeSalon) : null),
    dashboard: (granularity = 'WEEK') => (activeSalon ? dashboardFor(activeSalon, granularity) : null),
    kpiBreakdown: (key, focus) => {
      const data = activeSalon ? kpiFor(activeSalon, key) : null;
      return data && focus ? focusOf(data, focus) : data;
    },
    revenueBreakdown: () => null,
    dayKpis: () => null,
    stellaHeadline: () => {
      const data = activeSalon ? dashboardFor(activeSalon) : null;
      return data ? mockStellaHeadline(data) : null;
    },
    attention: () => {
      const data = activeSalon ? dashboardFor(activeSalon) : null;
      return activeSalon && data ? liveAttention(data, pulseGrain, (key) => detailFor(activeSalon, key), quests) : null;
    },
    hiddenInsights: () => null,
    stellaKpiRead: () => null,
    timeOffNote: () => null,
    teamRead: () => null,

    stellaSuggestions: (context) => (context?.bpm ? BPM_QUESTIONS : (live.read<string[]>('suggestions', apiSource.loadSuggestions) ?? [])),
    stellaAsk: () => VOICE_OFF,
    stellaAnswer: answer,
    noteTimeOff: (items) => {
      if (!activeSalon || !items.length || !canNote(activeSalon)) return 'That wasn’t saved.';
      createAbsences(items, activeSalon, true);
      return notedText(items);
    },

    questWeek: quests,
    setQuestStatus: (id, status) => {
      if (!activeSalon) return;
      void live.run(async () => live.put(`quests|${activeSalon.id}`, await apiSource.setQuestStatus(id, status, activeSalon.id)));
    },
    addQuest: (title, detail, urgency, kpi) => {
      if (!activeSalon) return;
      void live.run(async () => live.put(`quests|${activeSalon.id}`, await apiSource.addQuest(title, detail, urgency, kpi ?? null, activeSalon.id)));
    },

    goalsForSalon: () => goals ?? DEFAULT_GOALS,
    saveGoals: (_salonId, next) => {
      const before = goals ?? [];
      live.put('goals', next);
      void live.run(async () => {
        live.put('goals', await apiSource.saveGoals(before, next));
        refreshNumbers();
      });
    },
    prefsForSalon: () => live.read<DashboardPreference>('prefs', apiSource.loadPrefs) ?? DEFAULT_PREFS,
    savePrefs: (_salonId, prefs) => {
      live.put('prefs', prefs);
      void live.run(async () => live.put('prefs', await apiSource.savePrefs(prefs)));
    },

    stylists: () => stylistsFor(activeSalon),
    absencesForSalon: (salonId) => {
      const salon = salonsForUser.find((item) => item.id === salonId);
      return salon ? absencesOf(salon) : [];
    },
    addAbsence: (input) => {
      if (activeSalon) createAbsences([input], activeSalon, false);
    },
    deleteAbsence: (id) => {
      if (!activeSalon) return;
      void live.run(async () => {
        await apiSource.deleteAbsence(id);
        live.drop(`absences|${activeSalon.id}`);
      });
    },

    rankings: () => (activeSalon ? rankingsFor(activeSalon) : null),
    stylistReport: (stylistId): StylistReport | null => {
      if (!activeSalon) return null;
      const rank = rankingsFor(activeSalon)?.items.find((item) => item.stylist.id === stylistId)?.rank ?? 0;
      return live.read<StylistReport>(`stylist|${activeSalon.id}|${stylistId}|${teamGrain}`, () => loadStylistReport(activeSalon, stylistId, branch(activeSalon), teamGrain, rank)) ?? null;
    },
    reportsForSalon: () => reports,
    reportById: (id) => {
      if (!activeSalon) return undefined;
      return live.read<ReportDetail>(`report|${id}`, () => loadReport(id, activeSalon)) ?? reports.find((report) => report.id === id);
    },

    analyticsData: () => (sample ? mockAnalytics(sample, state.analytics) : null),
    analyticsBreakdown: (point) =>
      sample ? mockAnalyticsBreakdown(sample, state.analytics, { start: point?.start ?? undefined, end: point?.end ?? undefined, stylistId: point?.stylistId }) : null,
    analyticsSalon: sample,
    bpm: () => (sample ? mockBpm(sample) : null),
    alerts: sample ? mockAlerts(sample, notifications) : [],
    // Sample alerts never count as new, or the bell would always have something waiting.
    unreadAlerts: [],
    markAlertsRead: () => undefined,
  };
}
