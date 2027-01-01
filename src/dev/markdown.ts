import { AREAS, SECTIONS } from './docs';
import { knowledgeMarkdown } from './knowledgeText';
import { shapeOfEndpoint } from './spec';
import type { EndpointDoc, SectionDoc } from './types';

export const KIND_LABELS: Record<EndpointDoc['kind'], string> = { live: 'Live', change: 'Needs a change', build: 'To build' };

export const apiFile = (file: string) => (file.startsWith('../') ? `apps/api/src/${file.slice(3)}` : `apps/api/src/modules/${file}`);
export const webFile = (file: string) => `apps/web/src/${file}`;

const list = (items: readonly string[]) => items.map((item) => `- ${item}`).join('\n');
const code = (items: readonly string[]) => items.map((item) => `\`${item}\``).join(', ');
const block = (text: string) => `\`\`\`ts\n${text}\n\`\`\``;

/** Joins what there is, with a blank line between. */
const join = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join('\n\n');

function endpointMarkdown(endpoint: EndpointDoc): string {
  const heading = `#### ${endpoint.op}\n\n**${KIND_LABELS[endpoint.kind]}.** ${endpoint.use}`;
  if (endpoint.kind === 'build') {
    return join(heading, 'This is a proposal. It isn’t in the API yet.', endpoint.request && `Request:\n\n${block(endpoint.request)}`, `Response:\n\n${block(endpoint.response)}`);
  }
  const shape = shapeOfEndpoint(endpoint.op);
  return join(
    heading,
    endpoint.kind === 'change' && `Change: ${endpoint.change}`,
    shape.inputs.length > 0 &&
      list(shape.inputs.map((input) => `\`${input.name}\` (${[input.where, input.required ? 'required' : 'optional', input.type, input.note].filter(Boolean).join(', ')})`)),
    shape.body && `Request:\n\n${block(shape.body)}`,
    shape.response ? `Response ${shape.status}:\n\n${block(shape.response)}` : `Response ${shape.status}, empty.`,
  );
}

export function sectionMarkdown(doc: SectionDoc): string {
  const { frontend, backend, stella } = doc;
  return join(
    `## ${doc.title}`,
    doc.purpose,
    `Screen: ${code(doc.routes)}`,
    doc.knowledge && `### Knowledge\n\n${knowledgeMarkdown(doc.knowledge)}`,
    '### Function',
    `Who: ${doc.who}`,
    doc.actions.length > 0 && list(doc.actions.map((action) => `**${action.on}**: ${action.does}`)),
    '### Frontend',
    `Files: ${code(frontend.files.map(webFile))}`,
    frontend.rules.length > 0 && list(frontend.rules),
    frontend.states.length > 0 && `States:\n\n${list(frontend.states)}`,
    '### Backend',
    backend.files.length > 0 && `Files: ${code(backend.files.map(apiFile))}`,
    backend.tables.length > 0 && `Tables: ${code(backend.tables)}`,
    backend.roles.length > 0 && `Roles: ${backend.roles.join(', ')}`,
    list(backend.rules),
    '### Endpoints',
    doc.endpoints.length > 0 ? doc.endpoints.map(endpointMarkdown).join('\n\n') : 'None.',
    '### Stella',
    stella
      ? join(
          `Reads:\n\n${list(stella.reads)}`,
          `Prototype rules, in \`${webFile(stella.file)}\`:\n\n${list(stella.rules)}`,
          `In the API:\n\n${list(stella.agent)}`,
          `Example: “${stella.example}”`,
          `With too little data: ${stella.tooLittle}`,
        )
      : 'Not used here.',
  );
}

export function allMarkdown(): string {
  return `${join(
    '# Spark Pulse build docs',
    'Paths are under `/api/v1`. Every response is wrapped in `{ data }`, and lists add `{ meta }`. Errors are `{ statusCode, message, error, details? }`, with a code in `error`.',
    '**Live** endpoints work today. **Needs a change** ones exist but are missing something. **To build** ones are proposals.',
    ...AREAS.flatMap((area) => [`# ${area}`, ...SECTIONS.filter((section) => section.area === area).map(sectionMarkdown)]),
  )}\n`;
}
