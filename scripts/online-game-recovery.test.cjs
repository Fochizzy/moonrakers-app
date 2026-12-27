// End-to-end import against in-memory Table, auth and database responses.
// No network access. PostgreSQL authorization and storage need separate testing.
const assert = require("node:assert/strict");
const { Headers, Request, Response } = globalThis;
const { GAME_ID, buildResult, profileId, withModules } = require("./support/online-game.cjs");
const { registerTableGame } = require("../supabase/functions/register-table-game/handler.ts");
const register = globalThis.__testTableArtifact ?? registerTableGame;
const env = { url: "https://db.example", anonKey: "anonymous", serviceKey: "service" };
const [iris, theo, guest, saved] = [0, 1, 2, 4].map(profileId);
const table = "https://play.moonrakersapp.org";
const game = { code: "ABCD2345", gameId: GAME_ID };
const result = buildResult({ names: ["Theo", "Iris"], firstSeat: 1, turns: [{ seat: 1, prestige: 10 }] });

async function main() {
  // Finished with both apps closed. Durable delivery is simulated by retaining
  // the queue across imports. A later link changes the formerly empty seat.
  const pending = new Set([iris]);
  const history = new Map();
  const hydrated = [];
  const refreshes = [];
  const state = { authSession: null, hydrateCloudSnapshot: (id) => hydrated.push(id) };
  let profiles = [iris, null];
  let commits = 0;
  let offline = false;
  let loseAck = true;
  const request = async (url, init) => {
    const token = new Headers(init.headers).get("Authorization")?.slice(7);
    if (offline) throw new Error("disconnected");
    if (url === table + "/api/registration") {
      assert.equal(state.authSession, null, "the app is closed");
      assert.ok(!token);
      return Response.json({ result, profiles });
    }
    if (url === env.url + "/rest/v1/rpc/register_table_game") {
      const { p_payload: payload, p_actor: actor, p_profiles: links } = JSON.parse(init.body);
      assert.equal(state.authSession, null);
      assert.equal(actor, null);
      assert.deepEqual(links, profiles);
      assert.equal(payload.client_game_id, GAME_ID);
      const alreadyLogged = history.has(GAME_ID);
      if (!alreadyLogged) {
        history.set(GAME_ID, payload);
        refreshes.push(...links);
        commits++;
      }
      return Response.json({ gameId: saved, alreadyLogged });
    }
    if (url === table + "/api/games") {
      if (init.method === "POST") {
        const { added } = JSON.parse(init.body);
        if (loseAck) {
          loseAck = false;
          throw new Error("lost acknowledgment");
        }
        if (added.includes(GAME_ID)) pending.delete(token);
        return Response.json({});
      }
      return Response.json({ games: pending.has(token) ? [{ ...game, profiles }] : [] });
    }
    if (url === table + "/t/" + game.code + "/result.json?game=" + GAME_ID) {
      return Response.json(result, { headers: {
        "X-Moonrakers-Linked": "1", "X-Moonrakers-Linked-Count": String(profiles.filter(Boolean).length),
      } });
    }
    throw new Error("Unexpected endpoint");
  };
  const supabase = {
    auth: { getSession: async () => ({ data: { session: {
      ...state.authSession, access_token: state.authSession.user.id,
    } } }) },
    from: () => {
      const q = {
        select: () => q,
        eq: (column, id) => ({ maybeSingle: async () => {
          const row = history.get(column === "id" ? GAME_ID : id);
          return { data: row
            ? { id: saved, host_profile_id: row.host_profile_id, game_participants: row.participants } : null };
        } }),
      };
      return q;
    },
    functions: { invoke: () => assert.fail("a saved game must only need hydration") },
    rpc: () => assert.fail("reopening must not need a password, save or rollup RPC"),
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = request;
  try {
    await withModules({
      "@/lib/supabase": { supabase },
      "@/store/useStore": { useStore: { getState: () => state } },
      "@/lib/cloud/loadHydratedCloudState": { loadHydratedCloudState: async (session) => session.user.id },
      "@/lib/app-status/store": { publishAppStatus: () => {} },
      "@/lib/cloud/analytics/reconcileStaleRollup": { markRollupPossiblyStale: () => {} },
      "@/lib/online-data/onlineGameLogs": {},
      "@/lib/online-data/useOnlineDataLink": {},
      "@/lib/ai-crew-games/aiCrewGamesStore": {},
    }, async () => {
      const { importOnlineGames, useOnlineImportStore } = require("@/lib/online-game/importOnlineGames");
      const reopen = (id) => {
        state.authSession = { user: { id } };
        return importOnlineGames({
          session: state.authSession, accessToken: id, me: { id, name: id === iris ? "Iris" : "Theo" },
          players: [{ id: guest, name: "Theo" }], groups: [],
        });
      };
      assert.equal(history.size, 0);
      await reopen(iris);
      assert.equal(useOnlineImportStore.getState().waiting.length, 1);
      assert.equal(history.size, 0, "do not guess a guest from an alias");
      offline = true;
      await assert.rejects(reopen(iris), { code: "no-connection" });
      assert.equal(useOnlineImportStore.getState().waiting.length, 1, "the pending decision survives a disconnect");
      offline = false;
      state.authSession = null;
      profiles = [iris, theo];
      pending.add(theo);
      for (const token of ["a", "b"]) {
        const response = await register(new Request("https://edge.example", {
          method: "POST", headers: { apikey: "public" },
          body: JSON.stringify({ ...game, receipt: token.repeat(64) }),
        }), env, request);
        assert.deepEqual(await response.json(), { registered: true, gameId: GAME_ID });
      }
      assert.equal(history.size, 1, "durable save finished while both apps were closed");
      assert.equal(commits, 1);
      assert.equal(pending.size, 2);
      const first = reopen(iris);
      assert.equal(first, reopen(iris), "focus plus resume shares one pending operation");
      await assert.rejects(first, { code: "no-connection" });
      assert.equal(pending.size, 2, "lost ack retains both pending rows");
      assert.equal(history.size, 1);
      assert.equal(history.get(GAME_ID).winner_profile_id, theo);
      assert.deepEqual(history.get(GAME_ID).participants.map((p) => p.profile_id), [theo, iris]);
      assert.deepEqual(refreshes, [iris, theo], "refresh every participant");
      assert.equal(useOnlineImportStore.getState().added, 0);
      await reopen(iris);
      assert.equal(useOnlineImportStore.getState().added, 0, "lost ack retry is not counted twice");
      assert.deepEqual([...pending], [theo]);
      // An authenticated reader can see other games. The id alone is no proof.
      const record = history.get(GAME_ID);
      const original = record.participants;
      const warn = console.warn;
      console.warn = () => {};
      try {
        for (const bad of [
          original.map((p) => ({ ...p, start_order: 1 - p.start_order })),
          original.map((p) => p.profile_id === theo ? { ...p, profile_id: guest } : p),
        ]) {
          record.participants = bad;
          await reopen(theo);
          assert.deepEqual([...pending], [theo], "never acknowledge a visible but mismatched roster");
        }
      } finally {
        record.participants = original;
        console.warn = warn;
      }
      await reopen(theo);
      assert.equal(useOnlineImportStore.getState().added, 0);
      assert.equal(pending.size, 0);
      assert.equal(commits, 1);
      assert.deepEqual(refreshes, [iris, theo], "the app did not repeat the server rollups");
      assert.deepEqual(hydrated, [iris, iris, theo], "both participants hydrate the same save on reopening");
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
  console.log("online-game-recovery.test.cjs passed");
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
