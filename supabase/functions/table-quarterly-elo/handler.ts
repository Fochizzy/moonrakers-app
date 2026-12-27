// Only Table can redeem a fresh receipt. Seat bindings come from its callback
// and stay on the private side of the response.
const callback = "https://play.moonrakersapp.org/api/ratings";
const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const response = (status: number, body: object = { status: "error" }) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fields = (value: unknown, keys: string): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).sort().join() === keys;
const seatOf = (value: unknown, count: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value < count;

type Environment = { url: string; serviceKey: string };

export async function tableQuarterlyElo(req: Request, env: Environment, request: typeof fetch): Promise<Response> {
  if (req.method !== "POST" || ["Origin", "Authorization", "Cookie"].some(h => req.headers.has(h))) {
    return response(403);
  }
  if (!env.url || !env.serviceKey) return response(503);
  if (Number(req.headers.get("content-length")) > 320) return response(413);
  const raw = await req.text().catch(() => "");
  if (raw.length > 320) return response(413);
  let input: unknown;
  try { input = JSON.parse(raw); } catch { return response(400); }
  if (!fields(input, "code,gameId,receipt")) return response(400);
  const { code, gameId, receipt } = input;
  if (typeof code !== "string" || !/^[2-9A-HJKMNP-Z]{8}$/.test(code) ||
      typeof gameId !== "string" || !uuid.test(gameId) ||
      typeof receipt !== "string" || !/^[a-f0-9]{64}$/.test(receipt)) return response(400);
  try {
    const verified = await request(callback, {
      method: "POST", credentials: "omit", cache: "no-store", redirect: "error",
      headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(8_000),
      body: JSON.stringify({ code, gameId, receipt }),
    });
    if (!verified.ok) return response(verified.status === 403 ? 403 : 503);
    const proof: unknown = await verified.json();
    if (!fields(proof, "firstSeat,gameId,profiles") || proof.gameId !== gameId) return response(503);
    const { profiles, firstSeat } = proof;
    if (!Array.isArray(profiles) || profiles.length < 2 || profiles.length > 5 ||
        !seatOf(firstSeat, profiles.length)) return response(503);
    const linked = profiles.filter(id => id !== null);
    if (!linked.length || linked.some(id => typeof id !== "string" || !uuid.test(id)) ||
        new Set(linked).size !== linked.length) return response(503);

    const lookup = await request(env.url + "/rest/v1/rpc/table_quarterly_elo", {
      method: "POST", credentials: "omit", cache: "no-store", redirect: "error",
      headers: {
        "Content-Type": "application/json", apikey: env.serviceKey, Authorization: "Bearer " + env.serviceKey,
      },
      signal: AbortSignal.timeout(12_000),
      body: JSON.stringify({ p_game_id: gameId, p_profiles: profiles, p_first_seat: firstSeat }),
    });
    if (!lookup.ok) return response(503);
    const result: unknown = await lookup.json();
    if (fields(result, "status") && (result.status === "pending" || result.status === "unrated")) {
      return response(200, { gameId, status: result.status });
    }
    if (!fields(result, "quarter,rows,status") || result.status !== "ready" ||
        typeof result.quarter !== "string" || !/^Q[1-4] [0-9]{4}$/.test(result.quarter) ||
        !Array.isArray(result.rows) || !result.rows.length || result.rows.length > linked.length) return response(503);
    const seats = new Set<number>(), rows = [];
    for (const row of result.rows) {
      if (!fields(row, "delta,name,rating,seat")) return response(503);
      const { seat, name, rating, delta } = row;
      if (!seatOf(seat, profiles.length) || !profiles[seat] || seats.has(seat) ||
          !Number.isSafeInteger(rating) || !Number.isSafeInteger(delta) ||
          typeof name !== "string" || !name.trim() || name.length > 80 ||
          /[\p{Cc}]|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|[a-f0-9]{64}/iu.test(name) ||
          name.includes(env.serviceKey)) return response(503);
      seats.add(seat);
      rows.push({ seat, name, rating, delta });
    }
    return response(200, { gameId, status: "ready", quarter: result.quarter, rows });
  } catch {
    return response(503);
  }
}
