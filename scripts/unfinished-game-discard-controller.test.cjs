const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const projectRoot = path.resolve(__dirname, "..");

function read(relPath) {
  return fs.readFileSync(path.join(projectRoot, relPath), "utf8");
}

const source = read(path.join("lib", "game-draft", "useSyncedGameDraft.ts"));

assert.match(
  source,
  /let saveInFlight(?:\s*:\s*Promise<void>)? = Promise\.resolve/,
  "expected queued writes and explicit discard to share the in-flight save promise",
);

assert.match(
  source,
  /const \[isDiscardingUnfinishedGame, setIsDiscardingUnfinishedGame\] = useState\(false\);/,
  "expected useSyncedGameDraft to track explicit unfinished-game discard state",
);

assert.match(
  source,
  /async function discardUnfinishedGame\(profileIdOverride\?: string \| null\)/,
  "expected useSyncedGameDraft to expose a dedicated explicit discard helper",
);

assert.match(
  source,
  /draftsBeingRemoved\.add\(draft\.draftId\)[\s\S]*await saveInFlight;[\s\S]*await deleteUserGameDraft\(normalizedProfileId, current\.draftId, current\.revision\);/,
  "expected discard to suppress new writes, wait for an in-flight save, and delete exactly the current draft revision",
);

assert.match(
  source,
  /if \(isCurrentProfile\(normalizedProfileId\) && useStore\.getState\(\)\.gameDraft\?\.draftId === draft\?\.draftId\) \{\s*clearGameDraft\(\);\s*await writeShadow\(\(\) => remove\("gameDraft"\)\);/,
  "expected explicit discard to clear local state only for the matching profile and draft",
);

assert.match(
  source,
  /title: "Couldn't discard unfinished game"/,
  "expected explicit discard failure to publish a dedicated discard error status",
);

assert.match(
  source,
  /title: "Unfinished game discarded"/,
  "expected explicit discard success to publish a dedicated success status",
);

assert.match(
  source,
  /return \{ ok: false, message \};/,
  "expected explicit discard to return a structured failure result that UI callers can surface",
);

assert.match(
  source,
  /isDiscardingUnfinishedGame,\s*discardUnfinishedGame,/,
  "expected useSyncedGameDraft to return the explicit discard state and helper",
);

console.log("unfinished-game-discard-controller.test.cjs passed");
