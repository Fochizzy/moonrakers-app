const assert = require("node:assert/strict");

require("./support/ts-require.cjs");
const { buildLegacyMigrationPayload } = require("../lib/migration/buildLegacyMigrationPayload.ts");
const { normalizeCloudSnapshot } = require("../lib/cloud/normalizeCloudSnapshot.ts");
const { toUnlinkedSnapshotId } = require("../lib/ids/playerSnapshotId.ts");
const { buildAnalyticsPlayerDirectory } = require("../utils/analyticsPlayers.ts");
const { buildLocalChartDetailState } = require("../utils/chartDetailLocalData.ts");
const buildOverallPlayerRow = require("../utils/buildOverallPlayerRow.ts").default;

const host = "11111111-1111-4111-8111-111111111111";
const teammate = "22222222-2222-4222-8222-222222222222";
const backup = buildLegacyMigrationPayload({
  signedInProfileId: host,
  signedInPlayerName: "Host",
  resolvedProfilesByName: {
    "new handle": { id: teammate, player_name: "New handle" },
    "unknown player": { id: "legacy-unknown player", player_name: "Unknown Player" },
  },
  localPlayers: [
    { id: host, name: "Host" },
    { id: teammate, name: "Old handle" },
    { id: "guest-legacy", name: "Unknown Player" },
  ],
  localGroups: [
    { id: "verified-roster", name: "Friday", playerIds: [host, teammate] },
    { id: "legacy-roster", name: "Saturday", playerIds: [host, "guest-legacy"] },
  ],
  localGames: [
    {
      id: "old-game",
      createdAt: 1_700_000_000_000,
      winnerId: "guest-legacy",
      players: [{ id: host }, { id: teammate }, { id: "guest-legacy" }],
      totals: { [teammate]: { totalPrestige: 0 } },
      rounds: [
        {
          id: "mission",
          playerId: host,
          metaType: "main",
          assistPrestigeRecipients: { [teammate]: 1, "guest-legacy": 2 },
        },
        {
          id: "loss",
          playerId: teammate,
          metaType: "prestigeLoss",
          linkedTurnId: "mission",
          prestige: -3,
        },
        {
          id: "placement",
          playerId: "guest-legacy",
          metaType: "headToHeadSecondPlace",
          linkedTurnId: "mission",
          headToHeadScoreBonus: 2,
        },
      ],
    },
  ],
});

assert.deepEqual(backup.groups, [{ id: "verified-roster", name: "Friday", player_ids: [host, teammate] }]);
const game = backup.games[0];
assert.equal(game.participants.find((player) => player.legacy_player_id === teammate).profile_id, teammate);
assert.equal(game.participants.find((player) => player.legacy_player_id === teammate).total_prestige, 0);
const archivalPlayer = game.participants.find((player) => player.legacy_player_id === "guest-legacy");
assert.equal(archivalPlayer.profile_id, null, "a legacy snapshot is not a registered account");
assert.equal(archivalPlayer.is_winner, true, "an unlinked player's historical win is retained");
assert.ok(!Object.hasOwn(game, "winner_profile_id"), "the database derives the winner account from its saved roster");
assert.deepEqual(game.rounds[0].assist_prestige_recipients, { [teammate]: 1, "guest-legacy": 2 });
const backupWithoutDirectory = buildLegacyMigrationPayload({
  signedInProfileId: host,
  signedInPlayerName: "Host",
  localPlayers: [{ id: host, name: "Host" }, { id: teammate, name: "Old handle" }],
  localGroups: [{ id: "verified-roster", name: "Friday", playerIds: [host, teammate] }],
  localGames: [{ id: "old-known-game", players: [{ id: host }, { id: teammate }] }],
});
assert.deepEqual(backupWithoutDirectory.groups[0].player_ids, [host, teammate]);
assert.equal(backupWithoutDirectory.games[0].participants.find((player) => player.legacy_player_id === teammate).profile_id, teammate);
assert.deepEqual(
  game.rounds.slice(1).map((round) => [round.meta_type, round.linked_round_index, round.prestige, round.head_to_head_score_bonus]),
  [["prestigeLoss", 0, -3, 0], ["headToHeadSecondPlace", 0, 0, 2]],
);

const historicalRow = "33333333-3333-4333-8333-333333333333";
const secondHistoricalRow = "44444444-4444-4444-8444-444444444444";
const historicalId = toUnlinkedSnapshotId(historicalRow);
const secondHistoricalId = toUnlinkedSnapshotId(secondHistoricalRow);
const registeredPlayer = { id: teammate, name: "New handle" };
const snapshot = normalizeCloudSnapshot({
  games: [{
    id: "restored-game",
    created_at: "2024-01-02T00:00:00Z",
    game_participants: [
      {
        id: historicalRow,
        profile_id: null,
        is_unlinked_snapshot: true,
        player_name_snapshot: "New handle",
        total_prestige: 9,
        is_winner: true,
      },
      {
        id: secondHistoricalRow,
        profile_id: null,
        is_unlinked_snapshot: true,
        player_name_snapshot: "New handle",
        total_prestige: 2,
      },
    ],
    game_rounds: [{
      participant_id: historicalRow,
      assist_prestige_recipients: { [secondHistoricalRow]: 2 },
      prestige: 9,
    }],
  }],
});

const analytics = buildAnalyticsPlayerDirectory({
  games: snapshot.games,
  players: [registeredPlayer, ...snapshot.players],
});
const [archived] = analytics.games;
assert.deepEqual(archived.players.map((player) => player.id), [historicalId, secondHistoricalId]);
assert.equal(archived.winnerId, historicalId);
assert.equal(archived.totals[historicalId].totalPrestige, 9);
assert.equal(archived.totals[secondHistoricalId].totalPrestige, 2);
assert.deepEqual(archived.rounds[0].assistPrestigeRecipients, { [secondHistoricalId]: 2 });
assert.equal(archived.totals[teammate], undefined, "chart name matching cannot attach a historical result");
const registeredOverall = buildOverallPlayerRow(teammate, new Map([[teammate, registeredPlayer]]), snapshot.games);
assert.equal(registeredOverall?.gamesPlayed ?? 0, 0, "player stats cannot count a historical namesake");
const replay = buildLocalChartDetailState({
  chartKey: "replay_chart",
  routePlayerId: historicalId,
  games: snapshot.games,
  players: [registeredPlayer, ...snapshot.players],
});
assert.equal(replay.selectedPlayer?.id, historicalId);
assert.deepEqual(replay.games[0].players.map((player) => player.id), [historicalId, secondHistoricalId]);

const exportedAgain = buildLegacyMigrationPayload({
  signedInProfileId: host,
  signedInPlayerName: "Host",
  resolvedProfilesByName: { "new handle": { id: teammate, player_name: "New handle" } },
  localGames: snapshot.games,
});
assert.ok(exportedAgain.games[0].participants.every((participant) => participant.profile_id === null),
  "exporting and restoring the game again keeps its unlinked historical entries");

console.log("backup-restore-payload.test.cjs passed");
