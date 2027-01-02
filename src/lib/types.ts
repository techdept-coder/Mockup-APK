export type Role = 'spark_admin' | 'assistant' | 'salon_client';
export type MemberRole = 'owner' | 'admin' | 'member';
export type SyncStatus = 'ok' | 'stale' | 'not_connected' | 'syncing' | 'error';
export type KpiKey =
  | 'REVENUE'
  | 'AVERAGE_TICKET'
  | 'REBOOKING_RATE'
  | 'NEW_CLIENT_RETENTION'
  | 'UTILISATION'
  | 'RETAIL_PERCENTAGE'
  | 'NEW_CLIENTS'
  | 'CANCELLATIONS';
export type KpiUnit = 'currency' | 'percent' | 'count';
export type KpiStatus = 'ON_TRACK' | 'WATCH' | 'BELOW' | 'NO_TARGET' | 'NO_DATA';
export type Granularity = 'WEEK' | 'FOUR_WEEKS' | 'TWELVE_WEEKS';
export type ReportStatus = 'DRAFT' | 'PENDING_REVIEW' | 'CHANGES_REQUESTED' | 'PUBLISHED';
export type QuestStatus = 'OPEN' | 'DONE' | 'DISMISSED';
export type QuestUrgency = 'NOW' | 'THIS_WEEK';
export type ThemeMode = 'SOLID' | 'GRADIENT' | 'IMAGE';
export type ThemeTarget = 'header' | 'buttons' | 'highlights';
export type AbsenceType = 'ABSENCE' | 'CALL_OUT';
export type AbsenceRange = 'THIS_WEEK' | 'LAST_WEEK' | 'THIS_MONTH' | 'LAST_MONTH' | 'THIS_YEAR';
export type DateRangeKey =
  | 'TODAY'
  | 'YESTERDAY'
  | 'THIS_WEEK'
  | 'LAST_WEEK'
  | 'LAST_MONTH'
  | 'LAST_QUARTER'
  | 'LAST_YEAR'
  | 'CUSTOM';
/** What the selected dates are measured against. */
export type CompareTo = 'PREVIOUS' | 'LAST_YEAR_DATE' | 'LAST_YEAR_WEEKDAY';
export type ChartGrain = 'none' | 'day' | 'week' | 'month';
/** Analytics keeps its own dates and choices, so looking back never moves Pulse. */
export type AnalyticsPeriod = 'W1' | 'W4' | 'W12' | 'YTD' | 'CUSTOM';
export type AnalyticsCompare = 'PREVIOUS' | 'LAST_YEAR' | 'GOAL';
export type AnalyticsCategory = 'SALES' | 'CLIENTS' | 'PRODUCTIVITY' | 'TEAM';

export interface AnalyticsView {
  period: AnalyticsPeriod;
  customStart?: string;
  customEnd?: string;
  compareTo: AnalyticsCompare;
  category: AnalyticsCategory;
  metric: KpiKey;
  stylistId: string | null;
  /** A service as it is named on a bill, such as "Cut & finish". */
  service: string | null;
}

export type UiMode = 'classic' | 'focus';

export interface User {
  id: string;
  email: string;
  name: string;
  photoUrl?: string;
  role: Role;
  salonIds: string[];
}

export interface Salon {
  id: string;
  name: string;
  /** The suburb, for a business with more than one location. */
  location?: string;
  timezone: string;
  currency: string;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  memberRole?: MemberRole;
  /** Every set of goals and the day it started, oldest first. */
  goals?: GoalVersion[];
  /** The first day with records, for a salon that started from one report or photo. */
  recordsFrom?: string;
  /** Everyone's recorded time off, whether from Phorest, logged on Team or told to Stella. */
  absences?: Absence[];
}

export interface TrendPoint {
  start: string;
  end: string;
  value: number | null;
}

export interface PulseKpi {
  key: KpiKey;
  label: string;
  unit: KpiUnit;
  value: number | null;
  previousValue: number | null;
  target: number | null;
  benchmark: number | null;
  higherIsBetter: boolean;
  status: KpiStatus;
  trend: TrendPoint[];
  /** Why there is no value for these dates, such as "Not available for these dates". */
  unavailable?: string;
}

export interface DateRangeSelection {
  key: DateRangeKey;
  customStart?: string;
  customEnd?: string;
}

export interface DateWindow {
  start: string;
  end: string;
  label: string;
  comparisonLabel: string;
  days: number;
}

export interface Comparison {
  start: string;
  end: string;
  label: string;
  compareTo: CompareTo;
}

export interface Dashboard {
  salonId: string;
  currency: string;
  period: { start: string; end: string; granularity: Granularity; label: string };
  comparisonLabel?: string;
  comparison?: Comparison;
  kpis: PulseKpi[];
  attention: KpiKey[];
  /** How the numbers were arrived at, when not by Salon Pulse itself: "Worked out from visits and tickets". */
  note?: string;
}

export interface RevenueBar {
  key: string;
  start: string;
  end: string;
  label: string;
  value: number;
  grain: Exclude<ChartGrain, 'none'>;
  /** Still to come, so the value is what such a day usually brings. It never counts toward a total or a comparison. */
  expected?: boolean;
  /** The matching slice of the comparison period. */
  compare?: { start: string; end: string; value: number };
}

export interface RevenueStylistShare {
  id: string;
  name: string;
  revenue: number;
  share: number;
}

export interface RevenueLine {
  kind: 'SERVICE' | 'RETAIL';
  name: string;
  amount: number;
  quantity?: number;
  serviceCategory?: string;
  /** The stylist who did it, when the bill says. */
  stylistId?: string;
  /** Which of a stylist report's sales categories it counts toward, when it was matched by name. */
  mixLabel?: string;
}

export interface RevenueTransaction {
  id: string;
  transactionExternalId?: string;
  date: string;
  time: string;
  clientName: string;
  stylistId: string;
  stylistName: string;
  total: number;
  serviceAmount: number;
  retailAmount: number;
  itemCount: number;
  discountAmount: number;
  tipAmount: number;
  lines: RevenueLine[];
}

export interface VisitRecord {
  id: string;
  date: string;
  time: string;
  clientName: string;
  stylistId: string;
  stylistName: string;
  serviceName: string;
  serviceCategory: string;
  durationMinutes: number;
  totalRevenue: number;
  serviceRevenue: number;
  retailRevenue: number;
  firstVisit: boolean;
  rebooked: boolean;
  retained: boolean;
  staffRequested: boolean;
  source: 'Online booking' | 'In salon' | 'Phone';
  nextAppointmentDate: string | null;
  nextServiceName: string | null;
}

export interface ShiftAppointmentItem {
  id: string;
  time: string;
  clientName: string;
  serviceName: string;
  durationMinutes: number;
  price: number;
}

export interface ShiftRecord {
  id: string;
  date: string;
  stylistId: string;
  stylistName: string;
  windowLabel: string;
  workingMinutes: number;
  breakMinutes: number;
  timeOffMinutes: number;
  timeOffKind: 'SICK' | 'PAID' | 'UNPAID' | null;
  timeOffPolicyName: string | null;
  availableMinutes: number;
  bookedMinutes: number;
  overtimeMinutes: number;
  utilisation: number;
  appointments: ShiftAppointmentItem[];
}

export interface CancelledAppointmentRecord {
  id: string;
  appointmentExternalId: string;
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  price: number;
  clientName: string;
  stylistId: string;
  stylistName: string;
  serviceName: string;
  staffRequested: boolean;
  source: 'Online booking' | 'In salon' | 'Phone';
  bookedOn: string;
  cancelledOn: string;
}

export interface KpiBreakdownData {
  key: KpiKey;
  start: string;
  end: string;
  value: number | null;
  previousValue: number | null;
  comparison: Comparison;
  bars: RevenueBar[];
  grain: ChartGrain;
  stylists: RevenueStylistShare[];
  transactions: RevenueTransaction[];
  visits: VisitRecord[];
  shifts: ShiftRecord[];
  cancellations: CancelledAppointmentRecord[];
}

export interface RevenueBreakdown {
  start: string;
  end: string;
  revenue: number;
  previousRevenue: number;
  services: number;
  retail: number;
  stylists: RevenueStylistShare[];
  bars: RevenueBar[];
  grain: ChartGrain;
  transactions: RevenueTransaction[];
}

export interface Quest {
  id: string;
  salonId: string;
  title: string;
  detail: string | null;
  urgency: QuestUrgency;
  status: QuestStatus;
  stylistName: string | null;
  /** The number it helps. */
  kpi?: KpiKey | null;
}

export interface QuestWeek {
  salonId: string;
  done: number;
  total: number;
  resetsOn: string;
  streakWeeks: number;
  items: Quest[];
}

export interface ReportSummary {
  id: string;
  salonId: string;
  salonName: string;
  label: string;
  status: ReportStatus;
  headlineRevenue: number | null;
  currency: string;
  publishedAt: string | null;
}

export interface ReportDetail extends ReportSummary {
  notes: string | null;
  nextStep: string | null;
  generatedAt: string;
  snapshot: {
    currency: string;
    kpis: PulseKpi[];
    attention: KpiKey[];
    clients: { newClients: number; awaitingReturn: number };
    attendance: { callOuts: number; absences: number; minutesLost: number };
  };
}

export interface Stylist {
  id: string;
  displayName: string;
}

export interface StylistRanking {
  rank: number;
  stylist: Stylist;
  revenue: number;
  previousRevenue: number;
  rebookingRate: number | null;
  averageTicket: number | null;
  share: number;
  /** This stylist's own revenue goal for the dates on screen. */
  goal: number | null;
  /** "Away Tue, 7.1 hours". */
  away?: string | null;
  /** The share of their rostered time they were there for. */
  present?: number;
}

export type StylistGoalKey = Extract<
  KpiKey,
  'REVENUE' | 'REBOOKING_RATE' | 'AVERAGE_TICKET' | 'NEW_CLIENT_RETENTION' | 'UTILISATION'
>;

/** Stella on one of a stylist's numbers, from that stylist's records alone. */
export interface StylistKpiRead {
  /** How it moved from the dates it is compared with. */
  moved: string;
  facts: Array<{ title: string; detail: string; tone: 'good' | 'bad' | 'neutral' }>;
  summary: string;
  nextStep: string;
  tooFew: boolean;
  /** New clients haven't had time to return, so the number can't be judged yet. */
  early?: boolean;
}

export interface StylistRead extends StylistKpiRead {
  kpi: StylistGoalKey;
  headline: string;
  /** Set when a number further from goal was passed over for having too few records. */
  aside: string | null;
}

/** Holds no client names or contact details, because a copy is kept with every shared link. */
export interface StylistReport {
  stylist: Stylist & { title: string };
  salonId: string;
  salonName: string;
  currency: string;
  start: string;
  end: string;
  /** "Last week", "Last month" and so on. */
  label: string;
  comparison: {
    start: string;
    end: string;
    compareTo: CompareTo;
    /** "vs. week before", for beside a change. */
    text: string;
  };
  rank: number;
  kpis: PulseKpi[];
  clients: { visits: number; firstVisits: number; notRebooked: number };
  mix: Array<{ label: string; amount: number; share: number }>;
  /** The five weeks up to this one. Empty when the dates are not a single week. */
  weeks: Array<{ start: string; revenue: number }>;
  attendance: { callOuts: number; absences: number; minutes: number; latest: string | null };
  /** When they were away and what it did to their utilisation. Missing on links made before this was kept. */
  away?: { text: string; effect: string } | null;
  reads: Record<StylistGoalKey, StylistKpiRead>;
  read: StylistRead;
}

/** A few words from the salon owner, shown on one stylist's report for one set of dates. */
export interface OwnerNote {
  from: string;
  text: string;
}

/** A short link to one report, frozen as it was when the link was made. */
export interface ShareLink {
  code: string;
  on: boolean;
  includeNote: boolean;
  /** Missing on links made before owners could add a note. */
  ownerNote?: OwnerNote | null;
  createdAt: string;
  report: StylistReport;
}

export interface Absence {
  id: string;
  salonId: string;
  stylistId: string;
  stylistName: string;
  type: AbsenceType;
  date: string;
  minutes: number;
  reason: string;
  /** Added here, so it can be deleted here. */
  manual: boolean;
  /** Told to Stella, or confirmed when she asked. */
  source?: 'STELLA';
}

export interface Goal {
  kpi: KpiKey;
  weeklyTarget: number;
}

/** The salon's goals from one day until the next set starts. */
export interface GoalVersion {
  from: string;
  goals: Goal[];
}

export interface DashboardPreference {
  metrics: KpiKey[];
  heroMode: 'FURTHEST_FROM_GOAL' | 'FIXED';
  heroKpi: KpiKey | null;
}

export type NotificationType = 'sales' | 'attention' | 'seats' | 'winBack';
export type NotifyFrequency = 'OFF' | 'INSTANT' | 'DAILY' | 'WEEKLY' | 'MONTHLY';
export type SendTime = 'MORNING' | 'MIDDAY' | 'EVENING';

export interface NotificationPrefs extends Record<NotificationType, NotifyFrequency> {
  sendTime: SendTime;
}

export interface SalonTheme {
  mode: ThemeMode;
  color: string;
  gradient: { angle: number; stops: Array<{ color: string; position: number }> } | null;
  applyTo: ThemeTarget[];
}

export interface PhorestState {
  connected: boolean;
  businessId: string;
  lastSyncedAt: string | null;
}

export type SetupStep = 'salon' | 'colours' | 'numbers' | 'ready';
export type NumbersSource = 'PHOREST' | 'UPLOAD' | 'PHOTO';

/** Where a new salon is in setting up, and its free trial. Sample salons don't have one. */
export interface SalonSetup {
  step: SetupStep;
  website: string;
  /** Set once the website has been read or skipped, so coming back doesn't read it again. */
  coloursReady: boolean;
  numbersFrom: NumbersSource | null;
  /** The day they were added. Missing on salons set up before it was kept. */
  numbersAddedOn?: string;
  /** Local date of sign-up, which is day 1. */
  trialStartedOn: string;
  done: boolean;
}

/** What the owner has told Stella about the business. A question not asked yet is missing. */
export interface BusinessAnswers {
  team?: string;
  teamMix?: string[];
  position?: string;
  niche?: string;
  /** Names from the catalogue. Empty means there isn't one, no preference, or not sure. */
  signature?: string[];
  sellMore?: string[];
  margins?: string[];
  priority?: string;
  obstacle?: string;
  obstacleOther?: string;
  /** A number, a milestone's id, or null for "help me set one". */
  target?: number | string | null;
}

export interface BusinessContext {
  answers: BusinessAnswers;
  /** Local date the last question was answered, which is day 1 of the 90. */
  finishedOn: string | null;
}

export interface SessionState {
  user: User;
  isOnboarding: boolean;
}
