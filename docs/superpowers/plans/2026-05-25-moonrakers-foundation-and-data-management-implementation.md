# Moonrakers Foundation And Data Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the approved foundation pass across gameplay/session architecture, shared app status, history/data-management, chart provenance, chart/card system extraction, and a critical-path smoke harness.

**Architecture:** Add small controller/view-model seams around the largest routes instead of rewriting the app wholesale. Use pure helper modules plus narrow source guards so gameplay, history, charts, and status flows become easier to verify without breaking the current Moonrakers interaction model.

**Tech Stack:** Expo Router, React Native, TypeScript, Zustand, Supabase-backed helpers, Node/CommonJS source-guard scripts.

---

## File Structure

- Create: `scripts/game-session-controller.test.ts`
  - Pure and source-level guard for the new gameplay/session controller seam.
- Create: `scripts/shared-app-status.test.ts`
  - Guards the shared status model transitions and payload shape.
- Create: `scripts/history-data-manager.test.cjs`
  - Guards that `app/history.tsx` delegates cloud refresh/import/delete orchestration to a shared controller hook.
- Create: `scripts/chart-detail-provenance.test.ts`
  - Guards the provenance model for server, stale, Supabase fallback, and device fallback states.
- Create: `scripts/chart-surface-system.test.cjs`
  - Guards shared chart/card surface extraction usage.
- Create: `scripts/critical-path-smoke.test.cjs`
  - Guards the presence of the new cross-surface smoke harness and its route coverage.
- Create: `lib/app-status/types.ts`
  - Shared operational status types and builders.
- Create: `lib/app-status/store.ts`
  - Lightweight global status store and publishing helpers.
- Create: `components/status/AppStatusBanner.tsx`
  - Shared UI for rendering current operational status in gameplay and history flows.
- Create: `lib/game-session/gameSessionController.ts`
  - Pure gameplay/session helpers for candidate rounds, save validation, and finish-game preparation.
- Create: `lib/game-session/useGameSessionController.ts`
  - Hook wrapper for the game route’s mutation and save orchestration.
- Create: `lib/history/useHistoryDataManager.ts`
  - Controller hook for cloud refresh, import, and delete orchestration.
- Create: `lib/charts/chartDetailProvenance.ts`
  - Pure route-level provenance model for chart detail pages.
- Create: `components/charts/ChartSurface.tsx`
  - Shared chart/card shell wrapper.
- Create: `components/charts/ChartMetricChip.tsx`
  - Shared metric-chip primitive.
- Create: `components/charts/ChartInsightStrip.tsx`
  - Shared chart insight/status strip.
- Create: `utils/chartSurfaceTokens.ts`
  - Shared visual tokens for chart/card surfaces.
- Modify: `app/game.tsx`
  - Delegate session/save orchestration to the new controller hook and render shared status.
- Modify: `app/history.tsx`
  - Delegate import/delete/refresh orchestration to the new history controller and render shared status.
- Modify: `app/charts/[chartKey].tsx`
  - Use the shared provenance model and shared chart surface primitives.
- Modify: `app/charts/compare/index.tsx`
  - Adopt the extracted chart/card surface primitives.
- Modify: `components/charts/compare/ConditionalComparisonCard.tsx`
  - Adopt the extracted chart/card surface primitives where appropriate.
- Modify: `package.json`
  - Add the critical-path smoke entrypoint.

## Task 1: Lock The New Seams With Failing Tests

**Files:**
- Create: `scripts/game-session-controller.test.ts`
- Create: `scripts/shared-app-status.test.ts`
- Create: `scripts/history-data-manager.test.cjs`
- Create: `scripts/chart-detail-provenance.test.ts`
- Create: `scripts/chart-surface-system.test.cjs`
- Create: `scripts/critical-path-smoke.test.cjs`

- [ ] Step 1: Write the failing gameplay/session controller test.
- [ ] Step 2: Run `node .\scripts\game-session-controller.test.ts` and verify it fails.
- [ ] Step 3: Write the failing shared app-status test.
- [ ] Step 4: Run `node .\scripts\shared-app-status.test.ts` and verify it fails.
- [ ] Step 5: Write the failing history data-manager source guard.
- [ ] Step 6: Run `node .\scripts\history-data-manager.test.cjs` and verify it fails.
- [ ] Step 7: Write the failing chart provenance test.
- [ ] Step 8: Run `node .\scripts\chart-detail-provenance.test.ts` and verify it fails.
- [ ] Step 9: Write the failing chart surface system guard.
- [ ] Step 10: Run `node .\scripts\chart-surface-system.test.cjs` and verify it fails.
- [ ] Step 11: Write the failing critical-path smoke guard.
- [ ] Step 12: Run `node .\scripts\critical-path-smoke.test.cjs` and verify it fails.

## Task 2: Add The Shared App-Status Layer

**Files:**
- Create: `lib/app-status/types.ts`
- Create: `lib/app-status/store.ts`
- Create: `components/status/AppStatusBanner.tsx`

- [ ] Step 1: Implement shared app-status types and builders.
- [ ] Step 2: Implement the lightweight global app-status store with publish/clear helpers.
- [ ] Step 3: Implement the shared banner component for rendering the current status.
- [ ] Step 4: Run `node .\scripts\shared-app-status.test.ts` and verify it passes.

## Task 3: Add The Gameplay Session Controller Boundary

**Files:**
- Create: `lib/game-session/gameSessionController.ts`
- Create: `lib/game-session/useGameSessionController.ts`
- Modify: `app/game.tsx`

- [ ] Step 1: Implement pure helpers for candidate rounds, edit rounds, and finish-game preparation.
- [ ] Step 2: Implement the hook wrapper for active-game mutation and finish-game orchestration.
- [ ] Step 3: Rewire `app/game.tsx` to use the controller hook and shared status banner.
- [ ] Step 4: Run `node .\scripts\game-session-controller.test.ts` and verify it passes.

## Task 4: Add The History Data Manager

**Files:**
- Create: `lib/history/useHistoryDataManager.ts`
- Modify: `app/history.tsx`

- [ ] Step 1: Implement the history controller for cloud refresh, backup import, and game deletion.
- [ ] Step 2: Publish operational status updates through the shared app-status layer.
- [ ] Step 3: Rewire `app/history.tsx` to use the controller hook and shared status banner.
- [ ] Step 4: Run `node .\scripts\history-data-manager.test.cjs` and verify it passes.

## Task 5: Add The Chart Provenance Model

**Files:**
- Create: `lib/charts/chartDetailProvenance.ts`
- Modify: `app/charts/[chartKey].tsx`

- [ ] Step 1: Implement the pure provenance model for server, server-stale, Supabase fallback, and device fallback.
- [ ] Step 2: Rewire the chart detail route to derive source labels and captions from that model.
- [ ] Step 3: Run `node .\scripts\chart-detail-provenance.test.ts` and verify it passes.

## Task 6: Extract The Chart/Card Surface System

**Files:**
- Create: `components/charts/ChartSurface.tsx`
- Create: `components/charts/ChartMetricChip.tsx`
- Create: `components/charts/ChartInsightStrip.tsx`
- Create: `utils/chartSurfaceTokens.ts`
- Modify: `app/charts/[chartKey].tsx`
- Modify: `app/charts/compare/index.tsx`
- Modify: `components/charts/compare/ConditionalComparisonCard.tsx`

- [ ] Step 1: Extract the shared chart surface tokens and shell primitives.
- [ ] Step 2: Rewire the chart detail and compare surfaces to use the new primitives where they currently duplicate shell styling.
- [ ] Step 3: Run `node .\scripts\chart-surface-system.test.cjs` and verify it passes.

## Task 7: Add The Critical-Path Smoke Harness

**Files:**
- Create: `scripts/critical-path-smoke.test.cjs`
- Modify: `package.json`

- [ ] Step 1: Add the cross-surface smoke script that guards bootstrap, add-players, setup, save, history, profile, and charts coverage.
- [ ] Step 2: Add the package script entrypoint for the smoke harness.
- [ ] Step 3: Run `node .\scripts\critical-path-smoke.test.cjs` and verify it passes.

## Task 8: Verification

**Files:**
- Test: `scripts/game-session-controller.test.ts`
- Test: `scripts/shared-app-status.test.ts`
- Test: `scripts/history-data-manager.test.cjs`
- Test: `scripts/chart-detail-provenance.test.ts`
- Test: `scripts/chart-surface-system.test.cjs`
- Test: `scripts/critical-path-smoke.test.cjs`
- Test: `scripts/analytics-live-loader-usage.test.cjs`
- Test: `scripts/layout-bootstrap-extraction.test.cjs`
- Test: `scripts/player-profile-screen-no-local-derivation.test.cjs`
- Test: `scripts/player-profile-moonrakers.test.cjs`
- Test: `scripts/chart-focus-player-selector.test.cjs`
- Test: `scripts/chart-scope-player-selector.test.cjs`
- Test: `scripts/home-command-player-search.test.cjs`
- Test: `scripts/chart-setup-control-system.test.cjs`
- Test: `scripts/stats-primary-tab-rail.test.cjs`
- Test: `scripts/insights-section-tabs.test.cjs`
- Test: `scripts/game-flow-shell-upgrades.test.cjs`
- Test: `scripts/package-verification-scripts.test.cjs`

- [ ] Step 1: Run the new seam tests and verify they pass.
- [ ] Step 2: Run the affected existing regression guards and verify they pass.
- [ ] Step 3: Run `& 'C:\Program Files\nodejs\npm.cmd' run typecheck` and report the exact result.
