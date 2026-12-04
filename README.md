# Moonraker's Analytics

![Moonraker's Analytics mobile and web experience](marketing/beta-test-recruitment/moonrakers-command-beta-hero.png)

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
| ![Choose players](marketing/beta-test-recruitment/screenshots/01-choose-your-crew.jpg) | ![Live game tracking](marketing/beta-test-recruitment/screenshots/03-live-game-tracking.jpg) | ![Analytics directory](marketing/beta-test-recruitment/screenshots/04-analytics-directory.jpg) |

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
- CI runs full-tree typechecking, focused linting, and 400+ automated guards.
- The dashboard has unit and end-to-end suites through Vitest and Playwright.
- Android releases use versioned EAS builds, store submission profiles, and runtime-scoped over-the-air updates.
- Every verified push to `master` redeploys the web app, and open browser tabs notice the new build and offer to reload.
- Design notes under `docs/superpowers/specs/` preserve the problem, constraints, decisions, and verification plan for significant changes.

## Development

```bash
npm install
npm start                 # Expo development server
npm run web               # The app in a browser, with fast refresh
npm run web:preview       # Production web build served locally by Wrangler
npm run dashboard:dev     # Next.js dashboard
npm run verify            # Typecheck + application test suites
npm run dashboard:test    # Dashboard unit tests
npm run dashboard:e2e     # Dashboard end-to-end tests
```

Copy `.env.example` to `.env` and provide the documented Supabase values for local development. Deployment credentials and service-account keys must remain outside the repository.

## Deployment

The authenticated dashboard is deployed at [moonrakersapp.org](https://www.moonrakersapp.org). The Android application is built and distributed through EAS and Google Play. The web version of the app is served from [app.moonrakersapp.org](https://app.moonrakersapp.org) by a Cloudflare Worker and redeploys after `verify` passes on `master`; [docs/web-app.md](docs/web-app.md) covers how it works and the one-time setup.

This is an independently built, fan-made companion and is not affiliated with the publisher of Moonrakers.
