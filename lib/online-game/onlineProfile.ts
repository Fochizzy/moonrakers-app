import {
  isOnlineGameId,
  isOnlineTableCode,
  ONLINE_TABLE_HOST,
  type OnlineGameLink,
} from "@/lib/online-game/onlineGameLink";
import { linkedProfilesForGame, sameSeatLinks } from "@/lib/online-game/matchOnlinePlayers";
import { fetchOnlineGameForImport, OnlineGameError, type OnlineGameResult } from "@/lib/online-game/onlineGameResult";
import type { PlayerColorName } from "@/utils/playerColor";

/** A finished game the online table keeps for this account until it is added. */
export type WaitingOnlineGame = OnlineGameLink & {
  gameId: string;
  /** The connected app account in each seat, or null. */
  profileIdBySeat: (string | null)[];
};

const API = `https://${ONLINE_TABLE_HOST}/api`;
const TIMEOUT_MS = 15_000;
const KEY_PATTERN = /^[0-9a-f-]{36}\.[\w-]{32}$/;
const PROFILE_ID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** The table checks this account's own sign-in, so nobody can ask for another's. */
async function askTable(path: string, accessToken: string, init: RequestInit = {}): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let status: number;
  let body: unknown = null;
  try {
    const response = await fetch(`${API}${path}`, {
      ...init,
      headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      signal: controller.signal,
    });
    status = response.status;
    body = await response.json().catch(() => null);
  } catch {
    throw new OnlineGameError("no-connection");
  } finally {
    clearTimeout(timeout);
  }
  if (status !== 200) throw new OnlineGameError("busy");
  return body;
}

type ComboRow = {scope:"all"|"yours"|"ai"; pair:string; games:number; flights:number; successful:number; bothUsed:number; gameRates:number};
type ComboPage = {requested:number; tables:ComboRow[][]; failed:number; next:string | null};

export async function getOnlineComboSample(accessToken:string) {
  const sample = {profile:true,requested:0,tables:[] as ComboRow[][],failed:0};
  let after = "";
  for (;;) {
    const page = await askTable("/profile-combos" + (after ? "?after=" + encodeURIComponent(after) : ""),accessToken) as ComboPage;
    if (!page || !Array.isArray(page.tables) || !Number.isSafeInteger(page.requested) || !Number.isSafeInteger(page.failed))
      throw new OnlineGameError("busy");
    sample.requested += page.requested;
    sample.tables.push(...page.tables);
    sample.failed += page.failed;
    if (!page.next) return sample;
    if (!isOnlineTableCode(page.next) || page.next <= after) throw new OnlineGameError("busy");
    after = page.next;
  }
}

/** Makes this device's key for the table. Each device gets its own. */
export async function requestOnlineKey(accessToken: string): Promise<string> {
  const body = (await askTable("/profile", accessToken, { method: "POST" })) as { key?: unknown } | null;
  if (typeof body?.key !== "string" || !KEY_PATTERN.test(body.key)) throw new OnlineGameError("busy");
  return body.key;
}

function readWaitingGame(value: unknown): WaitingOnlineGame[] {
  const raw = (value ?? {}) as Record<string, unknown>;
  const { code, gameId, profiles } = raw;
  if (!isOnlineTableCode(code) || !isOnlineGameId(gameId)) return [];
  // A malformed linked ID cannot safely be treated as an unlinked seat.
  if (!Array.isArray(profiles) || profiles.length < 2 || profiles.length > 5 ||
    profiles.some((id) => id !== null && (typeof id !== "string" || !PROFILE_ID_PATTERN.test(id)))) {
    throw new OnlineGameError("wrong-shape");
  }
  return [{ code, gameId, profileIdBySeat: profiles }];
}

/** Oldest first, so ratings follow the order the games were played in. */
export async function listWaitingOnlineGames(accessToken: string): Promise<WaitingOnlineGame[]> {
  const body = (await askTable("/games", accessToken)) as { games?: unknown } | null;
  if (!Array.isArray(body?.games)) throw new OnlineGameError("wrong-shape");
  return body.games.flatMap(readWaitingGame).reverse();
}

/** Recheck the private seat map, then compare against the newest Table count.
 * A late link can reach the public result before this account's queue. */
export async function confirmOnlineRoster(
  accessToken: string,
  result: OnlineGameResult,
  profileId: string,
  expected: readonly (string | null)[],
) {
  const current = linkedProfilesForGame(await listWaitingOnlineGames(accessToken), result, profileId);
  if (!sameSeatLinks(expected, current)) return false;
  const { linkedCount, confirmedUnlinked } = await fetchOnlineGameForImport(result);
  return current.length ? linkedCount === current.filter(Boolean).length : confirmedUnlinked;
}

/** Tells the table these games are in the app, so it stops offering them. */
export async function markOnlineGamesAdded(accessToken: string, gameIds: string[]) {
  if (gameIds.length) {
    await askTable("/games", accessToken, { method: "POST", body: JSON.stringify({ added: gameIds }) });
  }
}

/** The table code a visitor came from; anything else is ignored. */
export function readTableCode(back: string | null | undefined): string | null {
  const code = /^\/t\/([^/?#]+)$/.exec(back ?? "")?.[1];
  return isOnlineTableCode(code) ? code : null;
}

/**
 * The online table, already connected. The key travels after "#", which a
 * browser keeps to itself.
 */
export function buildConnectedTableUrl(input: {
  key: string;
  name: string;
  color?: PlayerColorName | null;
  code?: string | null;
}) {
  const details = [
    `profile=${encodeURIComponent(input.key)}`,
    `name=${encodeURIComponent(input.name)}`,
    ...(input.color ? [`color=${input.color}`] : []),
  ].join("&");
  return `https://${ONLINE_TABLE_HOST}/${input.code ? `t/${input.code}` : ""}#${details}`;
}
