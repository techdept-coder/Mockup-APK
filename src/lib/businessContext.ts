import type { BusinessAnswers } from './types';

/**
 * What Stella asks an owner about the business. Add a question by adding a numbered step here: the count, the progress
 * line and the list of answers all follow from it.
 */
export type ContextStepId = keyof BusinessAnswers;

export interface ContextStep {
  id: ContextStepId;
  section: number;
  /** Position in the count. A follow-up has none, because it belongs to the question before it. */
  number: number | null;
  kind: 'one' | 'many' | 'text' | 'catalog' | 'target';
  title: string;
  hint?: string;
  options?: ReadonlyArray<{ id: string; label: string }>;
  /** The answer for someone who can't or doesn't want to choose. Saved as an empty list, or null for the target. */
  none?: string;
  max?: number;
  /** Which parts of the catalogue can be chosen. */
  from?: 'services' | 'all';
  placeholder?: string;
}

export const CONTEXT_SECTIONS = ['Business model', 'Services', 'Objectives'] as const;

const PAY = [
  { id: 'commission', label: 'Commission-based' },
  { id: 'hourly', label: 'Hourly or salary-based' },
  { id: 'rental', label: 'Chair or booth rental' },
];

const STEPS: ContextStep[] = [
  {
    id: 'team',
    section: 0,
    number: 1,
    kind: 'one',
    title: 'How is your salon team compensated?',
    options: [...PAY, { id: 'mix', label: 'Combination of compensation models' }, { id: 'solo', label: 'Independent owner-operator' }],
  },
  { id: 'teamMix', section: 0, number: null, kind: 'many', title: 'Which models do you combine?', hint: 'Choose all that apply.', options: PAY },
  {
    id: 'position',
    section: 0,
    number: 2,
    kind: 'one',
    title: 'How do you position your business in the market?',
    options: [
      { id: 'affordable', label: 'Affordable and accessible' },
      { id: 'mid', label: 'Mid-market' },
      { id: 'premium', label: 'Premium' },
      { id: 'luxury', label: 'Luxury' },
      { id: 'niche', label: 'Specialized or niche' },
    ],
  },
  { id: 'niche', section: 0, number: null, kind: 'text', title: 'What do you specialize in?', placeholder: 'Curly hair' },
  {
    id: 'signature',
    section: 1,
    number: 3,
    kind: 'catalog',
    from: 'services',
    max: 1,
    title: 'What is your signature service?',
    hint: 'The service your business is best known for or wants to be known for.',
    none: 'We don’t have a signature service yet.',
  },
  {
    id: 'sellMore',
    section: 1,
    number: 4,
    kind: 'catalog',
    from: 'all',
    max: 3,
    title: 'Which services or products would you like to sell more of?',
    hint: 'Select up to three from your existing catalog.',
    none: 'No specific preference',
  },
  {
    id: 'margins',
    section: 1,
    number: 5,
    kind: 'catalog',
    from: 'all',
    title: 'Which services or products deliver the highest profit margins for your business?',
    hint: 'What you keep after product and staff costs.',
    none: 'I’m not sure yet.',
  },
  {
    id: 'priority',
    section: 2,
    number: 6,
    kind: 'one',
    title: 'What is your number one business priority over the next 90 days?',
    options: [
      { id: 'revenue', label: 'Increase revenue' },
      { id: 'profit', label: 'Improve profitability' },
      { id: 'clients', label: 'Attract new clients' },
      { id: 'retention', label: 'Improve client retention' },
      { id: 'fill', label: 'Fill appointment availability' },
      { id: 'retail', label: 'Increase retail sales' },
      { id: 'team', label: 'Improve team performance' },
      { id: 'expand', label: 'Expand the business' },
      { id: 'costs', label: 'Reduce operating costs' },
    ],
  },
  {
    id: 'obstacle',
    section: 2,
    number: 7,
    kind: 'one',
    title: 'What is your biggest obstacle to achieving this goal?',
    options: [
      { id: 'demand', label: 'Insufficient client demand' },
      { id: 'retention', label: 'Low client retention' },
      { id: 'capacity', label: 'Limited staff or appointment capacity' },
      { id: 'costs', label: 'High operating costs' },
      { id: 'team', label: 'Inconsistent team performance' },
      { id: 'marketing', label: 'Limited marketing resources' },
      { id: 'visibility', label: 'Limited visibility into business performance' },
      { id: 'other', label: 'Other' },
    ],
  },
  { id: 'obstacleOther', section: 2, number: null, kind: 'text', title: 'What is getting in the way?', placeholder: 'Roadworks outside the salon' },
  {
    id: 'target',
    section: 2,
    number: 8,
    kind: 'target',
    title: 'What measurable result would you like to achieve?',
    none: 'Help me establish a realistic target.',
  },
];

export const CONTEXT_COUNT = STEPS.filter((step) => step.number).length;

/** The questions that apply, given the answers so far. Follow-ups show only when asked for, and a team of one isn't asked about its team. */
export function contextSteps(answers: BusinessAnswers): ContextStep[] {
  return STEPS.filter((step) => {
    if (step.id === 'teamMix') return answers.team === 'mix';
    if (step.id === 'niche') return answers.position === 'niche';
    if (step.id === 'obstacleOther') return answers.obstacle === 'other';
    return true;
  }).map((step) =>
    answers.team === 'solo' && (step.id === 'priority' || step.id === 'obstacle') ? { ...step, options: step.options?.filter((option) => option.id !== 'team') } : step,
  );
}

export function firstUnanswered(answers: BusinessAnswers): ContextStep | undefined {
  return contextSteps(answers).find((step) => answers[step.id] === undefined);
}

export function answeredCount(answers: BusinessAnswers): number {
  return contextSteps(answers).filter((step) => step.number && answers[step.id] !== undefined).length;
}

/** Saves one answer, and clears any other that no longer fits it. */
export function withAnswer(answers: BusinessAnswers, patch: BusinessAnswers): BusinessAnswers {
  const next = { ...answers, ...patch };
  // A target is measured in the priority's own number.
  if (next.priority !== answers.priority) delete next.target;
  for (const id of ['priority', 'obstacle'] as const) {
    const options = contextSteps(next).find((step) => step.id === id)?.options;
    if (next[id] !== undefined && !options?.some((option) => option.id === next[id])) {
      delete next[id];
      if (id === 'priority') delete next.target;
    }
  }
  const asked = new Set(contextSteps(next).map((step) => step.id));
  for (const id of Object.keys(next) as ContextStepId[]) if (!asked.has(id)) delete next[id];
  return next;
}

export function optionLabel(step: ContextStep, id: string): string {
  return step.options?.find((option) => option.id === id)?.label ?? id;
}
