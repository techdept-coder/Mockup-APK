import { KPI_KNOWLEDGE, type KpiKnowledge } from '../knowledge';
import { computeDelta } from './format';
import type { KpiKey, KpiStatus, KpiUnit, PulseKpi, StylistGoalKey } from './types';

export const KPI_KEYS: KpiKey[] = [
  'REVENUE',
  'AVERAGE_TICKET',
  'REBOOKING_RATE',
  'NEW_CLIENT_RETENTION',
  'UTILISATION',
  'RETAIL_PERCENTAGE',
  'NEW_CLIENTS',
  'CANCELLATIONS',
];

/** The wording lives in the salon knowledge file, so the app and Stella always explain a number the same way. */
const fromKnowledge = <T>(pick: (entry: KpiKnowledge) => T) => Object.fromEntries(KPI_KEYS.map((key) => [key, pick(KPI_KNOWLEDGE[key])])) as Record<KpiKey, T>;

export const KPI_INFO = fromKnowledge(({ name, short }) => ({ label: name, description: short }));

export const KPI_UNITS: Record<KpiKey, 'CURRENCY' | 'PERCENT' | 'COUNT'> = {
  REVENUE: 'CURRENCY',
  AVERAGE_TICKET: 'CURRENCY',
  REBOOKING_RATE: 'PERCENT',
  NEW_CLIENT_RETENTION: 'PERCENT',
  UTILISATION: 'PERCENT',
  RETAIL_PERCENTAGE: 'PERCENT',
  NEW_CLIENTS: 'COUNT',
  CANCELLATIONS: 'COUNT',
};

export const KPI_UNIT: Record<KpiKey, KpiUnit> = {
  REVENUE: 'currency',
  AVERAGE_TICKET: 'currency',
  REBOOKING_RATE: 'percent',
  NEW_CLIENT_RETENTION: 'percent',
  UTILISATION: 'percent',
  RETAIL_PERCENTAGE: 'percent',
  NEW_CLIENTS: 'count',
  CANCELLATIONS: 'count',
};

/** Shorter names for a stylist's report, where space is tight. */
export const STYLIST_KPI_LABELS: Record<StylistGoalKey, string> = {
  REVENUE: 'Revenue',
  REBOOKING_RATE: 'Rebooking',
  AVERAGE_TICKET: 'Avg ticket',
  NEW_CLIENT_RETENTION: 'New retention',
  UTILISATION: 'Utilisation',
};

export const LOWER_IS_BETTER = new Set<KpiKey>(['CANCELLATIONS']);

export const KPI_DESCRIPTIONS = fromKnowledge((entry) => entry.meaning);

export function goalColor(status: KpiStatus): string {
  if (status === 'BELOW') return 'var(--goal-missed)';
  if (status === 'WATCH') return 'var(--attention)';
  return 'var(--goal-met)';
}

/** Good news worth filling with colour: the number improved, or it reached its goal. No change alone doesn't count. */
export function isPositive(kpi: PulseKpi): boolean {
  const delta = computeDelta(kpi);
  const improved = delta !== null && delta.direction !== 'flat' && delta.isGood;
  return kpi.value !== null && (improved || kpi.status === 'ON_TRACK');
}

export function statusOf(kpi: Pick<PulseKpi, 'value' | 'target' | 'higherIsBetter'>): KpiStatus {
  if (kpi.value === null) return 'NO_DATA';
  if (kpi.target === null) return 'NO_TARGET';
  if (kpi.target <= 0) return kpi.higherIsBetter || kpi.value <= 0 ? 'ON_TRACK' : 'BELOW';
  const ratio = kpi.higherIsBetter ? kpi.value / kpi.target : kpi.target / Math.max(kpi.value, 0.0001);
  if (ratio >= 1) return 'ON_TRACK';
  if (ratio >= 0.9) return 'WATCH';
  return 'BELOW';
}
