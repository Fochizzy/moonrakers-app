const assert = require("node:assert/strict");
const { buildResult, createStorage, withModules } = require("./support/online-game.cjs");
const { assignedOnlineSeats, sameSeatLinks, findRosterGroup, linkedProfilesForGame, matchOnlinePlayers, toPlayerNameKey } = require("@/lib/online-game/matchOnlinePlayers");

const me = { id: "me", name: "Iris", displayName: "Captain Iris" };
const players = [
  { id: "theo", name: "Theo" },
  { id: "zoe-group", name: "Zoe" },
  { id: "zoe-other", name: "zoe" },
  { id: "max-1", name: "Max" },
  { id: "max-2", name: "MAX" },
  { id: "ada", name: "ada_l", displayName: "Ada Love" },
];
const match = (names, extra = {}) =>
  matchOnlinePlayers({
    seats: names.map((name, seat) => ({ seat, name })),
    me,
    players,
    groupMemberIds: new Set(["me", "zoe-group"]),
    ...extra,
  });

assert.equal(toPlayerNameKey("  Ada  LOVE "), "adalove");
assert.deepEqual(match(["iris", " THEO "]), ["me", "theo"], "case and spaces are ignored");
assert.deepEqual(match(["captain iris", "AdaLove"]), ["me", "ada"], "display names count too");
assert.deepEqual(match(["Iris", "Zoe"]), ["me", "zoe-group"], "a group member wins over a stranger");
assert.deepEqual(match(["Iris", "Max"]), ["me", null], "two possible people have to be asked about");
assert.deepEqual(match(["Iris", "Nobody"]), ["me", null]);
assert.deepEqual(match(["Iris", "i r i s"]), [null, null], "one person cannot fill two seats");
assert.deepEqual(match(["Iris", "Captain Iris"]), [null, null]);
assert.deepEqual(match(["Iris", "Max"], { remembered: { max: "max-2" } }), ["me", "max-2"]);
assert.deepEqual(match(["Boss", "Theo"], { remembered: { boss: "me" } }), ["me", "theo"]);
assert.deepEqual(match(["Iris", "Max"], { remembered: { max: "gone" } }), ["me", null], "a deleted player is forgotten");
assert.deepEqual(
  match(["Iris", "Theo"], { players: [...players, { id: "me-2", name: "Iris" }] }),
  ["me", "theo"],
  "the signed-in player comes first for their own name",
);

// A pasted link, including a bare table code, resolves to one exact result.
const result = buildResult({ names: ["Theo", "Iris", "Zed"], turns: [{ seat: 0, prestige: 10 }] });
const queued = { code: result.code, gameId: result.gameId, profileIdBySeat: ["me", "theo", null] };
const others = [
  { ...queued, gameId: "8d3c1f0e-5a4b-4c8d-9e2f-1a2b3c4d5e6f", profileIdBySeat: ["theo", "me", null] },
  { ...queued, code: "WXYZ2345", profileIdBySeat: ["theo", "me", null] },
];
const links = linkedProfilesForGame([...others, queued], result, me.id);
assert.deepEqual(assignedOnlineSeats(result, []), [null, null, null], "nicknames never select accounts");
assert.deepEqual(assignedOnlineSeats(result, links, { 0: "ada", 1: "me", 2: "theo" }), ["me", "theo", null]);
assert.deepEqual(assignedOnlineSeats(result, links, { 2: "guest" }), ["me", "theo", "guest"]);
assert.equal(sameSeatLinks(links, ["me", "theo", "late"]), false, "recheck before submitting after a late link");
assert.equal(sameSeatLinks(links, []), false, "a missing verification cannot unlock an occupied seat");
assert.equal(sameSeatLinks(links, [...links]), true);
assert.deepEqual(links, queued.profileIdBySeat);
assert.deepEqual(linkedProfilesForGame(others, result, me.id), [], "a rematch never supplies another game's links");
assert.deepEqual(match(["Theo", "Iris", "Zed"], {
  profileIdBySeat: links,
  remembered: { theo: "theo", iris: "me", zed: "me" },
  picked: { 0: "theo", 1: "me", 2: "me" },
}), ["me", "theo", null], "names, memory and manual picks cannot displace or duplicate a verified account");
assert.deepEqual(match(["Theo", "Iris", "Zed"], {
  profileIdBySeat: links, picked: { 2: "ada" },
}), ["me", "theo", "ada"], "the unlinked seat can still be filled by hand");
assert.deepEqual(match(["Iris", "Theo"], {
  profileIdBySeat: [], picked: { 1: "me" },
}), [null, "me"], "a manual answer on an unlinked table supersedes the name suggestion");
for (const ids of [["me"], ["me", "me", null], [null, "theo", null]]) {
  assert.throws(() => linkedProfilesForGame([{ ...queued, profileIdBySeat: ids }], result, me.id),
    (error) => error.code === "wrong-shape", "inconsistent links cannot grant verification");
}
const withBot = structuredClone(result);
withBot.players[1].ai = true;
assert.throws(() => linkedProfilesForGame([queued], withBot, me.id),
  (error) => error.code === "wrong-shape", "an original AI seat cannot own an account");

const groups = [
  { id: "g1", playerIds: ["me", "theo"] },
  { id: "g2", playerIds: ["me", "theo", "ada"] },
];
assert.equal(findRosterGroup(["theo", "me"], groups).id, "g1");
assert.equal(findRosterGroup(["me", "ada"], groups), null);
assert.equal(findRosterGroup(["me", "theo"], [...groups, { id: "g3", playerIds: ["theo", "me"] }]), null);

async function main() {
  const storage = createStorage();
  await withModules({ "@/utils/storage/storage": storage }, async () => {
    const memory = require("@/lib/online-game/onlineGameMemory");

    // One answer per account and name.
    await memory.rememberPlayerChoice("me", " Zed ", "theo");
    await memory.rememberPlayerChoice("me", "Bo", "ada");
    await memory.rememberPlayerChoice("someone-else", "zed", "max-1");
    assert.deepEqual(await memory.loadPlayerChoices("me"), { zed: "theo", bo: "ada" });
    assert.deepEqual(await memory.loadPlayerChoices("new"), {});

    // A link opened while signed out comes back once, and not a day later.
    await memory.savePendingGameLink("https://example.invalid/a", 1000);
    assert.equal(await memory.takePendingGameLink(2000), "https://example.invalid/a");
    assert.equal(await memory.takePendingGameLink(2000), null);
    await memory.savePendingGameLink("https://example.invalid/a", 1000);
    assert.equal(await memory.takePendingGameLink(1000 + 24 * 60 * 60 * 1000), null);
    assert.deepEqual(await memory.loadPlayerChoices("me"), { zed: "theo", bo: "ada" });
  });
  console.log("online-game-players.test.cjs passed");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
