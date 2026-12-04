// Correcting a saved game can add or undo a concession. The reopened game
// brings its target and concessions back, the result is worked out again on
// save, and the server stores the concession and rebuilds ELO in the same
// transaction as the correction.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { resolveCorrectionEnd } from "../engine/concessions.ts";
import { buildCorrectionDraft } from "../lib/game-draft/buildCorrectionDraft.ts";
import { buildActiveGameProjection } from "../lib/game-draft/buildActiveGameProjection.ts";
import { buildCompletedGamePayload } from "../lib/game-save/buildCompletedGamePayload.ts";

const root = path.join(import.meta.dirname, "..");
const totals = (values: Record<string, number>) =>
  Object.fromEntries(Object.entries(values).map(([id, p]) => [id, { totalPrestige: p, score: p }]));

// --- How a corrected game ended -------------------------------------------
assert.deepEqual(
  resolveCorrectionEnd({ targetPrestige: 15, totals: totals({ a: 9, b: 12 }), activePlayerIds: ["a"], lastTurnPlayerId: "b" }),
  { kind: "decided", winnerId: "a", endReason: "last_standing" },
  "one player left in wins by concession, whatever the prestige",
);
assert.deepEqual(
  resolveCorrectionEnd({ targetPrestige: 15, totals: totals({ a: 16, b: 15, c: 3 }), activePlayerIds: ["a", "b"], lastTurnPlayerId: "b" }),
  { kind: "decided", winnerId: "b", endReason: "played_out" },
  "two at the target: the player who took the last turn wins, as live",
);
assert.deepEqual(
  resolveCorrectionEnd({ targetPrestige: 15, totals: totals({ a: 16, b: 15, c: 3 }), activePlayerIds: ["a", "b"], lastTurnPlayerId: "c" }),
  { kind: "decided", winnerId: "a", endReason: "played_out" },
);
assert.deepEqual(
  resolveCorrectionEnd({ targetPrestige: 15, totals: totals({ a: 11, b: 9 }), activePlayerIds: ["a", "b"], lastTurnPlayerId: "b" }),
  { kind: "decided", winnerId: "a", endReason: "called" },
  "no one at the target after a concession: the game was called, leader wins",
);
assert.deepEqual(
  resolveCorrectionEnd({ targetPrestige: 15, totals: totals({ a: 11, b: 11 }), activePlayerIds: ["a", "b"], lastTurnPlayerId: "b", savedWinnerId: "b" }),
  { kind: "decided", winnerId: "b", endReason: "called" },
  "a tied lead keeps the saved winner",
);
assert.deepEqual(
  resolveCorrectionEnd({ targetPrestige: 15, totals: totals({ a: 11, b: 11, c: 2 }), activePlayerIds: ["a", "b"], lastTurnPlayerId: "b", savedWinnerId: "c" }),
  { kind: "pick_winner", leaderIds: ["a", "b"] },
);
assert.equal(resolveCorrectionEnd({ targetPrestige: 15, totals: {}, activePlayerIds: [], lastTurnPlayerId: null }), null);

// --- Reopening keeps the target and concessions -----------------------------
const round = (id: string, playerId: string, prestige: number, createdAt: number) => ({
  id, playerId, prestige, contracts: 0, failures: 0, assistRecipients: {}, assistPrestigeRecipients: {},
  objectiveCount: 0, objectivePrestige: 0, createdAt, metaType: "main" as const,
});
const draft = buildCorrectionDraft({
  profileId: "a",
  now: 10,
  draftId: "d",
  game: {
    id: "11111111-1111-4111-8111-111111111111",
    winnerId: "a",
    targetPrestige: 12,
    concessions: [
      { playerId: "c", order: 1, turnsPlayed: 1, prestigeAtConcession: 1, reason: "left_table", createdAt: 1 },
      { playerId: "zz", order: 2, turnsPlayed: 0, prestigeAtConcession: 0, reason: "conceded", createdAt: 2 },
    ],
    players: [{ id: "a", startOrder: 0 }, { id: "b", startOrder: 1 }, { id: "c", startOrder: 2 }],
    rounds: [round("r0", "a", 6, 1), round("r1", "b", 3, 2)],
  },
});
assert.equal(draft.gameplay?.targetPrestige, 12);
assert.deepEqual(draft.gameplay?.concessions?.map((c) => c.playerId), ["c"], "unknown players are dropped");
assert.equal(draft.gameplay?.endReason, null, "the game reopens undecided");
assert.equal(draft.gameplay?.turnIndex, 0, "the seat after b is c, who left, so a is up");
assert.equal(draft.correction?.savedWinnerId, "a");

const projected = buildActiveGameProjection(draft);
assert.equal(projected?.targetPrestige, 12);
assert.equal(projected?.concessions?.length, 1);

// --- The correction payload carries the concession ---------------------------
const payload = buildCompletedGamePayload({
  hostProfileId: "a",
  winnerId: "a",
  activeGame: {
    id: "11111111-1111-4111-8111-111111111111",
    players: [{ id: "a" }, { id: "b" }, { id: "c" }],
    rounds: [round("r0", "a", 6, 1), round("r1", "b", 3, 2), round("r2", "c", 1, 3)],
    totals: totals({ a: 6, b: 3, c: 1 }),
    targetPrestige: 12,
    endReason: "called",
    concessions: [{ playerId: "c", order: 1, turnsPlayed: 1, prestigeAtConcession: 1, reason: "left_table", createdAt: 1 }],
  },
} as Parameters<typeof buildCompletedGamePayload>[0]);
assert.equal(payload.end_reason, "called");
const conceder = payload.participants.find((p: { profile_id: string }) => p.profile_id === "c") as Record<string, unknown>;
assert.equal(conceder.concession_order, 1);
assert.equal(conceder.conceded_after_round, 1);
assert.equal(conceder.concession_reason, "left_table");

// --- Server: stores concessions and rebuilds ELO in the correction ----------
const migrationName = fs
  .readdirSync(path.join(root, "supabase", "migrations"))
  .find((name) => name.endsWith("_moonrakers_correct_game_concessions_and_elo.sql"));
assert.ok(migrationName, "expected the correction concessions migration");
const sql = fs.readFileSync(path.join(root, "supabase", "migrations", migrationName!), "utf8");
assert.match(sql, /perform private\.apply_completed_game_round_meta\(target_game_id, payload\);\s*(--[^\n]*\n\s*)*perform private\.refresh_all_elo_snapshots\(\);\s*return target_game_id;/,
  "ELO is rebuilt after the corrected rows are written, before the function returns");
assert.match(sql, /v_sends_end boolean := payload \? 'end_reason';/, "older apps that send no end reason keep the stored concessions");
assert.match(sql, /concession_order = case\s*when v_sends_end then nullif\(source\.item->>'concession_order', ''\)::int\s*else participant\.concession_order/);
for (const message of [
  "a player who conceded cannot be the winner",
  "concession_order must run 1..k without gaps",
  "last_standing needs exactly one player who did not concede",
  "a called game cannot have a player at the target",
]) {
  assert.ok(sql.includes(message), `correction validates: ${message}`);
}
assert.match(sql, /revoke execute on function public\.correct_completed_game\(uuid, jsonb\)\s*from public, anon;/);

// --- Client: Save Corrections, and no second ELO rebuild ---------------------
const game = fs.readFileSync(path.join(root, "app", "game.tsx"), "utf8");
assert.match(game, /function saveCorrections\(\)/);
assert.match(game, /resolveCorrectionEnd\(/);
assert.match(game, /title=\{isFinishingGame \? 'Saving…' : 'Save Corrections'\}/);
const controller = fs.readFileSync(path.join(root, "lib", "game-session", "useGameSessionController.ts"), "utf8");
assert.match(controller, /eloAlreadyRefreshed: Boolean\(correctingGameId\)/);
const refresh = fs.readFileSync(path.join(root, "lib", "game-save", "refreshFinishedGameCloudState.ts"), "utf8");
assert.match(refresh, /if \(input\.eloAlreadyRefreshed\) \{\s*return;\s*\}\s*await callWithRetry\("refresh_elo_rollups"/);

console.log("correct game concessions OK");
