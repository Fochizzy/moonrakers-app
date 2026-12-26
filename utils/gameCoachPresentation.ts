import { groupRoundsByTurn, type Round } from "@/engine/gameEngine";
import { normalizeConcessions, normalizeTargetPrestige } from "@/engine/concessions";
import type {
  CoachInput,
  CoachReport,
  CoachStatus,
  CoachStep,
  RivalAssist,
  TurningPoint,
  TurningPointKind,
} from "@/utils/gameCoach";
import { getWinnerIdFromGame } from "@/utils/gameTotals";
import { isPlayableTurnMetaType } from "@/utils/headToHeadMission";
import { readFiniteNumber } from "@/utils/numbers";
import { hasMissingRoundByRoundDetail } from "@/utils/roundDetailAvailability";
import { normalizeReplayRounds } from "@/utils/roundReplay";

// Turns a saved game into the coach's input, and the coach's numbers into
// plain sentences. Pure, so every line a player reads can be tested.

/** Shared prestige worth less than this many points is not listed. */
export const MIN_RIVAL_GIFT = 3;
/** Fewer coachable games than this say little about a habit. */
export const MIN_PATTERN_GAMES = 5;
/** The across-games pattern reads the newest games up to this many. */
export const MAX_PATTERN_GAMES = 30;
/** How long after a game Home keeps offering its coach. */
export const RECENT_GAME_MS = 24 * 60 * 60 * 1000;

const MAX_TOTALS_GAP = 1;
/** A rival this close to the target is worth mentioning on a costly turn. */
const CLOSE_TO_TARGET = 3;
/** Another player must move this much more than the actor to be named too. */
const MIN_OTHER_LEAD = 3;

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as UnknownRecord)
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function cleanId(value: unknown): string {
  return String(value ?? "").trim();
}

export type NameOf = (playerId: string) => string;

/** What one turn recorded, in the terms a player would use for it. */
export type TurnFacts = {
  failures: number;
  shared: { toId: string; prestige: number }[];
};

export type CoachGame = {
  id: string;
  input: CoachInput;
  players: { id: string; name: string; color: string }[];
  winnerId: string | null;
  recordedTotals: Record<string, number>;
  facts: Record<string, TurnFacts>;
  /** Set when the coach cannot help, before any chances are worked out. */
  blocked: CoachStatus | null;
};

function readRows(game: UnknownRecord): unknown[] {
  const rounds = asArray(game.rounds);
  return rounds.length ? rounds : asArray(game.timeline);
}

function readFacts(rows: readonly unknown[]): Record<string, TurnFacts> {
  const facts: Record<string, TurnFacts> = {};
  for (const [main] of groupRoundsByTurn<Round>(normalizeReplayRounds(rows))) {
    if (!main || !isPlayableTurnMetaType(main.metaType)) continue;
    facts[main.id] = {
      failures: Math.max(0, main.failures),
      shared: Object.entries(main.assistPrestigeRecipients)
        .filter(([toId, prestige]) => toId !== main.playerId && prestige > 0)
        .map(([toId, prestige]) => ({ toId, prestige })),
    };
  }
  return facts;
}

/**
 * Maps a stored game, from the device or the cloud, to what the coach reads.
 * `directory` fills in names and colors the game did not keep.
 */
export function buildCoachGame(
  game: unknown,
  directory: readonly { id: string; name?: string; color?: string }[] = [],
): CoachGame {
  const source = asRecord(game);
  const rows = readRows(source);
  const totals = asRecord(source.totals);

  const seen = new Set<string>();
  const players = asArray(source.players).flatMap((entry) => {
    const player = asRecord(entry);
    const id = cleanId(player.id);
    if (!id || seen.has(id)) return [];
    seen.add(id);
    const known = directory.find((candidate) => cleanId(candidate.id) === id);
    return [{
      id,
      name: cleanId(player.name) || cleanId(known?.name) || "Unknown player",
      color: cleanId(player.color) || cleanId(known?.color),
      startOrder: readFiniteNumber(player.startOrder) ?? null,
    }];
  });

  const recordedTotals: Record<string, number> = {};
  for (const { id } of players) {
    const total = asRecord(totals[id]);
    const recorded = readFiniteNumber(total.totalPrestige) ?? readFiniteNumber(total.prestige);
    if (recorded !== undefined) recordedTotals[id] = recorded;
  }

  const winnerId = cleanId(getWinnerIdFromGame(source)) || null;
  const missingTurns = hasMissingRoundByRoundDetail(source);

  return {
    id: cleanId(source.id),
    input: {
      players: players.map(({ id, startOrder }) => ({ id, startOrder })),
      rounds: rows,
      targetPrestige: normalizeTargetPrestige(source.targetPrestige),
      winnerId,
      endReason: typeof source.endReason === "string" ? source.endReason : null,
      concessions: normalizeConcessions(source.concessions).map(({ playerId, turnsPlayed, order }) => ({
        playerId, turnsPlayed, order,
      })),
    },
    players: players.map(({ id, name, color }) => ({ id, name, color })),
    winnerId,
    recordedTotals,
    facts: readFacts(rows),
    blocked: !rows.length ? "no_turns" : missingTurns ? "no_turn_prestige" : null,
  };
}

export function makeNameOf(players: readonly { id: string; name: string }[]): NameOf {
  const names = new Map(players.map((player) => [player.id, player.name]));
  return (id) => names.get(id) ?? "Unknown player";
}

export function getBlockedMessage(status: CoachStatus): { message: string; hint: string } | null {
  switch (status) {
    case "no_turn_prestige":
      return {
        message: "This game was saved with final totals only, so its turns can't be coached.",
        hint: "Games tracked turn by turn in the app get a coach automatically.",
      };
    case "no_turns":
      return {
        message: "No turns were saved for this game, so there is nothing to coach.",
        hint: "Games tracked turn by turn in the app get a coach automatically.",
      };
    case "unsupported":
      return {
        message: "The coach needs a game with at least two players.",
        hint: "Pick another game to see how its win chances moved.",
      };
    default:
      return null;
  }
}

/** Players whose replayed total is more than 1 prestige from the saved one. */
export function findTotalsMismatch(game: CoachGame, report: CoachReport): string[] {
  const last = report.steps[report.steps.length - 1];
  if (!last) return [];
  return game.players
    .filter(({ id }) => {
      const recorded = game.recordedTotals[id];
      return recorded !== undefined && Math.abs((last.prestige[id] ?? 0) - recorded) > MAX_TOTALS_GAP;
    })
    .map(({ id }) => id);
}

/** Reasons to read this game's chances with extra care. */
export function buildCautions(game: CoachGame, report: CoachReport, nameOf: NameOf): string[] {
  const cautions: string[] = [];
  if (report.targetAssumed) {
    cautions.push(`No prestige target was saved for this game, so the coach assumes a race to ${report.target}.`);
  }
  const mismatched = findTotalsMismatch(game, report).map(nameOf);
  if (mismatched.length) {
    cautions.push(`The saved turns don't add up to the final prestige for ${joinNames(mismatched)}, so read these chances with care.`);
  }
  const past = report.playedPastTargetSteps;
  if (past.length) {
    const where = past.length === 1
      ? `on turn ${past[0]}`
      : `from turn ${past[0]}`;
    cautions.push(`The log looks off ${where}: someone had reached ${report.target} prestige, but play went on.`);
  }
  return cautions;
}

export function joinNames(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function toPercent(chance: number): number {
  return Math.round(Math.min(1, Math.max(0, chance)) * 100);
}

/** 0 and 100 are kept for decided games; a forecast never claims either. */
export function formatChance(chance: number, final = false): string {
  const percent = toPercent(chance);
  if (!final && percent === 0) return "under 1%";
  if (!final && percent === 100) return "over 99%";
  return `${percent}%`;
}

/** "a 34-point", "an 8-point", "an 11-point". */
function pointsPhrase(points: number): string {
  const article = points === 8 || points === 11 || points === 18 || (points >= 80 && points < 90)
    ? "an"
    : "a";
  return `${article} ${points}-point`;
}

function describeMove(from: number, to: number, final: boolean) {
  const points = toPercent(to) - toPercent(from);
  if (points === 0) return { points, text: `about the same at ${formatChance(to, final)}` };
  const range = `${formatChance(from)} to ${formatChance(to, final)}`;
  return { points, text: `${range}, ${pointsPhrase(Math.abs(points))} ${points < 0 ? "drop" : "gain"}` };
}

/** "lost 2 prestige", "failed a contract and gained no prestige". */
export function describeTurnAction(
  before: CoachStep,
  after: CoachStep,
  facts: TurnFacts | undefined,
  nameOf: NameOf,
): string {
  const actorId = after.actorId ?? "";
  const gain = (after.prestige[actorId] ?? 0) - (before.prestige[actorId] ?? 0);
  const result = gain < 0
    ? `lost ${-gain} prestige`
    : gain === 0 ? "gained no prestige" : `gained ${gain} prestige`;
  const failures = facts?.failures ?? 0;
  const failed = failures === 1 ? "failed a contract" : `failed ${failures} contracts`;
  const own = failures > 0 ? `${failed} ${gain > 0 ? "but" : "and"} ${result}` : result;

  const shared = facts?.shared ?? [];
  if (!shared.length) return own;
  const gifts = shared.map(({ toId, prestige }) => `${prestige} with ${nameOf(toId)}`);
  return `${own}${failures > 0 ? "," : ""} and shared ${joinNames(gifts)}`;
}

/** Prestige other players lost on this turn, such as on a shared mission. */
function describeOtherLosses(before: CoachStep, after: CoachStep, nameOf: NameOf): string {
  const losses = Object.keys(after.prestige)
    .filter((id) => id !== after.actorId)
    .map((id) => ({ id, change: (after.prestige[id] ?? 0) - (before.prestige[id] ?? 0) }))
    .filter(({ change }) => change < 0)
    .map(({ id, change }) => `${nameOf(id)} lost ${-change}`);
  return losses.length ? ` ${joinNames(losses)} prestige.` : "";
}

export function describeTurn(
  stepNumber: number,
  report: CoachReport,
  game: CoachGame,
  nameOf: NameOf,
): string {
  const after = report.steps[stepNumber];
  const before = report.steps[stepNumber - 1];
  if (!after) return "";
  if (!before || !after.actorId) {
    return "Before the first turn, only turn order separates the players.";
  }
  const facts = after.turnId ? game.facts[after.turnId] : undefined;
  return `${nameOf(after.actorId)} ${describeTurnAction(before, after, facts, nameOf)}.${describeOtherLosses(before, after, nameOf)}`;
}

/** Why a turn that still scored could cost so much: a rival close to winning. */
function describeThreat(after: CoachStep, target: number, nameOf: NameOf): string {
  if (after.final) return "";
  const [rival] = Object.keys(after.chances)
    .filter((id) => id !== after.actorId)
    .sort((a, b) => (after.chances[b] ?? 0) - (after.chances[a] ?? 0));
  const needed = rival ? target - (after.prestige[rival] ?? 0) : 0;
  return rival && needed > 0 && needed <= CLOSE_TO_TARGET
    ? ` ${nameOf(rival)} needed only ${needed} more to win.`
    : "";
}

/**
 * One line for "What decided it". Names the player who took the turn, and
 * also whoever it moved clearly more, such as the player who was shared with.
 */
export function describeTurningPoint(
  point: TurningPoint,
  report: CoachReport,
  game: CoachGame,
  nameOf: NameOf,
): string {
  const before = report.steps[point.step - 1];
  const after = report.steps[point.step];
  if (!before || !after) return "";

  const actor = describeMove(point.before, point.after, after.final);
  const text = `Turn ${point.step}: ${describeTurn(point.step, report, game, nameOf)} Win chance ${actor.text}.`;

  const [other] = game.players
    .filter(({ id }) => id !== point.actorId)
    .map(({ id }) => ({ id, ...describeMove(before.chances[id] ?? 0, after.chances[id] ?? 0, after.final) }))
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  if (other && Math.abs(other.points) >= Math.abs(actor.points) + MIN_OTHER_LEAD) {
    return `${text} ${nameOf(other.id)} moved from ${other.text}.`;
  }
  return point.cost > 0 ? text + describeThreat(after, report.target, nameOf) : text;
}

export type MarkedTurn = { badge: string; side: "lost" | "won"; point: TurningPoint };

/** The game's deciding turns, badged 1 to 3 when costly and A to C when they gained. */
export function markDecidingTurns(report: CoachReport): MarkedTurn[] {
  return [
    ...report.gameTurningPoints.map((point, index) => ({
      badge: String(index + 1), side: "lost" as const, point,
    })),
    ...report.gameBigTurns.map((point, index) => ({
      badge: String.fromCharCode(65 + index), side: "won" as const, point,
    })),
  ];
}

export function selectRivalAssists(report: CoachReport): RivalAssist[] {
  return report.rivalAssists.filter((assist) => assist.gift >= MIN_RIVAL_GIFT);
}

export function describeRivalAssist(
  assist: RivalAssist,
  winnerId: string | null,
  nameOf: NameOf,
): string {
  const to = nameOf(assist.toId);
  const outcome = !winnerId
    ? ""
    : assist.toWinner
      ? ` ${to} went on to win.`
      : ` ${to} did not win.`;
  return `Turn ${assist.step}: ${nameOf(assist.fromId)} shared ${assist.prestige} prestige with ${to}, worth about ${Math.round(assist.gift)} points of win chance to ${to}.${outcome}`;
}

/** The player whose costliest turns open first: you, else the runner-up. */
export function pickCoachPlayer(
  game: CoachGame,
  report: CoachReport,
  signedInPlayerId?: string | null,
): string | null {
  const own = game.players.find(({ id }) => id === signedInPlayerId);
  if (own) return own.id;
  const last = report.steps[report.steps.length - 1];
  const [runnerUp] = game.players
    .filter(({ id }) => id !== game.winnerId)
    .sort((a, b) => (last?.prestige[b.id] ?? 0) - (last?.prestige[a.id] ?? 0));
  return runnerUp?.id ?? game.players[0]?.id ?? null;
}

/** Turn numbers to label under the chart, always ending on the last one. */
export function buildTurnTicks(lastTurn: number, maxTicks = 5): number[] {
  if (lastTurn <= 0) return [0];
  const step = [1, 2, 5, 10, 20, 25, 50, 100].find((size) => lastTurn / size <= maxTicks) ?? lastTurn;
  const ticks = [0];
  for (let tick = step; tick <= lastTurn - step * 0.6; tick += step) ticks.push(tick);
  ticks.push(lastTurn);
  return ticks;
}

/** Spread end labels so none overlap, keeping them inside the plot. */
export function spreadLabels(
  wanted: readonly number[],
  gap: number,
  top: number,
  bottom: number,
): number[] {
  const order = wanted
    .map((y, index) => ({ y, index }))
    .sort((a, b) => a.y - b.y || a.index - b.index);
  const placed: number[] = [];
  for (const { y } of order) {
    const above = placed[placed.length - 1];
    placed.push(Math.max(Math.min(bottom, Math.max(top, y)), above === undefined ? top : above + gap));
  }
  let limit = bottom;
  for (let i = placed.length - 1; i >= 0; i -= 1) {
    const y = Math.min(placed[i] ?? limit, limit);
    placed[i] = y;
    limit = y - gap;
  }
  const result = wanted.map(() => 0);
  order.forEach(({ index }, i) => { result[index] = placed[i] ?? 0; });
  return result;
}

/** Lift badges that would cover an earlier one, so every badge can be read. */
export function stackBadges(points: readonly { x: number; y: number }[], gap: number): number[] {
  const placed: { x: number; y: number }[] = [];
  for (const point of points) {
    let y = point.y;
    const covers = () => placed.some((other) => Math.hypot(other.x - point.x, other.y - y) < gap - 1);
    // Upward first; a badge already at the top goes down instead.
    const direction = point.y > gap * points.length ? -1 : 1;
    while (covers()) y += direction;
    placed.push({ x: point.x, y });
  }
  return placed.map(({ y }) => y);
}

// ---------------------------------------------------------------------------
// Across games

type CostlyKind = Exclude<TurningPointKind, "big_turn">;

const PATTERN_LABELS: Record<CostlyKind, string> = {
  failed_contract: "Failed contracts",
  lost_prestige: "Lost prestige",
  no_prestige: "Turns with no prestige",
  shared_prestige: "Shared prestige",
  slow_turn: "Slow scoring turns",
};

export type CoachPattern = {
  games: number;
  turns: number;
  rows: { kind: CostlyKind; label: string; count: number; percent: number }[];
};

/** Counts what a player's costliest turns were. Null below the game minimum. */
export function buildCoachPattern(
  reports: readonly CoachReport[],
  playerId: string,
): CoachPattern | null {
  const own = reports.filter(
    (report) => report.status === "ready" && playerId in report.turningPoints,
  );
  if (own.length < MIN_PATTERN_GAMES) return null;

  const points = own.flatMap((report) => report.turningPoints[playerId] ?? []);
  const rows = (Object.keys(PATTERN_LABELS) as CostlyKind[])
    .map((kind) => {
      const count = points.filter((point) => point.kind === kind).length;
      return {
        kind,
        label: PATTERN_LABELS[kind],
        count,
        percent: points.length ? Math.round((100 * count) / points.length) : 0,
      };
    })
    .sort((a, b) => b.count - a.count);
  return { games: own.length, turns: points.length, rows };
}

/** One sentence naming the most common kind, or a tie. */
export function describePattern(pattern: CoachPattern, name: string): string {
  const best = pattern.rows[0]?.count ?? 0;
  if (!best) return `No turn cost ${name} much win chance in these ${pattern.games} games.`;
  const top = pattern.rows.filter((row) => row.count === best).map((row) => row.label.toLowerCase());
  return `${name}'s costliest turns were most often ${joinNames(top)}: ${best} of ${pattern.turns}${top.length > 1 ? " each" : ""}, across ${pattern.games} games.`;
}

/** Newest first, and only games that could have a coach at all. */
export function selectPatternGames<T>(games: readonly T[], playerId: string): T[] {
  if (!playerId) return [];
  const playedAt = (game: T) => readFiniteNumber(asRecord(game).createdAt) ?? 0;
  return games
    .filter((game) => {
      const source = asRecord(game);
      return asArray(source.players).some((player) => cleanId(asRecord(player).id) === playerId) &&
        readRows(source).length > 0 &&
        !hasMissingRoundByRoundDetail(source);
    })
    .sort((a, b) => playedAt(b) - playedAt(a))
    .slice(0, MAX_PATTERN_GAMES);
}

/** The newest game if it was played in the last day, for the link on Home. */
export function findRecentGame<T extends { id?: string; createdAt?: number }>(
  games: readonly T[],
  now: number,
): T | null {
  let newest: T | null = null;
  for (const game of games) {
    const playedAt = game.createdAt ?? 0;
    if (!game.id || now - playedAt > RECENT_GAME_MS) continue;
    if (!newest || playedAt > (newest.createdAt ?? 0)) newest = game;
  }
  return newest;
}
