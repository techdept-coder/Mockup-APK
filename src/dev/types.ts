import type { paths } from '../api/client';

import type { SalonKnowledge } from '../knowledge';

type Verb = 'get' | 'post' | 'put' | 'patch' | 'delete';
type WithoutBase<P> = P extends `/api/v1${infer Rest}` ? Rest : never;

/**
 * "GET /kpis/dashboard", for every endpoint in the generated API client. Renaming or removing one there
 * makes any doc that still names it fail the type check.
 */
export type LiveEndpoint = {
  [P in keyof paths]: {
    [V in Verb]: paths[P][V] extends { responses: unknown } ? `${Uppercase<V>} ${WithoutBase<P>}` : never;
  }[Verb];
}[keyof paths];

export type EndpointDoc =
  /** Works today. Inputs and response fields come from the API spec, so only its use here is written down. */
  | { kind: 'live'; op: LiveEndpoint; use: string }
  /** Exists, but this section needs more from it. */
  | { kind: 'change'; op: LiveEndpoint; use: string; change: string }
  /** Doesn't exist. A proposal for the backend team to agree or change. */
  | { kind: 'build'; op: string; use: string; request?: string; response: string };

export interface StellaDoc {
  reads: string[];
  /** The rules the prototype runs, and the file they are in. */
  file: string;
  rules: string[];
  /** What the API's agent does here now, or should do. */
  agent: string[];
  example: string;
  tooLittle: string;
}

export type Area = 'Every screen' | 'Getting in' | 'Pulse' | 'Quests and alerts' | 'Analytics' | 'Stella' | 'Team' | 'Account' | 'Spark staff';

/** One section of the wireframe. `id` matches a `data-dev` marker in the screens. */
export interface SectionDoc {
  id: string;
  area: Area;
  title: string;
  /** The app routes it appears on, as written in App.tsx. */
  routes: string[];
  /** Where to send the phone to see it. Left out when it needs a stylist or report to be picked first. */
  open?: string;
  /** How to make it show, when it isn't always there. */
  when?: string;
  purpose: string;
  who: string;
  actions: { on: string; does: string }[];
  /** Files are in apps/web/src. */
  frontend: { files: string[]; rules: string[]; states: string[] };
  /** Files are in apps/api/src/modules. */
  backend: { files: string[]; tables: string[]; rules: string[]; roles: string[] };
  endpoints: EndpointDoc[];
  /** Null when Stella plays no part. */
  stella: StellaDoc | null;
  /** What she knows about running a salon. Only the section that is about it has this. */
  knowledge?: SalonKnowledge;
}

export const live = (op: LiveEndpoint, use: string): EndpointDoc => ({ kind: 'live', op, use });
export const change = (op: LiveEndpoint, use: string, what: string): EndpointDoc => ({ kind: 'change', op, use, change: what });
export const build = (op: string, use: string, response: string, request?: string): EndpointDoc => ({ kind: 'build', op, use, response, request });
