// Saving an online game goes through the hand-logged path, asks for the same
// passcodes, and never makes a second game out of one.
const assert = require("node:assert/strict");
const { GAME_ID, buildResult, profileId, withModules } = require("./support/online-game.cjs");
const { readOnlineGameResult } = require("@/lib/online-game/onlineGameResult");

const link = { code: "ABCD2345", gameId: GAME_ID };
const result = readOnlineGameResult(
  buildResult({ firstSeat: 1, turns: [{ seat: 1, prestige: 3, helpers: [[0, 1]] }, { seat: 0, prestige: 9 }] }),
  link,
);
const [host, mate] = [0, 1].map(profileId);
const groupId = "40000000-0000-4000-8000-000000000001";
const group = { id: groupId, name: "Friday", playerIds: [host, mate] };
const profileBySeat = [{ id: host, name: "Iris" }, { id: mate, name: "Theo" }];
const session = { user: { id: host } };

async function scenario({ saved = {}, authorized = false, saveError, saveErrorAlso, hydrateError, signOutDuringSave, upload, edge, current = true } = {}, run) {
  const calls = [];
  const state = {
    authSession: session,
    hydrateCloudSnapshot: (snapshot) => calls.push(["hydrate", snapshot]),
  };
  const supabase = {
    rpc: async (method, args) => {
      assert.equal(method, "save_online_game_upload");
      calls.push(["save", args]);
      if (signOutDuringSave) state.authSession = null;
      if (saveErrorAlso) Object.assign(saved, saveErrorAlso);
      if (saveError) return { error: saveError };
      if (upload?.alreadyLogged) saved[GAME_ID] = upload.gameId;
      return { data: upload ?? { gameId: profileId(6), alreadyLogged: false } };
    },
    auth: { getSession: async () => ({ data: { session: { ...session, access_token: "test-token" } } }) },
    functions: {
      invoke: async (name, options) => {
        calls.push(["edge", name, options.body]);
        if (edge?.data?.alreadyLogged) saved[GAME_ID] = edge.data.gameId;
        return edge;
      },
    },
    from(table) {
      assert.equal(table, "games");
      const filters = {};
      const query = {
        select: () => query,
        eq: (column, value) => { filters[column] = value; return query; },
        maybeSingle: async () => {
          const id = saved[filters.client_game_id];
          return { data: id ? { id, host_profile_id: mate, game_participants: [
            { profile_id: mate, start_order: 0 }, { profile_id: host, start_order: 1 },
          ] } : null, error: null };
        },
      };
      return query;
    },
  };
  await withModules({
    "@/lib/supabase": { supabase },
    "@/lib/online-game/onlineProfile": {
      confirmOnlineRoster: async (token, game, owner, links) => {
        calls.push(["confirm", token, game.gameId, owner, links]);
        return current;
      },
    },
    "@/lib/online-data/useOnlineDataLink": { noteOnlineDataSaved: (id) => calls.push(["note-log", id]) },
    "@/store/useStore": { useStore: { getState: () => state } },
    "@/lib/app-status/store": { publishAppStatus: (status) => calls.push(["status", status.state]) },
    "@/lib/cloud/analytics/reconcileStaleRollup": { markRollupPossiblyStale: () => calls.push(["stale"]) },
    "@/lib/cloud/loadHydratedCloudState": { loadHydratedCloudState: async () => {
      if (hydrateError) throw hydrateError;
      return "snapshot";
    } },
    "@/lib/cloud/sharedGroups": {
      isGroupFastSetupAuthorized: async (id) => { calls.push(["check-group", id]); return authorized; },
      authorizeSharedGroupForFastSetup: async (input) => { calls.push(["authorize-group", input]); },
    },
    "@/lib/game-save/refreshFinishedGameCloudState": {
      refreshFinishedGameCloudState: async (input) => {
        calls.push(["refresh", input]);
      },
    },
    "@/lib/game-save/saveCompletedGame": {
      saveCompletedGame: () => assert.fail("the ordinary save cannot retain Table timestamps"),
    },
  }, async () => {
    const file = require.resolve("@/lib/online-game/saveOnlineGame");
    delete require.cache[file];
    try {
      await run(require(file), calls);
    } finally {
      delete require.cache[file];
    }
  });
}

const named = (calls, name) => calls.filter((call) => call[0] === name);

async function main() {
  const everyone = new Set([mate]);
  const input = { session, result, profileBySeat, verifiedIds: everyone, groups: [], confirmedUnlinked: true };
  await scenario({}, async ({ saveOnlineGame }, calls) => {
    await assert.rejects(saveOnlineGame({ ...input, confirmedUnlinked: false }), /connected participants/);
    assert.equal(named(calls, "save").length, 0);
  });

  const queued = { ...input, profileIdBySeat: [host, mate] };
  await scenario({ authorized: true, edge: { data: { gameId: profileId(6), alreadyLogged: false } } }, async ({ saveOnlineGame }, calls) => {
    assert.equal((await saveOnlineGame({ ...queued, groups: [group] })).status, "saved");
    assert.deepEqual(named(calls, "confirm"), [["confirm", "test-token", GAME_ID, host, [host, mate]]]);
    assert.equal(named(calls, "save").length, 0);
    assert.equal(named(calls, "edge").length, 1);
    assert.equal(named(calls, "authorize-group").length, 0);
  });
  for (const choice of [queued, input, { ...queued, profileIdBySeat: [host, null] }]) {
    await scenario({ current: false }, async ({ saveOnlineGame }, calls) => {
      assert.equal((await saveOnlineGame(choice)).status, "roster-changed");
      assert.equal(named(calls, "save").length, 0);
      assert.equal(named(calls, "edge").length, 0);
    });
  }
  await scenario({}, async ({ saveOnlineGame }, calls) => {
    await assert.rejects(saveOnlineGame({ ...queued, profileIdBySeat: [mate, host] }), /connected participants/);
    await assert.rejects(saveOnlineGame({
      ...queued, profileIdBySeat: [host, null], groups: [group], verifiedIds: new Set(),
    }), /passcode/);
    assert.equal(named(calls, "save").length, 0);
  });
  const id = profileId(6);
  const edge = { data: { gameId: id, alreadyLogged: false } };
  await scenario({ edge }, async ({ saveOnlineGame }, calls) => {
    assert.deepEqual(await saveOnlineGame({ ...queued, verifiedIds: new Set() }), { status: "saved", gameId: id });
    assert.deepEqual(named(calls, "edge"), [["edge", "register-table-game", { ...link, choices: [null, null] }]]);
    assert.equal(named(calls, "save").length, 0);
    assert.equal(named(calls, "refresh").length, 0, "participant refresh is part of the server transaction");
    assert.deepEqual(named(calls, "hydrate"), [["hydrate", "snapshot"]]);
  });
  await scenario({ edge: { data: { gameId: id, alreadyLogged: true } } }, async ({ saveOnlineGame }, calls) => {
    const mixed = { ...queued, profileIdBySeat: [host, null] };
    await assert.rejects(saveOnlineGame({ ...mixed, verifiedIds: new Set() }), /passcode/);
    await assert.rejects(saveOnlineGame({ ...queued, profileIdBySeat: [mate, host] }), /connected participants/);
    assert.equal(named(calls, "edge").length, 0);
    assert.deepEqual(await saveOnlineGame(mixed), { status: "already-logged", gameId: id });
    assert.deepEqual(named(calls, "edge"), [["edge", "register-table-game", { ...link, choices: [null, mate] }]]);
    assert.deepEqual(named(calls, "hydrate"), [["hydrate", "snapshot"]]);
    assert.equal(named(calls, "save").length, 0);
  });
  for (const invalid of [{ error: new Error("not authorized") }, { data: {} }, { data: { gameId: id } }]) {
    await scenario({ edge: invalid }, async ({ saveOnlineGame }, calls) => {
      await assert.rejects(saveOnlineGame(queued), /could not be verified/);
      assert.equal(named(calls, "save").length, 0, "no fallback to the client-authored payload");
      assert.equal(named(calls, "refresh").length, 0);
    });
  }

  // --- a plain save ---------------------------------------------------------------
  await scenario({}, async ({ saveOnlineGame }, calls) => {
    assert.deepEqual(await saveOnlineGame(input), { status: "saved", gameId: id });
    const [, sent] = named(calls, "save")[0];
    assert.equal(sent.payload.host_profile_id, host);
    assert.equal(sent.payload.winner_profile_id, host);
    assert.equal(sent.payload.client_game_id, GAME_ID);
    assert.equal(sent.payload.group_id, null);
    assert.equal(sent.p_first_seat, 1);
    assert.equal(sent.p_log, null);
    assert.equal(sent.payload.created_at, result.startedAt);
    assert.equal(sent.payload.finished_at, result.finishedAt);
    assert.deepEqual(sent.payload.rounds.map(r => r.created_at), result.turns.map(t => t.at));
    assert.deepEqual(sent.payload.participants.map(p => p.profile_id), [mate, host]);
    assert.equal(named(calls, "refresh").length, 0, "refresh is part of the upload");
    assert.deepEqual(named(calls, "hydrate"), [["hydrate", "snapshot"]]);
    assert.deepEqual(named(calls, "status"), [["status", "success"]]);
  });

  // --- missions, dates, and rollups are in one transaction ---------------------------
  const log = { v: 1, from: 0, complete: true, missions: [], armory: [], gained: [], upgrades: [], cards: {} };
  const withLog = { ...input, result: { ...result, log } };
  await scenario({}, async ({ saveOnlineGame }, calls) => {
    assert.equal((await saveOnlineGame(withLog)).status, "saved");
    assert.deepEqual(named(calls, "save")[0][1].p_log, log);
    assert.deepEqual(named(calls, "note-log"), [["note-log", host]]);
  });
  await scenario({ saveError: new Error("log rejected") }, async ({ saveOnlineGame }, calls) => {
    await assert.rejects(saveOnlineGame(withLog), /log rejected/);
    assert.equal(named(calls, "save").length, 1);
    assert.equal(named(calls, "note-log").length, 0);
    assert.equal(named(calls, "status").length, 0);
  });
  await scenario({ upload: { gameId: id, alreadyLogged: true } }, async ({ saveOnlineGame }, calls) => {
    assert.deepEqual(await saveOnlineGame(withLog), { status: "already-logged", gameId: id });
    assert.equal(named(calls, "save").length, 1);
    assert.equal(named(calls, "refresh").length, 0);
  });
  await scenario({ upload: {} }, async ({ saveOnlineGame }) => {
    await assert.rejects(saveOnlineGame(withLog), /could not be confirmed/);
  });

  // --- the same game again, by anybody -----------------------------------------------
  await scenario({ saved: { [GAME_ID]: "first" } }, async ({ saveOnlineGame, findLoggedOnlineGame }, calls) => {
    assert.equal((await findLoggedOnlineGame(result, host, [host, mate])).gameId, "first");
    await assert.rejects(findLoggedOnlineGame(result, host, [mate, host]), /different players/);
    await assert.rejects(findLoggedOnlineGame(result, profileId(7)), /different players/);
    assert.deepEqual(await saveOnlineGame(input), { status: "already-logged", gameId: "first" });
    assert.equal(named(calls, "save").length, 0);
  });
  // A friend's save lands between the look and this save.
  const repeated = Object.assign(new Error("duplicate key"), { code: "23505" });
  await scenario({ saveError: repeated, saveErrorAlso: { [GAME_ID]: "theirs" } }, async ({ saveOnlineGame }) => {
    assert.deepEqual(await saveOnlineGame(input), { status: "already-logged", gameId: "theirs" });
  });
  await scenario({ saveError: repeated }, async ({ saveOnlineGame }) => {
    await assert.rejects(saveOnlineGame(input), /duplicate key/, "an unexplained conflict is an error");
  });

  // --- passcodes: the rules of starting a game --------------------------------------------
  const ask = (module, extra = {}) =>
    module.listPlayersNeedingPasscode({ profileId: host, playerIds: [host, mate], verifiedIds: new Set(), groups: [], ...extra });
  await scenario({}, async (module, calls) => {
    assert.deepEqual(await ask(module), [mate], "everyone but the person saving");
    assert.deepEqual(await ask(module, { profileIdBySeat: [host, mate] }), [], "linked players never need a passcode");
    assert.deepEqual(await ask(module, { profileIdBySeat: [host, null] }), [mate]);
    assert.deepEqual(await ask(module, { verifiedIds: everyone }), []);
    assert.deepEqual(await ask(module, { groups: [{ ...group, playerIds: [host, mate, profileId(2)] }] }), [mate]);
    assert.equal(named(calls, "check-group").length, 0, "a group with other players is no approval");
    assert.deepEqual(await ask(module, { groups: [group] }), [mate], "a group not yet verified still asks");
  });
  await scenario({ authorized: true }, async (module, calls) => {
    assert.deepEqual(await ask(module, { groups: [group] }), [mate], "saved groups cannot authorize an unlinked seat");
    await assert.rejects(module.saveOnlineGame({ ...input, verifiedIds: new Set(), groups: [group] }), /passcode/);
    assert.equal(named(calls, "save").length, 0);
    assert.equal(named(calls, "authorize-group").length, 0);
  });
  await scenario({}, async (module, calls) => {
    await module.saveOnlineGame({ ...input, groups: [group] });
    assert.equal(named(calls, "authorize-group").length, 0, "a single game must not grant permanent group access");
    assert.equal(named(calls, "save")[0][1].payload.group_id, groupId);
    assert.equal(named(calls, "save")[0][1].payload.group_name_snapshot, group.name);
  });
  // The server can require per-game approval only for a manual seat.
  await scenario({ saveError: new Error("Player authorization expired.") }, async ({ saveOnlineGame }, calls) => {
    assert.deepEqual(await saveOnlineGame(input), { status: "needs-passcodes", playerIds: [mate] });
    assert.equal(named(calls, "refresh").length, 0);
    assert.equal(named(calls, "authorize-group").length, 0);
  });
  const expired = { error: { context: { status: 403, json: async () => ({ error: "passcode_required" }) } } };
  await scenario({ edge: expired }, async ({ saveOnlineGame }, calls) => {
    await assert.rejects(saveOnlineGame(queued), /could not be verified/);
    assert.deepEqual(await saveOnlineGame({ ...queued, profileIdBySeat: [host, null] }),
      { status: "needs-passcodes", playerIds: [mate] });
    assert.equal(named(calls, "save").length, 0);
  });

  // --- after the save --------------------------------------------------------------------------
  const originalError = console.error;
  console.error = () => {};
  await scenario({ hydrateError: new Error("slow") }, async ({ saveOnlineGame }, calls) => {
    assert.deepEqual(await saveOnlineGame(input), { status: "saved", gameId: id, refreshPending: true },
      "a failed local hydration keeps the save and requests a retry");
    assert.equal(named(calls, "stale").length, 1);
    assert.equal(named(calls, "hydrate").length, 0);
    assert.deepEqual(named(calls, "status"), [["status", "success_with_warning"]]);
  });
  console.error = originalError;
  await scenario({ signOutDuringSave: true }, async ({ saveOnlineGame }, calls) => {
    assert.deepEqual(await saveOnlineGame(input), { status: "signed-out" });
    assert.equal(named(calls, "hydrate").length, 0, "one account's games never load into another");
  });

  // --- AI crew games cannot take this road -------------------------------------------------------
  await scenario({}, async ({ saveOnlineGame }, calls) => {
    const aiResult = readOnlineGameResult(buildResult({ ai: { 1: "hard" }, turns: [{ seat: 0, prestige: 10 }] }), link);
    await assert.rejects(saveOnlineGame({ ...input, result: aiResult }), /AI crew/);
    assert.deepEqual(calls, []);
  });
  console.log("online-game-save.test.cjs passed");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
