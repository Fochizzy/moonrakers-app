// Games finished on the online table by a connected account come into the app
// by themselves, but only when nothing has to be asked first.
const assert = require("node:assert/strict");
const { Headers } = globalThis;
const { GAME_ID, buildResult, createStorage, profileId, withModules } = require("./support/online-game.cjs");
const { OnlineGameError } = require("@/lib/online-game/onlineGameResult");
const {
  buildConnectedTableUrl,
  confirmOnlineRoster,
  listWaitingOnlineGames,
  markOnlineGamesAdded,
  readTableCode,
  requestOnlineKey,
} = require("@/lib/online-game/onlineProfile");

const [me, mate, other] = [0, 1, 2].map(profileId);
const table = "https://play.moonrakersapp.org";
const KEY = `${me}.${"k".repeat(32)}`;

async function withFetch(answers, run) {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method ?? "GET", auth: init.headers?.Authorization, body: init.body });
    const answer = answers(String(url), init);
    if (answer instanceof Error) throw answer;
    const [status, body, headers] = answer;
    return { status, headers: new Headers(headers), json: async () => body, text: async () => JSON.stringify(body) };
  };
  try {
    return { calls, value: await run() };
  } finally {
    globalThis.fetch = original;
  }
}

const isError = (code) => (error) => error instanceof OnlineGameError && error.code === code;
const waitingGame = (profiles, gameId = GAME_ID) => ({ code: "ABCD2345", gameId, finishedAt: "2026-12-26T10:00:00.000Z", profiles });

/** Runs one import with stand-ins for everything that saves. */
async function importOnce({ games, results = {}, logged = [], needsPasscode = [], choices = {}, fetchError, refreshPending, linkedCount }) {
  const events = [];
  let state;
  await withModules({
    "@/lib/ai-crew-games/aiCrewGamesStore": {
      addAiCrewGame: async (profile, seat, result) => {
        events.push(["ai", profile, seat, result.gameId]);
        return { status: "saved" };
      },
    },
    "@/lib/online-game/onlineGameMemory": { loadPlayerChoices: async () => choices },
    "@/lib/online-game/onlineProfile": {
      listWaitingOnlineGames: async (token) => { assert.equal(token, "token"); return games; },
      markOnlineGamesAdded: async (token, ids) => events.push(["mark", ids]),
    },
    "@/lib/online-game/saveOnlineGame": {
      findLoggedOnlineGame: async ({ gameId }) => (logged.includes(gameId) ? { gameId: "saved-id" } : null),
      refreshLoggedOnlineGame: async (session) => { events.push(["refresh", session.user.id]); return true; },
      listPlayersNeedingPasscode: async ({ playerIds, verifiedIds }) =>
        playerIds.filter((id) => needsPasscode.includes(id) && !verifiedIds.has(id)),
      saveOnlineGame: async (input) => {
        events.push(["save", input.profileBySeat.map((player) => player.id), [...input.verifiedIds]]);
        return { status: "saved", gameId: "new", refreshPending };
      },
    },
  }, async () => {
    const file = require.resolve("@/lib/online-game/importOnlineGames");
    delete require.cache[file];
    const { importOnlineGames, noteOnlineGameAdded, useOnlineImportStore } = require(file);
    const originalWarn = console.warn;
    console.warn = () => {};
    try {
      await withFetch((url) => {
        if (fetchError) return fetchError;
        const id = new URL(url).searchParams.get("game") ?? Object.keys(results).find((key) => url.includes(key));
        const count = linkedCount ?? games.findLast((game) => game.gameId === id)?.profileIdBySeat.filter(Boolean).length;
        return results[id] ? [200, results[id], { "X-Moonrakers-Linked-Count": String(count) }] : [404, {}];
      }, () => importOnlineGames({
        session: { user: { id: me } },
        accessToken: "token",
        me: { id: me, name: "Iris", displayName: null },
        players: [{ id: mate, name: "Theo" }, { id: other, name: "Mara" }],
        groups: [],
      }));
    } finally {
      console.warn = originalWarn;
    }
    state = { ...useOnlineImportStore.getState() };
    noteOnlineGameAdded(GAME_ID);
    assert.ok(!useOnlineImportStore.getState().waiting.some((game) => game.gameId === GAME_ID));
    delete require.cache[file];
  });
  return { events, state };
}

const result = (options = {}) =>
  buildResult({ turns: [{ seat: 0, prestige: 3, helpers: [[1, 1]] }, { seat: 1, prestige: 9 }], ...options });
const entry = (profileIdBySeat) => ({ code: "ABCD2345", gameId: GAME_ID, profileIdBySeat });

async function main() {
  assert.ok(createStorage);

  // --- the way to the table -------------------------------------------------------
  assert.equal(readTableCode("/t/ABCD2345"), "ABCD2345");
  for (const bad of ["", null, undefined, "/t/", "/t/ABCD2345/x", "//evil.example/t/ABCD2345", "https://evil.example", "/t/abc def"]) {
    assert.equal(readTableCode(bad), null, String(bad));
  }
  const url = new URL(buildConnectedTableUrl({ key: KEY, name: "Iris & Co", color: "blue", code: "ABCD2345" }));
  assert.equal(url.origin + url.pathname, `${table}/t/ABCD2345`);
  assert.equal(url.search, "", "the key is never part of what is sent to the server");
  const sent = new URLSearchParams(url.hash.slice(1));
  assert.deepEqual([sent.get("profile"), sent.get("name"), sent.get("color")], [KEY, "Iris & Co", "blue"]);
  assert.equal(new URL(buildConnectedTableUrl({ key: KEY, name: "Iris" })).pathname, "/");

  // --- talking to the table -------------------------------------------------------
  const key = await withFetch(() => [200, { key: KEY }], () => requestOnlineKey("token"));
  assert.equal(key.value, KEY);
  assert.deepEqual(key.calls, [{ url: `${table}/api/profile`, method: "POST", auth: "Bearer token", body: undefined }]);
  await withFetch(() => [200, { key: "nonsense" }], () => assert.rejects(requestOnlineKey("token"), isError("busy")));
  await withFetch(() => [401, {}], () => assert.rejects(requestOnlineKey("token"), isError("busy")));
  await withFetch(() => new Error("offline"), () => assert.rejects(requestOnlineKey("token"), isError("no-connection")));

  const second = "8d3c1f0e-5a4b-4c8d-9e2f-1a2b3c4d5e6f";
  const list = await withFetch(
    () => [200, { games: [waitingGame([me, null]), waitingGame([me, mate], second), { code: "??" }, null] }],
    () => listWaitingOnlineGames("token"),
  );
  assert.deepEqual(list.value, [
    { code: "ABCD2345", gameId: second, profileIdBySeat: [me, mate] },
    { code: "ABCD2345", gameId: GAME_ID, profileIdBySeat: [me, null] },
  ], "oldest first, and anything unreadable is left out");
  for (const bad of [{}, { games: [waitingGame([me, "wrong"])] }, { games: [waitingGame([])] }]) {
    await withFetch(() => [200, bad], () => assert.rejects(listWaitingOnlineGames("token"), isError("wrong-shape")));
  }
  const none = await withFetch(() => [200, {}], () => markOnlineGamesAdded("token", []));
  assert.equal(none.calls.length, 0);
  const mark = await withFetch(() => [200, {}], () => markOnlineGamesAdded("token", [GAME_ID]));
  assert.deepEqual(JSON.parse(mark.calls[0].body), { added: [GAME_ID] });

  // Re-read both sources when saving. The second result can be ahead of the
  // private queue if a player connected while a passcode prompt was open.
  for (const [expected, current, count, ok] of [
    [[], [], 0, true],
    [[], [], 1, false],
    [[], [me, null], 1, false],
    [[me, null], [me, null], 1, true],
    [[me, null], [me, null], 2, false],
    [[me, null], [me, mate], 2, false],
    [[me, mate], [mate, me], 2, false],
    [[me, mate], [me, mate], 2, true],
  ]) {
    const refreshed = await withFetch((url) => url === table + "/api/games"
      ? [200, { games: current.length ? [waitingGame(current)] : [] }]
      : [200, result(), { "X-Moonrakers-Linked": count ? "1" : "0", "X-Moonrakers-Linked-Count": String(count) }],
    () => confirmOnlineRoster("token", result(), me, expected));
    assert.equal(refreshed.value, ok, JSON.stringify({ expected, current, count }));
  }

  // --- games that come in by themselves -------------------------------------------
  const ai = await importOnce({ games: [entry([me, null])], results: { [GAME_ID]: result({ ai: { 1: "hard" } }) } });
  assert.deepEqual(ai.events, [["ai", me, 0, GAME_ID], ["mark", [GAME_ID]]], "AI crew games go to their own page only");
  assert.equal(ai.state.added, 1);

  const change = { seat: 0, turn: 2, mode: "ai", turnsPlayed: 1, prestige: 3, at: "2026-12-20T18:01:00.000Z" };
  const completed = result({
    names: ["Theo", "Iris"], concessions: [change], aiTurns: { 0: 1 },
    turns: [{ seat: 0, prestige: 3 }, { seat: 1, prestige: 6 }, { seat: 0, prestige: 7 }],
  });
  for (const links of [[me, mate], [mate, me]]) {
    const added = await importOnce({ games: [entry(links)], results: { [GAME_ID]: completed } });
    assert.deepEqual(added.events, [["save", links, []], ["mark", [GAME_ID]]],
      "a concession to AI stays ranked for both linked accounts without requesting a passcode");
  }
  const manualDropout = await importOnce({ games: [entry([null, me])], results: { [GAME_ID]: completed } });
  assert.equal(manualDropout.state.waiting.length, 1, "a conceded person still needs an identity if unlinked");
  assert.deepEqual(manualDropout.events, [["mark", []]]);
  const standIn = await importOnce({
    games: [entry([me, mate])], results: { [GAME_ID]: { ...completed,
      players: completed.players.map((p) => ({ ...p, aiTurns: 1 })),
    } },
  });
  assert.deepEqual(standIn.events, [["ai", me, 0, GAME_ID], ["mark", [GAME_ID]]],
    "independent AI cover in another seat still keeps the game out of rankings");
  const lastStanding = result({
    turns: [{ seat: 0, prestige: 3 }, { seat: 1, action: "base" }], winner: 1,
    concessions: [{ ...change, mode: "out" }], endReason: "last_standing",
  });
  lastStanding.turns[1].interrupted = true;
  for (const links of [[me, mate], [mate, me]]) {
    const added = await importOnce({ games: [entry(links)], results: { [GAME_ID]: lastStanding } });
    assert.deepEqual(added.events, [["save", links, []], ["mark", [GAME_ID]]]);
    assert.equal(added.state.added, 1);
  }
  const unlinked = await importOnce({ games: [entry([null, me])], results: { [GAME_ID]: lastStanding } });
  assert.equal(unlinked.state.waiting.length, 1, "a concession does not bypass seat approval");
  const replay = await importOnce({ games: [entry([me, mate])], results: { [GAME_ID]: lastStanding }, logged: [GAME_ID] });
  assert.deepEqual(replay.events, [["refresh", me], ["mark", [GAME_ID]]], "only refresh a previously registered win");
  const abandoned = result({ concessions: [change], ai: { 1: "hard" } });
  const skipped = await importOnce({ games: [entry([me, null])], results: { [GAME_ID]: abandoned } });
  assert.deepEqual(skipped.events, [["mark", [GAME_ID]]], "a bot-only finish is retired without a save");
  assert.equal(skipped.state.added, 0);

  const friends = await importOnce({
    games: [entry([me, mate])],
    results: { [GAME_ID]: result({ names: ["Somebody", "Nobody"] }) },
    needsPasscode: [mate],
  });
  assert.deepEqual(friends.events, [["save", [me, mate], []], ["mark", [GAME_ID]]],
    "two connected players need no names to match and no passcode");
  const reversed = await importOnce({
    games: [entry([mate, me])],
    results: { [GAME_ID]: result() },
    choices: { iris: me, theo: mate },
    needsPasscode: [mate],
  });
  assert.deepEqual(reversed.events, [["save", [mate, me], []], ["mark", [GAME_ID]]],
    "signed-in seats win over names and saved choices that point the other way");

  const twice = await importOnce({ games: [entry([me, mate])], results: { [GAME_ID]: result() }, logged: [GAME_ID] });
  assert.deepEqual(twice.events, [["refresh", me], ["mark", [GAME_ID]]], "a peer save is hydrated before acknowledgment");
  assert.equal(twice.state.added, 0);
  const delayed = await importOnce({
    games: [entry([me, null])], results: { [GAME_ID]: result() }, logged: [GAME_ID], linkedCount: 2,
  });
  assert.deepEqual(delayed.events, [["mark", []]], "a late connection is still being delivered, so hold the receipt");
  const pendingRefresh = await importOnce({
    games: [entry([me, mate])], results: { [GAME_ID]: result() }, refreshPending: true,
  });
  assert.deepEqual(pendingRefresh.events, [["save", [me, mate], []], ["mark", []]],
    "retain the host queue if refresh is interrupted after a successful save");
  assert.equal(pendingRefresh.state.added, 1);
  const late = await importOnce({
    games: [entry([me, null]), entry([me, profileId(4)]), entry([me, profileId(4)])],
    results: { [GAME_ID]: result({ firstSeat: 1, turns: [{ seat: 1, prestige: 10 }] }) },
  });
  assert.deepEqual(late.events, [["save", [me, profileId(4)], []], ["mark", [GAME_ID]]],
    "a late connection outside the directory is imported once by seat, regardless of start order");
  const alias = await importOnce({
    games: [entry([me, null])], choices: { theo: mate }, results: { [GAME_ID]: result() },
  });
  assert.deepEqual(alias.events, [["mark", []]], "neither an exact nickname nor a previous choice assigns an unlinked seat");
  assert.equal(alias.state.waiting.length, 1);

  const gone = await importOnce({ games: [entry([me, mate])] });
  assert.deepEqual(gone.events, [["mark", [GAME_ID]]], "a deleted table stops being offered");
  assert.equal(gone.state.added, 0);

  // --- games that have to wait ----------------------------------------------------
  const stranger = await importOnce({
    games: [entry([me, null])],
    results: { [GAME_ID]: result({ names: ["Iris", "Zed"] }) },
  });
  assert.deepEqual(stranger.events, [["mark", []]], "an unknown name is asked about, never guessed");
  assert.equal(stranger.state.waiting.length, 1);

  const guarded = await importOnce({
    games: [entry([me, null])],
    results: { [GAME_ID]: result() },
    needsPasscode: [mate],
  });
  assert.deepEqual(guarded.events, [["mark", []]], "a friend who did not connect still has their passcode asked");
  assert.equal(guarded.state.waiting.length, 1);

  const offline = await importOnce({ games: [entry([me, mate])], fetchError: new Error("offline") });
  assert.deepEqual(offline.events, [["mark", []]], "no signal loses nothing");

  console.log("online game import tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
