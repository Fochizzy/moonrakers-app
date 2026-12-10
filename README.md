# Moonraker's Analytics

![Moonraker's Analytics: compare your crew's strengths, pressure points and rivalries](marketing/beta-test-recruitment/carousel-moonrakers-analytics/05-compare-your-crew.png)

An end-to-end companion for recording Moonrakers games and turning a group's play history into useful, trustworthy analytics. The project includes an Expo/React Native Android application and an authenticated Next.js dashboard backed by Supabase.

## What it does

- **Tracks live games** — choose a crew, set turn order, record turns and outcomes, and save a structured game history.
- **Builds a player directory** — manage verified players and groups while keeping profile identity separate from game-derived statistics.
- **Explains performance** — explore ELO, leaderboards, head-to-head results, pace, trends, player profiles, and configurable charts.
- **Supports mobile and web** — the Android application handles play at the table; the dashboard provides a larger analytics workspace.
- **Protects shared data** — authentication, row-level security, verified player access, and server-authored analytics keep authorization and business logic close to the data.

## Product tour

| Build your crew | Track the game | Explore the analytics |
| --- | --- | --- |
| ![Choose players](marketing/beta-test-recruitment/carousel-moonrakers-analytics/01-build-your-crew.png) | ![Live game tracking](marketing/beta-test-recruitment/carousel-moonrakers-analytics/03-track-the-action.png) | ![Analytics directory](marketing/beta-test-recruitment/carousel-moonrakers-analytics/04-explore-every-angle.png) |

## Architecture

| Layer | Technology |
| --- | --- |
| Mobile application | Expo, React Native, Expo Router, TypeScript, Zustand |
| Web dashboard | Next.js, React, Recharts, Zod |
| Data and identity | Supabase Auth, Postgres, row-level security, RPC functions |
| Hosting and releases | Cloudflare Workers via OpenNext, EAS Build, EAS Update, Google Play |
| Quality gates | TypeScript, ESLint, Node test suites, Vitest, Playwright, GitHub Actions |

The mobile and web clients share a Supabase-backed source of truth. Analytical meaning is authored by database functions and explicit contracts rather than recomputed differently on each screen. That boundary keeps rankings, comparisons, and access rules consistent across clients.

## Engineering approach

- Database migrations are versioned in `supabase/migrations/`.
- Public access is constrained through RLS and narrowly scoped functions.
- CI runs full-tree typechecking and linting, 400+ automated guards, and the dashboard's own typecheck, lint, Vitest suite, production build, and Playwright smoke test.
- The dashboard's Playwright smoke test runs signed out against `next dev`, with no credentials.
- Dependabot opens weekly, grouped minor and patch updates for npm and GitHub Actions. It leaves Expo SDK packages alone: those move together with `npx expo install --fix` and ship in a versioned build.
- Android releases use versioned EAS builds, store submission profiles, and runtime-scoped over-the-air updates.
- Design notes under `docs/superpowers/specs/` preserve the problem, constraints, decisions, and verification plan for significant changes.

## Development

Node 24 is required (`.nvmrc`); CI reads the same file.

```bash
npm install
npm start                    # Expo development server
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

The authenticated dashboard is deployed at [moonrakersapp.org](https://www.moonrakersapp.org). The Android application is built and distributed through EAS and Google Play.

This is an independently built, fan-made companion and is not affiliated with the publisher of Moonrakers.
