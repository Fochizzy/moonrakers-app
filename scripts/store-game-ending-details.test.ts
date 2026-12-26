import assert from "node:assert/strict";

import { normalizeCloudSnapshot } from "../lib/cloud/normalizeCloudSnapshot.ts";
import { useStore } from "../store/useStore.ts";
import { analyzeGame } from "../utils/gameCoach.ts";
import { buildCoachGame } from "../utils/gameCoachPresentation.ts";

// The store rebuilds every game it is given. It once dropped the target, the
// concessions and the end reason, so the Game Coach read each game from the
// list as a race to 15 that nobody conceded.

const ids = ["ana", "bo", "cy"];
const createdAt = "2026-01-02T03:04:05.000Z";
const participant = (id: string, startOrder: number, concessionOrder: number | null) => ({
  id: `row-${id}`,
  profile_id: id,
  player_name_snapshot: id,
  start_order: startOrder,
  total_prestige: 2,
  direct_prestige: 2,
  is_winner: id === "ana",
  conceded_after_round: concessionOrder === null ? null : 2,
  concession_order: concessionOrder,
  concession_reason: concessionOrder === 2 ? "left_table" : concessionOrder === 1 ? "conceded" : null,
});
const snapshot = normalizeCloudSnapshot({
  profile: { id: "ana", player_name: "ana" },
  groups: [],
  games: [{
    id: "conceded",
    created_at: createdAt,
    winner_profile_id: "ana",
    end_reason: "last_standing",
    target_prestige: 10,
    game_participants: [participant("ana", 0, null), participant("bo", 1, 2), participant("cy", 2, 1)],
    game_rounds: [0, 1, 2, 3, 4, 5].map((index) => ({
      participant_id: `row-${ids[index % 3]}`,
      round_index: index,
      prestige: 1,
      contracts: 1,
      created_at: createdAt,
      meta_type: "main",
    })),
  }],
});
const cloudGame = snapshot.games[0]!;

function assertKept(label: string) {
  const game = useStore.getState().games.find(({ id }) => id === "conceded");
  assert.ok(game, `${label}: the game is in the store`);
  assert.equal(game.targetPrestige, 10, `${label}: keeps the target`);
  assert.equal(game.endReason, "last_standing", `${label}: keeps the end reason`);
  assert.deepEqual(
    game.concessions?.map(({ playerId, order, turnsPlayed, reason }) => [playerId, order, turnsPlayed, reason]),
    [["cy", 1, 2, "conceded"], ["bo", 2, 2, "left_table"]],
    `${label}: keeps who conceded, in order`,
  );
  return game;
}

const store = useStore.getState();
store.hydrateCloudSnapshot({ session: { user: { id: "ana" } }, snapshot });
const stored = assertKept("cloud snapshot");

const report = analyzeGame(buildCoachGame(stored).input);
assert.equal(report.target, 10);
assert.equal(report.targetAssumed, false);
const { steps, ...listed } = report;
const { steps: cloudSteps, ...direct } = analyzeGame(buildCoachGame(cloudGame).input);
assert.deepEqual(listed, direct, "the coach says the same of a listed game as of one fetched alone");
assert.deepEqual(steps.map(({ chances }) => chances), cloudSteps.map(({ chances }) => chances));

// The device cache holds what the store held, as JSON.
store.hydrateCachedSnapshot(JSON.parse(JSON.stringify({
  players: useStore.getState().players,
  groups: [],
  games: useStore.getState().games,
})));
assertKept("cached snapshot");

store.setGames([cloudGame]);
assertKept("setGames");
store.setGames([]);
store.addGame(cloudGame);
assertKept("addGame");

// An older backup without these details must not wipe them.
const { targetPrestige: _target, endReason: _reason, concessions: _concessions, ...oldBackup } = cloudGame;
store.mergeImportedGames([oldBackup]);
assertKept("merging an older backup");

// Games saved before targets existed stay without one, and bad values are not kept.
store.setGames([
  { ...oldBackup, id: "old" },
  { ...oldBackup, id: "bad", targetPrestige: 500, endReason: "nonsense", concessions: [{ playerId: "stranger" }] } as never,
]);
for (const game of useStore.getState().games) {
  for (const key of ["targetPrestige", "endReason", "concessions"]) {
    assert.ok(!(key in game), `${game.id}: no ${key}`);
  }
}

console.log("store game ending details tests passed");
