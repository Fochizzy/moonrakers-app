# Moonraker's Analytics

![Moonraker's Analytics: compare your crew's strengths, pressure points and rivalries](marketing/beta-test-recruitment/carousel-moonrakers-analytics/05-compare-your-crew.png)

An end-to-end companion for recording Moonrakers games and turning a group's play history into useful, trustworthy analytics. The project includes an Expo/React Native app that runs on Android and in the browser, and an authenticated Next.js dashboard, all backed by Supabase.

## What it does

- **Tracks live games** — choose a crew, set turn order, record turns and outcomes, and save a structured game history.
- **Builds a player directory** — manage verified players and groups while keeping profile identity separate from game-derived statistics.
- **Explains performance** — explore ELO, leaderboards, head-to-head results, pace, trends, player profiles, and configurable charts.
- **Runs on Android and the web** — the same app handles play at the table on Android or in any phone or desktop browser, with the same account and data; the dashboard provides a larger analytics workspace.
- **Protects shared data** — authentication, row-level security, verified player access, and server-authored analytics keep authorization and business logic close to the data.

## Product tour

| Build your crew | Track the game | Explore the analytics |
| --- | --- | --- |
| ![Choose players](marketing/beta-test-recruitment/carousel-moonrakers-analytics/01-build-your-crew.png) | ![Live game tracking](marketing/beta-test-recruitment/carousel-moonrakers-analytics/03-track-the-action.png) | ![Analytics directory](marketing/beta-test-recruitment/carousel-moonrakers-analytics/04-explore-every-angle.png) |

## Architecture

| Layer | Technology |
| --- | --- |
| App (Android and web) | Expo, React Native, React Native Web, Expo Router, TypeScript, Zustand |
| Web dashboard | Next.js, React, Recharts, Zod |
| Data and identity | Supabase Auth, Postgres, row-level security, RPC functions |
| Hosting and releases | Cloudflare Workers (static assets for the web app, OpenNext for the dashboard), EAS Build, EAS Update, Google Play |
| Quality gates | TypeScript, ESLint, Node test suites, Vitest, Playwright, GitHub Actions |

The mobile and web clients share a Supabase-backed source of truth. Analytical meaning is authored by database functions and explicit contracts rather than recomputed differently on each screen. That boundary keeps rankings, comparisons, and access rules consistent across clients.

## Engineering approach

- Database migrations are versioned in `supabase/migrations/`.
- Public access is constrained through RLS and narrowly scoped functions.
- CI runs full-tree typechecking and linting, 400+ automated guards, and the dashboard's own typecheck, lint, Vitest suite, production build, and Playwright smoke test.
- The dashboard's Playwright smoke test runs signed out against `next dev`, with no credentials.
- Dependabot opens weekly, grouped minor and patch updates for npm and GitHub Actions. It leaves Expo SDK packages alone: those move together with `npx expo install --fix` and ship in a versioned build.
- Android releases use versioned EAS builds, store submission profiles, and runtime-scoped over-the-air updates.
- When the current `master` commit passes verification, CI deploys the web app and open browser tabs offer to reload.
- Design notes under `docs/superpowers/specs/` preserve the problem, constraints, decisions, and verification plan for significant changes.

## Development

Node 24 is required (`.nvmrc`); CI reads the same file.

```bash
npm install
npm start                    # Expo development server
npm run web                  # The app in a browser, with fast refresh
npm run web:preview          # Production web build served locally by Wrangler
npm run dashboard:dev        # Next.js dashboard
npm run verify               # Typecheck + application test suites
npm run lint:all             # ESLint across the app, scripts, and packages
npm run dashboard:typecheck  # Dashboard tsc
npm run dashboard:test       # Dashboard unit tests (Vitest)
npm run dashboard:lint       # Dashboard ESLint
npm run dashboard:e2e        # Dashboard smoke test (Playwright; needs `npx playwright install chromium` once)
```

Copy `.env.example` to `.env` and provide the documented Supabase values for local development. Deployment credentials and service-account keys must remain outside the repository.

## Deployment

The authenticated dashboard is deployed at [moonrakersapp.org](https://www.moonrakersapp.org). The Android application is built and distributed through EAS and Google Play. The Expo web app is configured for `app.moonrakersapp.org` on Cloudflare Workers. The [web setup guide](docs/web-app.md) covers the first deployment and automatic updates from `master`. Until the Cloudflare secrets it describes are added, deploy by hand with `npm run web:deploy`.

To release the dashboard, run [deploy-dashboard](https://github.com/Fochizzy/moonrakers-app/actions/workflows/deploy-dashboard.yml) from `master`. It builds the Next.js Worker and publishes it to `www.moonrakersapp.org` using the existing `web-production` environment.

This is an independently built, fan-made companion and is not affiliated with the publisher of Moonrakers.
