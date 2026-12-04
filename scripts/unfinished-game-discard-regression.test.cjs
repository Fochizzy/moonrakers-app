const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const projectRoot = path.resolve(__dirname, "..");

function read(relPath) {
  return fs.readFileSync(path.join(projectRoot, relPath), "utf8");
}

const bootstrapSource = read(path.join("lib", "auth", "useSharedCloudBootstrap.ts"));
const gameSource = read(path.join("app", "game.tsx"));

assert.doesNotMatch(
  bootstrapSource,
  /discardUnfinishedGame/,
  "expected auth/bootstrap cleanup to stay on local-only clear paths instead of using explicit cloud-gated discard",
);

assert.match(
  bootstrapSource,
  /clearAuthState\(\);\s*await remove\("gameDraft"\);/,
  "expected signed-out bootstrap to clear authenticated state and delete its local draft shadow",
);

assert.match(
  gameSource,
  /onDraftFinished:\s*\(\) => completeFinishedDraft\(gameDraft\)/,
  "expected Finish Game to clean up the same draft that was submitted",
);

const syncedDraft = read(path.join("lib", "game-draft", "useSyncedGameDraft.ts"));
assert.match(
  syncedDraft,
  /async function completeFinishedDraft\([\s\S]*gameDraft\?\.draftId !== draft\.draftId\) return;[\s\S]*clearGameDraft\(\);[\s\S]*await writeShadow\(\(\) => remove\("gameDraft"\)\);/,
  "expected local cleanup after a successful atomic Finish to skip any newer or different draft",
);

console.log("unfinished-game-discard-regression.test.cjs passed");
