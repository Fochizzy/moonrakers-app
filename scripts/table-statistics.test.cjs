// Synthetic callbacks only. No live network, accounts or service credentials.
const assert = require("node:assert/strict");
const { Request, Response, Headers } = globalThis;
require("./support/ts-require.cjs");
const { recordTableStatistics } = require("../supabase/functions/record-table-statistics/handler.ts");
const gameId = "11111111-2222-4333-8444-555555555555";
const body = { gameId, code: "ABCD2345", receipt: "2".repeat(64) };
const env = { url: "https://db.example", serviceKey: "private-fixture" };
const stats = {
  v: 1, from: 0, through: 1, seats: 2, complete: true, opening: [2, 1],
  turns: [[1, 1, 0, 2, 2]], decks: [[0, 0, { reactor: 1 }], [0, 1, {}]],
  hazards: [], missions: [], negotiations: [],
  events: [[1, "earn", 1, "", 1, "base:stay", false]],
};
const report = {
  gameId, firstSeat: 1, startedAt: "2026-01-01T00:00:00Z", finishedAt: "2026-01-01T00:01:00Z", stats,
};

async function run(input = body, options = {}) {
  const calls = [];
  const response = await recordTableStatistics(new Request("https://edge.example", {
    method: "POST", headers: options.headers, body: JSON.stringify(input),
  }), env, async (url, init) => {
    calls.push({ url, init });
    if (calls.length === 1) {
      return Response.json(options.report || report, { status: options.status || 200 });
    }
    return Response.json(options.ack || { gameId, recorded: true }, { status: options.rpcStatus || 200 });
  });
  for (const { init } of calls) {
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
  }
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
  const json = await response.json();
  assert.deepEqual(json, response.ok ? { recorded: true, gameId } : { recorded: false });
  return { calls, status: response.status };
}

async function main() {
  const result = await run();
  assert.equal(result.status, 200);
  const [table, rpc] = result.calls;
  assert.equal(result.calls.length, 2);
  assert.equal(table.url, "https://play.moonrakersapp.org/api/statistics");
  assert.deepEqual(JSON.parse(table.init.body), body);
  assert.equal(new Headers(table.init.headers).get("Authorization"), null);
  assert.ok(!JSON.stringify(table).includes(env.serviceKey));
  assert.equal(rpc.url, env.url + "/rest/v1/rpc/record_table_statistics");
  assert.equal(rpc.init.headers.apikey, env.serviceKey);
  assert.deepEqual(JSON.parse(rpc.init.body), {
    p_game_id: gameId, p_started: report.startedAt, p_finished: report.finishedAt,
    p_first_seat: 1, p_stats: stats,
  });
  for (const input of [{}, { ...body, receipt: "invalid" }, { ...body, stats }, { ...body, code: "../data" }]) {
    assert.equal((await run(input)).calls.length, 0);
  }
  for (const headers of [{ Origin: "https://example.test" }, { Authorization: "Bearer player" }]) {
    assert.equal((await run(body, { headers })).calls.length, 0);
  }
  for (const invalid of [{ ...report, gameId: "other" }, { ...report, profiles: [] },
    { ...report, stats: { ...stats, hand: [] } }]) {
    assert.equal((await run(body, { report: invalid })).calls.length, 1);
  }
  assert.equal((await run(body, { status: 403 })).calls.length, 1);
  assert.equal((await run(body, { rpcStatus: 500 })).status, 503);
  assert.equal((await run(body, { ack: { recorded: true, gameId: "different" } })).status, 503);
  console.log("Private reports require a Table receipt. No client payload, response leakage or false acknowledgement.");
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
