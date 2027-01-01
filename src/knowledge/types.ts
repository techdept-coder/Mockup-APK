/**
 * What Stella knows about running a salon. Nothing in this folder may import from the rest of the app, so the
 * API can use the same file later.
 */

export type KnowledgeKpiKey = 'REVENUE' | 'AVERAGE_TICKET' | 'REBOOKING_RATE' | 'NEW_CLIENT_RETENTION' | 'UTILISATION' | 'RETAIL_PERCENTAGE' | 'NEW_CLIENTS' | 'CANCELLATIONS';

/** High: measured, with the method stated. Medium: several sources agree, or one large set of data. Low: one opinion, or no method given. */
export type Confidence = 'high' | 'medium' | 'low' | 'none';

export type Who = 'Owner' | 'Stylist' | 'Front desk';

export interface Source {
  title: string;
  publisher: string;
  url: string;
  /** When it was published or last updated, as the page says. Null when it gives no date. */
  published: string | null;
  /** What the publisher sells to salons, since that can shape what it says. */
  sells: 'software' | 'coaching' | 'nothing';
}

export interface Figure {
  id: string;
  /** Typical is an average or middle. A target is something to aim for, and is never called an average. */
  kind: 'typical' | 'target' | 'range';
  value: string;
  what: string;
  country: string;
  /** The year the figure describes. Null when the source doesn't say. */
  year: string | null;
  /** A key of SOURCES. Null means no source was found. */
  source: string | null;
  confidence: Confidence;
  caveat: string | null;
  /** False when quoting it to an owner would mislead them. */
  quote: boolean;
}

export interface Check {
  ask: string;
  /** Where the answer is today: in the app and the API, only in the prototype’s sample data, or nowhere yet. */
  data: 'both' | 'prototype' | 'missing';
  /** Ids of the actions it leads to. */
  then: string[];
}

export interface Action {
  id: string;
  does: string;
  who: Who;
  /** How long before it shows. */
  shows: string;
  notWhen: string;
}

export interface SparkCoaching {
  text: string;
  author: string;
  approvedOn: string;
  /** Whether it replaces the general advice or sits beside it. */
  use: 'instead' | 'alongside';
}

export interface KpiKnowledge {
  id: string;
  key: KnowledgeKpiKey;
  /** The label, line and explanation shown in the app. `lib/kpis.ts` reads them from here. */
  name: string;
  short: string;
  meaning: string;
  formula: string;
  counts: string[];
  doesNotCount: string[];
  /** Why it may not match the owner’s Phorest report, and the Phorest pages that say so. */
  phorest: string;
  phorestSources: string[];
  /** Shown as “Industry target” on the number’s page. Null when nothing published fits every salon. */
  target: { value: number; figure: string } | null;
  figures: Figure[];
  /** Figures that were looked for and not found. */
  notFound: string[];
  /** Under `few`, give the count and don’t judge. Under `solid`, call it an early sign. Null when it isn’t a sample. */
  sample: { few: number; solid: number; of: string } | null;
  /** Days a client needs before the number can be judged. */
  waitDays: number | null;
  traps: string[];
  checks: Check[];
  actions: Action[];
  say: string[];
  avoid: string[];
  related: { id: string; why: string }[];
  spark: SparkCoaching | null;
  review: { status: 'draft' | 'reviewed'; by: string | null; on: string | null };
}

export interface Combination {
  id: string;
  kpis: KnowledgeKpiKey[];
  pattern: string;
  likely: string;
  mistake: string;
  check: string;
}

export interface Referral {
  id: string;
  subject: string;
  /** Her whole answer. It names both countries, because she isn’t told which one the salon is in. */
  say: string;
  sources: string[];
}

/** A question she can’t or shouldn’t answer, and what she says instead. */
export interface Limit {
  id: string;
  subject: string;
  say: string;
}

export interface UntrackedKpi {
  id: string;
  name: string;
  tells: string;
  needs: string;
  figures: Figure[];
}

export interface SalonKnowledge {
  version: string;
  updated: string;
  kpis: KpiKnowledge[];
  combinations: Combination[];
  stylistRules: string[];
  referrals: Referral[];
  limits: Limit[];
  untracked: UntrackedKpi[];
  /** What the API’s Stella is missing. The prototype already does most of these with sample data. */
  apiNeeds: string[];
}
