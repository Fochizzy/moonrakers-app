// No cookies, client bearer or caller-supplied ledger. A live Table must
// authenticate this exact game with a short-lived, single-use stats receipt.
const callback = "https://play.moonrakersapp.org/api/statistics";
const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const response = (status: number, body: object = { recorded: false }) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

type Environment = { url: string; serviceKey: string };

export async function recordTableStatistics(req: Request, env: Environment, request: typeof fetch): Promise<Response> {
  if (req.method !== "POST" || req.headers.has("Origin") || req.headers.has("Authorization")) return response(403);
  if (!env.url || !env.serviceKey) return response(503);
  if (Number(req.headers.get("content-length")) > 320) return response(413);
  const raw = await req.text().catch(() => "");
  if (raw.length > 320) return response(413);
  let body;
  try { body = JSON.parse(raw); } catch { return response(400); }
  if (!body || Object.keys(body).length !== 3 || typeof body.code !== "string" ||
      !/^[2-9A-HJKMNP-Z]{8}$/.test(body.code) || typeof body.gameId !== "string" ||
      !uuid.test(body.gameId) || typeof body.receipt !== "string" || !/^[a-f0-9]{64}$/.test(body.receipt)) {
    return response(400);
  }
  const { code, gameId, receipt } = body;
  try {
    const verified = await request(callback, {
      method: "POST", credentials: "omit", cache: "no-store", redirect: "error",
      signal: AbortSignal.timeout(12_000), headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, gameId, receipt }),
    });
    if (!verified.ok) return response(verified.status >= 500 ? 503 : 403);
    const data = await verified.text();
    if (data.length > 950_000) return response(413);
    const report = JSON.parse(data);
    if (report?.gameId !== gameId || report.stats?.v !== 1 || !Number.isInteger(report.firstSeat) ||
        typeof report.startedAt !== "string" || typeof report.finishedAt !== "string" ||
        Object.keys(report).sort().join() !== "finishedAt,firstSeat,gameId,startedAt,stats" ||
        Object.keys(report.stats).sort().join() !== "complete,decks,events,from,hazards,missions,negotiations,opening,seats,through,turns,v") {
      return response(422);
    }
    // Only this project receives the service credential. The procedure checks
    // every individual row and saves the complete set in one transaction.
    const saved = await request(env.url + "/rest/v1/rpc/record_table_statistics", {
      method: "POST", credentials: "omit", cache: "no-store", redirect: "error",
      signal: AbortSignal.timeout(40_000),
      headers: {
        "Content-Type": "application/json", apikey: env.serviceKey, Authorization: "Bearer " + env.serviceKey,
      },
      body: JSON.stringify({
        p_game_id: gameId, p_started: report.startedAt, p_finished: report.finishedAt,
        p_first_seat: report.firstSeat, p_stats: report.stats,
      }),
    });
    if (!saved.ok) return response(503);
    const ack = await saved.json();
    if (ack?.recorded !== true || ack.gameId !== gameId) return response(503);
    return response(200, { recorded: true, gameId });
  } catch {
    // Do not log private observations, credentials, receipts or database errors.
    return response(503);
  }
}
