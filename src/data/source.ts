import type { Absence, Dashboard, DashboardPreference, Goal, Granularity, KpiBreakdownData, KpiKey, Quest, QuestUrgency, QuestWeek, Stylist } from '../lib/types';
import type { StellaReply } from '../mock/stella';
import type { StellaChat, StellaChatSummary } from '../mock/stellaChats';
import type { NewAbsence } from '../mock/timeOffChat';
import type { LiveAccount } from './api/account';
import type { CompareQuery, DatesLabels } from './api/kpis';

/**
 * Everything the app reads from or writes to a salon's real records. `VITE_DATA=api` uses the Salon Pulse API
 * (`src/data/api`). `VITE_DATA=sample` never reaches this: the store computes the sample salons from `src/mock`.
 */
export interface DataSource {
  signIn(email: string, password: string): Promise<void>;
  signUp(name: string, email: string, password: string, organizationName: string): Promise<void>;
  signOut(): Promise<void>;
  forgotPassword(email: string): Promise<void>;
  loadAccount(): Promise<LiveAccount>;
  loadDashboard(salonId: string, branchId: string | undefined, granularity: Granularity, dates?: CompareQuery, labels?: DatesLabels): Promise<Dashboard>;
  loadKpi(key: KpiKey, branchId: string | undefined, granularity: Granularity): Promise<KpiBreakdownData>;
  loadAbsences(salonId: string, branchId: string | undefined): Promise<Absence[]>;
  createAbsence(item: NewAbsence, salonId: string, fromStella?: boolean): Promise<Absence>;
  deleteAbsence(id: string): Promise<void>;
  loadQuests(salonId: string): Promise<QuestWeek>;
  setQuestStatus(id: string, status: Quest['status'], salonId: string): Promise<QuestWeek>;
  addQuest(title: string, detail: string, urgency: QuestUrgency, kpi: KpiKey | null, salonId: string): Promise<QuestWeek>;
  loadGoals(): Promise<Goal[]>;
  saveGoals(before: Goal[], after: Goal[]): Promise<Goal[]>;
  loadPrefs(): Promise<DashboardPreference>;
  savePrefs(prefs: DashboardPreference): Promise<DashboardPreference>;
  loadStylists(branchId: string | undefined): Promise<Stylist[]>;
  loadSuggestions(): Promise<string[]>;
  askStella(message: string, conversationId: string | null): Promise<{ reply: StellaReply; conversationId: string }>;
  listStellaChats(search: string): Promise<StellaChatSummary[]>;
  loadStellaChat(id: string): Promise<StellaChat>;
  deleteStellaChat(id: string): Promise<void>;
}
