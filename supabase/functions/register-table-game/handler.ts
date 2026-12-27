import { buildCompletedGamePayload } from "@/lib/game-save/buildCompletedGamePayload";
import { mapOnlineGame } from "@/lib/online-game/mapOnlineGame";
import { isOnlineGameId, isOnlineTableCode, ONLINE_TABLE_HOST } from "@/lib/online-game/onlineGameLink";
import {
  fetchOnlineGameForImport,
  isAiCrewGame,
  isCompletedOnlineGame,
  OnlineGameError,
  readOnlineGameResult,
  type OnlineGameResult,
} from "@/lib/online-game/onlineGameResult";

type Environment = { url: string; anonKey: string; serviceKey: string };
const table = "https://" + ONLINE_TABLE_HOST;
const headers = {
  "Access-Control-Allow-Origin": "https://app.moonrakersapp.org",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const reject = (status: number, error = "Verification failed") =>
  Response.json({ error }, { status, headers });
const uuid = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value);
const validLinks = (value: unknown, result: OnlineGameResult): value is (string | null)[] => {
  if (!Array.isArray(value) || value.length !== result.players.length) return false;
  const connected = value.filter(uuid);
  return connected.length > 0 && new Set(connected).size === connected.length &&
    value.every((id, seat) => id === null || (uuid(id) && !result.players[seat]?.ai));
};

/**
 * The two modes have independent trust boundaries. A one-time receipt proves
 * a server delivery by a callback to Table. A player may retry a pending save
 * only after both Auth and Table verify the same signed-in session.
 */
export async function registerTableGame(req: Request, env: Environment, request: typeof fetch): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reject(405);
  if (!env.url || !env.serviceKey) return reject(503);
  if (Number(req.headers.get("content-length")) > 4096) return reject(413);
  const raw = await req.text().catch(() => "");
  if (raw.length > 4096) return reject(413);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return reject(400);
  }
  if (!body || Array.isArray(body) || typeof body !== "object") return reject(400);
  const { code, gameId, receipt, choices } = body;
  const background = Object.hasOwn(body, "receipt");
  if (!isOnlineTableCode(code) || !isOnlineGameId(gameId) || Object.keys(body).length !== 3) return reject(400);
  const authorization = req.headers.get("Authorization") ?? "";
  const fetchPrivate = (url: string, init: RequestInit, timeout = 10_000) => request(url, {
    ...init, redirect: "error", credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(timeout),
  });
  try {
    let profiles: unknown;
    let result: OnlineGameResult;
    let actor: string | null = null;
    if (background) {
      if (authorization || typeof receipt !== "string" || !/^[0-9a-f]{64}$/.test(receipt)) return reject(403);
      const verified = await fetchPrivate(table + "/api/registration", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, gameId, receipt }),
      });
      if (!verified.ok) return reject(verified.status >= 500 ? 503 : 403);
      const record = await verified.json();
      profiles = record?.profiles;
      result = readOnlineGameResult(record?.result, { code, gameId });
    } else {
      if (!env.anonKey || !/^Bearer [^\s]+$/.test(authorization)) return reject(401);
      if (!Array.isArray(choices) || choices.length < 2 || choices.length > 5) return reject(400);
      const auth = await fetchPrivate(env.url + "/auth/v1/user", { headers: { authorization, apikey: env.anonKey } });
      if (!auth.ok) return reject(401);
      const { id } = await auth.json();
      if (!uuid(id)) return reject(401);
      const waiting = await fetchPrivate(table + "/api/games", { headers: { authorization } });
      if (!waiting.ok) return reject(403);
      const queue = await waiting.json();
      const matches = Array.isArray(queue?.games) ? queue.games.filter(
        (row: { code: unknown; gameId: unknown }) => row?.code === code && row?.gameId === gameId,
      ) : [];
      if (matches.length !== 1) return reject(409);
      profiles = matches[0].profiles;
      if (!Array.isArray(profiles) || !profiles.includes(id) || profiles.length !== choices.length) return reject(403);
      const latest = await fetchOnlineGameForImport({ code, gameId }, request);
      if (latest.linkedCount !== profiles.filter(uuid).length) return reject(409);
      result = latest.result;
      actor = id;
    }

    if (!isCompletedOnlineGame(result) || !validLinks(profiles, result)) return reject(422);
    const ai = isAiCrewGame(result);
    const manual = !ai && profiles.includes(null);
    if (manual && !actor) return reject(409);
    if (!background && (choices as unknown[]).some((pick, seat) =>
      manual && profiles[seat] === null ? !uuid(pick) : pick !== null)) return reject(409);

    let payload = null;
    if (!ai) {
      const ids = profiles.map((id, seat) => id ?? (choices as string[])[seat]!);
      if (new Set(ids).size !== ids.length) return reject(409);
      const { game, winnerId } = mapOnlineGame(result, result.players.map(
        ({ seat, name }) => ({ id: ids[seat]!, name }),
      ));
      payload = {
        ...buildCompletedGamePayload({ hostProfileId: manual ? actor! : ids[0]!, activeGame: game, winnerId }),
        created_at: result.startedAt,
        finished_at: result.finishedAt,
      };
    }
    // The service key never crosses into Table or the response. The RPC
    // checks game-scoped approvals for every manual selection in its transaction.
    const response = await fetchPrivate(env.url + "/rest/v1/rpc/register_table_game", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: env.serviceKey,
        Authorization: "Bearer " + env.serviceKey,
      },
      body: JSON.stringify({
        p_result: result, p_profiles: profiles, p_payload: payload, p_actor: manual ? actor : null,
      }),
    }, 45_000);
    const saved = await response.json();
    if (!response.ok) {
      if (manual && saved?.code === "42501" && saved?.message === "Unlinked player passcode required") {
        return reject(403, "passcode_required");
      }
      return reject(503);
    }
    if (!uuid(saved?.gameId) || typeof saved.alreadyLogged !== "boolean") return reject(503);
    return Response.json(background
      ? { registered: true, gameId }
      : { gameId: saved.gameId, alreadyLogged: saved.alreadyLogged }, { headers });
  } catch (error) {
    if (error instanceof OnlineGameError && error.code !== "no-connection" && error.code !== "busy") return reject(422);
    return reject(503);
  }
}
