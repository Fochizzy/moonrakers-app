const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");

require("./support/ts-require.cjs");

const projectRoot = path.resolve(__dirname, "..");

function read(relPath) {
  return fs.readFileSync(path.join(projectRoot, relPath), "utf8");
}

const controllerSource = read(path.join("lib", "game-session", "useGameSessionController.ts"));
const refreshHelperSource = read(
  path.join("lib", "game-save", "refreshFinishedGameCloudState.ts"),
);

assert.match(
  controllerSource,
  /refreshFinishedGameCloudState/,
  "expected the game-session controller to import the post-save cloud refresh helper",
);

assert.match(
  controllerSource,
  /const savedGameId = correctingGameId[\s\S]*?: await saveCompletedGame\(/,
  "expected the game-session controller to keep the saved game id for post-save refresh work",
);

assert.match(
  controllerSource,
  /await refreshFinishedGameCloudState\(\s*{\s*gameId:\s*String\(savedGameId\),/s,
  "expected the game-session controller to split follow-up analytics refresh into a separate post-save helper",
);

assert.match(
  controllerSource,
  /participantProfileIds:/,
  "expected the post-save refresh call to provide the finished game's registered participants",
);

assert.match(
  refreshHelperSource,
  /rpc\("refresh_completed_game_participant_rollup"/,
  "expected the post-save refresh helper to refresh participant rollups through a dedicated RPC",
);

assert.match(
  controllerSource,
  /eloAlreadyRefreshed: Boolean\(correctingGameId\)/,
  "expected corrections to identify the ELO refresh handled by the save transaction",
);
async function run() {
  const calls = [];
  const failure = new Error("temporary connection error");
  let allowReconcile = false;
  const mockSupabase = {
    async rpc(name, args) {
      if (name === "reconcile_stale_rollup") {
        calls.push(name);
        return { error: allowReconcile ? null : failure };
      }
      const profileId = args?.target_profile_id;
      calls.push(profileId ?? name);
      if (profileId === "first-player") throw failure;
      return { error: null };
    },
  };
  const originalLoad = Module._load;
  Module._load = function load(request, ...args) {
    return request === "@/lib/supabase" ? { supabase: mockSupabase } : originalLoad.call(this, request, ...args);
  };
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    const { refreshFinishedGameCloudState } = require("../lib/game-save/refreshFinishedGameCloudState.ts");
    const { reconcileStaleRollupOnce } = require("../lib/cloud/analytics/reconcileStaleRollup.ts");
    await assert.rejects(refreshFinishedGameCloudState({
      gameId: "corrected-game",
      participantProfileIds: ["first-player", "second-player"],
      eloAlreadyRefreshed: true,
    }), failure);
    assert.deepEqual(calls, ["first-player", "first-player", "first-player", "second-player"]);

    calls.length = 0;
    await refreshFinishedGameCloudState({
      gameId: "new-game",
      participantProfileIds: ["second-player"],
    });
    assert.deepEqual(calls, ["second-player", "refresh_elo_rollups"]);

    calls.length = 0;
    await reconcileStaleRollupOnce();
    allowReconcile = true;
    await Promise.all([reconcileStaleRollupOnce(), reconcileStaleRollupOnce()]);
    await reconcileStaleRollupOnce();
    assert.deepEqual(calls, ["reconcile_stale_rollup", "reconcile_stale_rollup"]);
  } finally {
    console.warn = originalWarn;
    Module._load = originalLoad;
  }
}

run().then(() => console.log("finish-game-post-save-refresh.test.cjs passed")).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
