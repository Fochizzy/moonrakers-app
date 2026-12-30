// These same checks run against the source and the isolated Edge bundle.
// All Auth, Table and registration RPC responses are synthetic.
const assert = require("node:assert/strict");
const { Headers, Request, Response } = globalThis;
const { GAME_ID, buildResult, profileId } = require("./support/online-game.cjs");
const { registerTableGame } = require("../supabase/functions/register-table-game/handler.ts");

const [owner, player, guest, foreign, saved] = [0, 1, 2, 3, 4].map(profileId);
const game = { gameId: GAME_ID, code: "ABCD2345" };
const env = { url: "https://db.example", anonKey: "anonymous", serviceKey: "service" };
const table = "https://play.moonrakersapp.org";
const delivery = { ...game, receipt: "a".repeat(64) };
const manual = { ...game, choices: [null, null, guest] };
const canonical = (extra = {}) => buildResult({
  names: ["Player", "Owner", "Owner"], firstSeat: 2, turns: [{ seat: 2, prestige: 10 }], ...extra,
});
const register = globalThis.__testTableArtifact ?? registerTableGame;

async function attempt(body = delivery, {
  caller, profiles = [owner, player, guest], source = canonical(), active = true,
  count = profiles.filter(Boolean).length, queued = true, approved = true, stored, failCommit,
} = {}) {
  const calls = [];
  let rpc;
  const req = new Request("https://edge.example", {
    method: "POST", headers: { apikey: "public", ...(caller ? { authorization: "Bearer session" } : {}) },
    body: JSON.stringify(body),
  });
  const reply = await register(req, env, async (url, init) => {
    const headers = new Headers(init.headers);
    const data = init.body && JSON.parse(init.body);
    calls.push({ url, redirect: init.redirect, authorization: headers.get("authorization"), key: headers.get("apikey") });
    if (url === table + "/api/registration") {
      if (!active || data?.code !== game.code || data?.gameId !== GAME_ID || data?.receipt !== delivery.receipt) {
        return Response.json({}, { status: 403 });
      }
      return Response.json({ profiles, result: source });
    }
    if (url === env.url + "/auth/v1/user") return Response.json({ id: caller });
    if (url === table + "/api/games") {
      return Response.json({ games: queued ? [{ ...game, profiles }] : [] });
    }
    if (url === table + "/t/" + game.code + "/result.json?game=" + GAME_ID) {
      return Response.json(source, { headers: { "X-Moonrakers-Linked-Count": String(count) } });
    }
    if (url === env.url + "/rest/v1/rpc/register_table_game") {
      rpc = data;
      if (failCommit) return Response.json({}, { status: 500 });
      if (!approved) return Response.json({
        code: "42501", message: "Unlinked player passcode required",
      }, { status: 403 });
      const alreadyLogged = stored?.has(GAME_ID) ?? false;
      if (!alreadyLogged) stored?.set(GAME_ID, rpc);
      return Response.json({ gameId: saved, alreadyLogged });
    }
    throw new Error("Unexpected destination");
  });
  const data = await reply.json();
  assert.ok(calls.every((c) => c.redirect === "error"));
  for (const c of calls) {
    if (c.url === env.url + "/rest/v1/rpc/register_table_game") {
      assert.ok(c.key === env.serviceKey && c.authorization === "Bearer " + env.serviceKey);
    } else if (c.url === env.url + "/auth/v1/user") {
      assert.ok(c.key === env.anonKey && c.authorization === "Bearer session");
    } else if (c.url === table + "/api/games") {
      assert.ok(!c.key && c.authorization === "Bearer session");
    } else {
      assert.ok(!c.key && !c.authorization, "no credentials go to a result or receipt callback");
    }
  }
  assert.ok(!JSON.stringify(data).includes(delivery.receipt) && !JSON.stringify(data).includes(env.serviceKey));
  return { status: reply.status, data, calls, rpc };
}

async function main() {
  // No open app, signed-in client, or user bearer participates in this request.
  const stored = new Map();
  const first = await attempt(delivery, { stored });
  assert.equal(first.status, 200);
  assert.deepEqual(first.data, { registered: true, gameId: GAME_ID });
  assert.deepEqual(first.calls.map(({ url }) => url), [table + "/api/registration", env.url + "/rest/v1/rpc/register_table_game"]);
  const { p_result: result, p_actor: actor, p_profiles: profiles, p_payload: payload } = stored.get(GAME_ID);
  assert.equal(actor, null);
  assert.deepEqual(profiles, [owner, player, guest]);
  assert.equal(payload.host_profile_id, owner);
  assert.equal(payload.created_at, result.startedAt);
  assert.equal(payload.finished_at, result.finishedAt);
  assert.equal(payload.rounds[0].created_at, result.turns[0].at);
  assert.equal(payload.winner_profile_id, guest);
  assert.deepEqual(payload.participants.map((p) => p.profile_id), [guest, owner, player]);
  assert.equal((await attempt(delivery, { stored })).status, 200);
  assert.equal(stored.size, 1, "delivery retry can acknowledge an existing save");
  assert.equal((await attempt(delivery, { failCommit: true })).data.registered, undefined);
  const change = { seat: 0, turn: 2, mode: "ai", turnsPlayed: 1, prestige: 3, at: "2026-12-20T18:01:00.000Z" };
  const plays = { firstSeat: 0, turns: [{ seat: 0, prestige: 3 }, { seat: 1, prestige: 10 }] };
  for (const extra of [
    { ai: { 1: "hard" } }, { aiTurns: { 1: 1 } }, { ...plays, concessions: [change], aiTurns: { 1: 1 } },
  ]) {
    const seats = extra.ai ? [owner, null, guest] : [owner, player, guest];
    const ai = await attempt(delivery, { source: canonical(extra), profiles: seats });
    assert.equal(ai.status, 200);
    assert.deepEqual(ai.rpc.p_profiles, seats);
    assert.equal(ai.rpc.p_payload, null);
    assert.equal(ai.rpc.p_actor, null);
  }
  const out = await attempt(delivery, {
    source: canonical({ ...plays, concessions: [{ ...change, mode: "out" }] }),
  });
  assert.equal(out.status, 200);
  assert.equal(out.rpc.p_payload.participants[0].concession_order, 1);
  const last = canonical({
    firstSeat: 0, winner: 1, endReason: "last_standing", target: 15,
    turns: [{ seat: 0, prestige: 3 }, { seat: 1, action: "base" }],
    concessions: [{ ...change, mode: "out" }, { ...change, seat: 2, mode: "out", turnsPlayed: 0, prestige: 0 }],
  });
  last.turns[1].interrupted = true;
  for (const [body, opts] of [[delivery, {}], [manual, { caller: player, profiles: [owner, player, null] }]]) {
    const win = await attempt(body, { ...opts, source: last });
    assert.equal(win.status, 200);
    assert.equal(win.rpc.p_payload.end_reason, "last_standing");
    assert.equal(win.rpc.p_payload.winner_profile_id, player);
    assert.equal(win.rpc.p_payload.target_prestige, 15);
    assert.equal(win.rpc.p_payload.rounds.length, 1, "no fictitious turn for an interruption");
    assert.deepEqual(win.rpc.p_payload.participants.map(p => p.concession_order ?? null), [1, null, 2]);
  }
  // The AI can win the replay. The human who left keeps only their own
  // prestige, and the best remaining human wins the ranked result.
  const replacement = canonical({
    firstSeat: 0, aiTurns: { 0: 1 }, concessions: [change],
    turns: [{ seat: 0, prestige: 3 }, { seat: 1, prestige: 6 }, { seat: 2, prestige: 2 }, { seat: 0, prestige: 7 }],
  });
  assert.equal(replacement.winner, 0);
  const ranked = await attempt(delivery, { source: replacement });
  assert.equal(ranked.status, 200);
  assert.equal(ranked.rpc.p_actor, null);
  assert.deepEqual(ranked.rpc.p_profiles, [owner, player, guest]);
  assert.equal(ranked.rpc.p_payload.winner_profile_id, player);
  const firstSeat = ranked.rpc.p_payload.participants[0];
  assert.equal(firstSeat.profile_id, owner);
  assert.equal(firstSeat.concession_order, 1);
  assert.equal(firstSeat.conceded_after_round, 1);
  assert.equal(firstSeat.total_prestige, 3);
  assert.ok(!ranked.rpc.p_payload.rounds.some((round) => round.participant_id === owner && round.prestige === 7));
  assert.equal(ranked.rpc.p_result.players[0].finalPrestige, 10, "the original result stays intact");
  for (const [body, options] of [
    [game], [{ ...game, receipt: "bad" }], [delivery, { active: false }],
    [delivery, { caller: owner }], [{ ...delivery, choices: manual.choices }],
    [delivery, { source: canonical({ gameId: foreign }) }], [delivery, { source: canonical({ code: "ZZZZ2345" }) }],
    [delivery, { profiles: [owner, player, null] }], [delivery, { profiles: [owner, owner, guest] }],
    [delivery, { source: canonical({ ai: { 1: "easy" } }) }],
    [delivery, { source: canonical({ endReason: "last_standing" }) }],
    [delivery, { source: { ...last, winner: 0 } }],
    [delivery, { source: { ...last, endReason: "abandoned" } }],
    [manual], [manual, { caller: foreign }], [manual, { caller: owner, queued: false }],
    [manual, { caller: owner }], [manual, { caller: owner, profiles: [owner, player, null], count: 3 }],
    [{ ...game, choices: [null, null, player] }, { caller: owner, profiles: [owner, player, null] }],
    [{ ...game, choices: [player, null, null] }, { caller: owner }],
  ]) {
    const denied = await attempt(body, options);
    assert.ok(denied.status >= 400);
    assert.equal(denied.rpc, undefined);
  }
  const mixed = { caller: player, profiles: [owner, player, null] };
  const denied = await attempt(manual, { ...mixed, approved: false });
  assert.equal(denied.status, 403);
  assert.deepEqual(denied.data, { error: "passcode_required" });
  const approved = await attempt(manual, mixed);
  assert.deepEqual(approved.data, { gameId: saved, alreadyLogged: false });
  assert.deepEqual(approved.rpc.p_profiles, mixed.profiles);
  assert.equal(approved.rpc.p_actor, player);
  assert.equal(approved.rpc.p_payload.host_profile_id, player);
  assert.equal(approved.rpc.p_payload.participants[0].profile_id, guest);
  const retry = await attempt({ ...game, choices: [null, null, null] }, { caller: player, stored });
  assert.equal(retry.status, 200);
  assert.deepEqual(retry.data, { gameId: saved, alreadyLogged: true });
  assert.equal(retry.rpc.p_actor, null);
  assert.equal(retry.rpc.p_payload.host_profile_id, owner);
  console.log("online-game-registration.test.cjs passed");
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
