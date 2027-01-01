/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The website's address, set only when building the Android app, so links made in the app point there. */
  readonly VITE_SITE_URL?: string;
  /** `api` reads the live Salon Pulse API. Anything else, or unset, is the offline mockup with sample salons. */
  readonly VITE_DATA?: string;
  /** Overrides the API's address. Unset: the dev proxy in `vite dev`, the live API in a build. */
  readonly VITE_API_URL?: string;
}
