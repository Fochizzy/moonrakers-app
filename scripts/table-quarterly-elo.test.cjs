// All exchanges below use a local function. There are no accounts or network requests.
const assert = require("node:assert/strict");
const { Request, Response } = globalThis;
require("./support/ts-require.cjs");
const { tableQuarterlyElo } = require("../supabase/functions/table-quarterly-elo/handler.ts");
const gameId = "11111111-2222-4333-8444-555555555555";
const body = { code: "ABCD2345", gameId, receipt: "a".repeat(64) };
const env = { url: "https://db.example", serviceKey: "private-fixture" };
const profiles = ["22222222-2222-4333-8444-555555555555", null, "33333333-2222-4333-8444-555555555555"];
const proof = { gameId, profiles, firstSeat: 2 };
const row = { seat: 0, name: "Fochizzy", rating: 113, delta: -5 };
const other = { seat: 2, name: "Player Two", rating: -11, delta: 3 };
const ready = { status: "ready", quarter: "Q4 2026", rows: [other, row] };

async function run(o = {}) {
  const calls = [];
  const response = await tableQuarterlyElo(new Request("https://edge.example", {
    method: o.method || "POST", headers: o.headers,
    body: o.method === "GET" ? undefined : o.raw ?? JSON.stringify(o.body ?? body),
  }), o.env ?? env, async (url, init) => {
    calls.push({ url, init });
    if (calls.length === 1) {
      if (o.spent?.has(body.receipt)) return new Response(null, { status: 403 });
      o.spent?.add(body.receipt);
      return Response.json(o.proof ?? proof, { status: o.callbackStatus ?? 200 });
    }
    if (o.throw) throw new Error(env.serviceKey);
    return Response.json(o.result ?? ready, { status: o.rpcStatus ?? 200 });
  });
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
  for (const { init } of calls) {
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    assert.equal(init.cache, "no-store");
    assert.equal(init.method, "POST");
    assert.ok(init.signal);
  }
  const raw = await response.text();
  for (const secret of [env.serviceKey, body.receipt, ...profiles.filter(Boolean)]) assert.ok(!raw.includes(secret));
  const json = JSON.parse(raw);
  if (!response.ok) assert.deepEqual(json, { status: "error" });
  return { calls, status: response.status, json };
}

async function main() {
  const spent = new Set();
  const saved = await run({ spent });
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.json, { gameId, ...ready });
  assert.equal(saved.calls.length, 2);
  const [table, rpc] = saved.calls;
  assert.equal(table.url, "https://play.moonrakersapp.org/api/ratings");
  assert.deepEqual(JSON.parse(table.init.body), body);
  assert.deepEqual(Object.keys(table.init.headers), ["Content-Type"]);
  assert.equal(rpc.url, env.url + "/rest/v1/rpc/table_quarterly_elo");
  assert.equal(rpc.init.headers.apikey, env.serviceKey);
  assert.equal(rpc.init.headers.Authorization, "Bearer " + env.serviceKey);
  assert.deepEqual(JSON.parse(rpc.init.body), { p_game_id: gameId, p_profiles: profiles, p_first_seat: 2 });
  const replay = await run({ spent });
  assert.equal(replay.status, 403);
  assert.equal(replay.calls.length, 1);
  for (const result of [{ status: "pending" }, { status: "unrated" }, { ...ready, rows: [row] }]) {
    assert.deepEqual((await run({ result })).json, { gameId, ...result });
  }
  for (const input of [{}, { ...body, profiles }, { ...body, code: "BAD" },
    { ...body, gameId: "../" }, { ...body, receipt: "expired" }]) {
    assert.equal((await run({ body: input })).calls.length, 0);
  }
  for (const options of [{ method: "GET" }, { raw: "{" }, { raw: "x".repeat(321) },
    { env: { ...env, serviceKey: "" } }, { headers: { Origin: "https://example.test" } },
    { headers: { Cookie: "session=test" } }, { headers: { Authorization: "Bearer player" } }]) {
    assert.equal((await run(options)).calls.length, 0);
  }
  for (const invalid of [{ ...proof, gameId: profiles[0] }, { ...proof, receipt: body.receipt },
    { ...proof, firstSeat: 3 }, { ...proof, firstSeat: 1.5 }, { ...proof, profiles: [null, null, null] },
    { ...proof, profiles: [profiles[0], null, profiles[0]] }, { ...proof, profiles: ["unknown", null, null] }]) {
    const denied = await run({ proof: invalid });
    assert.equal(denied.calls.length, 1);
    assert.equal(denied.status, 503);
  }
  for (const rows of [[], [row, row], [{ ...row, seat: 1 }], [{ ...row, seat: 3 }],
    [{ ...row, name: profiles[0] }], [{ ...row, name: body.receipt }], [{ ...row, name: env.serviceKey }],
    [{ ...row, name: "unsafe\nname" }], [{ ...row, rating: 0.1 }], [{ ...row, delta: "0" }],
    [{ ...row, profile: profiles[0] }]]) {
    assert.equal((await run({ result: { ...ready, rows } })).status, 503);
  }
  for (const result of [{ status: "pending", rows: [row] }, { ...ready, quarter: "Q5 2026" },
    { ...ready, profiles }, { status: "invalid" }]) {
    assert.equal((await run({ result })).status, 503);
  }
  for (const options of [{ rpcStatus: 500 }, { callbackStatus: 500 }, { throw: true }]) {
    assert.equal((await run(options)).status, 503);
  }
  console.log("Quarterly Elo requires a fresh Table receipt. Only linked seat names, ratings and deltas are returned.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
