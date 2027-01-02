/**
 * Which of a report's service categories a service belongs to, worked out from its name. The API sends each bill's
 * service names but not their categories, so this is a best guess: first a category whose own words are in the name,
 * then keywords for the usual kinds of service. Anything else is "Other services".
 */

export const OTHER_SERVICES = 'Other services';

/** The usual kinds of service. A category matches a group when its name has one of the group's theme words. */
const GROUPS: { theme: RegExp; keywords: RegExp }[] = [
  { theme: /colou?r|tint/i, keywords: /colou?r|toner|gloss|balayage|highlight|foil|bleach|ombre|root/i },
  { theme: /cut/i, keywords: /cut|trim|fringe|clipper/i },
  { theme: /styl|blow|finish/i, keywords: /blow|styl|updo|curl/i },
  { theme: /treat|keratin|smooth|care/i, keywords: /treatment|mask|olaplex|k18|keratin|smooth/i },
  { theme: /extension/i, keywords: /extension|tape|weft/i },
  { theme: /beauty|wax|brow|lash|facial|spa|med/i, keywords: /wax|brow|lash|facial|tint/i },
];

const words = (text: string) => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
/** Words in a category name that say nothing about the service. */
const FILLER = new Set(['and', 'the', 'services', 'service', 'hair', 'other']);

export function categoryFor(service: string, labels: string[]): string {
  const name = new Set(words(service));
  const own = labels.find((label) => label !== 'Retail' && words(label).some((word) => !FILLER.has(word) && (name.has(word) || name.has(`${word}s`))));
  if (own) return own;
  for (const group of GROUPS) {
    if (!group.keywords.test(service)) continue;
    const label = labels.find((item) => item !== 'Retail' && group.theme.test(item));
    if (label) return label;
  }
  return OTHER_SERVICES;
}
