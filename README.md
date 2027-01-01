# Spark Pulse Live

The designed Spark Pulse mockup as a standalone app: it runs in a browser and builds as an Android APK
(`com.sparkproglobal.salonpulse.live`, shown as "Spark Pulse Live"). It was seeded from the `apps/web` mockup and the
`apps/android` Capacitor wrapper in `techdept-coder/sparksalonpulse`.

## Layout

| Path | What it is |
| --- | --- |
| `src/` | The mockup's React screens, components and sample data (`src/mock/`) |
| `src/api/` | The Salon Pulse API client: `openapi.json`, the generated `schema.gen.ts` and `createApiClient` |
| `android/` | The Capacitor 9 Android project, with Back and the A4 print bridge in `MainActivity` |
| `scripts/render-brand.mjs` | Renders the hair S launcher icons and splash from `src/lib/stellaHair.ts` |
| `scripts/gen-api.mjs` | Regenerates `src/api/` from the live `/api/docs-json` or a copied `openapi.json` |

## Run

Node 24 and pnpm 10.

```bash
pnpm install
pnpm dev          # http://localhost:5173
pnpm typecheck
pnpm build        # web build in dist/
pnpm gen          # refresh src/api from https://pulse-api.sparkprosalon.com/api/docs-json
pnpm gen ./openapi.json   # or from a file
```

## Build the APK

Needs Java 21 and the Android SDK (platform 37, build-tools 37) with `ANDROID_HOME` set.

```bash
pnpm build:apk          # connected build (VITE_DATA=api)
pnpm build:apk:sample   # offline mockup on sample data (VITE_DATA=sample)
```

The APK lands in `android/app/build/outputs/apk/debug/app-debug.apk`. Install it with
`adb install -r android/app/build/outputs/apk/debug/app-debug.apk`. The version code is the commit count, so each new
build installs over the last as an update.

## Signing

The APK is a debug build signed with the Project's shared debug key, the same key as the Spark Pulse Android mockup
(`com.sparkproglobal.salonpulse.mockup`). The two apps have different IDs, so they install side by side.

Keep using that key, or Android refuses to update an installed copy and it has to be uninstalled first, which clears
its sign-in and settings. Before building on a new machine, copy the shared `debug.keystore` from the Project store to
`~/.android/debug.keystore` (Gradle signs debug builds with that file). Never commit the keystore: `*.keystore` and
`*.jks` are ignored.

## Brand

`pnpm render:brand` redraws the launcher icons and splash into `android/app/src/main/res` after the hair drawing
changes. It uses Playwright's Chromium (`npx playwright install chromium`).
