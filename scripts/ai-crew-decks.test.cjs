// Deck grades and coaching on the AI crew games page: what is read from the
// table, what is compared, and what a player is told to work on.
const assert = require("node:assert/strict");
const { GAME_ID, buildResult, withModules } = require("./support/online-game.cjs");
const { readOnlineGameResult } = require("@/lib/online-game/onlineGameResult");
const { readOnlineDeckGrades } = require("@/lib/online-game/onlineDeckGrades");
const { toAiCrewSummary } = require("@/lib/ai-crew-games/aiCrewRecord");

const gameId = (index) => `${GAME_ID.slice(0, -2)}${String(index).padStart(2, "0")}`;
const deck = (grade, score, input = {}) => ({
  grade, score, cards: 16, crew: 2, flex: 0, parts: 2, upgraded: 3, engine: 10.8, blocks: 1.9, damage: 0.6, dead: 0.05, ahead: null, behind: null, ...input,
});
const grades = (...seats) => ({ v: 1, half: 2, seats: seats.map(([half, end], seat) => ({ seat, half, end })) });
const GATE = "c-no-anomaly-detected";
const mission = (turn, leader, id, place, outcome = "success") => ({
  turn, leader, mission: id, place, outcome, offered: [id], refused: [],
  crew: [{ seat: leader, prestige: 1, credits: 0, hazards: 0, crewCards: [] }],
});
const card = (name, place) => ({ kind: "mission", name, place, prestige: 1, credits: 0, dice: 1, type: "explore" });
const log = (missions) => ({ v: 1, from: 0, complete: true, missions, armory: [], gained: [], upgrades: [],
  cards: { [GATE]: card("Opening", "Farplace"), "c-there": card("There", "Farplace"), "c-here": card("Here", "Nearby") } });
const makeResult = (index, input = {}) => readOnlineGameResult(buildResult({
  gameId: gameId(index), names: ["Iris", "Bot", "Cog"], ai: { 1: "hard", 2: "hard" },
  turns: [{ seat: 0, prestige: 4 }, { seat: 1, action: "base" }, { seat: 2, prestige: 1 }, { seat: 0, prestige: 6 }], ...input,
}), { code: "ABCD2345", gameId: gameId(index) });

function testReading() {
  const decks = grades([deck("A", 91), deck("B", 70)], [deck("C", 50), deck("D", 30)], [null, deck("F", 9)]);
  const result = makeResult(1, { decks });
  assert.deepEqual(result.decks, decks, "saved with the game");
  assert.equal("decks" in makeResult(1), false);
  // Odd grades never stop a game from being saved.
  for (const odd of [{ v: 2, seats: [] }, grades([deck("A", 91), deck("B", 70)]), "x", [],
    { ...decks, seats: decks.seats.map((seat) => ({ ...seat, end: { ...seat.end, grade: "S" } })) },
    { ...decks, seats: decks.seats.map((seat) => ({ ...seat, end: { ...seat.end, score: -1 } })) }]) {
    assert.equal(readOnlineDeckGrades(odd, 3), null);
    assert.equal("decks" in makeResult(1, { decks: odd }), false);
  }
  // Only checked fields are kept, and a trait from a newer table only loses its words.
  const more = structuredClone(decks);
  Object.assign(more.seats[0].end, { hand: ["secret"], ahead: "newer", behind: "crew" });
  assert.deepEqual(readOnlineDeckGrades(more, 3).seats[0].end, { ...deck("B", 70), behind: "crew" });
  // A game between people alone has none to keep.
  assert.equal("decks" in makeResult(1, { ai: {}, decks }), false);
}

const entry = (result, seat = 0) => ({
  game: toAiCrewSummary(result.gameId, seat, result), code: result.code, turns: result.turns, log: result.log ?? null, decks: result.decks ?? null,
});

async function testLookups(api) {
  const decks = grades([deck("A", 91), deck("B", 70)], [deck("C", 50), deck("D", 30)], [deck("C", 48), deck("F", 9)]);
  const answer = (index, extra) => buildResult({ gameId: gameId(index), names: ["Iris", "Bot", "Cog"], ai: { 1: "hard", 2: "hard" },
    turns: [{ seat: 0, prestige: 10 }], ...extra });
  const asked = [];
  let atOnce = 0, most = 0;
  const fetchImpl = async (url) => {
    asked.push(url);
    most = Math.max(most, ++atOnce);
    await new Promise((resolve) => setTimeout(resolve, 1));
    atOnce -= 1;
    const index = Number(url.slice(-2));
    if (index === 12) return { status: 404, text: async () => "{}" };
    if (index === 13) return { status: 503, text: async () => "" };
    return { status: 200, text: async () => JSON.stringify(answer(index, { decks: index === 14 ? undefined : decks })) };
  };
  const games = [10, 11, 12, 13, 14, 15].map((index) => entry(makeResult(index, index === 10 ? { decks } : {})));
  const filled = await api.addDeckGrades(games, fetchImpl);
  assert.deepEqual(filled.map((game) => Boolean(game.decks)), [true, true, false, false, false, true]);
  assert.equal(asked.length, 5, "a game that has its grades asks nobody");
  assert.ok(most <= 3, "a few at a time");
  assert.ok(asked.every((url) => url.startsWith("https://play.moonrakersapp.org/t/ABCD2345/result.json?game=")));
  asked.length = 0;
  await api.addDeckGrades(games, fetchImpl);
  assert.deepEqual(asked.map((url) => url.slice(-2)), ["13"], "only a table that did not answer is asked again");
}

function testReview(api) {
  const win = entry(makeResult(1, { decks: grades([deck("A", 90), deck("B", 70)], [deck("C", 40), deck("D", 30)], [deck("B", 60), deck("C", 50)]) }));
  const loss = entry(makeResult(2, {
    decks: grades([deck("D", 30), deck("F", 10)], [deck("A", 88), deck("A", 90)], [deck("C", 44), deck("C", 50)]),
    turns: [{ seat: 0, prestige: 1 }, { seat: 1, prestige: 10 }],
  }));
  const change = { seat: 0, turn: 2, turnsPlayed: 1, mode: "ai", prestige: 4, at: "2026-12-20T18:01:00.000Z" };
  const conceded = entry(makeResult(3, { names: ["Iris", "Theo", "Cog"], ai: { 2: "hard" }, decks: win.decks, concessions: [change] }));
  const review = api.buildDeckReview([win, loss, conceded, entry(makeResult(4))]);
  assert.equal(review.rows.length, 2, "a seat you left is not your deck");
  assert.equal(review.ungraded, 2);
  assert.deepEqual(review.half, { you: 60, ai: (50 + 66) / 2 });
  assert.deepEqual(review.end, { you: 40, ai: (40 + 70) / 2 });
  assert.deepEqual(review.letters, [{ grade: "A", games: 1, wins: 1 }, { grade: "D", games: 1, wins: 0 }]);
  assert.deepEqual([review.rows[0].ai.half.score, review.rows[0].ai.end.score], [60, 50], "the best AI deck at each point");
  assert.equal(api.describeDeck(deck("A", 90, { parts: 1 })), "16 cards, 2 crew, 1 ship part, 3 upgraded");
  assert.equal(api.describeDeckEdge({ ahead: "crew", behind: "dead" }), "Best at crew, weakest at dead cards");
  assert.equal(api.describeDeckEdge({ ahead: null, behind: "flex" }), "Weakest at crew that do two jobs");
  assert.equal(api.describeDeckEdge({ ahead: null, behind: null }), null);
}

function testCoaching(api) {
  const mine = { crew: 1, flex: 1, upgraded: 5, engine: 10.8, damage: 0.6 };
  const input = {
    decks: grades([deck("C", 50, mine), deck("B", 70)], [deck("C", 40), deck("D", 30)], [deck("B", 60, { crew: 3 }), deck("C", 50)]),
    log: log([mission(1, 0, GATE, "Farplace"), mission(4, 0, "c-here", "Nearby"), mission(6, 1, "c-there", "Farplace"), mission(7, 0, "c-there", "Farplace", "fail")]),
    turns: [{ seat: 0, prestige: 4 }, { seat: 1, action: "base" }, { seat: 2, action: "base" }, { seat: 0, prestige: 6 },
      { seat: 2, prestige: 1 }, { seat: 1, prestige: 1 }, { seat: 0, action: "fail" }, { seat: 0, action: "base" }],
  };
  const games = [1, 2, 3].map((index) => entry(makeResult(index, input)));
  assert.equal(api.buildCoaching(games.slice(0, 2)).needed, 1);
  const { work, keep, games: played, needed } = api.buildCoaching(games);
  assert.deepEqual([played, needed], [3, 0]);
  assert.deepEqual(work.map((tip) => tip.key), ["crew", "last", "base"], "the widest gaps to the winners first");
  assert.deepEqual(work.slice(0, 2).map(({ title, you, ai, winners }) => [title, you, ai, winners]), [
    ["Crew", "1", "2.5", "4.5"],
    ["Missions in Farplace", "33%", "25%", "67%"],
  ]);
  assert.deepEqual(keep.map((tip) => tip.key), ["flex", "upgraded"]);
  // The sector has the name it has everywhere else in the app.
  const named = structuredClone(games);
  for (const { log: entries } of named) for (const flown of entries.missions) if (flown.place === "Farplace") flown.place = "Survella";
  assert.ok(api.buildCoaching(named).work.some((tip) => tip.title === "Missions in Soreila"));
  // A game without grades or a log still coaches on its turns.
  const bare = api.buildCoaching([1, 2, 3].map((index) => entry(makeResult(index, { turns: input.turns }))));
  assert.deepEqual(bare.work.map((tip) => [tip.key, tip.you, tip.ai]), [["base", "25%", "50%"]]);
  assert.deepEqual(api.buildCoaching([]).work, []);
}

async function main() {
  testReading();
  await withModules({ "@/lib/supabase": { supabase: {} } }, async () => {
    const api = require("@/lib/ai-crew-games/aiCrewDecks");
    await testLookups(api);
    testReview(api);
    testCoaching(api);
  });
  console.log("ai-crew-decks.test.cjs passed");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
