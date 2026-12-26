const assert = require("node:assert/strict");
const { createStorage, withModules } = require("./support/online-game.cjs");
const { findRosterGroup, matchOnlinePlayers, toPlayerNameKey } = require("@/lib/online-game/matchOnlinePlayers");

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
