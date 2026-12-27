// AI crew games: their own list, record and entry points, and proof that using
// them moves nothing that rankings, ratings, stats or history are made from.
const assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");
const React = require("react");
const { GAME_ID, buildResult, createStorage, profileId, withModules } = require("./support/online-game.cjs");
const { isCompletedOnlineGame, readOnlineGameResult } = require("@/lib/online-game/onlineGameResult");
const record = require("@/lib/ai-crew-games/aiCrewRecord");

const gameId = (index) => `${GAME_ID.slice(0, -1)}${index}`;
const makeResult = (index, input = {}) =>
  readOnlineGameResult(
    buildResult({
      gameId: gameId(index),
      finishedAt: `2026-12-2${index}T19:30:00.000Z`,
      names: ["Iris", "Bot", "Theo"],
      ai: { 1: "hard" },
      turns: [{ seat: 0, prestige: 10, helpers: [[1, 2]] }, { seat: 1, prestige: 1 }, { seat: 2, action: "base" }],
      ...input,
    }),
    { code: "ABCD2345", gameId: gameId(index) },
  );
const [me, other] = [0, 1].map(profileId);
const NETWORK_DOWN = { message: "TypeError: Network request failed" };

/** Just enough of the client for one table, with the owner-only policies. */
function createSupabase() {
  const server = { rows: [], error: null, userId: me, tables: new Set(), delay: null };
  const supabase = {
    rpc() { throw new Error("AI crew games must not call any function."); },
    from(table) {
      server.tables.add(table);
      const filters = {};
      let action = "select";
      let row = null;
      let range = [0, 999];
      const run = async () => {
        if (server.delay) await server.delay;
        if (server.error) return { data: null, error: server.error };
        const visible = server.rows.filter((entry) =>
          entry.profile_id === server.userId &&
          Object.entries(filters).every(([key, value]) => entry[key] === value));
        if (action === "insert") {
          if (server.rows.some((entry) => entry.profile_id === row.profile_id && entry.game_id === row.game_id)) {
            return { data: null, error: { code: "23505", message: "duplicate key" } };
          }
          const saved = { ...structuredClone(row), id: `row-${server.rows.length + 1}` };
          server.rows.push(saved);
          return { data: { id: saved.id }, error: null };
        }
        if (action === "delete") {
          server.rows = server.rows.filter((entry) => !visible.includes(entry));
          return { data: null, error: null };
        }
        return {
          data: visible.slice(range[0], range[1] + 1).map((entry) => ({
            ...entry, finishedAt: entry.result.finishedAt, winner: entry.result.winner, players: entry.result.players,
            concessions: entry.result.concessions, endReason: entry.result.endReason,
          })),
          error: null,
        };
      };
      const query = {
        select: () => query,
        insert: (value) => { action = "insert"; row = value; return query; },
        delete: () => { action = "delete"; return query; },
        eq: (key, value) => { filters[key] = value; return query; },
        order: () => query,
        range: (from, to) => { range = [from, to]; return query; },
        single: () => run(),
        maybeSingle: async () => { const { data, error } = await run(); return { data: data?.[0] ?? null, error }; },
        then: (resolve, reject) => run().then(resolve, reject),
      };
      return query;
    },
  };
  return { server, supabase };
}

function testRecord() {
  const summary = (index, seat, input) => record.toAiCrewSummary(`r${index}`, seat, makeResult(index, input));
  const won = summary(1, 0);
  const lost = summary(2, 2, { ai: { 1: "easy" } });
  const mixed = summary(3, 0, { ai: { 1: "easy", 2: "hard" } });
  const standIn = summary(4, 0, { ai: {}, aiTurns: { 2: 3 } });

  assert.equal(record.getYourFinish(won), 1);
  assert.equal(record.getYourFinish(lost), 3);
  assert.deepEqual([won, lost, mixed, standIn].map((game) => record.getAiCrewLevel(game.players)),
    ["hard", "easy", "mixed", "stand-in"]);
  const legendary = summary(6, 0, { ai: { 1: "legend", 2: "legend" } });
  assert.equal(record.getAiCrewLevel(legendary.players), "legend");
  assert.equal(record.getAiCrewLevel(summary(7, 0, { ai: { 1: "legend", 2: "hard" } }).players), "mixed");
  assert.deepEqual([0, 1].map((seat) => record.describeSeatAi(legendary.players[seat])), [null, "AI crew, legendary"]);
  assert.deepEqual(record.buildAiCrewRecord([legendary, won]).levels.map((line) => line.label), ["Hard", "Legendary"]);
  assert.deepEqual(record.toAiCrewDataGame(legendary, null).seats[1], { key: "ai-legend", name: "AI crew, legendary" });
  // Tied on prestige, the table's winner is first.
  const tied = summary(5, 0, { winner: 1, turns: [{ seat: 0, prestige: 10, helpers: [[1, 10]] }] });
  assert.equal(record.getYourFinish(tied), 2);
  assert.deepEqual(record.buildAiCrewRecord([won, lost, mixed, standIn]), {
    games: 4,
    wins: 3,
    levels: [
      { level: "easy", label: "Easy", games: 1, wins: 0 },
      { level: "hard", label: "Hard", games: 1, wins: 1 },
      { level: "mixed", label: "Mixed", games: 1, wins: 1 },
      { level: "stand-in", label: "Stand-in", games: 1, wins: 1 },
    ],
  });
  assert.deepEqual(record.buildAiCrewRecord([]), { games: 0, wins: 0, levels: [] });
  assert.deepEqual(record.sortAiCrewGames([won, standIn, lost]).map((game) => game.id), ["r4", "r2", "r1"]);

  // A game with an original AI seat belongs in the AI ledger even when a
  // second AI later takes over a human seat. The predecessor cannot win.
  const change = { seat: 0, turn: 2, turnsPlayed: 1, mode: "ai", prestige: 3, at: "2026-12-20T18:01:00.000Z" };
  const replacementWin = summary(8, 0, {
    ai: { 2: "hard" }, concessions: [change], turns: [
      { seat: 0, prestige: 3 }, { seat: 1, prestige: 6 }, { seat: 0, prestige: 7 },
    ],
  });
  assert.equal(record.getYourFinish(replacementWin), null);
  assert.match(record.winningName(replacementWin), /AI.*Iris/);
  assert.equal(record.buildAiCrewRecord([replacementWin]).games, 1);
  assert.equal(record.buildAiCrewRecord([replacementWin]).wins, 0);
  const finisher = { ...replacementWin, seat: 1 };
  assert.equal(record.getYourFinish(finisher), 2);
  assert.equal(record.concessionAt(finisher, 1), undefined);
  assert.equal(record.buildAiCrewRecord([{ ...finisher, winner: 1 }]).wins, 1);
  const log = {
    missions: [{ turn: 3, leader: 0, crew: [{ seat: 0 }, { seat: 1 }], refused: [2] }],
    armory: [{ seat: 0, to: 1 }, { seat: 0, to: 3 }], gained: [], upgrades: [{ seat: 0, turn: 3 }],
  };
  const stats = record.toAiCrewDataGame(replacementWin, log);
  assert.equal(stats.prestige[stats.mySeat], 3);
  assert.equal(stats.prestige[stats.winner], 10);
  assert.equal(stats.log.missions[0].leader, stats.winner);
  assert.deepEqual(stats.log.armory.map((entry) => entry.seat), [stats.mySeat, stats.winner]);
  assert.equal(stats.log.upgrades[0].seat, stats.winner);
  assert.equal(record.toAiCrewDataGame(finisher, log).prestige[1], 6);
  assert.equal(log.missions[0].leader, 0, "the original replay keeps the seat");
  assert.equal(record.sortAiCrewGames([{ ...won, endReason: "last_standing" }]).length, 0);
  assert.equal(isCompletedOnlineGame({ ...legendary, concessions: [change] }), false);

  const { players } = won;
  assert.deepEqual(
    record.describeAiCrewTurn({ n: 1, seat: 0, at: "", action: "success", helpers: [{ seat: 1, prestige: 2 }], prestige: 3, objectives: { 2: 1 }, losses: { 0: 1 } }, players),
    { title: "Iris", action: "Contract completed with Bot", changes: "Iris +3, Bot +2, Iris -1 from hazards, Theo +1 from objectives" },
  );
  assert.equal(record.describeAiCrewTurn(makeResult(1).turns[2], players).changes, "No prestige");
}

async function main() {
  testRecord();

  const dom = new JSDOM("<div id=root></div>");
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = require("react-dom/client");
  const { act } = React;
  const { server, supabase } = createSupabase();
  const storage = createStorage();
  const pushed = [];

  await withModules({
    "@/lib/supabase": { supabase },
    "@/utils/storage/storage": storage,
    "expo-router": { useRouter: () => ({ push: (route) => pushed.push(route) }) },
    "@/components/ui/ActionButton": {
      __esModule: true,
      default: ({ title, onPress }) => React.createElement("button", { onClick: onPress }, title),
    },
  }, async () => {
    const { useStore } = require("@/store/useStore");
    const { sortHistoryGames } = require("@/lib/history/historyGameOrdering");
    const { findRecentGame } = require("@/utils/gameCoachPresentation");
    const api = require("@/lib/ai-crew-games/aiCrewGames");
    const store = require("@/lib/ai-crew-games/aiCrewGamesStore");
    const AiCrewGamesLink = require("@/components/online-game/AiCrewGamesLink").default;

    // Lets the loading that a change started finish.
    const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
    const signIn = (id) => act(async () => {
      server.userId = id;
      useStore.setState({ authSession: id ? { user: { id } } : null });
      await settle();
    });
    const container = dom.window.document.getElementById("root");
    const root = createRoot(container);
    // Whatever the entry point renders is all there is: no wrapper, no gap.
    const shown = () => container.innerHTML;
    const SHOWN = "<button>AI crew games</button>";

    // A ranked game already in the app, to compare everything against.
    useStore.getState().setGames([{
      id: profileId(9), createdAt: Date.now(), winnerId: me,
      players: [{ id: me, name: "Iris" }, { id: other, name: "Theo" }],
      rounds: [{ id: "r1", playerId: me, prestige: 10, contracts: 1, failures: 0, assistRecipients: {}, assistPrestigeRecipients: {}, objectiveCount: 0, objectivePrestige: 0, createdAt: 1, metaType: "main" }],
      totals: {},
    }]);
    useStore.getState().setPlayers([{ id: me, name: "Iris" }, { id: other, name: "Theo" }]);
    await signIn(me);
    const readMain = () => {
      const { games, players, groups, statsSnapshot, activeGame, gameDraft } = useStore.getState();
      return JSON.stringify({
        games, players, groups, statsSnapshot, activeGame, gameDraft,
        history: sortHistoryGames(games, { sort: "newest" }).map((game) => game.id),
        coach: findRecentGame(games, Date.now())?.id,
      });
    };
    const before = readMain();
    assert.ok(before.includes(profileId(9)));
    const unchanged = (when) => assert.equal(readMain(), before, `${when} must not touch history, stats or the Game Coach`);

    // --- hidden until there is a saved game ---------------------------------------------
    let release;
    server.delay = new Promise((resolve) => { release = resolve; });
    await act(async () => root.render(React.createElement(AiCrewGamesLink)));
    assert.equal(shown(), "", "nothing while loading");
    server.delay = null;
    await act(async () => { release(); await settle(); });
    assert.equal(shown(), "", "nothing without a game");

    // --- the first save shows it at once --------------------------------------------------
    await act(async () => { assert.equal((await store.addAiCrewGame(me, 0, makeResult(1))).status, "saved"); });
    assert.equal(shown(), SHOWN);
    container.querySelector("button").click();
    assert.deepEqual(pushed, [{ pathname: "/ai-crew-games", params: undefined }]);
    unchanged("saving");

    // --- the same link twice is one game -----------------------------------------------------
    await act(async () => { assert.equal((await store.addAiCrewGame(me, 0, makeResult(1))).status, "already-logged"); });
    assert.equal(server.rows.length, 1);
    await act(async () => { await store.addAiCrewGame(me, 2, makeResult(2)); });
    assert.deepEqual(store.useAiCrewGamesStore.getState().games.map((game) => [game.gameId, game.seat]), [[gameId(2), 2], [gameId(1), 0]]);
    unchanged("listing");

    const opened = await api.loadAiCrewGame(me, gameId(1));
    assert.deepEqual(opened.result, makeResult(1), "a saved game comes back whole, turns included");
    assert.equal(await api.loadAiCrewGame(me, gameId(9)), null);
    await assert.rejects(api.saveAiCrewGame(me, 0, makeResult(3, { ai: {} })), /Only games with AI crew/);
    await assert.rejects(api.saveAiCrewGame(me, 0, makeResult(3, {
      ai: {}, aiTurns: { 0: 1 },
      concessions: [{ seat: 0, turn: 2, turnsPlayed: 1, mode: "ai", prestige: 3, at: "2026-12-20T18:01:00.000Z" }],
      turns: [{ seat: 0, prestige: 3 }, { seat: 1, prestige: 6 }, { seat: 0, prestige: 7 }],
    })), /Only games with AI crew/, "a human concession alone stays ranked");

    // --- another account sees none of it --------------------------------------------------------
    await signIn(other);
    assert.equal(shown(), "", "hidden after switching accounts");
    await signIn(null);
    assert.equal(shown(), "", "hidden when signed out");
    await signIn(me);
    assert.equal(shown(), SHOWN);

    // --- offline: the device's own copy, or nothing ------------------------------------------------
    server.error = NETWORK_DOWN;
    await act(async () => store.useAiCrewGamesStore.setState(store.useAiCrewGamesStore.getInitialState()));
    await signIn(null);
    await signIn(me);
    assert.equal(shown(), SHOWN, "a cached game keeps the page reachable offline");
    await act(async () => store.clearAiCrewGames());
    assert.equal(storage.values.has("aiCrewGames"), false, "signing out clears the device's copy");
    await signIn(null);
    await signIn(me);
    assert.equal(shown(), "", "nothing offline with nothing cached");

    // --- deleting: the last one hides it again -------------------------------------------------------
    server.error = null;
    await act(async () => store.refreshAiCrewGames(me));
    assert.equal(shown(), SHOWN);
    server.error = NETWORK_DOWN;
    await act(async () => assert.rejects(store.removeAiCrewGame(me, gameId(1))));
    assert.equal(shown(), SHOWN, "a failed delete changes nothing");
    server.error = null;
    await act(async () => store.removeAiCrewGame(me, gameId(1)));
    assert.equal(shown(), SHOWN);
    await act(async () => store.removeAiCrewGame(me, gameId(2)));
    assert.equal(shown(), "", "deleting the last game hides the entry point");
    assert.equal(server.rows.length, 0);
    unchanged("deleting");

    // --- before the table exists -------------------------------------------------------------------------
    for (const code of ["42P01", "PGRST205"]) {
      server.error = null;
      await act(async () => { await store.addAiCrewGame(me, 0, makeResult(1)); });
      server.error = { code, message: "missing" };
      await act(async () => store.refreshAiCrewGames(me));
      assert.equal(shown(), "", "no entry point without the table");
      assert.equal(store.useAiCrewGamesStore.getState().error.message, api.AI_CREW_GAMES_UNAVAILABLE);
      await assert.rejects(store.addAiCrewGame(me, 0, makeResult(3)), { message: api.AI_CREW_GAMES_UNAVAILABLE });
      server.error = null;
      await act(async () => store.removeAiCrewGame(me, gameId(1)));
    }
    unchanged("a missing table");

    // --- one game among many pages of them ------------------------------------------------------------------
    server.rows = Array.from({ length: 1203 }, (_, index) => ({ id: `n${index}`, profile_id: me, game_id: String(index), seat: 0, result: makeResult(1) }));
    assert.equal((await api.listAiCrewGames(me)).length, 1203);

    assert.deepEqual([...server.tables], ["ai_crew_games"], "no other table is ever read or written");
    await act(async () => root.unmount());
  });
  console.log("ai-crew-games.test.cjs passed");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
