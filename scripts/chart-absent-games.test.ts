// Runs the line, bump and consistency chart models on a fixture where one
// player misses games, and checks that a missed game is treated as absent,
// not as a score of 0. Everything here executes the real code paths: the
// snapshots come from the same builders the chart detail screen uses.
import assert from "node:assert/strict";

import {
  buildSparkSeries,
  buildUnifiedSnapshots,
  collectUnifiedGames,
} from "../utils/charts.ts";
import {
  buildLocalChartDetailState,
  keepSnapshotsWithChartedPlayers,
} from "../utils/chartDetailLocalData.ts";
import {
  getChartMetricValue,
  getChartMetricValueOrNull,
} from "../utils/chartMetricValue.ts";
import { buildConsistencyBandModel } from "../components/charts/consistencyBandModel.ts";
import {
  buildBumpChartModel,
  describeLatestRank,
  rankGameParticipants,
} from "../components/charts/bumpChartModel.ts";
import {
  buildLineValues,
  findPointForGame,
  splitIntoContiguousRuns,
} from "../components/charts/lineChartModel.ts";
import {
  buildHeatmapInsight,
  buildMatrixRow,
  sortRows,
} from "../components/charts/heatmapMatrixModel.ts";

const METRIC = "totalPrestige";

const astra = { id: "astra", name: "Astra", color: "#A855F7" };
const bolt = { id: "bolt", name: "Bolt", color: "#3B82F6" };
const comet = { id: "comet", name: "Comet", color: "#22C55E" };
const dune = { id: "dune", name: "Dune", color: "#EF4444" };
const allPlayers = [astra, bolt, comet, dune];

// Comet misses G2 and G4, and plays G3 but scores 0. G5 is a game none of
// Astra, Bolt or Comet played. G2 is a tie between Astra and Bolt.
const scores: Array<Record<string, number>> = [
  { astra: 10, bolt: 6, comet: 8 }, // G1
  { astra: 12, bolt: 12 }, // G2: Comet absent, Astra/Bolt tied
  { astra: 8, bolt: 4, comet: 0 }, // G3: Comet played and scored 0
  { astra: 9, bolt: 7 }, // G4: Comet absent
  { dune: 20 }, // G5: no charted player
  { astra: 5, bolt: 9, comet: 11 }, // G6
];

const games = scores.map((byPlayer, index) => ({
  id: `game-${index + 1}`,
  createdAt: 1_000 * (index + 1),
  players: allPlayers.filter((player) => player.id in byPlayer),
  rounds: [],
  timeline: [],
  totals: Object.fromEntries(
    Object.entries(byPlayer).map(([playerId, value]) => [
      playerId,
      { score: value, totalPrestige: value, directPrestige: value },
    ]),
  ),
}));

function approx(actual: number, expected: number, message: string) {
  assert.ok(
    Math.abs(actual - expected) < 1e-9,
    `${message}: expected ${expected}, got ${actual}`,
  );
}

function rowFor<T extends { playerId: string }>(rows: T[], playerId: string): T {
  const row = rows.find((entry) => entry.playerId === playerId);
  assert.ok(row, `expected a row for ${playerId}`);
  return row;
}

// --- Snapshots: a missed game is a missing entry, a 0 is a real entry ------

const unifiedSnapshots = buildUnifiedSnapshots(
  collectUnifiedGames({ games } as never),
  allPlayers as never,
);

assert.deepEqual(
  unifiedSnapshots.map((point) => point.gameId),
  ["game-1", "game-2", "game-3", "game-4", "game-5", "game-6"],
  "precondition: one snapshot per game, in play order",
);
assert.equal(
  unifiedSnapshots[1]?.snapshot.comet,
  undefined,
  "precondition: Comet has no entry in G2, which they did not play",
);
assert.equal(
  unifiedSnapshots[2]?.snapshot.comet?.totalPrestige,
  0,
  "precondition: Comet has a real entry of 0 in G3, which they played",
);

assert.equal(
  getChartMetricValueOrNull(unifiedSnapshots[1]?.snapshot.comet, METRIC),
  null,
  "expected a missing entry to read as null (absent)",
);
assert.equal(
  getChartMetricValueOrNull(unifiedSnapshots[2]?.snapshot.comet, METRIC),
  0,
  "expected a played game with a 0 score to read as 0, not as absent",
);
assert.equal(
  getChartMetricValue(undefined, METRIC),
  0,
  "expected getChartMetricValue to keep reading a missing entry as 0 for other charts",
);

// --- Local chart detail path: drop games no charted player played ----------

const localState = buildLocalChartDetailState({
  chartKey: "consistency_band",
  games,
  players: allPlayers,
  routeIds: ["astra", "bolt", "comet"],
} as never);

assert.deepEqual(
  localState.snapshots.map((point) => point.label),
  ["Game 1", "Game 2", "Game 3", "Game 4", "Game 6"],
  "expected G5 (none of the charted players) to be dropped, keeping real game labels",
);
assert.equal(
  localState.snapshots[1]?.snapshot.comet,
  undefined,
  "expected G2 to stay in scope, with Comet absent from it",
);
assert.equal(
  keepSnapshotsWithChartedPlayers(unifiedSnapshots, [dune] as never).length,
  1,
  "expected only the game Dune played to survive when Dune is the only charted player",
);

const charted = [astra, bolt, comet];
const snapshots = localState.snapshots;

// --- Consistency band: stats over games played only ------------------------

const consistency = buildConsistencyBandModel({
  players: charted,
  data: snapshots,
  metricKey: METRIC,
});

const cometBand = rowFor(consistency.series, "comet");
assert.deepEqual(cometBand.values, [8, 0, 11], "expected Comet's band to hold only their 3 games");
assert.equal(cometBand.gamesPlayed, 3, "expected Comet's game count to be 3");
assert.equal(cometBand.low, 0, "expected the real 0 from G3 to set Comet's low");
assert.equal(cometBand.high, 11, "expected Comet's high to be 11");
// With absences read as 0 the values were [8, 0, 0, 0, 11] and the median was 0.
assert.equal(cometBand.median, 8, "expected Comet's median over games played to be 8");
approx(cometBand.average, 19 / 3, "expected Comet's average over 3 games played");
assert.equal(cometBand.deviation, 4.643, "expected Comet's deviation over 3 games played");

const astraBand = rowFor(consistency.series, "astra");
assert.deepEqual(astraBand.values, [10, 12, 8, 9, 5], "expected Astra's band to hold all 5 games");
assert.equal(astraBand.median, 9, "expected Astra's median to be 9");
approx(astraBand.average, 8.8, "expected Astra's average to be 8.8");

assert.equal(
  consistency.medianLeader?.playerId,
  "astra",
  "expected Astra (median 9) to lead Comet (median 8) and Bolt (median 7)",
);

// One game has a deviation of 0 by definition; it must not win "Most Stable".
const withOneGamePlayer = buildConsistencyBandModel({
  players: [...allPlayers, { id: "ghost", name: "Ghost", color: "#14B8A6" }],
  data: unifiedSnapshots,
  metricKey: METRIC,
});
assert.equal(
  rowFor(withOneGamePlayer.series, "dune").gamesPlayed,
  1,
  "precondition: Dune played one game",
);
assert.ok(
  (withOneGamePlayer.mostStable?.gamesPlayed ?? 0) >= 2,
  `expected Most Stable to need two games, got ${withOneGamePlayer.mostStable?.name}`,
);
assert.ok(
  (withOneGamePlayer.mostSwingy?.gamesPlayed ?? 0) >= 2,
  `expected Swingiest to need two games, got ${withOneGamePlayer.mostSwingy?.name}`,
);
// Dune's single game (20) is the highest value in the fixture.
assert.equal(
  rowFor(withOneGamePlayer.series, "dune").median,
  20,
  "precondition: Dune's one-game median is the highest",
);
assert.equal(
  withOneGamePlayer.medianLeader?.playerId,
  "astra",
  "expected Median Leader to need two games, so one high game does not lead",
);
assert.equal(
  withOneGamePlayer.rankedSeries[0]?.playerId,
  withOneGamePlayer.medianLeader?.playerId,
  "expected the top row to be the Median Leader",
);
assert.equal(
  withOneGamePlayer.rankedSeries[withOneGamePlayer.rankedSeries.length - 1]?.playerId,
  "dune",
  "expected the one-game row to sit below the players with enough games to lead",
);
assert.equal(
  withOneGamePlayer.series.some((row) => row.playerId === "ghost"),
  false,
  "expected a player with no games in scope to get no row",
);

// --- Line chart: gaps at missed games, running stats over games played -----

assert.deepEqual(
  buildLineValues(snapshots, "comet", METRIC, "raw"),
  [8, null, 0, null, 11],
  "expected raw values to leave missed games empty and keep the real 0",
);
assert.deepEqual(
  buildLineValues(snapshots, "comet", METRIC, "cumulative"),
  [8, null, 8, null, 19],
  "expected the running total to skip missed games",
);

const cometAverage = buildLineValues(snapshots, "comet", METRIC, "average");
assert.equal(cometAverage[1], null, "expected no average point for G2");
assert.equal(cometAverage[3], null, "expected no average point for G4");
// With absences read as 0 the average after G3 was 8 / 3, not 8 / 2.
approx(cometAverage[2] ?? NaN, 4, "expected the average after G3 to divide by 2 games played");
approx(cometAverage[4] ?? NaN, 19 / 3, "expected the latest average to divide by 3 games played");

assert.deepEqual(
  buildLineValues(snapshots, "astra", METRIC, "average"),
  [10, 11, 10, 9.75, 8.8],
  "expected a player who played every game to keep the plain running average",
);

const cometPoints = buildLineValues(snapshots, "comet", METRIC, "raw").flatMap(
  (value, index) => (value == null ? [] : [{ index, value }]),
);
assert.deepEqual(
  splitIntoContiguousRuns(cometPoints).map((run) => run.map((point) => point.index)),
  [[0], [2], [4]],
  "expected the line to break at each game Comet missed",
);
assert.equal(
  findPointForGame(cometPoints, 1),
  null,
  "expected no point (and no legend value) for a game Comet missed",
);
assert.equal(
  findPointForGame(cometPoints, 2)?.value,
  0,
  "expected the G3 point to carry Comet's real 0",
);

const astraPoints = buildLineValues(snapshots, "astra", METRIC, "raw").flatMap(
  (value, index) => (value == null ? [] : [{ index, value }]),
);
assert.equal(
  splitIntoContiguousRuns(astraPoints).length,
  1,
  "expected an unbroken line for a player who played every game",
);

// --- Bump chart: rank only that game's participants, ties share a rank -----

assert.deepEqual(
  rankGameParticipants({ a: 5, b: 5, c: 3, d: null }),
  { a: 1, b: 1, c: 3 },
  "expected competition ranking (1, 1, 3) and no rank for a player who did not play",
);

const bump = buildBumpChartModel({
  players: charted,
  data: snapshots,
  metricKey: METRIC,
});

assert.deepEqual(
  rowFor(bump.series, "astra").ranks,
  [1, 1, 1, 1, 3],
  "expected Astra to share rank 1 with Bolt in the tied G2",
);
assert.deepEqual(
  rowFor(bump.series, "bolt").ranks,
  [3, 1, 2, 2, 2],
  "expected Bolt to rank 2 of 2 in G4, which Comet missed",
);
assert.deepEqual(
  rowFor(bump.series, "comet").ranks,
  [2, null, 3, null, 1],
  "expected Comet to have no rank in the games they missed",
);
assert.deepEqual(
  rowFor(bump.series, "comet").values,
  [8, null, 0, null, 11],
  "expected Comet's bump values to keep absent games empty",
);

const cometBump = rowFor(bump.series, "comet");
assert.equal(cometBump.startRank, 2, "expected Comet's start rank to come from G1");
assert.equal(cometBump.latestRank, 1, "expected Comet's latest rank to come from G6");
assert.equal(cometBump.latestGameIndex, 4, "expected Comet's latest game to be the last column");
assert.equal(cometBump.rankChange, 1, "expected Comet to have climbed one spot");

assert.equal(bump.maxRank, 3, "expected the rank axis to reach the largest field (3 players)");
assert.equal(bump.leader?.playerId, "comet", "expected the leader to be #1 in the latest game");
assert.equal(
  bump.biggestClimber?.playerId,
  "comet",
  "expected Comet (+1, now #1) to edge Bolt (+1, now #2) as biggest climber",
);

assert.deepEqual(
  bump.legendSeries.map((row) => describeLatestRank(row, bump)),
  ["#1", "#2", "#3"],
  "expected plain ranks when everyone played the latest game",
);
assert.deepEqual(
  bump.legendSeries.map((row) => row.playerId),
  ["comet", "bolt", "astra"],
  "expected the legend to follow the latest game's ranks",
);

// Comet wins G1 and misses G2, the latest game. Comet's #1 is from G1 and
// must not sit level with the current leader's #1.
const missedLatest = buildBumpChartModel({
  players: charted,
  data: buildUnifiedSnapshots(
    collectUnifiedGames({
      games: [
        { astra: 5, bolt: 6, comet: 9 },
        { astra: 10, bolt: 4 },
      ].map((byPlayer, index) => ({
        id: `latest-${index + 1}`,
        createdAt: 20_000 + index,
        players: charted.filter((player) => player.id in byPlayer),
        rounds: [],
        timeline: [],
        totals: Object.fromEntries(
          Object.entries(byPlayer).map(([playerId, value]) => [
            playerId,
            { score: value, totalPrestige: value, directPrestige: value },
          ]),
        ),
      })),
    } as never),
    charted as never,
  ),
  metricKey: METRIC,
});
assert.equal(rowFor(missedLatest.series, "comet").latestRank, 1, "precondition: Comet's own latest rank is #1");
assert.equal(missedLatest.latestGameIndex, 1, "expected the latest game to be G2");
assert.equal(missedLatest.leader?.playerId, "astra", "expected the leader to come from the latest game");
assert.deepEqual(
  missedLatest.legendSeries.map((row) => `${row.name} ${describeLatestRank(row, missedLatest)}`),
  ["Astra #1", "Bolt #2", "Comet #1 · G1"],
  "expected the legend to list the latest game first and label Comet's older rank with its game",
);

const bumpWithGhost = buildBumpChartModel({
  players: [...charted, { id: "ghost", name: "Ghost", color: "#14B8A6" }],
  data: snapshots,
  metricKey: METRIC,
});
assert.equal(
  bumpWithGhost.series.some((row) => row.playerId === "ghost"),
  false,
  "expected a player with no games in scope to get no bump row",
);
assert.deepEqual(
  rowFor(bumpWithGhost.series, "bolt").ranks,
  [3, 1, 2, 2, 2],
  "expected a player with no games to push nobody down the ranks",
);

// --- Heatmap: a missed game is a blank cell, not a 0 ----------------------

function heatRow(playerId: string, mode: string, data = snapshots) {
  const player = allPlayers.find((entry) => entry.id === playerId);
  assert.ok(player, `expected fixture player ${playerId}`);
  return buildMatrixRow(player, data as never, METRIC, mode as never, 0);
}

const cometRaw = heatRow("comet", "raw");
assert.deepEqual(
  cometRaw.cells.map((cell) => (cell.absent ? null : cell.rawValue)),
  [8, null, 0, null, 11],
  "expected blank cells for the games Comet missed and a real 0 for G3",
);
assert.equal(cometRaw.cells[1]?.text, "—", "expected a missed game's cell to read as a dash");
approx(cometRaw.summary.average, 19 / 3, "expected the heatmap average over Comet's 3 games");
assert.equal(cometRaw.summary.peak, 11, "expected Comet's peak to be 11");
assert.equal(cometRaw.summary.latest, 11, "expected Comet's latest to be their G6 value");
assert.equal(cometRaw.summary.gamesPlayed, 3, "expected the heatmap to count 3 games played");
approx(
  cometRaw.summary.consistency,
  Math.sqrt(((8 - 19 / 3) ** 2 + (0 - 19 / 3) ** 2 + (11 - 19 / 3) ** 2) / 3),
  "expected the heatmap spread over games played only",
);

// With absences read as 0, the average was 3.8 and G1 sat 4.2 above it.
approx(
  heatRow("comet", "relativeToPlayerAverage").cells[0]?.displayValue ?? NaN,
  8 - 19 / 3,
  "expected 'vs own average' to compare with the average over games played",
);
assert.deepEqual(
  heatRow("comet", "swing").cells.map((cell) => (cell.absent ? null : cell.displayValue)),
  [0, null, -8, null, 11],
  "expected swing to compare each game with the previous game played",
);
assert.deepEqual(
  heatRow("comet", "rank").cells.map((cell) => (cell.absent ? null : cell.displayValue)),
  [2, null, 3, null, 1],
  "expected no rank for the games Comet missed",
);
assert.equal(
  heatRow("comet", "relativeToLobby").cells[0]?.displayValue,
  0,
  "expected 'vs lobby' to compare with the players in that game (Comet 8 vs avg 8)",
);

// Dune played once (20): highest average and peak, but one game.
const heatRows = allPlayers.map((player, index) =>
  buildMatrixRow(player, unifiedSnapshots as never, METRIC, "raw", index),
);
const heatInsight = buildHeatmapInsight(heatRows);
assert.equal(heatInsight?.topAverage?.id, "astra", "expected the heatmap lead to need two games");
assert.equal(heatInsight?.topPeak?.id, "dune", "expected a one-game peak to still count as the peak");
assert.equal(heatInsight?.mostStable?.id, "astra", "expected Steadiest to need two games");
assert.equal(
  sortRows(heatRows, "consistency").at(-1)?.id,
  "dune",
  "expected the Stable sort to list a one-game row last",
);
// G6 is the latest column; Dune last played in G5.
assert.deepEqual(
  sortRows(heatRows, "latest").map((row) => row.id),
  ["comet", "bolt", "astra", "dune"],
  "expected the Latest sort to rank the latest game first, then older games",
);

// --- Sparkline: skip missed games -------------------------------------------

assert.deepEqual(
  buildSparkSeries(snapshots, "comet", METRIC),
  [8, 0, 11],
  "expected the sparkline to skip the games Comet missed and keep the real 0",
);
assert.deepEqual(
  buildSparkSeries(snapshots, "astra", METRIC),
  [10, 12, 8, 9, 5],
  "expected the sparkline to keep every game for a player who played them all",
);

// --- Unlinked guests: each seat is its own player, absent everywhere else --
// A guest seat's id comes from its participant row, so two guests with the
// same name in different games stay separate players, each in one game only.

const guestA = { id: "unlinked-snapshot:row-1", name: "Guest" };
const guestB = { id: "unlinked-snapshot:row-2", name: "Guest" };
const guestGames = [
  { seats: [astra, guestA], scores: { astra: 10, [guestA.id]: 14 } },
  { seats: [astra, guestB], scores: { astra: 6, [guestB.id]: 3 } },
].map((game, index) => ({
  id: `guest-game-${index + 1}`,
  createdAt: 10_000 + index,
  players: game.seats,
  rounds: [],
  timeline: [],
  totals: Object.fromEntries(
    Object.entries(game.scores).map(([playerId, value]) => [
      playerId,
      { score: value, totalPrestige: value, directPrestige: value },
    ]),
  ),
}));

const guestState = buildLocalChartDetailState({
  chartKey: "line_chart",
  games: guestGames,
  players: [astra],
} as never);
const guestChartIds = guestState.chartPlayers.map((player) => player.id).sort();
assert.deepEqual(
  guestChartIds,
  ["astra", guestA.id, guestB.id].sort(),
  "precondition: two same-named guests stay two separate chart players",
);

assert.deepEqual(
  buildLineValues(guestState.snapshots, guestA.id, METRIC, "raw"),
  [14, null],
  "expected the first guest to be absent from the second game, not 0",
);
assert.deepEqual(
  buildLineValues(guestState.snapshots, guestB.id, METRIC, "raw"),
  [null, 3],
  "expected the second guest to be absent from the first game, not 0",
);

const guestBump = buildBumpChartModel({
  players: guestState.chartPlayers,
  data: guestState.snapshots,
  metricKey: METRIC,
});
assert.deepEqual(
  rowFor(guestBump.series, "astra").ranks,
  [2, 1],
  "expected Astra to be ranked only against the guest who was in each game",
);
assert.deepEqual(
  rowFor(guestBump.series, guestA.id).ranks,
  [1, null],
  "expected the first guest to have no rank in the game they were not in",
);

const guestConsistency = buildConsistencyBandModel({
  players: guestState.chartPlayers,
  data: guestState.snapshots,
  metricKey: METRIC,
});
assert.deepEqual(
  rowFor(guestConsistency.series, guestA.id).values,
  [14],
  "expected a guest's band to hold only their one game",
);
assert.equal(
  guestConsistency.mostStable?.playerId,
  "astra",
  "expected a one-game guest never to be Most Stable",
);
assert.equal(
  guestConsistency.medianLeader?.playerId,
  "astra",
  "expected Astra (median 8 over 2 games) to lead, not the guest with one game of 14",
);

// With nobody on two games, a median still means something: someone leads.
const onlyGuests = buildConsistencyBandModel({
  players: [guestA, guestB],
  data: guestState.snapshots,
  metricKey: METRIC,
});
assert.equal(
  onlyGuests.medianLeader?.playerId,
  guestA.id,
  "expected the best median to lead when nobody has two games",
);
assert.equal(onlyGuests.mostStable, null, "expected no Most Stable without two games");

console.log("chart-absent-games.test.ts passed");
