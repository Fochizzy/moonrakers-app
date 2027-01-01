import { PLAYER_COLOR_NAMES, type PlayerColorName } from "@/utils/playerColor";
import {
  buildOnlineGameResultUrl,
  isOnlineGameId,
  type OnlineGameLink,
} from "@/lib/online-game/onlineGameLink";
import { readOnlineDeckGrades, type OnlineDeckGrades } from "@/lib/online-game/onlineDeckGrades";
import { readOnlineGameLog, type OnlineGameLog } from "@/lib/online-game/onlineGameLog";

export type AiLevel = "easy" | "normal" | "hard";

export type OnlineGamePlayer = {
  seat: number;
  name: string;
  color: PlayerColorName;
  /** The seat started as AI crew. */
  ai: boolean;
  /** Turns the AI played for an absent person. */
  aiTurns: number;
  aiLevel: AiLevel | null;
  /**
   * Legendary crew. The table sends it beside `aiLevel: "hard"`, and it is saved
   * that way, so app versions that only know three levels can still open the game.
   */
  aiStrength?: "legend";
  finalPrestige: number;
  credits: number;
  netWorth: number;
  /** Final points, only in a two-player game over a set number of rounds. */
  points: number | null;
};

export type OnlineGameTurn = {
  n: number;
  seat: number;
  at: string;
  action: "success" | "fail" | "base";
  /** The game closed this turn without taking the listed action. */
  interrupted?: true;
  /** Official prizes for a settled head-to-head. Zero tallies earn no place. */
  contest?: { first: number | null; second: number | null };
  helpers: { seat: number; prestige: number }[];
  prestige: number;
  /** Prestige by seat number, for objectives scored this turn. */
  objectives: Record<string, number>;
  /** Prestige by seat number, really lost to hazards. */
  losses: Record<string, number>;
};

export type OnlineGameConcession = {
  seat: number;
  turn: number;
  mode: "out" | "ai";
  turnsPlayed: number;
  prestige: number;
  at: string;
};

export type OnlineGameResult = {
  kind: "moonrakers-table-result";
  v: 1;
  gameId: string;
  code: string;
  startedAt: string;
  finishedAt: string;
  target: 10 | 15;
  /** Set when the game was played over this many rounds and won on points. */
  rounds: 10 | 15 | null;
  winner: number;
  firstSeat: number;
  players: OnlineGamePlayer[];
  turns: OnlineGameTurn[];
  concessions?: OnlineGameConcession[];
  endReason?: "last_standing";
  /** Missions, assists and cards. Older games have none. */
  log?: OnlineGameLog;
  /** How good each deck was. Games with AI crew only. */
  decks?: OnlineDeckGrades;
};

export type OnlineGameErrorCode =
  | "not-a-link"
  | "not-finished"
  | "not-found"
  | "no-connection"
  | "busy"
  | "wrong-shape"
  | "totals-differ";

export const ONLINE_GAME_ERROR_MESSAGES: Record<OnlineGameErrorCode, string> = {
  "not-a-link": "That is not a Moonrakers game link. Copy the link shown at the end of an online game.",
  "not-finished": "That game is still being played. Come back when it is over.",
  "not-found": "That game could not be found. The link may be wrong, or the game may have expired.",
  "no-connection": "No connection. Check your internet and try again.",
  busy: "The online table is not answering right now. Try again in a minute.",
  "wrong-shape": "That game could not be read. Update the app and try again.",
  "totals-differ": "The turns in that game do not add up to its final score, so it was not logged.",
};

export class OnlineGameError extends Error {
  code: OnlineGameErrorCode;

  constructor(code: OnlineGameErrorCode) {
    super(ONLINE_GAME_ERROR_MESSAGES[code]);
    this.name = "OnlineGameError";
    this.code = code;
  }
}

/** Any AI play sends a game to the AI crew page and keeps it out of rankings. */
export function isAiCrewGame(result: Pick<OnlineGameResult, "players" | "concessions">) {
  // A permanent handoff is a dropout by the original human. Native AI and
  // temporary cover without a recorded concession still belong in AI Crew.
  return result.players.some((player, index) => player.ai || (player.aiTurns > 0 &&
    !result.concessions?.some((change) => change.seat === (player.seat ?? index) && change.mode === "ai")));
}

/** Last standing is a finish even below target. Never count a bot-only finish. */
export function isCompletedOnlineGame(result: {
  winner: number;
  players: OnlineGamePlayer[];
  concessions?: OnlineGameConcession[] | null;
  endReason?: OnlineGameResult["endReason"] | null;
}) {
  const active = result.players.filter(({ seat }) => !result.concessions?.some((entry) => entry.seat === seat));
  if (result.endReason === "last_standing") {
    return active.length === 1 && active[0]!.seat === result.winner && !active[0]!.ai &&
      result.concessions?.length === result.players.length - 1 && result.concessions.every(c => c.mode === "out");
  }
  return active.some(player => !player.ai);
}

const AI_LEVELS: readonly unknown[] = ["easy", "normal", "hard"];
const ACTIONS: readonly unknown[] = ["success", "fail", "base"];
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;
const MAX_AMOUNT = 999;
const MAX_TURNS = 1000;
const MAX_NAME_LENGTH = 40;

type Fields = Record<string, unknown>;

function check(condition: boolean): asserts condition {
  if (!condition) throw new OnlineGameError("wrong-shape");
}

function readFields(value: unknown): Fields {
  check(typeof value === "object" && value !== null && !Array.isArray(value));
  return value as Fields;
}

function readAmount(value: unknown, max = MAX_AMOUNT): number {
  check(typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max);
  return value;
}

function readDate(value: unknown): string {
  check(typeof value === "string" && ISO_DATE_PATTERN.test(value) && !Number.isNaN(Date.parse(value)));
  return value;
}

function readName(value: unknown): string {
  check(typeof value === "string");
  const name = value.trim();
  // eslint-disable-next-line no-control-regex
  check(name.length > 0 && name.length <= MAX_NAME_LENGTH && !/[\u0000-\u001f\u007f]/.test(name));
  return name;
}

function readPlayer(value: unknown, seat: number): OnlineGamePlayer {
  const raw = readFields(value);
  check(raw.seat === seat);
  check((PLAYER_COLOR_NAMES as readonly unknown[]).includes(raw.color));
  check(typeof raw.ai === "boolean");
  check(raw.ai ? AI_LEVELS.includes(raw.aiLevel) : raw.aiLevel == null);
  return {
    seat,
    name: readName(raw.name),
    color: raw.color as PlayerColorName,
    ai: raw.ai,
    aiTurns: readAmount(raw.aiTurns, MAX_TURNS),
    aiLevel: raw.ai ? (raw.aiLevel as AiLevel) : null,
    ...(raw.ai && raw.aiStrength === "legend" ? { aiStrength: "legend" as const } : {}),
    finalPrestige: readAmount(raw.finalPrestige),
    credits: readAmount(raw.credits),
    netWorth: readAmount(raw.netWorth, MAX_AMOUNT * 10),
    points: raw.points == null ? null : readAmount(raw.points, MAX_AMOUNT * 10),
  };
}

function readSeatAmounts(value: unknown, seats: number): Record<string, number> {
  const amounts: Record<string, number> = {};
  for (const [key, amount] of Object.entries(readFields(value))) {
    check(/^\d$/.test(key) && Number(key) < seats);
    const read = readAmount(amount);
    if (read > 0) amounts[key] = read;
  }
  return amounts;
}

function readTurn(value: unknown, index: number, seats: number): OnlineGameTurn {
  const raw = readFields(value);
  check(raw.n === index + 1);
  const seat = readAmount(raw.seat, seats - 1);
  check(ACTIONS.includes(raw.action));
  const action = raw.action as OnlineGameTurn["action"];
  check(raw.interrupted === undefined || (raw.interrupted === true && action !== "success"));
  check(Array.isArray(raw.helpers));
  const helpers = raw.helpers.map((entry) => {
    const helper = readFields(entry);
    return { seat: readAmount(helper.seat, seats - 1), prestige: readAmount(helper.prestige) };
  });
  const crew = [seat, ...helpers.map((helper) => helper.seat)];
  check(new Set(crew).size === crew.length);
  const prestige = readAmount(raw.prestige);
  if (action !== "success") {
    check(prestige === 0 && helpers.every((helper) => helper.prestige === 0));
  }
  const losses = readSeatAmounts(raw.losses, seats);
  if (action === "base") check(helpers.length === 0 && Object.keys(losses).length === 0);
  // Only the people on a contract can be hurt by it.
  check(Object.keys(losses).every((key) => crew.includes(Number(key))));
  let contest: OnlineGameTurn["contest"];
  if (raw.contest !== undefined) {
    check(action !== "base" && !raw.interrupted);
    const places = readFields(raw.contest);
    const first = places.first === null ? null : readAmount(places.first, seats - 1);
    const second = places.second === null ? null : readAmount(places.second, seats - 1);
    if (first === null) {
      check(second === null && action === "fail");
    } else {
      const prize = first === seat ? prestige : helpers.find(h => h.seat === first)?.prestige;
      check(action === "success" && (prize ?? 0) > 0);
      check(second === null || (second !== first && crew.includes(second)));
    }
    contest = { first, second };
  }
  return {
    n: index + 1,
    seat,
    at: readDate(raw.at),
    action,
    ...(raw.interrupted === true ? { interrupted: true as const } : {}),
    ...(contest && { contest }),
    helpers,
    prestige,
    objectives: readSeatAmounts(raw.objectives, seats),
    losses,
  };
}

function readConcessions(value: unknown, result: OnlineGameResult): OnlineGameConcession[] {
  if (value === undefined) return [];
  check(Array.isArray(value) && value.length <= result.players.length);
  const seen = new Set<number>();
  let lastAt = Date.parse(result.startedAt);
  return value.map((entry) => {
    const raw = readFields(entry);
    const seat = readAmount(raw.seat, result.players.length - 1);
    check(!seen.has(seat));
    seen.add(seat);
    const turn = readAmount(raw.turn, result.turns.length);
    check(turn > 0);
    const turnsPlayed = readAmount(raw.turnsPlayed, turn - 1);
    check(raw.mode === "out" || raw.mode === "ai");
    const at = readDate(raw.at);
    const time = Date.parse(at);
    check(time >= lastAt && time <= Date.parse(result.finishedAt));
    lastAt = time;
    return { seat, turn, mode: raw.mode, turnsPlayed, prestige: readAmount(raw.prestige), at };
  });
}

/** Everybody's prestige after each turn: gains, then losses, then objectives. */
export function runOnlineGamePrestige(
  result: Pick<OnlineGameResult, "players" | "turns">,
): number[][] {
  const totals = result.players.map(() => 0);
  const add = (seat: number, amount: number) => {
    totals[seat] = (totals[seat] ?? 0) + amount;
  };
  return result.turns.map((turn) => {
    add(turn.seat, turn.prestige);
    for (const helper of turn.helpers) add(helper.seat, helper.prestige);
    for (const [seat, amount] of Object.entries(turn.losses)) add(Number(seat), -amount);
    // A loss is what was really lost, so nobody can go below 0.
    if (totals.some((total) => total < 0)) throw new OnlineGameError("totals-differ");
    for (const [seat, amount] of Object.entries(turn.objectives)) add(Number(seat), amount);
    return [...totals];
  });
}

/** Rebuilds the result from checked fields only, or throws an OnlineGameError. */
export function readOnlineGameResult(value: unknown, link: OnlineGameLink): OnlineGameResult {
  const raw = readFields(value);
  check(raw.kind === "moonrakers-table-result" && raw.v === 1);
  check(isOnlineGameId(raw.gameId));
  const gameId = raw.gameId.toLowerCase();
  check(!link.gameId || link.gameId === gameId);
  check(raw.code === link.code);
  const startedAt = readDate(raw.startedAt);
  const finishedAt = readDate(raw.finishedAt);
  check(Date.parse(startedAt) <= Date.parse(finishedAt));
  check(raw.target === 10 || raw.target === 15);

  check(Array.isArray(raw.players) && raw.players.length >= 2 && raw.players.length <= 5);
  const players = raw.players.map(readPlayer);
  check(new Set(players.map((player) => player.color)).size === players.length);
  check(players.some((player) => !player.ai));

  const rounds = raw.rounds == null ? null : raw.target;
  check(rounds === null || (raw.rounds === rounds && players.length === 2));
  check(players.every((player) => (player.points === null) === (rounds === null)));

  check(Array.isArray(raw.turns) && raw.turns.length > 0 && raw.turns.length <= MAX_TURNS);
  const result: OnlineGameResult = {
    kind: "moonrakers-table-result",
    v: 1,
    gameId,
    code: link.code,
    startedAt,
    finishedAt,
    target: raw.target,
    rounds,
    winner: readAmount(raw.winner, players.length - 1),
    firstSeat: readAmount(raw.firstSeat, players.length - 1),
    players,
    turns: raw.turns.map((turn, index) => readTurn(turn, index, players.length)),
  };
  check(result.turns[0]?.seat === result.firstSeat);
  const concessions = readConcessions(raw.concessions, result);
  if (concessions.length) result.concessions = concessions;
  check(result.turns.every((turn) => !turn.interrupted || concessions.some((entry) => entry.turn <= turn.n)));
  const removed = new Set(concessions.filter((entry) => entry.mode === "out").map((entry) => entry.seat));
  const eligible = players.filter((player) => !removed.has(player.seat));
  const winner = players[result.winner];
  check(winner !== undefined && !removed.has(result.winner));
  if (raw.endReason != null) {
    check(raw.endReason === "last_standing" && eligible.length === 1 && rounds === null);
    result.endReason = raw.endReason;
  }
  // Compare the winner's score with the seats that were still in the game.
  check(
    rounds !== null
      ? eligible.every((player) => (player.points ?? 0) <= (winner.points ?? 0))
      : winner.finalPrestige >= result.target ||
          eligible.every((player) => player.finalPrestige <= winner.finalPrestige),
  );

  const final = runOnlineGamePrestige(result).at(-1) ?? [];
  if (players.some((player) => final[player.seat] !== player.finalPrestige)) {
    throw new OnlineGameError("totals-differ");
  }
  const log = readOnlineGameLog(raw.log, players.length);
  const decks = isAiCrewGame(result) ? readOnlineDeckGrades(raw.decks, players.length) : null;
  return { ...result, ...(log && { log }), ...(decks && { decks }) };
}

const FETCH_TIMEOUT_MS = 15_000;
const MAX_RESPONSE_LENGTH = 500_000;

export async function fetchOnlineGameResult(
  link: OnlineGameLink,
  fetchImpl: typeof fetch = fetch,
): Promise<OnlineGameResult> {
  return (await fetchOnlineGameForImport(link, fetchImpl)).result;
}

/** Keep the ownership hint outside the versioned, replayable game record.
 * Only an explicit zero allows manual selection without the caller's queue. */
export async function fetchOnlineGameForImport(
  link: OnlineGameLink,
  fetchImpl: typeof fetch = fetch,
): Promise<{ result: OnlineGameResult; confirmedUnlinked: boolean; linkedCount: number | null }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  let status: number;
  let text: string;
  let confirmedUnlinked: boolean;
  let linkedCount: number | null;
  try {
    const response = await fetchImpl(buildOnlineGameResultUrl(link), {
      headers: { Accept: "application/json" },
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });
    status = response.status;
    const count = response.headers?.get("X-Moonrakers-Linked-Count");
    linkedCount = count && /^[0-5]$/.test(count) ? Number(count) : null;
    confirmedUnlinked = response.headers?.get("X-Moonrakers-Linked") === "0" && linkedCount === 0;
    text = await response.text();
  } catch {
    throw new OnlineGameError("no-connection");
  } finally {
    clearTimeout(timeout);
  }

  if (status === 404) throw new OnlineGameError("not-found");
  if (status === 409) throw new OnlineGameError("not-finished");
  if (status === 429 || status >= 500) throw new OnlineGameError("busy");
  if (status !== 200 || text.length > MAX_RESPONSE_LENGTH) throw new OnlineGameError("wrong-shape");

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new OnlineGameError("wrong-shape");
  }
  const result = readOnlineGameResult(body, link);
  // Older tables also published games that finished entirely by AI.
  if (!isCompletedOnlineGame(result)) throw new OnlineGameError("not-found");
  return { result, confirmedUnlinked, linkedCount };
}
