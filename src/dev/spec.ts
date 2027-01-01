import openapi from '../api/openapi.json';

import type { LiveEndpoint } from './types';

interface Schema {
  $ref?: string;
  allOf?: Schema[];
  type?: string;
  format?: string;
  enum?: unknown[];
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: string[];
  nullable?: boolean;
  description?: string;
  default?: unknown;
  minimum?: number;
  maximum?: number;
  maxLength?: number;
}

interface Operation {
  summary?: string;
  description?: string;
  parameters?: Array<{ name: string; in: string; required?: boolean; schema: Schema; description?: string }>;
  requestBody?: { content: Record<string, { schema: Schema }> };
  responses: Record<string, { description?: string; content?: Record<string, { schema: Schema }> }>;
}

export interface EndpointShape {
  summary: string | null;
  inputs: Array<{ name: string; where: string; type: string; required: boolean; note: string }>;
  body: string | null;
  /** "200", then the fields. Null fields mean an empty response. */
  status: string;
  response: string | null;
}

const API = openapi as unknown as { paths: Record<string, Record<string, Operation>>; components: { schemas: Record<string, Schema> } };

const nameOf = (ref: string) => ref.split('/').pop() ?? ref;

function resolve(schema: Schema): { schema: Schema; name: string | null } {
  const ref = schema.$ref ?? (schema.allOf?.length === 1 ? schema.allOf[0]!.$ref : undefined);
  if (!ref) return { schema, name: null };
  const name = nameOf(ref);
  return { schema: { ...API.components.schemas[name], nullable: schema.nullable ?? API.components.schemas[name]?.nullable }, name };
}

/** A schema written the way TypeScript would. Every object is opened, except one inside itself, which shows by name. */
function write(input: Schema, indent: string, inside: readonly string[]): string {
  const { schema, name } = resolve(input);
  const orNull = schema.nullable ? ' | null' : '';
  if (schema.enum) return schema.enum.join(' | ') + orNull;
  if (schema.type === 'array' && schema.items) {
    const item = write(schema.items, indent, inside);
    return (item.includes(' | ') && !item.includes('{') ? `(${item})[]` : `${item}[]`) + orNull;
  }
  if (schema.properties) {
    if (name && inside.includes(name)) return name + orNull;
    const path = name ? [...inside, name] : inside;
    const inner = `${indent}  `;
    const fields = Object.entries(schema.properties).map(([key, field]) => `${inner}${key}${schema.required?.includes(key) ? '' : '?'}: ${write(field, inner, path)}`);
    return `{\n${fields.join('\n')}\n${indent}}${orNull}`;
  }
  if (schema.format === 'binary') return 'file';
  if (schema.format === 'date-time') return `date and time${orNull}`;
  return (schema.type ?? 'unknown') + orNull;
}

const shapeOf = (schema: Schema) => write(schema, '', []);

function limitsOf(schema: Schema): string {
  return [
    schema.default !== undefined ? `default ${String(schema.default)}` : null,
    schema.minimum !== undefined && schema.maximum !== undefined ? `${schema.minimum} to ${schema.maximum}` : null,
    schema.maxLength !== undefined ? `up to ${schema.maxLength} characters` : null,
  ]
    .filter(Boolean)
    .join(', ');
}

const kept = new Map<string, EndpointShape>();

/** What a live endpoint takes and returns, read from the API spec. */
export function shapeOfEndpoint(op: LiveEndpoint): EndpointShape {
  const known = kept.get(op);
  if (known) return known;
  const [method = '', path = ''] = op.split(' ');
  const operation = API.paths[`/api/v1${path}`]?.[method.toLowerCase()];
  if (!operation) throw new Error(`${op} is not in the API spec`);

  const [status, ok] = Object.entries(operation.responses).find(([code]) => code.startsWith('2')) ?? ['200', undefined];
  const [mime, reply] = Object.entries(ok?.content ?? {})[0] ?? [];
  const [bodyMime, body] = Object.entries(operation.requestBody?.content ?? {})[0] ?? [];
  const shape: EndpointShape = {
    summary: operation.summary ?? null,
    inputs: (operation.parameters ?? []).map((input) => ({
      name: input.name,
      where: input.in,
      type: shapeOf(input.schema),
      required: Boolean(input.required),
      note: limitsOf(resolve(input.schema).schema),
    })),
    body: body ? `${bodyMime === 'multipart/form-data' ? '// multipart/form-data\n' : ''}${shapeOf(body.schema)}` : null,
    status,
    response: reply ? (mime === 'text/event-stream' ? (operation.description ?? 'text/event-stream') : shapeOf(reply.schema)) : null,
  };
  kept.set(op, shape);
  return shape;
}
