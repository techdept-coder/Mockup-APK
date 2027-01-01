/**
 * Runtime configuration, inlined by Vite at build time. Everything here is public: never put a secret in a VITE_ variable.
 */

/** `api` reads the live Salon Pulse API; `sample` is the offline mockup with its sample salons. */
export type DataMode = 'api' | 'sample';

export const DATA_MODE: DataMode = import.meta.env.VITE_DATA === 'api' ? 'api' : 'sample';

const LIVE_API = 'https://pulse-api.sparkprosalon.com';

/**
 * The API sends no CORS headers, so a desktop browser in `vite dev` calls the same origin and Vite's proxy forwards
 * `/api` to the API. The Android app calls the API directly through CapacitorHttp, which CORS doesn't apply to.
 */
export const API_BASE_URL = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? '' : LIVE_API);

/** Where the Vite dev proxy forwards `/api`. */
export const API_PROXY_TARGET = LIVE_API;

/** Every path is under this prefix. */
export const API_PREFIX = '/api/v1';

/** Milliseconds before a request is abandoned. */
export const REQUEST_TIMEOUT_MS = 15_000;

/** Connecting Phorest checks the details with Phorest and imports the branches before it answers. */
export const CONNECT_TIMEOUT_MS = 60_000;

/** Stella reads the salon's reports before she answers. */
export const STELLA_TIMEOUT_MS = 45_000;
