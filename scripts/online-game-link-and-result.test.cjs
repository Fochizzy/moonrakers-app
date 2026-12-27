const assert = require("node:assert/strict");
const { Headers, Response } = globalThis;
const { GAME_ID, buildResult } = require("./support/online-game.cjs");
const {
  FORMER_ONLINE_TABLE_HOST,
  ONLINE_TABLE_HOST,
  buildOnlineGameLink,
  buildOnlineGameResultUrl,
  parseOnlineGameLink,
} = require("@/lib/online-game/onlineGameLink");
const {
  ONLINE_GAME_ERROR_MESSAGES,
  OnlineGameError,
  fetchOnlineGameForImport,
  fetchOnlineGameResult,
  isAiCrewGame,
  readOnlineGameResult,
} = require("@/lib/online-game/onlineGameResult");

const base = `https://${ONLINE_TABLE_HOST}/t/ABCD2345`;
const formerBase = `https://${FORMER_ONLINE_TABLE_HOST}/t/ABCD2345`;
const link = { code: "ABCD2345", gameId: GAME_ID };

// --- links that count -----------------------------------------------------------
for (const [text, expected] of [
  [base, { code: "ABCD2345", gameId: null }],
  [`${base}/`, { code: "ABCD2345", gameId: null }],
  [`  ${base}?game=${GAME_ID}\n`, link],
  [`${base}?game=${GAME_ID.toUpperCase()}`, link],
  [base.replace("ABCD2345", "abcd2345"), { code: "ABCD2345", gameId: null }],
  [`${base}?utm=x&game=${GAME_ID}#end`, link],
  [`We finished! ${base}?game=${GAME_ID}. Good game`, link],
  [formerBase, { code: "ABCD2345", gameId: null }],
  [`${formerBase}?game=${GAME_ID}`, link],
  // as the lobby and some address bars show it
  [base.replace("https://", ""), { code: "ABCD2345", gameId: null }],
  [`Our game (Play.MoonrakersApp.org/t/ABCD2345?game=${GAME_ID}), good fun`, link],
  [`${formerBase.replace("https://", "")}?game=${GAME_ID}`, link],
]) {
  assert.deepEqual(parseOnlineGameLink(text), expected, text);
}
assert.deepEqual(parseOnlineGameLink(buildOnlineGameLink(link)), link);
assert.equal(buildOnlineGameResultUrl(link), `${base}/result.json?game=${GAME_ID}`);
assert.equal(buildOnlineGameResultUrl({ code: "ABCD2345", gameId: null }), `${base}/result.json`);

// --- everything else is refused ---------------------------------------------------
for (const text of [
  "", "   ", null, undefined, "ABCD2345", "hello",
  base.replace("https", "http"),
  `evil.example/${ONLINE_TABLE_HOST}/t/ABCD2345`,
  `user@${ONLINE_TABLE_HOST}/t/ABCD2345`,
  `${ONLINE_TABLE_HOST}.evil.example/t/ABCD2345`,
  `${ONLINE_TABLE_HOST}`,
  `https://evil.example ${base.replace("https://", "")}`,
  `${base.replace("https://", "")} ${base.replace("https://", "")}`,
  `https://evil.example/t/ABCD2345`,
  `https://${ONLINE_TABLE_HOST}.evil.example/t/ABCD2345`,
  `https://${ONLINE_TABLE_HOST}@evil.example/t/ABCD2345`,
  `https://user@${ONLINE_TABLE_HOST}/t/ABCD2345`,
  `https://${ONLINE_TABLE_HOST}:8443/t/ABCD2345`,
  `https://evil.example/?next=${base}`,
  `https://moonrakers-tablexfochizzy.workers.dev/t/ABCD2345`,
  `https://playxmoonrakersapp.org/t/ABCD2345`,
  `https://www.moonrakersapp.org/t/ABCD2345`,
  `https://${FORMER_ONLINE_TABLE_HOST}.evil.example/t/ABCD2345`,
  base.slice(0, -1),
  `${base}6`,
  base.replace("ABCD2345", "ABCD2341"),
  base.replace("/t/", "/x/"),
  `${base}/result.json`,
  `${base}/../../api`,
  `${base}?game=`,
  `${base}?game=not-an-id`,
  `${base}?game=${GAME_ID}&game=${GAME_ID}`,
  `${base} ${base}`,
  `${base}${" ".repeat(3000)}x`,
]) {
  assert.equal(parseOnlineGameLink(text), null, `${text} is not a game link`);
}

// --- a good result --------------------------------------------------------------------
const good = () => buildResult({
  names: ["Iris", "Theo", "Zoe"],
  turns: [
    { seat: 0, prestige: 6, helpers: [[1, 2]], losses: { 1: 1 } },
    { seat: 1, action: "fail", helpers: [[2, 0]], losses: { 1: 1 } },
    { seat: 2, action: "base", objectives: { 0: 1, 2: 1 } },
    { seat: 0, prestige: 4 },
  ],
});
const read = readOnlineGameResult(good(), link);
assert.equal(read.players[0].finalPrestige, 11);
assert.equal(isAiCrewGame(read), false);
assert.equal(
  "secret" in readOnlineGameResult({ ...good(), secret: 1 }, link), false,
  "only known fields are kept",
);

// --- games that end below the target -----------------------------------------------------
const byRounds = () => {
  const r = buildResult({ names: ["Iris", "Theo"], winner: 1, turns: [{ seat: 0, prestige: 4 }, { seat: 1, prestige: 3 }] });
  r.winner = 1;
  r.rounds = r.target;
  r.players[0].points = 48;
  r.players[1].points = 51;
  return r;
};
assert.equal(readOnlineGameResult(byRounds(), link).rounds, 10, "two players over rounds: points decide, not prestige");
assert.equal(readOnlineGameResult(byRounds(), link).players[1].points, 51);
assert.equal(read.rounds, null);
for (const [what, change] of Object.entries({
  "a winner with fewer points": (r) => { r.winner = 0; },
  "rounds without points": (r) => { delete r.players[0].points; },
  "points without rounds": (r) => { delete r.rounds; },
  "a wrong number of rounds": (r) => { r.rounds = 12; },
})) {
  const r = byRounds();
  change(r);
  assert.throws(() => readOnlineGameResult(r, link), (error) => error.code === "wrong-shape", what);
}
const noContractsLeft = buildResult({ names: ["Iris", "Theo", "Zoe"], turns: [{ seat: 0, prestige: 6 }, { seat: 1, prestige: 5 }] });
noContractsLeft.winner = 0;
assert.equal(readOnlineGameResult(noContractsLeft, link).winner, 0, "every contract completed: most prestige wins");

// --- Legendary crew: kept as the table sends it, so older app versions can read it too -----
const legendary = buildResult({ ai: { 1: "legend" }, names: ["Iris", "Tansy"], turns: [{ seat: 0, prestige: 10 }] });
const readLegendary = readOnlineGameResult(legendary, link);
assert.deepEqual([readLegendary.players[1].aiLevel, readLegendary.players[1].aiStrength], ["hard", "legend"]);
assert.ok(!("aiStrength" in readLegendary.players[0]));
assert.deepEqual(readOnlineGameResult(structuredClone(readLegendary), link), readLegendary, "a saved game reads the same again");
legendary.players[1].aiStrength = "something newer";
legendary.players[0].aiStrength = "legend";
assert.ok(readOnlineGameResult(legendary, link).players.every((player) => !("aiStrength" in player)));

// --- anything off is refused, never guessed ---------------------------------------------
const wrong = {
  "another kind": (r) => { r.kind = "x"; },
  "a later version": (r) => { r.v = 2; },
  "another game": (r) => { r.gameId = GAME_ID.replace("7d", "8d"); },
  "another table": (r) => { r.code = "ZZZZ2345"; },
  "a bad date": (r) => { r.finishedAt = "yesterday"; },
  "an end before the start": (r) => { r.finishedAt = "2026-12-20T17:00:00.000Z"; },
  "a target of 12": (r) => { r.target = 12; },
  "a winner outside the table": (r) => { r.winner = 3; },
  "a winner below the target": (r) => { r.winner = 1; },
  "one player": (r) => { r.players = r.players.slice(0, 1); },
  "seats out of order": (r) => { r.players.reverse(); },
  "an empty name": (r) => { r.players[0].name = "  "; },
  "a name that is not text": (r) => { r.players[0].name = { a: 1 }; },
  "an unknown color": (r) => { r.players[0].color = "red"; },
  "two of one color": (r) => { r.players[0].color = "purple"; },
  "a person with an AI level": (r) => { r.players[0].aiLevel = "hard"; },
  "an AI without a level": (r) => { r.players[1].ai = true; },
  "only AI crew": (r) => { for (const p of r.players) { p.ai = true; p.aiLevel = "easy"; } },
  "no turns": (r) => { r.turns = []; },
  "a missing turn": (r) => { r.turns.splice(1, 1); },
  "another first seat": (r) => { r.firstSeat = 1; },
  "an unknown action": (r) => { r.turns[0].action = "cheat"; },
  "a turn by nobody": (r) => { r.turns[0].seat = 7; },
  "a helper twice": (r) => { r.turns[0].helpers.push({ seat: 1, prestige: 0 }); },
  "a leader helping themselves": (r) => { r.turns[0].helpers[0].seat = 0; },
  "half a point": (r) => { r.turns[0].prestige = 1.5; },
  "negative prestige": (r) => { r.turns[0].prestige = -1; },
  "a number as text": (r) => { r.turns[0].prestige = "6"; },
  "a failure that pays": (r) => { r.turns[1].prestige = 1; },
  "a failure that pays a helper": (r) => { r.turns[1].helpers[0].prestige = 1; },
  "helpers at base": (r) => { r.turns[2].helpers = [{ seat: 0, prestige: 0 }]; },
  "losses at base": (r) => { r.turns[2].losses = { 2: 1 }; },
  "a loss for somebody not on the contract": (r) => { r.turns[0].losses = { 2: 1 }; },
  "objectives for nobody": (r) => { r.turns[2].objectives = { 9: 1 }; },
};
for (const [what, change] of Object.entries(wrong)) {
  const result = good();
  change(result);
  assert.throws(() => readOnlineGameResult(result, link), (error) => error.code === "wrong-shape", what);
}
for (const value of [null, [], "text", 4, {}]) {
  assert.throws(() => readOnlineGameResult(value, link), (error) => error.code === "wrong-shape");
}
// Turns that do not reach the final score, or that lose what nobody had.
for (const change of [
  (r) => { r.players[1].finalPrestige += 1; },
  (r) => { r.turns[0].losses = { 1: 3 }; r.turns[3].objectives = { 1: 2 }; },
]) {
  const result = good();
  change(result);
  assert.throws(() => readOnlineGameResult(result, link), (error) => error.code === "totals-differ");
}

// --- AI crew games are told apart ----------------------------------------------------------
const turns = [{ seat: 0, prestige: 10 }];
assert.equal(isAiCrewGame(readOnlineGameResult(buildResult({ ai: { 1: "hard" }, turns }), link)), true);
assert.equal(isAiCrewGame(readOnlineGameResult(buildResult({ aiTurns: { 1: 1 }, turns }), link)), true);

// --- fetching -----------------------------------------------------------------------------------
const answer = (status, body) => async (url, options) => {
  assert.equal(url, buildOnlineGameResultUrl(link));
  assert.equal(options.credentials, "omit", "no cookies go to the table");
  return { status, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) };
};

async function main() {
  assert.equal((await fetchOnlineGameResult(link, answer(200, good()))).gameId, GAME_ID);
  for (const [header, count] of [[null, null], ["0", null], ["0", "0"], ["1", "1"], ["0", "1"], ["unknown", "0"]]) {
    const headers = new Headers();
    if (header !== null) headers.set("X-Moonrakers-Linked", header);
    if (count !== null) headers.set("X-Moonrakers-Linked-Count", count);
    const { result, confirmedUnlinked } = await fetchOnlineGameForImport(link, async () => Response.json(good(), { headers }));
    assert.equal(confirmedUnlinked, header === "0" && count === "0", "only an explicit unlinked game permits a manual roster");
    assert.ok(!("confirmedUnlinked" in result), "the result format stays unchanged");
  }
  for (const [fetchImpl, code] of [
    [answer(404, { error: "not-found" }), "not-found"],
    [answer(409, { error: "not-finished" }), "not-finished"],
    [answer(429, {}), "busy"],
    [answer(503, "down"), "busy"],
    [answer(200, "<!doctype html>"), "wrong-shape"],
    [answer(200, {}), "wrong-shape"],
    [answer(200, "x".repeat(500_001)), "wrong-shape"],
    [answer(302, {}), "wrong-shape"],
    [async () => { throw new TypeError("Network request failed"); }, "no-connection"],
  ]) {
    await assert.rejects(fetchOnlineGameResult(link, fetchImpl), (error) => {
      assert.ok(error instanceof OnlineGameError);
      assert.equal(error.code, code);
      assert.equal(error.message, ONLINE_GAME_ERROR_MESSAGES[code]);
      return true;
    });
  }
  console.log("online-game-link-and-result.test.cjs passed");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
