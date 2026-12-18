const assert = require("node:assert/strict");
require("./support/ts-require.cjs");

const {
  buildPrimarySetupOptions,
  chunkSetupOptions,
  sanitizeRadarCompareIds,
  sanitizeSelectedIds,
  toSetupDefaults,
  toSetupOptions,
} = require("../utils/chartSetupOptions.ts");
const {
  prioritizeSignedInPlayerOptions,
} = require("../utils/chartPlayerOptions.ts");

assert.ok(!require.cache[require.resolve("../utils/charts.ts")],
  "Selection-only callers must not load the chart calculation module");

const setupOptions = [
  { key: "a", label: "Alpha" },
  { key: "b", label: "Beta" },
  { key: "c", label: "Charlie" },
  { key: "d", label: "Delta" },
];
assert.deepEqual(buildPrimarySetupOptions(setupOptions, ["d", "d", "missing", "c"], 3),
  [setupOptions[3], setupOptions[2], setupOptions[0]]);
assert.deepEqual(buildPrimarySetupOptions(setupOptions, ["d"], 0), []);
assert.deepEqual(chunkSetupOptions(setupOptions, 3), [setupOptions.slice(0, 3), setupOptions.slice(3)]);
assert.deepEqual(sanitizeRadarCompareIds(setupOptions, ["a", "b", " b ", "missing", "c", "d"], "a", 2), ["b", "c"]);
assert.deepEqual(sanitizeSelectedIds(setupOptions, ["missing"], ["b", "c", "missing"]), ["b", "c"]);
assert.deepEqual(toSetupOptions([null, { id: "x", name: "X" }, { key: " ", label: "ignored" }]),
  [{ key: "x", label: "X" }]);
assert.deepEqual(toSetupDefaults({ scopedPlayerIds: [" a ", "", null, "b"], focusPlayerId: " b " }).scopedPlayerIds, ["a", "b"]);

// A quick-pick strip only needs the first four entries; avoid traversing the
// whole roster to create items that will immediately be sliced away.
const optionsWithSentinel = [...setupOptions, {
  get key() { throw new Error("unnecessary work beyond quick-pick limit"); },
  label: "unused",
}];
assert.deepEqual(buildPrimarySetupOptions(optionsWithSentinel, [], 4), setupOptions);

const players = [
  { id: "z", name: "Zed" },
  { id: "a", name: "Alpha" },
  { id: "b", name: "Beta" },
  { id: "f", name: "Focus" },
  { id: "c", name: "Charlie" },
];
const games = [{ players: [{ id: "f" }, { id: "b" }], totals: {} }];
assert.deepEqual(prioritizeSignedInPlayerOptions({
  players, games, authProfileId: "f", commonPlayerLimit: 3,
  explicitPriorityPlayerIds: [" z ", "z", "missing", "f", "c"],
}).map((player) => player.id), ["f", "z", "c", "b", "a"]);
assert.deepEqual(prioritizeSignedInPlayerOptions({ players, games: [] }).map((player) => player.id),
  ["a", "b", "c", "f", "z"]);

const largePlayers = Array.from({ length: 3000 }, (_, index) => ({ id: `p${index}`, name: `Player ${index}` }));
const priorityIds = largePlayers.slice(1).reverse().map((player) => player.id);
assert.deepEqual(prioritizeSignedInPlayerOptions({
  players: largePlayers, games: [], authProfileId: "p0", explicitPriorityPlayerIds: [...priorityIds, ...priorityIds],
}).map((player) => player.id), ["p0", ...priorityIds]);

console.log("chart-setup-options optimization tests passed");
