# Moonraker's Analytics Web App on Cloudflare: Implementation Plan and Session Handoff

> **Handoff status (2026-12-04):** Work in progress on branch `claude/sharp-tesla-b5ubq2`. Discovery is done and the design is settled. Two of the planned changes are written (Supabase config fix, web dialog system); everything else below is still to do. Steps use checkbox (`- [ ]`) syntax. Delete the "Session handoff notes" section when the work merges.

**Goal (owner's request):**
1. "Using Cloudflare, make it so that you can run the full app on the web if desired": the Expo/React Native app itself (game tracking, players, groups, analytics), not just the Next.js dashboard.
2. "Also have the website sync and get updates applied to the app": whenever the app's code is updated, the web version gets the same update, and browser tabs that are already open pick it up.

**Architecture:** Build the Expo app for the browser (`expo export --platform web`, single-page output) and serve it from a new **assets-only Cloudflare Worker** named `moonrakers-app` on `app.moonrakersapp.org`, with the workers.dev URL kept as a fallback. Static assets need no Worker script. `not_found_handling: "single-page-application"` makes deep links work, and a `_headers` file handles caching and security headers. A GitHub Actions workflow deploys after `verify` passes on `master`. The browser app polls a `version.json` written at build time and applies new deploys like an over-the-air update. The Android app and the Next.js dashboard (`apps/dashboard`, Worker `moonrakers-dashboard` on www.moonrakersapp.org) are unchanged.

**Tech stack:** Expo SDK 57.0.13, expo-router 57.0.13, React Native 0.86.2, react-native-web 0.21.2, Supabase (unchanged backend), Wrangler 4.x (already in the lockfile through `apps/dashboard`), Cloudflare Workers Static Assets, GitHub Actions.

---

## Findings (verified in this session)

- **Baseline is green:** `npm ci` works. `npm run typecheck` is clean. `npm run test` passes 397/397 (local Node 22.23; CI uses Node 24).
- **The web export already builds:** `npx expo export --platform web --output-dir dist-web` produces `index.html`, one entry bundle (~4.5 MB, `/_expo/static/js/web/entry-<hash>.js`) and hashed assets under `/assets/`. `web.output` is unset, which means SPA mode (one `index.html`). `dist-web/` is already gitignored.
- **It renders in headless Chromium:** `/` redirects to `/login`. Login and register render correctly at phone width. At desktop width the forms stretch to about 1,300 px.
- **Cloudflare account state (from the Workers list):** `moonrakers-dashboard` exists. There is no `moonrakers-app` Worker. `app.moonrakersapp.org` does not resolve yet, so it is free. The fallback URL will be `moonrakers-app.<account-subdomain>.workers.dev`. The account subdomain is on the Workers & Pages overview in the Cloudflare dashboard. This repo is public, so keep the real subdomain out of committed files.
- **Web blockers found:**
  1. **FIXED:** `lib/supabase.ts` read the Expo manifest only on native, so the web build would crash at startup with "Missing EXPO_PUBLIC_SUPABASE_URL". It now also reads `Constants.expoConfig.extra` in a browser. The web bundle embeds the manifest, which carries the public URL and publishable key from `app.config.js`.
  2. **WRITTEN, NOT WIRED:** `Alert.alert` does nothing in react-native-web (`class Alert { static alert() {} }`). The app has 65 call sites, including the "Finish Game?" confirm (`app/game.tsx`), group and profile deletes, and draft discard. On web those buttons' `onPress` never runs.
  3. **TO DO:** `expo-file-system` is a stub on web (its `File` class only warns). Backup export (`utils/csv/exportCSV.ts` `exportGamesToCSV`), roster CSV export (`app/data-backup.tsx` `handleExportPlayersCsv`) and backup import (`lib/migration/importBackupFromPicker.ts`, `new File(asset.uri).text()`) are all broken in a browser. On web, `expo-document-picker` returns `{ uri: blob URL, file: File }`.
  4. **TO DO:** `Share.share` in `app/summary.tsx` (`handleShareResult`) rejects with "Share is not supported in this browser" when `navigator.share` is missing. The catch block swallows it, so the user sees nothing.
  5. **Fine as-is:** expo-haptics (has a web implementation, and `utils/haptics.ts` already skips web), expo-keep-awake (activation errors are caught), expo-document-picker, AsyncStorage (uses localStorage), AppState (maps to page visibility), BackHandler (no-op), Expo Router deep links.
  6. **Auth is fine on web:** sign-in is email/password only (the `@react-native-google-signin` package is installed but never imported). The client uses the implicit flow with `detectSessionInUrl: false`. `buildSupabaseRedirectUrl()` uses `window.location.origin` on web, so links come back to `${origin}/auth/callback`. That screen reads the hash through `Linking.getInitialURL()`/`useURL()`, which return `window.location.href` on web.
  7. **Optional:** `lib/telemetry/errorReporting.ts` hooks `ErrorUtils`. Metro's web bundle defines a global `ErrorUtils` too, but browsers never route uncaught errors through it, so web crashes go unreported.
- All network traffic goes to Supabase (no other origins, no edge functions called from the client), so there is no CORS work.

## Decisions

- **Hosting:** one assets-only Worker defined in a root `wrangler.jsonc`: `name: "moonrakers-app"`, `assets.directory: "./dist-web"`, `assets.not_found_handling: "single-page-application"`, `routes: [{ pattern: "app.moonrakersapp.org", custom_domain: true }]`, `workers_dev: true`. No `main`. Pick a `compatibility_date` the installed workerd supports (the dashboard uses `2026-07-04`). Root placement means Workers Builds' default deploy command, `npx wrangler deploy`, works from the repo root.
- **Keep SPA output:** set `web.output: "single"` explicitly. Don't use `"static"`, which renders every route in Node at build time and needs Worker routing for dynamic routes.
- **Desktop layout:** on web, center the navigator in a column of about 560 px (`components/web/WebAppFrame.tsx`) and keep the starfield background full-bleed. Native renders its children unchanged. Apart from the root layout's full-bleed `AppBackground`, only three components read the window size, and none needs changes: `CorrelationStats` (420 px threshold), `StackedBarChart` (caps at 430 px), `EfficiencyFailureScatter` (measures its container).
- **No automatic EAS OTA publishing from CI.** It would push untested JS to production phones. Leave `update:production` unchanged: `scripts/ota-updates-config.test.cjs` checks it, and developers may not have Wrangler credentials. Mention auto-OTA as an optional follow-up that needs an `EXPO_TOKEN` secret.
- **Data sync already works:** web and Android share the same Supabase account, groups, games and synced game drafts (`user_game_drafts`). Say this in the docs.

## Files changed so far

- Modified: `lib/supabase.ts`. Adds `isReactNativeRuntime()` and `isBrowserRuntime()`; `loadExpoExtraSupabaseEnv()` now runs in either. Node tests are unaffected because Node has no `window` or `document`.
- Created: `lib/web/webAlert.ts`. A pure alert queue (type-only RN imports, so Node tests can load it). Pressing a button dismisses the dialog, then runs that button's `onPress`. Escape presses a lone non-destructive button or an explicit cancel button, and otherwise closes only `cancelable` alerts. A backdrop press closes only `cancelable` alerts. If no host is mounted it falls back to `window.alert`/`window.confirm`. In the browser-dialog fallback, Cancel never runs a destructive button. Exports `installWebAlert(Alert)`, `subscribeWebAlerts`, `pressWebAlertButton`, `cancelWebAlert` and `dismissCancelableWebAlert`.
- Created: `components/web/WebAlertHost.tsx`. Themed modal UI that matches the root layout's `LoadingOverlay` card. It uses RN `Modal`: react-native-web turns Escape into `onRequestClose` for the topmost modal and traps focus. react-native-web's Pressable ignores `focusable={false}` (it always renders a tabIndex), so the backdrop is a plain View with onClick, outside the tab order. After Modal's onShow the dialog focuses the cancel button, or else the first non-destructive button.

## Remaining tasks

### Task 1: Wire the web dialog
- [ ] In `app/_layout.tsx`, at module scope next to `installErrorReporting()`, add `if (Platform.OS === "web") installWebAlert(Alert);` (import `Alert` and `Platform` from react-native).
- [ ] Render `{Platform.OS === "web" ? <WebAlertHost /> : null}` inside `AppNavigator`, which sits inside `ThemeProvider`. The app's `Text` component calls `useTheme()`.
- [ ] Keep the existing guarded behavior: layout tests require `installErrorReporting()` and delegation to `useSharedCloudBootstrap`.

### Task 2: File export and import on web
- [ ] Create `utils/files/textFiles.ts` with `shareTextFile({ fileName, contents, mimeType, uti, dialogTitle })`. Native writes `new File(Paths.cache, fileName)` (create with intermediates and overwrite), then calls `Sharing.shareAsync` if available and returns `file.uri`, exactly as today. Web creates a `Blob`, clicks a temporary `<a download>`, and revokes the object URL after a tick. Add `readPickedTextFile(asset)`: on web, `asset.file.text()` with a `fetch(asset.uri)` fallback; on native, `new File(asset.uri).text()`.
- [ ] Use it in `exportGamesToCSV`, `handleExportPlayersCsv` and `importBackupFromPicker`, and drop their direct expo-file-system and expo-sharing imports.
- [ ] Check the copy on the data-backup screen for share-sheet wording that doesn't fit a download.
- [ ] Before touching the helpers in `utils/backup.ts` (`writeBackupFile`, `readBackupFile`, ...), grep for callers; they look unused.

### Task 3: Share fallback
- [ ] In `app/summary.tsx`, on web, try `navigator.share({ text })`, treating `AbortError` as dismissed. Otherwise use `navigator.clipboard.writeText`, then `Alert.alert("Copied", ...)`. Native keeps `Share.share({ message })`.

### Task 4: Web shell and PWA bits
- [ ] Add `web: { output: "single", favicon: "./assets/icon.png", themeColor: "#02030A", backgroundColor: "#02030A", name, shortName, description }` to `app.config.js`. Leave the `updates`, `runtimeVersion` and Supabase defaults alone; guard tests check them with regexes.
- [ ] Create `public/index.html`, starting from `node_modules/@expo/cli/static/template/index.html`. Keep the `%LANG_ISO_CODE%` and `%WEB_TITLE%` placeholders. Add `viewport-fit=cover`, a dark body background (`#02030A`, so there's no white flash), `theme-color`, `<link rel="manifest">`, `apple-touch-icon` and the `apple-mobile-web-app-*` tags. Expo copies all of `public/` into the export root.
- [ ] Create `public/manifest.webmanifest` (`display: standalone`, `start_url: "/"`) and generate `public/icons/icon-192.png`, `icon-512.png` and `apple-touch-icon.png` (180 px) from `assets/icon.png` (1254×1254) with PIL. `assets/favicon.png` is an old emblem; don't use it.
- [ ] Create `public/_headers`:
  - `/_expo/static/*` and `/assets/*`: `Cache-Control: public, max-age=31536000, immutable` (Expo hashes these filenames).
  - `/version.json`: `Cache-Control: no-store`. The update checker also fetches it with `cache: "no-store"` and a `?t=` query, so it stays fresh even if this rule is off.
  - `/*`: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`.
  - Optional: `X-Robots-Tag: noindex` on the workers.dev host, so only `app.moonrakersapp.org` gets indexed. That host has two labels before `workers.dev` (`moonrakers-app.<account-subdomain>`), so check the placeholder syntax for absolute-URL rules in Cloudflare's Workers static assets `_headers` docs before writing the rule.
  - Every matching rule applies, and a header set by two rules is joined with a comma, so `/*` must not set `Cache-Control`. A `! Header` line removes a header that another matching rule set. With no rule, an asset gets `public, max-age=0, must-revalidate` plus an ETag, which is right for `index.html`. Confirm the result with `curl -I` against `wrangler dev`.

### Task 5: Desktop column
- [ ] Create `components/web/WebAppFrame.tsx`. On native it renders `children`. On web it renders a `View` with `flex: 1, width: "100%", maxWidth: 560, alignSelf: "center"`, plus faint side borders and `overflow: "hidden"` when the window is wider than the column.
- [ ] Wrap the `<Stack>` in `app/_layout.tsx` with it. Leave `AppBackground`, `LoadingOverlay` and `MissingPasscodePrompt` outside the column.
- [ ] `AppBackground` in `app/_layout.tsx` reads `Dimensions.get("window")` once, at module load. Resize a desktop browser window and check that the starfield still covers the page; if it doesn't, size it with `useWindowDimensions()`.

### Task 6: Build and deploy tooling
- [ ] Create `scripts/build-web.mjs`. Run the Expo CLI with `process.execPath` plus `require.resolve("expo/bin/cli")` (Windows-safe; the owner develops on Windows, and spawning `.cmd` files without a shell fails there). Steps: `export --platform web --output-dir dist-web`; parse `dist-web/index.html` for the entry script; fail if `_headers` is missing; write `dist-web/version.json` as `{ entry, version: package.json version, commit: GITHUB_SHA | WORKERS_CI_COMMIT_SHA | git rev-parse HEAD | null, builtAt }`.
- [ ] Add root `package.json` scripts: `web:build` (`npm run validate:assets && node scripts/build-web.mjs`), `web:preview` (`npm run web:build && wrangler dev`) and `web:deploy` (`npm run web:build && wrangler deploy`).
- [ ] Add `wrangler` to the root devDependencies with the dashboard's range (`^4.107.0`). It's currently only hoisted from `apps/dashboard`. Check that the lockfile diff stays small.
- [ ] Add `.wrangler/` to the root `.gitignore`.
- [ ] Create root `wrangler.jsonc` as described under Decisions, with comments.

### Task 7: In-browser update pickup ("updates applied")
- [ ] Create `lib/web/webUpdates.ts`. Keep it pure, with no runtime react-native imports, so it can be unit tested. It provides:
  - entry-path normalization (`/_expo/static/js/web/entry-<hash>.js`) and `findRunningEntry(scriptSrcs)`;
  - `parseWebBuildInfo` (rejects anything that isn't JSON, because the SPA fallback answers a missing `version.json` with `index.html`) and `hasNewerBuild(running, deployed)`;
  - `canAutoApplyOnRoute(pathname)`, an allowlist of read-only screens: `/analytics`, `/charts`, `/definitions`, `/elo`, `/game-trends`, `/history`, `/insights`, `/leaderboard`, `/pace`, `/player-profile`, `/players`, `/player-cards`, `/stats`, `/summary`. Never `/game`, `/game-setup`, `/head-to-head-mission`, forms or `/auth/callback`;
  - `shouldAutoApplyUpdate({ updateAvailable, hiddenForMs, pathname })` (hidden for at least 10 minutes and on a safe route);
  - `fetchDeployedBuild(fetch)` (`cache: "no-store"` plus a `?t=` query).
- [ ] Add a hook, for example `lib/web/useWebUpdateWatcher.ts`. It reads the running entry from `document.scripts` and does nothing if there isn't one (the dev server has no hashed entry). It checks 15 s after load, every 10 minutes while visible, and when the page becomes visible if 60 s have passed since the last check. When the user returns to a stale tab on a safe route, it reloads automatically.
- [ ] Create `components/web/WebUpdateBanner.tsx`: a top toast, inside the safe area, reading "A new version is ready" with **Update** (`window.location.reload()`) and a dismiss control. A dismissed build stays hidden until a different build appears. Mount it in `_layout.tsx` on web only.

### Task 8: CI deploy ("website syncs with app updates")
- [ ] Create `.github/workflows/deploy-web.yml`. Trigger on `workflow_run` of `verify` (`types: [completed]`, `branches: [master]`), plus `workflow_dispatch`. Gate the job with `if: github.event_name == 'workflow_dispatch' || (github.event.workflow_run.conclusion == 'success' && github.event.workflow_run.event == 'push')`. GitHub only offers either trigger once the workflow file is on `master`, so nothing deploys before this branch merges. Check out `github.event.workflow_run.head_sha` (or `github.sha` for manual runs). Use Node 24 and `npm ci`, then `npm run web:build`, then `npx wrangler deploy` with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` from secrets. If the token is missing, emit a `::notice::` and skip instead of failing. Use a concurrency group with `cancel-in-progress: false`.
- [ ] In the docs, offer Cloudflare Workers Builds as an alternative: connect the repo to the `moonrakers-app` Worker with root directory `/`, build command `npm run web:build`, deploy command `npx wrangler deploy`, production branch `master`.

### Task 9 (optional): Web crash telemetry and keep-awake
- [ ] In `installErrorReporting()`, on web (`Platform.OS === "web"`; Metro's web bundle defines `ErrorUtils`, but browsers never route uncaught errors through it), listen for window `error` events and report them (uncaught exceptions only; the existing cap is 10 per session).
- [ ] Consider `useKeepAwake(undefined, { suppressDeactivateWarnings: true })` in `app/game.tsx`. In browsers without wake-lock support, the unmount deactivate otherwise rejects unhandled.

### Task 10: Guard tests (repo convention: `scripts/*.test.cjs` and `scripts/*.test.ts`, each run as its own Node process)
- [ ] `scripts/web-alert-queue.test.ts`: button press order (dismiss, then `onPress`), the default OK button, Escape semantics, cancelable backdrop dismissal, browser-dialog fallback mapping, queue order.
- [ ] `scripts/web-updates.test.ts`: entry parsing, `hasNewerBuild`, rejection of non-JSON responses, the route allowlist, `shouldAutoApplyUpdate`.
- [ ] `scripts/web-app-cloudflare-config.test.cjs`: `wrangler.jsonc` (SPA handling, `./dist-web`, app domain, no `main`); `public/_headers` rules; package scripts; that the workflow gates on a successful `verify` and skips without secrets; that `_layout.tsx` installs the web alert on web only.
- [ ] Note: `.test.ts` files run under Node type stripping and `.test.cjs` files use `scripts/support/ts-require.cjs`. Neither can load `react-native` at runtime; type-only imports are fine.

### Task 11: Verification
- [ ] `npm run typecheck`, `npm run test` (397 plus the new tests), `npm run lint` (focused list in `scripts/run-focused-lint.cjs`; add new files there if that's the convention).
- [ ] `npm run web:build`, then `npx wrangler dev` (serves on `http://localhost:8787` through workerd). Probe with Playwright: deep links such as `/player-profile/abc` and `/charts/x` return the SPA; `/version.json` returns JSON with no-store; `_headers` caching applies; there are no page errors.
- [ ] Screenshots at 412×915 and 1366×820.
- [ ] Dialog check: drive a screen that raises `Alert.alert` with mocked Supabase responses (Playwright `page.route`). **Do not create test accounts in the production Supabase project.**
- [ ] Update-banner check: serve one build, rewrite `version.json` with a different `entry`, focus the tab, and confirm the banner appears and Update reloads.

### Task 12: Docs, then commit
- [ ] Create `docs/web-app.md` covering:
  - how it works, and local preview;
  - one-time setup:
    1. GitHub secrets `CLOUDFLARE_API_TOKEN` (the "Edit Cloudflare Workers" template; the custom domain needs zone-level Workers Routes access on moonrakersapp.org) and `CLOUDFLARE_ACCOUNT_ID`;
    2. Supabase Auth → URL Configuration → Redirect URLs: add `https://app.moonrakersapp.org/**` and `https://moonrakers-app.<account-subdomain>.workers.dev/**` (email confirmation and password reset return to `/auth/callback`, sometimes with `?type=recovery`);
    3. run the first deploy, which creates the DNS record and certificate for `app.moonrakersapp.org`;
  - how updates flow;
  - that data is shared with Android.
- [ ] Update `README.md`: architecture table, development commands, and the Deployment section.
- [ ] Commit on `claude/sharp-tesla-b5ubq2` and push. Don't open a PR unless the owner asks.

---

## Session handoff notes (delete after merge)

- **Repo guard rails:** many tests assert source text. Examples: `_layout.tsx` must keep `installErrorReporting()` and keep delegating bootstrap to `useSharedCloudBootstrap`; `scripts/ota-updates-config.test.cjs` checks `app.config.js` `updates`/`runtimeVersion` and the `update:production` script; `scripts/release-build-config.test.ts` checks the `app.config.js` Supabase defaults. Run the whole suite after each task.
- **Leave `apps/dashboard` alone.** Its `AGENTS.md` warns that this Next.js version has breaking changes.
- **This repo is public.** Keep personal details out of committed files, including the Cloudflare account's workers.dev subdomain and any email address. Use placeholders such as `<account-subdomain>`.
- **Sandbox tips:** Playwright and Chromium are preinstalled (`require("playwright")`), and PIL and ImageMagick are available. Chromium and curl reach Supabase through the proxy; one early `ERR_TUNNEL_CONNECTION_FAILED` was transient. The first session's helper scripts (a static server with SPA fallback and a route probe) lived in its scratchpad and don't carry over. Each was about 20 lines, and `npx wrangler dev` replaces the server once Task 6 is done.
- **Nothing is deployed yet.** This environment has no Cloudflare deploy credentials (the Cloudflare MCP server can only read Workers). The first real deploy needs the owner, or CI with secrets.
