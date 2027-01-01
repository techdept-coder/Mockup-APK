/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The website's address, set only when building the Android app, so links made in the app point there. */
  readonly VITE_SITE_URL?: string;
}
