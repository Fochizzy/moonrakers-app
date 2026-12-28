const assert = require("node:assert/strict");
require("./support/ts-require.cjs");
const { readOnlineGameLog } = require("@/lib/online-game/onlineGameLog");
const { buildOnlineGameStats } = require("@/lib/online-data/onlineGameStats");
const { buildOnlineFriendStats } = require("@/lib/online-data/onlineFriendStats");
const { toAiCrewDataGame } = require("@/lib/ai-crew-games/aiCrewRecord");

const seats = ["A", "B", "C"].map(key => ({ key, name: key }));
const change = { seat: 0, turn: 3, mode: "ai" };
const member = seat => ({ seat, credits: 2, prestige: 1, hazards: 0, crewCards: [] });
const mission = (turn, leader, helper, refused) => ({
  turn, leader, mission: "m", offered: ["m"], place: "North", outcome: "success",
  crew: [member(leader), member(helper)], refused: [refused],
});
const bought = (seat, to, price) => ({ seat, from: 1, to, outcome: "bought", card: "p", price });
const raw = {
  v: 1, complete: true, from: 0, concessions: [{ ...change, extra: "not retained" }],
  cards: {
    m: { kind: "mission", name: "Cargo" },
    p: { kind: "part", name: "Crane", cost: 3 },
    w: { kind: "crew", name: "Pilot", cost: 4 },
  },
  missions: [
    mission(1, 0, 1, 2), mission(2, 1, 0, 2), mission(3, 2, 0, 1),
    mission(4, 0, 2, 1), mission(5, 1, 2, 0),
  ],
  armory: [bought(0, 2, 3), bought(0, 3, 8), bought(0, 4, 6), bought(0, null, 9), bought(1, 5, 5)],
  gained: [{ seat: 0, turn: 3, card: "w" }, { seat: 2, turn: 4, card: "w" }],
  upgrades: [2, 3, 4, 5].map(turn => ({ seat: turn === 5 ? 2 : 0, turn, card: "reactorX", price: 4 })),
};
const read = concessions => readOnlineGameLog({ ...raw, concessions }, seats.length);
const log = read(raw.concessions);
assert.deepEqual(log.concessions, [change]);
for (const invalid of [null, {}, [change, change], [{ ...change, turn: 0 }], [{ ...change, seat: 3 }],
  [{ ...change, turn: 1.5 }], [{ ...change, mode: "unknown" }]]) {
  assert.equal(read(invalid), null, "an invalid cutoff cannot be treated as all-human history");
}
const game = { gameId: "one", seats, log, mySeat: 0, winner: 1, prestige: [2, 10, 6] };
const original = structuredClone(game);
const stats = buildOnlineGameStats([game]);
assert.deepEqual(stats.assists.map(({ key, led, helped, refused, credits, prestige }) =>
  [key, led, helped, refused, credits, prestige]).sort(), [
  ["A", 1, 1, 0, 2, 1], ["B", 2, 1, 2, 2, 1], ["C", 1, 2, 2, 4, 2],
]);
assert.equal(stats.missions[0].flown, 5, "the whole table still flew these missions");
assert.deepEqual(stats.parts[0], {
  id: "p", name: "Crane", seen: 5, bought: 2, boughtByMe: 1, gained: 0, cleared: 0, left: 0,
  owners: 2, ownersWithResult: 2, ownersWon: 1, price: 4,
});
assert.equal(stats.crew[0].gained, 1);
assert.equal(stats.crew[0].owners, 1);
assert.equal(stats.upgrades[0].bought, 2);
assert.equal(stats.upgrades[0].boughtByMe, 1);
const friends = buildOnlineFriendStats([game]);
assert.deepEqual(friends.help.map(line => [line.helper.key, line.leader.key, line.helped, line.refused]).sort(), [
  ["A", "B", 1, 0], ["B", "A", 1, 0], ["B", "C", 0, 1], ["C", "A", 0, 1], ["C", "B", 1, 1],
]);
assert.equal(friends.friends.find(f => f.key === "B").theyWon, 1);
assert.deepEqual(game, original, "analytics never rewrite the replay or ranked score");

// Outright departures have no replacement. Legacy results remain readable.
for (const concessions of [undefined, [], [{ ...change, mode: "out" }]]) {
  const legacy = buildOnlineGameStats([{ ...game, log: read(concessions) }]);
  assert.equal(legacy.parts[0].boughtByMe, 4);
  assert.equal(legacy.assists.find(line => line.key === "A").led, 2);
}

// AI-only history already splits the replacement into a distinct seat. Keep
// charge of its post-handoff actions on that seat, never back on the original.
const separated = toAiCrewDataGame({
  seat: 0, winner: 1, concessions: [{ ...change, prestige: 2 }],
  players: seats.map(({ name }, seat) => ({ seat, name, finalPrestige: game.prestige[seat] })),
}, log);
const ai = buildOnlineGameStats([separated]);
assert.equal(ai.assists.find(a => a.key === "me").led, 1);
assert.equal(ai.assists.find(a => a.key === "ai-replacement").led, 1);
assert.equal(ai.parts[0].boughtByMe, 1);
console.log("online-game-concession-data.test.cjs passed");
