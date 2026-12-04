const { spawnSync } = require("node:child_process");
const path = require("node:path");

const eslintBin = path.resolve(
  __dirname,
  "..",
  "node_modules",
  "eslint",
  "bin",
  "eslint.js",
);

const focusedFiles = [
  "app/_layout.tsx",
  "app/add-players.tsx",
  "app/analytics.tsx",
  "app/charts/[chartKey].tsx",
  "app/data-backup.tsx",
  "app/definitions.tsx",
  "app/elo.tsx",
  "app/game-trends.tsx",
  "app/game.tsx",
  "app/head-to-head-mission.tsx",
  "app/history.tsx",
  "app/insights.tsx",
  "app/login.tsx",
  "app/player-cards.tsx",
  "app/player-profile/[playerId].tsx",
  "app/player-profile/index.tsx",
  "app/register.tsx",
  "app/reset-password.tsx",
  "app/stats.tsx",
  "app/summary.tsx",
  "components/ColorPlayerCard.tsx",
  "components/analytics/AnalyticsRecoveryCard.tsx",
  "components/analytics/AnalyticsSourceBadge.tsx",
  "components/analytics/AnalyticsStateSection.tsx",
  "components/home/HomeLeaderboardTab.tsx",
  "components/player/MoonrakersIntelSection.tsx",
  "components/ui/PageShell.tsx",
  // Browser build (docs/superpowers/plans/2026-12-04-moonrakers-web-app-on-cloudflare-implementation.md)
  "components/web/WebAlertHost.tsx",
  "components/web/WebAppFrame.tsx",
  "components/web/WebUpdateBanner.tsx",
  "lib/cloud/useResolvedGame.ts",
  "lib/migration/importBackupFromPicker.ts",
  "lib/navigation/backNavigation.ts",
  "lib/supabase.ts",
  "lib/telemetry/errorReporting.ts",
  "lib/web/gutterWheel.ts",
  "lib/web/useWebUpdateWatcher.ts",
  "lib/web/useWebWakeLockOnReturn.ts",
  "lib/web/wakeLockOnReturn.ts",
  "lib/web/webAlert.ts",
  "lib/web/webUpdates.ts",
  "scripts/build-web.mjs",
  "utils/csv/exportCSV.ts",
  "utils/files/shareTextInBrowser.ts",
  "utils/files/textFileTypes.ts",
  "utils/files/textFiles.ts",
  "utils/files/textFiles.web.ts",
  "utils/gameScreenTheme.ts",
  "utils/playerCardElo.ts",
];

const args = [
  eslintBin,
  ...focusedFiles,
  "--ext",
  ".ts,.tsx",
  "--rule",
  "@typescript-eslint/no-explicit-any: off",
  "--rule",
  "@typescript-eslint/no-require-imports: off",
];

const result = spawnSync(process.execPath, args, {
  stdio: "inherit",
});

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

console.log("run-focused-lint.cjs passed");
