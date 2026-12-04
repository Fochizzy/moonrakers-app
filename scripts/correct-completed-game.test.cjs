const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

require("./support/ts-require.cjs");

const { buildCorrectionDraft } = require("../lib/game-draft/buildCorrectionDraft.ts");
const { correctionUnavailableReason, prepareCorrection } = require("../lib/game-draft/reopenCorrection.ts");
const { buildActiveGameProjection } = require("../lib/game-draft/buildActiveGameProjection.ts");
const { normalizeGameDraftRow } = require("../lib/cloud/game-drafts/normalizeGameDraftRow.ts");
const { buildCompletedGamePayload } = require("../lib/game-save/buildCompletedGamePayload.ts");
const { correctCompletedGame } = require("../lib/game-save/correctCompletedGame.ts");
const { normalizeCloudSnapshot } = require("../lib/cloud/normalizeCloudSnapshot.ts");

const GAME_ID = "11111111-1111-4111-8111-111111111111";
const HOST = "22222222-2222-4222-8222-222222222222";
const GUEST = "33333333-3333-4333-8333-333333333333";
const THIRD_PLAYER = "55555555-5555-4555-8555-555555555555";
const CORRECTED_AT = "2026-12-01T00:00:00.123456+00:00";

const finishedGame = {
  id: GAME_ID,
  hostProfileId: HOST,
  createdAt: 1_700_000_000_000,
  correctionVersion: CORRECTED_AT,
  groupId: "group-1",
  groupName: "Friday",
  winnerId: HOST,
  players: [
    { id: GUEST, name: "Guest", startOrder: 1 },
    { id: HOST, name: "Host", startOrder: 0 },
  ],
  rounds: [
    {
      id: "r0",
      playerId: HOST,
      prestige: 3,
      contracts: 1,
      failures: 0,
      assistRecipients: { [GUEST]: 1 },
      assistPrestigeRecipients: { [GUEST]: 1 },
      objectiveCount: 0,
      objectivePrestige: 0,
      createdAt: 1,
      metaType: "main",
    },
    {
      id: "r1",
      playerId: GUEST,
      prestige: 0,
      contracts: 0,
      failures: 0,
      assistRecipients: {},
      assistPrestigeRecipients: {},
      objectiveCount: 2,
      objectivePrestige: 2,
      createdAt: 2,
      metaType: "bonusObjective",
      linkedTurnId: "r0",
    },
    {
      id: "r2",
      playerId: GUEST,
      prestige: 2,
      contracts: 1,
      failures: 0,
      assistRecipients: {},
      assistPrestigeRecipients: {},
      objectiveCount: 0,
      objectivePrestige: 0,
      createdAt: 3,
      metaType: "main",
    },
  ],
};

// --- Reopening builds an in-progress correction draft ---------------------
const draft = buildCorrectionDraft({
  profileId: HOST,
  game: finishedGame,
  now: 5000,
  draftId: "44444444-4444-4444-8444-444444444444",
});

assert.equal(draft.phase, "in_progress");
assert.deepEqual(draft.turnOrder, [HOST, GUEST], "seats follow the saved start order");
assert.equal(draft.gameplay.rounds.length, 3);
assert.equal(draft.gameplay.roundCount, 2, "objective bonuses are not playable turns");
assert.equal(draft.gameplay.turnIndex, 0, "two turns played, so the host is up next");
assert.equal(draft.gameplay.selectedWinnerId, null, "the winner is recalculated on finish");
assert.equal(draft.gameplay.totals[GUEST].totalPrestige, 5);
assert.deepEqual(draft.correction, {
  gameId: GAME_ID,
  gameCreatedAt: 1_700_000_000_000,
  savedWinnerId: HOST,
  expectedCorrectedAt: CORRECTED_AT,
});
assert.equal(draft.selectedGroupId, "group-1");

const afterConcession = buildCorrectionDraft({
  profileId: HOST,
  game: {
    ...finishedGame,
    players: [...finishedGame.players, { id: THIRD_PLAYER, name: "Third Player", startOrder: 2 }],
    rounds: [
      ...finishedGame.rounds,
      { ...finishedGame.rounds[0], id: "r3" },
      { ...finishedGame.rounds[2], id: "r4" },
    ],
    concessions: [{ playerId: THIRD_PLAYER, turnsPlayed: 0 }],
  },
});
assert.equal(afterConcession.gameplay.roundCount, 4);
assert.equal(
  afterConcession.turnOrder[afterConcession.gameplay.turnIndex],
  HOST,
  "the next seat follows the last playable turn and skips conceded players",
);

const projected = buildActiveGameProjection(draft);
assert.equal(projected.correctingGameId, GAME_ID);
assert.equal(projected.expectedCorrectedAt, CORRECTED_AT, "retain sub-millisecond revision precision");
assert.equal(projected.createdAt, 1_700_000_000_000, "the game keeps its original date");

// The correction marker survives a draft sync round trip.
const synced = normalizeGameDraftRow({
  profile_id: HOST,
  draft_id: draft.draftId,
  phase: draft.phase,
  payload: { ...draft, correction: draft.correction },
});
assert.deepEqual(synced.correction, draft.correction);
assert.equal(
  normalizeGameDraftRow({ profile_id: HOST, draft_id: "x", payload: {} }).correction,
  null,
  "ordinary drafts are not corrections",
);

assert.throws(
  () => buildCorrectionDraft({ profileId: HOST, game: { ...finishedGame, rounds: [] } }),
  /no round-by-round detail/,
);
assert.match(correctionUnavailableReason({ ...finishedGame, players: [{ id: "local-guest" }, { id: HOST }] }, HOST), /accounts/);
assert.match(correctionUnavailableReason(finishedGame, GUEST), /host/);
assert.deepEqual(prepareCorrection({
  ...finishedGame,
  totals: { [HOST]: { score: 12, totalPrestige: 8 } },
}, HOST).scoreChanges, ["Host"]);

const legacy = prepareCorrection({
  ...finishedGame,
  rounds: [
    { ...finishedGame.rounds[0], metaType: null },
    { ...finishedGame.rounds[2], metaType: null },
  ],
  totals: { [GUEST]: { score: 10, totalPrestige: 3, contracts: 1, assists: 0, failures: 0 } },
}, HOST);
assert.equal(legacy.draft.gameplay.totals[GUEST].score, 10);
assert.equal(legacy.draft.gameplay.rounds[1].headToHeadScoreBonus, 2);
assert.deepEqual(legacy.scoreChanges, []);

// --- Turn structure is saved and restored ---------------------------------
const payload = buildCompletedGamePayload({
  hostProfileId: HOST,
  activeGame: finishedGame,
  winnerId: HOST,
});
assert.equal(payload.rounds[1].meta_type, "bonusObjective");
assert.equal(payload.rounds[1].linked_round_index, 0);
assert.equal(payload.rounds[0].linked_round_index, null);

const reloaded = normalizeCloudSnapshot({
  profile: null,
  groups: [],
  games: [
    {
      id: GAME_ID,
      host_profile_id: HOST,
      created_at: new Date(finishedGame.createdAt).toISOString(),
      corrected_at: "2026-12-01T00:00:00.000Z",
      winner_profile_id: HOST,
      game_participants: [
        { id: "p-host", profile_id: HOST, player_name_snapshot: "Host", start_order: 0 },
        { id: "p-guest", profile_id: GUEST, player_name_snapshot: "Guest", start_order: 1 },
      ],
      game_rounds: payload.rounds.map((round) => ({
        ...round,
        participant_id: round.participant_id === HOST ? "p-host" : "p-guest",
      })),
    },
  ],
}).games[0];

assert.equal(reloaded.rounds[1].metaType, "bonusObjective");
assert.equal(reloaded.rounds[1].linkedTurnId, reloaded.rounds[0].id);
assert.equal(reloaded.rounds[0].linkedTurnId, undefined);
assert.equal(reloaded.correctedAt, Date.parse("2026-12-01T00:00:00.000Z"));

// --- Finishing a correction calls the correction RPC ----------------------
(async () => {
  const calls = [];
  const result = await correctCompletedGame(
    {
      gameId: GAME_ID,
      hostProfileId: HOST,
      activeGame: finishedGame,
      winnerId: HOST,
      expectedCorrectedAt: CORRECTED_AT,
    },
    {
      supabaseClient: {
        rpc: async (name, args) => {
          calls.push({ name, args });
          return { data: GAME_ID, error: null };
        },
      },
    },
  );
  assert.equal(result, GAME_ID);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "correct_completed_game_v2");
  assert.equal(calls[0].args.target_game_id, GAME_ID);
  assert.equal(calls[0].args.expected_corrected_at, CORRECTED_AT);
  assert.equal(calls[0].args.payload.participants.length, 2);
  await assert.rejects(correctCompletedGame({
    gameId: GAME_ID, hostProfileId: HOST, activeGame: finishedGame, winnerId: HOST,
  }), /older correction draft/);

  const controller = fs.readFileSync(
    path.resolve(__dirname, "..", "lib", "game-session", "useGameSessionController.ts"),
    "utf8",
  );
  assert.match(controller, /correctingGameId\s*\n?\s*\? await correctCompletedGame/);

  const migration = fs.readFileSync(
    path.resolve(
      __dirname,
      "..",
      "supabase",
      "migrations",
      "20261204064452_moonrakers_correct_completed_game.sql",
    ),
    "utf8",
  );
  assert.match(migration, /only the host can correct this game/);
  assert.match(migration, /a corrected game must keep the same players/);
  assert.match(migration, /perform private\.apply_completed_game_round_meta\(v_game_id, payload\);/);

  console.log("correct-completed-game tests passed");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
