/** The one place that names the online table's host. */
export const ONLINE_TABLE_HOST = "play.moonrakersapp.org";
/** Its first address, still found in links people shared. It serves the same tables. */
export const FORMER_ONLINE_TABLE_HOST = "moonrakers-table.fochizzy.workers.dev";

export type OnlineGameLink = {
  code: string;
  /** Absent on a table's own link, which gives its latest finished game. */
  gameId: string | null;
};

const GAME_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
// The table's codes leave out 0, 1, I, L and O.
const TABLE_CODE_PATTERN = /^[2-9A-HJKMNP-Z]{8}$/;
const TABLE_HOSTS = [ONLINE_TABLE_HOST, FORMER_ONLINE_TABLE_HOST]
  .map((host) => host.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"))
  .join("|");
const TABLE_LINK_PATTERN = new RegExp(
  `^https://(?:${TABLE_HOSTS})/t/([2-9A-HJKMNP-Z]{8})/?(?:\\?([^#]*))?(?:#.*)?$`,
  "i",
);
const MAX_TEXT_LENGTH = 2000;

export function isOnlineTableCode(value: unknown): value is string {
  return typeof value === "string" && TABLE_CODE_PATTERN.test(value);
}

export function isOnlineGameId(value: unknown): value is string {
  return typeof value === "string" && GAME_ID_PATTERN.test(value);
}

/**
 * Reads the table link out of what was pasted, which may be a whole message.
 * Returns null for anything but an https link on one of the table's hosts with a
 * valid code and, when one is given, a valid game id.
 */
export function parseOnlineGameLink(text: string | null | undefined): OnlineGameLink | null {
  const pasted = String(text ?? "").trim();
  if (!pasted || pasted.length > MAX_TEXT_LENGTH) return null;

  const links = pasted.match(/https?:\/\/[^\s<>"']+/gi) ?? [];
  const [link, another] = links;
  // Two links leave no way to tell which game was meant.
  if (!link || another) return null;
  const match = TABLE_LINK_PATTERN.exec(link.replace(/[.,;:!)\]]+$/, ""));
  const code = match?.[1];
  if (!match || !code) return null;

  const gameIds = (match[2] ?? "")
    .split("&")
    .filter((part) => part.split("=")[0] === "game")
    .map((part) => part.slice("game=".length));
  if (gameIds.length > 1) return null;
  if (gameIds.length === 1 && !isOnlineGameId(gameIds[0])) return null;

  return { code: code.toUpperCase(), gameId: gameIds[0]?.toLowerCase() ?? null };
}

export function buildOnlineGameLink({ code, gameId }: OnlineGameLink) {
  return `https://${ONLINE_TABLE_HOST}/t/${code}${gameId ? `?game=${gameId}` : ""}`;
}

/** Opens a finished game move by move. */
export function buildOnlineReplayLink({ code, gameId }: { code: string; gameId: string }) {
  return `${buildOnlineGameLink({ code, gameId })}&replay=1`;
}

export function buildOnlineGameResultUrl({ code, gameId }: OnlineGameLink) {
  return `https://${ONLINE_TABLE_HOST}/t/${code}/result.json${gameId ? `?game=${gameId}` : ""}`;
}
