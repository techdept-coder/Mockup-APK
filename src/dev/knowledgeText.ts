import { SOURCES, SPARK_EMPTY, type Confidence, type Figure, type KpiKnowledge, type SalonKnowledge } from '../knowledge';

export interface Note {
  text: string;
  links?: { label: string; url: string }[];
}

/** One line in the list, with what opens under it. The panel and the Markdown both print this, so they always match. */
export interface KnowledgeRow {
  id: string;
  title: string;
  line: string;
  status: KpiKnowledge['review']['status'] | null;
  parts: { title: string; notes: Note[] }[];
}

const CONFIDENCE: Record<Confidence, string> = { high: 'High confidence.', medium: 'Medium confidence.', low: 'Low confidence.', none: 'No source found.' };
const KINDS: Record<Figure['kind'], string> = { typical: 'Typical', target: 'Target', range: 'Range' };
const SELLS = { software: ', sells software', coaching: ', sells coaching', nothing: '' };
const DATA = { both: '', prototype: ' Only the prototype can check this today.', missing: ' The numbers don’t show this, so ask.' };

const plain = (items: readonly string[]): Note[] => items.map((text) => ({ text }));
const join = (...parts: Array<string | false | null>) => parts.filter(Boolean).join(' ');

function linksTo(ids: readonly string[]): Note['links'] {
  return ids.flatMap((id) => {
    const source = SOURCES[id];
    return source ? [{ label: `${source.title} (${source.publisher}${source.published ? `, ${source.published}` : ''}${SELLS[source.sells]})`, url: source.url }] : [];
  });
}

function figureNote(figure: Figure): Note {
  const about = `${figure.what}, ${figure.country}, ${figure.year ?? 'undated'}.`;
  return {
    text: join(
      `${KINDS[figure.kind]}: ${figure.value}${figure.value.endsWith('.') ? '' : '.'}`,
      about,
      CONFIDENCE[figure.confidence],
      figure.caveat,
      !figure.quote && 'Stella never quotes this to an owner.',
    ),
    links: linksTo(figure.source ? [figure.source] : []),
  };
}

function targetNote({ target, figures }: KpiKnowledge): Note {
  if (!target) return { text: 'None. Nothing published fits every salon, so the salon’s own goal is what counts.' };
  const figure = figures.find((item) => item.id === target.figure);
  return { text: `${target.value}%. Something to aim for, not an average. From “${figure?.what}”, below.` };
}

function kpiRow(entry: KpiKnowledge, nameOf: (id: string) => string): KnowledgeRow {
  const stepsFor = (ids: string[]) => ids.map((id) => entry.actions.findIndex((action) => action.id === id) + 1).join(' or ');
  const { sample, waitDays, spark } = entry;
  return {
    id: entry.id,
    title: entry.name,
    line: entry.short,
    status: entry.review.status,
    parts: [
      { title: 'Means', notes: plain([entry.meaning, entry.formula]) },
      { title: 'Counts', notes: plain(entry.counts) },
      { title: 'Doesn’t count', notes: plain(entry.doesNotCount) },
      { title: 'Why it may not match Phorest', notes: [{ text: entry.phorest, links: linksTo(entry.phorestSources) }] },
      { title: 'Industry target', notes: [targetNote(entry)] },
      { title: 'Published figures', notes: entry.figures.map(figureNote) },
      { title: 'No source found for', notes: plain(entry.notFound) },
      {
        title: 'Is it fair to judge yet?',
        notes: plain([
          sample
            ? `Under ${sample.few} ${sample.of}: too early to tell. From ${sample.few} to ${sample.solid - 1}: an early sign. This is our own judgement, not a published rule.`
            : 'It isn’t a sample, so there is no minimum. Watch for odd weeks instead.',
          ...(waitDays ? [`Each client needs ${waitDays / 7} weeks to return first.`] : []),
        ]),
      },
      { title: 'Watch for', notes: plain(entry.traps) },
      { title: 'General advice: check first', notes: entry.checks.map((check) => ({ text: `${check.ask} Then step ${stepsFor(check.then)}.${DATA[check.data]}` })) },
      {
        title: 'General advice: steps',
        notes: entry.actions.map((action, index) => ({ text: `${index + 1}. ${action.who}: ${action.does} Shows in: ${action.shows.toLowerCase()}. Not when: ${action.notWhen}` })),
      },
      { title: 'Words to use', notes: entry.say.map((text) => ({ text: `“${text}”` })) },
      { title: 'Words to avoid', notes: entry.avoid.map((text) => ({ text: `“${text}”` })) },
      { title: 'Read it with', notes: entry.related.map((item) => ({ text: `${nameOf(item.id)}. ${item.why}` })) },
      { title: 'Spark’s coaching', notes: [{ text: spark ? `${spark.text} (${spark.author}, ${spark.approvedOn})` : `${SPARK_EMPTY}. General advice never stands in for it.` }] },
    ].filter((part) => part.notes.length > 0),
  };
}

export function knowledgeRows(knowledge: SalonKnowledge): KnowledgeRow[] {
  const nameOf = (id: string) => knowledge.kpis.find((entry) => entry.id === id)?.name ?? id;
  const list = (id: string, title: string, line: string, parts: KnowledgeRow['parts']): KnowledgeRow => ({ id, title, line, status: null, parts });
  return [
    ...knowledge.kpis.map((entry) => kpiRow(entry, nameOf)),
    list(
      'together',
      'Numbers read together',
      'What two numbers mean side by side',
      knowledge.combinations.map((item) => ({ title: item.pattern, notes: plain([`Likely: ${item.likely}`, `Easy mistake: “${item.mistake}”`, `Check: ${item.check}`]) })),
    ),
    list('stylists', 'Talking about stylists', 'Rules that keep it fair', [{ title: 'Rules', notes: plain(knowledge.stylistRules) }]),
    list(
      'refer-on',
      'Subjects she refers on',
      'Firing, pay, tax, health and allergic reactions',
      knowledge.referrals.map((item) => ({ title: item.subject, notes: [{ text: `She says: “${item.say}”`, links: linksTo(item.sources) }] })),
    ),
    list(
      'cannot-answer',
      'What she can’t answer',
      'What she says instead of guessing',
      knowledge.limits.map((item) => ({ title: item.subject, notes: [{ text: `She says: “${item.say}”` }] })),
    ),
    list(
      'untracked',
      'KPIs not tracked yet',
      'What each would tell an owner, and what it needs',
      knowledge.untracked.map((item) => ({ title: item.name, notes: [...plain([item.tells, `Needs: ${item.needs}`]), ...item.figures.map(figureNote)] })),
    ),
    list('api-needs', 'What the real Stella needs', 'The API doesn’t have any of this yet', [{ title: 'To build later', notes: plain(knowledge.apiNeeds) }]),
  ];
}

export function knowledgeIntro({ version, updated, kpis }: SalonKnowledge): string {
  const reviewed = kpis.filter((entry) => entry.review.status === 'reviewed').length;
  const date = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${updated}T00:00:00Z`));
  const state = reviewed === kpis.length ? 'Reviewed' : `${kpis.length - reviewed} of ${kpis.length} entries are drafts until a named person has checked them`;
  return `Version ${version}, ${date}. ${state}. Only the prototype uses it.`;
}

const linkMarkdown = (note: Note) => [note.text, ...(note.links ?? []).map((link) => `[${link.label}](${link.url})`)].join(' ');

export function knowledgeMarkdown(knowledge: SalonKnowledge): string {
  const rows = knowledgeRows(knowledge).map((row) =>
    [
      `#### ${row.title}`,
      `${row.line}.${row.status ? ` ${row.status === 'draft' ? 'Draft' : 'Reviewed'}.` : ''}`,
      ...row.parts.map((part) => `**${part.title}**\n\n${part.notes.map((note) => `- ${linkMarkdown(note)}`).join('\n')}`),
    ].join('\n\n'),
  );
  return [knowledgeIntro(knowledge), ...rows].join('\n\n');
}

export const knowledgeSearchText = (knowledge: SalonKnowledge): string =>
  knowledgeRows(knowledge)
    .flatMap((row) => [row.title, row.line, ...row.parts.flatMap((part) => [part.title, ...part.notes.map((note) => note.text)])])
    .join(' ');
