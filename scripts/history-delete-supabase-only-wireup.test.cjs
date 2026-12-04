const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");

function read(relPath) {
  return fs.readFileSync(path.join(projectRoot, relPath), "utf8");
}

const historySource = read(path.join("app", "history.tsx"));

const managerSource = read(path.join("lib", "history", "useHistoryDataManager.ts"));

assert.match(
  historySource,
  /useHistoryDataManager\(\{\s*authSession,\s*hydrateCloudSnapshot,\s*\}\)[\s\S]*await removeGame\(normalizedGameId, activeSession\)/,
  "expected History to pass the chosen game and signed-in session to its cloud data manager",
);

assert.match(
  managerSource,
  /await deleteCompletedGame\(normalizedGameId\);[\s\S]*await refreshCloudHistoryState\(activeSession\);/,
  "expected History to delete through Supabase before refreshing game history",
);

assert.match(
  managerSource,
  /const snapshot = await loadHydratedCloudState\(activeSession as AuthSession\);[\s\S]*args\.hydrateCloudSnapshot\(snapshot\);/,
  "expected the History data manager to use the shared snapshot for hydration",
);

assert.doesNotMatch(
  historySource,
  /loadCloudSnapshot\(/,
  "expected app/history.tsx to stop reloading games from Supabase inline after deleting or importing history",
);

assert.doesNotMatch(
  historySource,
  /loadRegisteredProfiles\(/,
  "expected app/history.tsx to stop merging registered profiles inline after deleting or importing history",
);

assert.doesNotMatch(
  historySource,
  /loadStatsSnapshot\(/,
  "expected app/history.tsx to stop rebuilding stats inline after deleting or importing history",
);
console.log("history-delete-supabase-only-wireup.test.cjs passed");
