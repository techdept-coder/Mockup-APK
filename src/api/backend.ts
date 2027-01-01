/**
 * The app's connection to the Salon Pulse API, on the typed client generated from its OpenAPI spec, so a changed
 * response shape fails `pnpm typecheck` rather than a screen. `authFetch` adds what the client leaves out: the bearer
 * token, renewing the 15-minute access token, a timeout, and the app's own error types.
 *
 * On Android, `CapacitorHttp` (enabled in capacitor.config.ts) replaces `fetch` with native HTTP, which CORS doesn't
 * apply to. It takes plain-object headers, so they are passed that way.
 */
import { createApiClient } from './client';
import { API_BASE_URL, API_PREFIX, CONNECT_TIMEOUT_MS, REQUEST_TIMEOUT_MS, STELLA_TIMEOUT_MS } from './config';
import { ApiError, NetworkError } from './errors';
import { sparkWidget } from '../lib/native';
import { clearTokens, getTokens, setTokens } from './tokens';

const REFRESH_PATH = '/auth/refresh';

/** These hand out or end sessions, so a 401 from them is final. */
const NO_REFRESH_PATHS = new Set(['/auth/sign-in', '/auth/sign-up', REFRESH_PATH, '/auth/sign-out', '/auth/forgot-password']);

let sessionExpiredHandler: (() => void) | null = null;

/** Called once the refresh token is rejected too, so the app returns to sign-in. Returns an unsubscribe function. */
export function setSessionExpiredHandler(handler: () => void): () => void {
  sessionExpiredHandler = handler;
  return () => {
    if (sessionExpiredHandler === handler) sessionExpiredHandler = null;
  };
}

/** `/auth/me` from `https://…/api/v1/auth/me?x=1`. */
function pathOf(url: string): string {
  const start = url.indexOf(API_PREFIX);
  const path = start === -1 ? url : url.slice(start + API_PREFIX.length);
  return path.split('?')[0] ?? path;
}

function timeoutFor(method: string, path: string): number {
  if (method === 'POST' && path === '/crm/connection') return CONNECT_TIMEOUT_MS;
  if (path === '/stella/ask') return STELLA_TIMEOUT_MS;
  return REQUEST_TIMEOUT_MS;
}

interface Outgoing {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | undefined;
}

async function send(outgoing: Outgoing, accessToken?: string): Promise<Response> {
  const headers = { ...outgoing.headers };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Native HTTP ignores the abort signal, so the race is what actually gives up.
  const timedOut = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new NetworkError('Salon Pulse took too long to answer. Try again.'));
    }, timeoutFor(outgoing.method, pathOf(outgoing.url)));
  });
  try {
    return await Promise.race([
      fetch(outgoing.url, { method: outgoing.method, headers, body: outgoing.body, signal: controller.signal }),
      timedOut,
    ]);
  } catch (error) {
    throw error instanceof NetworkError ? error : new NetworkError();
  } finally {
    clearTimeout(timer);
  }
}

let refreshInFlight: Promise<boolean> | null = null;

/**
 * Trades the refresh token for a new access token. Screens that hit a 401 together all wait on one refresh.
 *
 * @returns false when the API refused, so the person must sign in again.
 */
function refreshTokens(): Promise<boolean> {
  refreshInFlight ??= (async () => {
    try {
      const tokens = getTokens();
      if (!tokens) return false;
      const widget = sparkWidget();
      if (widget) {
        // The widget's worker refreshes too, so the native side does both, one after the other.
        const next = await widget.refreshTokens().catch(() => {
          throw new NetworkError();
        });
        if (next.accessToken && next.refreshToken) {
          setTokens({ accessToken: next.accessToken, refreshToken: next.refreshToken });
          return true;
        }
        clearTokens();
        return false;
      }
      const { data, error, response } = await api.POST('/api/v1/auth/refresh', { body: { refreshToken: tokens.refreshToken } });
      if (data) {
        setTokens({ accessToken: data.data.accessToken, refreshToken: data.data.refreshToken });
        return true;
      }
      if (response.status >= 500) throw toApiError(response.status, error);
      clearTokens();
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

async function authFetch(request: Request): Promise<Response> {
  const path = pathOf(request.url);
  // A Request's body can be read once, and a renewed token means sending it again.
  const text = request.method === 'GET' || request.method === 'HEAD' ? '' : await request.text();
  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headers[key] = value;
  });
  const outgoing: Outgoing = { url: request.url, method: request.method, headers, body: text || undefined };

  if (path === REFRESH_PATH) return send(outgoing);

  const tokens = getTokens();
  const response = await send(outgoing, tokens?.accessToken);
  if (response.status !== 401 || !tokens || NO_REFRESH_PATHS.has(path)) return response;

  if (await refreshTokens()) return send(outgoing, getTokens()?.accessToken);
  sessionExpiredHandler?.();
  return response;
}

/** Every call to the API goes through this. Paths include `/api/v1`. */
export const api = createApiClient({ baseUrl: API_BASE_URL, fetch: authFetch });

interface ErrorBody {
  statusCode: number;
  message: string | string[];
  error: string;
}

function isErrorBody(body: unknown): body is ErrorBody {
  if (typeof body !== 'object' || body === null) return false;
  const { message, error } = body as Record<string, unknown>;
  return (typeof message === 'string' || Array.isArray(message)) && typeof error === 'string';
}

function toApiError(status: number, body: unknown): ApiError {
  if (!isErrorBody(body)) return new ApiError(status, 'unexpected_error', `Salon Pulse returned ${status}.`);
  const text = Array.isArray(body.message) ? body.message.join('. ') : body.message;
  return new ApiError(status, body.error.toLowerCase().replace(/\s+/g, '_'), text);
}

interface Result<T> {
  data?: T;
  error?: unknown;
  response: Response;
}

/**
 * Waits for a call and returns what's inside the API's `{ data }` envelope.
 *
 * @throws {ApiError} The API answered with an error status.
 * @throws {NetworkError} The request never completed.
 */
export async function dataOf<T>(call: Promise<Result<{ data: T }>>): Promise<T> {
  const { data, error, response } = await call;
  if (!response.ok || data === undefined) throw toApiError(response.status, error);
  return data.data;
}

/** Like `dataOf`, for lists that also say how many pages there are. */
export async function pageOf<T, M>(call: Promise<Result<{ data: T; meta: M }>>): Promise<{ data: T; meta: M }> {
  const { data, error, response } = await call;
  if (!response.ok || data === undefined) throw toApiError(response.status, error);
  return data;
}

/** For calls with no response body, such as sign-out. */
export async function succeeded(call: Promise<Result<unknown>>): Promise<void> {
  const { error, response } = await call;
  if (!response.ok) throw toApiError(response.status, error);
}
