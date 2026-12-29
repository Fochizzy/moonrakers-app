// The card log of an online game: read with care, counted right, kept beside
// the saved game, and out of everything that ranks.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { GAME_ID, buildResult, profileId, projectRoot, withModules } = require("./support/online-game.cjs");
const { readOnlineGameLog, MAX_ONLINE_LOG_LENGTH } = require("@/lib/online-game/onlineGameLog");
const { readOnlineGameResult } = require("@/lib/online-game/onlineGameResult");
const { buildOnlineReplayLink, parseOnlineGameLink } = require("@/lib/online-game/onlineGameLink");
const { buildOnlineFriendStats } = require("@/lib/online-data/onlineFriendStats");
const { buildOnlineGameStats, getUpgradeName } = require("@/lib/online-data/onlineGameStats");
const { toAiCrewDataGame, toAiCrewSummary } = require("@/lib/ai-crew-games/aiCrewRecord");

const read = (file) => fs.readFileSync(path.join(projectRoot, file), "utf8").replace(/\r\n/g, "\n");
const link = { code: "ABCD2345", gameId: GAME_ID };

/** A made-up log for seats 0, 1 and 2, with made-up cards. */
const buildLog = () => ({
  v: 1,
  from: 0,
  complete: true,
  missions: [
    { turn: 1, leader: 0, mission: "c-1", place: "North", outcome: "success", offered: ["c-1", "c-2"], refused: [2, 0],
      crew: [
        { seat: 0, prestige: 2, credits: 1, hazards: 0, gave: { shield: 2 }, crewCards: ["w-1"] },
        { seat: 1, prestige: 1, credits: 3, hazards: 1, gave: {}, crewCards: [] },
      ] },
    { turn: 2, leader: 1, mission: "c-2", place: "South", outcome: "fail", offered: ["c-2"], refused: [],
      crew: [
        { seat: 1, prestige: 0, credits: 0, hazards: 0, gave: {}, crewCards: [] },
        { seat: 2, prestige: 0, credits: 0, hazards: 0, gave: {}, crewCards: [] },
      ] },
    { turn: 3, leader: 2, mission: "c-2", place: "South", outcome: "called-off", offered: ["c-2"], refused: [0, 1], crew: [] },
  ],
  armory: [
    { card: "p-1", from: 0, to: 1, outcome: "bought", seat: 0, price: 4 },
    { card: "p-1", from: 2, to: 3, outcome: "bought", seat: 1, price: 5 },
    { card: "p-2", from: 0, to: null, outcome: "left", seat: null, price: null },
    { card: "w-1", from: 0, to: 2, outcome: "gained", seat: 0, price: null },
    { card: "w-2", from: 1, to: 2, outcome: "replaced", seat: null, price: null },
  ],
  gained: [{ turn: 3, seat: 2, card: "p-3" }],
  upgrades: [{ turn: 1, seat: 0, card: "reactorPlus", price: 5 }, { turn: 2, seat: 1, card: "shieldX", price: 4 }],
  cards: {
    "c-1": { kind: "mission", name: "First run", type: "explore", place: "North", prestige: 2, credits: 1, dice: 1 },
    "c-2": { kind: "mission", name: "Second run", type: "kill", place: "South", prestige: 1, credits: 3, dice: 2 },
    "p-1": { kind: "part", name: "Part one", cost: 4, adds: ["reactor"] },
    "p-2": { kind: "part", name: "Part two", cost: 3, adds: [] },
    "p-3": { kind: "part", name: "Part three", cost: 3, adds: [] },
    "w-1": { kind: "crew", name: "Crew one", cost: 3 },
    "w-2": { kind: "crew", name: "Crew two", cost: 2 },
  },
});

function testReader() {
  const log = readOnlineGameLog(buildLog(), 3);
  assert.equal(log.missions[0].crew[1].credits, 3);
  assert.deepEqual(log.cards["p-1"], { kind: "part", name: "Part one", place: null, cost: 4 });
  assert.deepEqual(readOnlineGameLog(JSON.parse(JSON.stringify(log)), 3), log, "a stored log reads the same");
  assert.equal(readOnlineGameLog(undefined, 3), null);

  const wrong = {
    "a later version": (r) => { r.v = 2; },
    "a seat outside the table": (r) => { r.missions[0].leader = 3; },
    "a crew that does not start with the leader": (r) => { r.missions[0].crew.reverse(); },
    "somebody twice": (r) => { r.missions[0].crew[1].seat = 0; },
    "an unknown card": (r) => { r.armory[0].card = "p-9"; },
    "a mission in the Armory": (r) => { r.armory[0].card = "c-1"; },
    "a card nobody bought with a buyer": (r) => { r.armory[2].seat = 1; },
    "a card bought by nobody": (r) => { r.armory[0].seat = null; },
    "a name that is not text": (r) => { r.cards["p-1"].name = { a: 1 }; },
    "an endless name": (r) => { r.cards["p-1"].name = "x".repeat(81); },
    "a price below 0": (r) => { r.armory[0].price = -1; },
    "too many entries": (r) => { r.gained = Array(401).fill(r.gained[0]); },
    "no missions": (r) => { delete r.missions; },
    "a list": () => [],
  };
  for (const [what, change] of Object.entries(wrong)) {
    const raw = buildLog();
    const changed = change(raw);
    assert.equal(readOnlineGameLog(changed ?? raw, 3), null, what);
  }
  const huge = buildLog();
  for (let index = 0; index < 700; index += 1) huge.cards[`p-${"y".repeat(60)}${index}`] = { kind: "part", name: "z".repeat(80), cost: 1 };
  huge.armory = Array.from({ length: 400 }, (_, index) => ({ ...huge.armory[0], card: `p-${"y".repeat(60)}${index}` }));
  assert.ok(JSON.stringify(huge).length > MAX_ONLINE_LOG_LENGTH);
  assert.equal(readOnlineGameLog(huge, 3), null, "a log too large to keep");

  // Where to watch the game again is kept when it is right, and is never worth a log.
  const replay = { code: "ABCD2345", gameId: GAME_ID };
  assert.deepEqual(readOnlineGameLog({ ...buildLog(), replay: { ...replay, more: 1 } }, 3), { ...log, replay });
  for (const odd of [null, "ABCD2345", { code: "ABCD2345" }, { ...replay, code: "ABCD234O" }, { ...replay, gameId: "../x" }, { ...replay, code: ["ABCD2345"] }]) {
    assert.deepEqual(readOnlineGameLog({ ...buildLog(), replay: odd }, 3), log);
  }
  assert.equal(buildOnlineReplayLink(replay), `https://play.moonrakersapp.org/t/ABCD2345?game=${GAME_ID}&replay=1`);
  assert.deepEqual(parseOnlineGameLink(buildOnlineReplayLink(replay)), replay, "a pasted replay link still adds the game");

  // An odd log costs the log, never the game.
  const result = (extra) => readOnlineGameResult(
    buildResult({ names: ["Iris", "Theo", "Zoe"], turns: [{ seat: 0, prestige: 10 }], ...extra }), link);
  assert.deepEqual(result({ log: buildLog() }).log, log);
  assert.equal("log" in result({ log: { v: 9 } }), false);
  assert.equal("log" in result({}), false);
}

const seats = ["Iris", "Theo", "Zoe"].map((name) => ({ key: name, name }));
const buildGame = (extra = {}) => ({
  gameId: GAME_ID, finishedAt: "2026-12-20T19:30:00.000Z", winner: 0, mySeat: 0, seats, prestige: [10, 4, 4], log: readOnlineGameLog(buildLog(), 3), ...extra,
});

function testStats() {
  const sectorGame = buildGame();
  sectorGame.log.cards["c-1"].place = "Sorelia";
  sectorGame.log.missions[0].place = "Survella";
  sectorGame.log.cards["c-2"].place = "Soreila";
  sectorGame.log.missions[1].place = "sorelia";
  const sectorStats = buildOnlineGameStats([sectorGame]);
  assert.deepEqual(sectorStats.places, [{ name: "Soreila", flown: 2, won: 1, offered: 4 }]);
  assert.deepEqual(sectorStats.missions.map(m => m.place), ["Soreila", "Soreila"]);
  assert.equal(sectorGame.log.missions[0].place, "Survella");

  const stats = buildOnlineGameStats([buildGame()]);
  assert.deepEqual(stats.places, [
    { name: "South", flown: 1, won: 0, offered: 3 },
    { name: "North", flown: 1, won: 1, offered: 1 },
  ]);
  assert.deepEqual(stats.missions[0], { id: "c-2", name: "Second run", place: "South", flown: 1, won: 0, offered: 3 });
  assert.equal(stats.calledOff, 1);
  assert.deepEqual(stats.assists.find((line) => line.key === "Theo"), {
    key: "Theo", name: "Theo", led: 1, helped: 1, helpedWon: 1, prestige: 1, credits: 3, refused: 1,
  });
  assert.deepEqual(stats.assists.find((line) => line.key === "Zoe"), {
    key: "Zoe", name: "Zoe", led: 0, helped: 1, helpedWon: 0, prestige: 0, credits: 0, refused: 1,
  });
  assert.deepEqual(stats.parts[0], {
    id: "p-1", name: "Part one", seen: 2, bought: 2, boughtByMe: 1, gained: 0, cleared: 0, left: 0,
    owners: 2, ownersWithResult: 2, ownersWon: 1, price: 4.5,
  });
  assert.deepEqual(stats.parts.map((line) => [line.name, line.seen, line.gained]), [["Part one", 2, 0], ["Part three", 0, 1], ["Part two", 1, 0]]);
  assert.deepEqual(stats.crew.map((line) => [line.name, line.gained, line.price, line.ownersWon]), [["Crew one", 1, null, 1], ["Crew two", 0, null, 0]]);
  assert.deepEqual(stats.upgrades, [{ id: "reactorPlus", name: "Reactor +", bought: 1, boughtByMe: 1 },
    { id: "shieldX", name: "Shield ×", bought: 1, boughtByMe: 0 }]);
  assert.equal(getUpgradeName("somethingNew"), "somethingNew");

  // Two games add up, and a player keeps one line wherever they sat.
  const both = buildOnlineGameStats([buildGame(), buildGame({ gameId: "b", winner: 1, mySeat: 1, seats: [seats[1], seats[0], seats[2]] })]);
  assert.equal(both.places[0].flown, 2);
  assert.equal(both.assists.length, 3);
  assert.equal(both.assists.find((line) => line.key === "Theo").led, 2);
  assert.equal(both.parts[0].boughtByMe, 2);
  assert.deepEqual(buildOnlineGameStats([]).parts, []);

  const raw = buildLog();
  raw.cards["p-2"].name = raw.cards["p-1"].name;
  raw.armory.push({ ...raw.armory[0], price: 0 });
  const unsettled = buildGame({ gameId: "unsettled", winner: -1, log: readOnlineGameLog(raw, 3) });
  const separate = buildOnlineGameStats([unsettled]);
  assert.deepEqual(separate.parts.filter(part => part.name === "Part one").map(part => part.id), ["p-1", "p-2"]);
  assert.equal(separate.parts.find(part => part.id === "p-2").left, 1);
  assert.deepEqual([separate.crew[1].cleared, separate.crew[1].owners, separate.crew[1].bought], [1, 0, 0]);
  assert.equal(separate.parts[0].price, 3, "zero-credit purchases are recorded prices");
  assert.equal(separate.parts[0].owners, 2, "repeat acquisitions count once per owner per game");
  assert.deepEqual([separate.parts[0].ownersWithResult, separate.parts[0].ownersWon], [0, 0]);
  const combined = buildOnlineGameStats([unsettled, buildGame()]).parts[0];
  assert.deepEqual([combined.owners, combined.ownersWithResult, combined.ownersWon], [4, 2, 1]);

  const { flightCardArtForId } = require("../packages/analytics-contract/src/flightCardArt.ts");
  for (const [id, suffix] of [
    ["p-b-cloaking-device", "parts/p-b-cloaking-device"], ["p-cloaking-device", "parts/p-b-cloaking-device"],
    ["p-no-the-decoder", "sorelia/p-no-the-decoder"], ["w-st-naka", "crew/w-st-naka"],
    ["c-b-black-hole", "contracts/c-b-black-hole"], ["reactorPlus", "actions/reactorPlus"],
  ]) assert.ok(flightCardArtForId(id).endsWith("/" + suffix + ".webp"), id);
  assert.equal(flightCardArtForId("p-missing"), null);

  // AI crew count by level over many games and by seat in one.
  const ai = readOnlineGameResult(
    buildResult({ names: ["Iris", "Bolt", "Zoe"], ai: { 1: "hard" }, turns: [{ seat: 0, prestige: 10 }], log: buildLog() }), link);
  const summary = toAiCrewSummary("r1", 0, ai);
  assert.deepEqual(toAiCrewDataGame(summary, ai.log).seats, [
    { key: "me", name: "You" }, { key: "ai-hard", name: "AI crew, hard" }, { key: "name:Zoe", name: "Zoe" },
  ]);
  assert.deepEqual(toAiCrewDataGame(summary, ai.log, true).seats.map((seat) => seat.name), ["You", "Bolt", "Zoe"]);
}

async function testReadableCardReviews() {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { flightCardById } = require("../packages/analytics-contract/src/flightCardExplorer.ts");
  const wrapper = ({ children }) => React.createElement("div", null, children);
  const native = {
    Image: ({ source, accessibilityLabel }) => React.createElement("img", { src: source.uri, alt: accessibilityLabel }),
    Modal: wrapper, ScrollView: wrapper, Pressable: wrapper, View: wrapper, TextInput: () => null,
    useWindowDimensions: () => ({ width: 360, height: 640 }), StyleSheet: { create: styles => styles },
  };
  await withModules({
    "react-native": native,
    "@/components/ui/Text": ({ children, numberOfLines }) => React.createElement("p", { "data-lines": numberOfLines }, children),
    "@/components/ui/SectionCard": wrapper,
    "@/components/ui/ActionButton": ({ title }) => React.createElement("button", null, title),
  }, () => {
    const { armoryCard, ArmoryReview, ReviewDialog } = require("@/components/online-data/CardReview");
    for (const id of ["p-no-the-icarus", "w-ov-ha-kun"]) {
      const reference = flightCardById.get(id);
      const row = armoryCard({ ...buildOnlineGameStats([buildGame()]).parts[0], id, name: reference.name });
      const html = renderToStaticMarkup(React.createElement(ArmoryReview, { kind: reference.kind, cards: [row], open() {} }));
      assert.ok(html.includes('src="' + reference.art + '"'), "the review uses the full-resolution picture inline");
      const reader = renderToStaticMarkup(React.createElement(ReviewDialog, { card: row, close() {} }));
      for (const view of [html, reader]) {
        assert.ok(view.includes('alt="' + reference.name + " card artwork. " + reference.ability + '"'));
        assert.ok(!view.includes("<p>" + reference.ability + "</p>"), "a loaded card has no duplicated ability caption");
      }
      assert.ok(reader.includes("Zoom 2×") && reader.includes("Close card"));
      const fallback = renderToStaticMarkup(React.createElement(ReviewDialog, { card: { ...row, art: null }, close() {} }));
      assert.ok(fallback.includes("Art unavailable") && fallback.includes("<p>" + reference.ability + "</p>"));
    }
  });
}

function testFriends() {
  const [iris, theo, zoe] = seats;
  const one = buildOnlineFriendStats([buildGame()]);
  assert.deepEqual(one.friends.map((line) => [line.name, line.games, line.iWon, line.theyWon, line.ahead, line.behind]), [["Theo", 1, 1, 0, 1, 0], ["Zoe", 1, 1, 0, 1, 0]]);
  const [withTheo, withZoe] = one.friends;
  assert.deepEqual(withTheo.theyHelpedMe, { helper: theo, leader: iris, helped: 1, helpedWon: 1, refused: 0, prestige: 1, credits: 3 });
  assert.deepEqual(withTheo.iHelpedThem, { helper: iris, leader: theo, helped: 0, helpedWon: 0, refused: 0, prestige: 0, credits: 0 });
  assert.deepEqual([withZoe.theyHelpedMe.refused, withZoe.iHelpedThem.refused], [1, 1], "who said no, to whom");
  // Everybody at the table is told of, also two others, and nobody who had nothing to do with each other.
  assert.deepEqual(one.help.map((line) => [line.helper.name, line.leader.name, line.helped, line.helpedWon, line.refused]), [
    ["Theo", "Iris", 1, 1, 0], ["Zoe", "Theo", 1, 0, 0], ["Iris", "Zoe", 0, 0, 1], ["Theo", "Zoe", 0, 0, 1], ["Zoe", "Iris", 0, 0, 1],
  ]);

  // The same friend in another seat adds up; an even score is neither ahead nor behind.
  const moved = buildGame({ gameId: "b", winner: 0, mySeat: 1, seats: [theo, iris, zoe], prestige: [10, 7, 7] });
  const two = buildOnlineFriendStats([buildGame(), moved]);
  assert.deepEqual(two.friends.map((line) => [line.name, line.games, line.iWon, line.theyWon, line.ahead, line.behind]), [["Theo", 2, 1, 1, 1, 1], ["Zoe", 2, 1, 0, 1, 0]]);
  assert.deepEqual([two.friends[0].theyHelpedMe.helped, two.friends[0].iHelpedThem.helped], [1, 1]);
  // In a contest the others fly against the leader.
  const race = buildLog();
  for (const mission of race.missions) mission.contest = true;
  const contests = buildGame({ log: readOnlineGameLog(race, 3) });
  assert.deepEqual(buildOnlineFriendStats([contests]).help, []);
  assert.deepEqual(buildOnlineGameStats([contests]).assists.map((line) => [line.led, line.helped, line.refused]), [[1, 0, 0], [1, 0, 0], [0, 0, 0]]);
  // A game this player was not in still says who helped whom, and nothing about friends.
  const away = buildOnlineFriendStats([buildGame({ mySeat: -1 })]);
  assert.deepEqual([away.friends.length, away.help.length], [0, 5]);
  assert.deepEqual(buildOnlineFriendStats([]), { friends: [], help: [] });
}

async function testStorage() {
  const server = { rows: [], error: null, inserted: [], tables: new Set() };
  const supabase = {
    from(table) {
      server.tables.add(table);
      let range = null;
      const query = {
        select: () => query,
        order: () => query,
        limit: (count) => { range = [0, count - 1]; return query; },
        range: (from, to) => { range = [from, to]; return query; },
        insert: async (row) => { server.inserted.push(row); return { error: server.error }; },
        then: (resolve) => resolve(server.error ? { data: null, error: server.error } : { data: server.rows.slice(range[0], range[1] + 1), error: null }),
      };
      return query;
    },
  };
  const [iris, theo, zoe] = [0, 1, 2].map(profileId);
  await withModules({ "@/lib/supabase": { supabase } }, async () => {
    const api = require("@/lib/online-data/onlineGameLogs");
    const result = readOnlineGameResult(buildResult({
      names: ["Iris", "Theo", "Zoe"], firstSeat: 1, turns: [{ seat: 1 }, { seat: 2 }, { seat: 0, prestige: 10 }], log: buildLog(),
    }), link);
    await api.saveOnlineGameLog("saved-game", { ...result, log: undefined });
    assert.deepEqual(server.inserted, [], "no log, nothing to save");
    await api.saveOnlineGameLog("saved-game", result);
    assert.deepEqual(server.inserted, [{ game_id: "saved-game", first_seat: 1, log: result.log }]);
    assert.doesNotMatch(JSON.stringify(server.inserted), /Iris|Theo|Zoe/, "no names in the log's table");
    server.error = { code: "23505" };
    await api.saveOnlineGameLog("saved-game", result);
    server.error = { code: "57014" };
    await assert.rejects(api.saveOnlineGameLog("saved-game", result));
    await assert.rejects(api.loadOnlineDataGames(iris));
    await assert.rejects(api.hasOnlineGameLogs());
    for (const code of ["42P01", "PGRST205"]) {
      server.error = { code };
      assert.equal(await api.hasOnlineGameLogs(), false);
      assert.deepEqual(await api.loadOnlineDataGames(iris), []);
    }

    // Turn order began with seat 1, so Theo is saved first.
    server.error = null;
    assert.equal(await api.hasOnlineGameLogs(), false);
    const participant = (id, order, name, won = false) => ({ profile_id: id, start_order: order, is_winner: won, total_prestige: won ? 10 : order, player_name_snapshot: name, display_name_snapshot: null });
    const row = (index) => ({
      game_id: `g${index}`, first_seat: 1, log: result.log,
      games: { created_at: "2026-12-20T19:30:00.000Z", finished_at: null, game_participants: [participant(iris, 2, "Iris", true), participant(theo, 0, "Theo"), participant(zoe, 1, "Zoe")] },
    });
    server.rows = Array.from({ length: 53 }, (_, index) => row(index));
    server.rows[4].log = { v: 1 };
    server.rows[5].games = null;
    server.rows[6].games.game_participants.pop();
    assert.equal(await api.hasOnlineGameLogs(), true);
    const games = await api.loadOnlineDataGames(iris);
    assert.equal(games.length, 50, "a row that cannot be read is left out, the rest stay");
    assert.deepEqual(games[0].seats.map((seat) => seat.name), ["You", "Theo", "Zoe"]);
    assert.deepEqual([games[0].winner, games[0].mySeat], [0, 0]);
    assert.deepEqual(games[0].prestige, [10, 0, 1], "by seat, not by turn order");
    assert.deepEqual((await api.loadOnlineDataGames(theo))[0].seats.map((seat) => seat.name), ["Iris", "You", "Zoe"]);
    assert.deepEqual([...server.tables], ["online_game_logs"]);
  });
}

function testApart() {
  const MENTION = /online_game_logs|online-data|onlineData|OnlineData/;
  const websiteNavigation = [
    "apps/dashboard/src/components/layout/DashboardSidebar.tsx",
    "apps/dashboard/src/components/layout/DashboardSidebar.test.tsx",
    "apps/dashboard/src/components/preview/PreviewView.test.tsx",
    "apps/dashboard/src/components/preview/PreviewView.tsx",
    "apps/dashboard/src/lib/hubs.ts",
    "apps/dashboard/src/lib/preview/previewPages.ts",
  ];
  for (const file of websiteNavigation) {
    assert.doesNotMatch(read(file), /online_game_logs|from ["'][^"']*\/online-data\//);
  }
  const listFiles = (dir) => fs.readdirSync(path.join(projectRoot, dir), { withFileTypes: true }).flatMap((entry) => {
    const name = `${dir}/${entry.name}`;
    if (["node_modules", ".next", ".open-next", "dist"].includes(entry.name)) return [];
    if (entry.isDirectory()) return listFiles(name);
    return /\.(?:[cm]?[jt]sx?|sql)$/.test(entry.name) && MENTION.test(read(name)) ? [name] : [];
  });
  assert.deepEqual(["app", "components", "engine", "lib", "store", "theme", "utils", "apps", "packages", "supabase"]
    .filter((dir) => fs.existsSync(path.join(projectRoot, dir))).flatMap(listFiles).sort(), [
    "app/ai-crew-games.tsx",
    "app/flight-statistics.tsx",
    "app/online-data.tsx",
    ...websiteNavigation,
    "components/online-data/CardReview.tsx",
    "components/online-data/OnlineDataSections.tsx",
    "components/online-data/OnlineFriends.tsx",
    "components/online-game/OnlineDataLink.tsx",
    "components/online-game/OnlineGameCard.tsx",
    "lib/ai-crew-games/aiCrewGames.ts",
    "lib/ai-crew-games/aiCrewRecord.ts",
    "lib/online-data/onlineFriendStats.ts",
    "lib/online-data/onlineGameLogs.ts",
    "lib/online-data/onlineGameStats.ts",
    "lib/online-data/useOnlineDataLink.ts",
    "lib/online-game/saveOnlineGame.ts",
    "lib/web/webUpdates.ts",
    "supabase/migrations/20261226180000_moonrakers_online_game_logs.sql",
    "supabase/migrations/20261227224000_moonrakers_register_table_game.sql",
    "supabase/migrations/20261227231500_moonrakers_rank_table_concessions.sql",
    "supabase/migrations/20261228001000_moonrakers_online_upload_measures.sql",
    "supabase/migrations/20261228040000_moonrakers_flight_statistics.sql",
    "supabase/migrations/20261228040500_moonrakers_deck_composition.sql",
    "supabase/migrations/20261228051000_moonrakers_crew_action_yields.sql",
    "supabase/tests/graph_improvements.test.sql",
    "supabase/tests/online_game_logs.test.sql",
    "supabase/migrations/20261228063000_moonrakers_personal_global_statistics.sql",
    "supabase/migrations/20261228231718_moonrakers_graph_improvements.sql",
    "supabase/tests/table_flight_statistics.test.sql",
    "supabase/tests/sorelia_statistics.test.sql",
    "utils/appRoutes.ts",
  ].sort(), "raw online logs stay within the online-game features and the statistics functions with restricted aggregate outputs");
  const graphs = read("supabase/migrations/20261228231718_moonrakers_graph_improvements.sql");
  assert.doesNotMatch(graphs, /grant[^;]*\bto\b[^;]*\b(?:anon|public)\b\s*;/i, "graph reports stay behind sign-in");
  assert.match(graphs, /auth\.uid\(\)/, "game timelines and turn lists follow the signed-in player");
  const flights = read("supabase/migrations/20261228040000_moonrakers_flight_statistics.sql");
  assert.match(flights, /p\.game_id=g\.id and u\.id=\(select auth\.uid\(\)\)/);
  assert.match(flights, /v\.seat=e\.seat and v\.profile_id=\(select auth\.uid\(\)\)/);
  const upload = read("supabase/migrations/20261228001000_moonrakers_online_upload_measures.sql");
  assert.equal(upload.match(/public\.online_game_logs/g)?.length, 1, "upload only writes the public log");
  assert.match(upload, /insert into public\.online_game_logs\(game_id, first_seat, log\) values \(saved, p_first_seat, p_log\)/);
  assert.ok(upload.indexOf("insert into public.online_game_logs") > upload.indexOf("saved := public.save_completed_game_v2(payload)"));
  for (const file of [
    "supabase/migrations/20261227224000_moonrakers_register_table_game.sql",
    "supabase/migrations/20261227231500_moonrakers_rank_table_concessions.sql",
  ]) {
    const registration = read(file);
    assert.equal(registration.match(/public\.online_game_logs/g)?.length, 1, "registration only writes the log");
    assert.match(registration, /insert into public\.online_game_logs\(game_id, first_seat, log\)\s+values \(game_key, first_seat, p_result->'log'\)/);
    assert.ok(registration.indexOf("insert into public.online_game_logs") > registration.indexOf("insert into public.games("));
  }
  assert.doesNotMatch(read("app/online-data.tsx"), /ai-crew|AiCrew/, "AI crew games stay on their own page");
  assert.doesNotMatch(read("app/ai-crew-games.tsx"), /<OnlineDataSections[^>]*friends/, "and are never counted among friends");

  const sql = read("supabase/migrations/20261226180000_moonrakers_online_game_logs.sql").replace(/^--.*$/gm, "");
  assert.deepEqual(sql.match(/for (?:select|insert|update|delete|all)$/gm), ["for select", "for insert"]);
  assert.match(sql, /alter table public\.online_game_logs enable row level security;/);
  assert.match(sql, /revoke all on table public\.online_game_logs from public, anon, authenticated;/);
  assert.doesNotMatch(sql, /\b(?:drop|or replace|truncate|alter table (?!public\.online_game_logs))\b/i, "it only adds");
}

(async () => {
  testReader();
  testStats();
  await testReadableCardReviews();
  testFriends();
  await testStorage();
  testApart();
  console.log("online-game-data.test.cjs passed");
})().catch((error) => { console.error(error); process.exitCode = 1; });
