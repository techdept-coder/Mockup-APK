import { API_NEEDS, COMBINATIONS, LIMITS, REFERRALS, STYLIST_RULES, UNTRACKED } from './coaching';
import { KPI_KNOWLEDGE } from './kpis';
import type { KnowledgeKpiKey, SalonKnowledge } from './types';

export { KPI_KNOWLEDGE } from './kpis';
export { SOURCES } from './sources';
export type * from './types';

/** Raise the version whenever a figure, a rule or something Stella says changes. */
export const SALON_KNOWLEDGE: SalonKnowledge = {
  version: '1',
  updated: '2026-12-31',
  kpis: Object.values(KPI_KNOWLEDGE),
  combinations: COMBINATIONS,
  stylistRules: STYLIST_RULES,
  referrals: REFERRALS,
  limits: LIMITS,
  untracked: UNTRACKED,
  apiNeeds: API_NEEDS,
};

/** Shown wherever Spark’s own coaching will go. General advice never fills this space. */
export const SPARK_EMPTY = 'Not added yet';

/** Something to aim for, never an average. Null when nothing published fits every salon. */
export const industryTarget = (key: KnowledgeKpiKey): number | null => KPI_KNOWLEDGE[key].target?.value ?? null;
