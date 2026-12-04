// Target prestige, concessions and how a game ends.
//
// Everything here is pure so the game screen, the save payload and the tests
// share one definition of "who is still playing" and "who won".

import { isPlayableTurnMetaType } from "@/utils/headToHeadMission";

export const MIN_TARGET_PRESTIGE = 1;
export const MAX_TARGET_PRESTIGE = 99;
export const TARGET_PRESTIGE_PRESETS = [8, 10, 12, 15] as const;

export type ConcessionReason = "conceded" | "left_table";

export type GameEndReason = "played_out" | "called" | "last_standing";

export type GameConcession = {
  playerId: string;
  /** 1 for the first player to concede, 2 for the next, and so on. */
  order: number;
  /** How many of their own turns the player had taken when they conceded. */
  turnsPlayed: number;
  /** Their total prestige at the moment they conceded. */
  prestigeAtConcession: number;
  reason: ConcessionReason;
  createdAt: number;
};

type PlayerRef = { id: string };

type RoundRef = {
  id?: string;
  playerId: string;
  metaType?: string | null;
  createdAt?: number;
};

type TotalsRef = Record<string, { totalPrestige?: number; score?: number } | undefined>;

function n(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function normalizeTargetPrestige(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Math.floor(Number(value));
  if (!Number.isFinite(parsed)) return null;
  if (parsed < MIN_TARGET_PRESTIGE || parsed > MAX_TARGET_PRESTIGE) return null;
  return parsed;
}

export function clampTargetPrestige(value: number): number {
  return Math.min(
    MAX_TARGET_PRESTIGE,
    Math.max(MIN_TARGET_PRESTIGE, Math.floor(n(value)) || MIN_TARGET_PRESTIGE),
  );
}

export function normalizeConcessions(value: unknown): GameConcession[] {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();
  const normalized: GameConcession[] = [];

  for (const raw of value) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const record = raw as Record<string, unknown>;
    const playerId = String(record.playerId ?? "").trim();
    if (!playerId || seen.has(playerId)) continue;
    seen.add(playerId);

    normalized.push({
      playerId,
      order: 0,
      turnsPlayed: Math.max(0, Math.floor(n(record.turnsPlayed))),
      prestigeAtConcession: n(record.prestigeAtConcession),
      reason: record.reason === "left_table" ? "left_table" : "conceded",
      createdAt: n(record.createdAt),
    });
  }

  // Order is positional, so it always runs 1..k with no gaps whatever was stored.
  return normalized
    .map((concession, index) => ({ concession, index }))
    .sort((a, b) => (a.concession.createdAt - b.concession.createdAt) || (a.index - b.index))
    .map(({ concession }, index) => ({ ...concession, order: index + 1 }));
}

export function normalizeGameEndReason(value: unknown): GameEndReason | null {
  return value === "played_out" || value === "called" || value === "last_standing"
    ? value
    : null;
}

export function getConcededPlayerIds(concessions: GameConcession[] | null | undefined): Set<string> {
  return new Set((concessions ?? []).map((concession) => concession.playerId));
}

export function getActivePlayerIds(
  players: PlayerRef[],
  concessions: GameConcession[] | null | undefined,
): string[] {
  const conceded = getConcededPlayerIds(concessions);
  return players.map((player) => player.id).filter((id) => !conceded.has(id));
}

export function isPlayerConceded(
  playerId: string | null | undefined,
  concessions: GameConcession[] | null | undefined,
): boolean {
  if (!playerId) return false;
  return getConcededPlayerIds(concessions).has(playerId);
}

/**
 * The seat after `currentIndex` that still has an active player, wrapping
 * around the table. Returns `currentIndex` when nobody else is active.
 */
export function getNextActiveTurnIndex(
  currentIndex: number,
  playerIds: string[],
  concededIds: Set<string>,
): number {
  const count = playerIds.length;
  if (count <= 0) return 0;
  const start = ((Math.floor(n(currentIndex)) % count) + count) % count;

  for (let step = 1; step <= count; step += 1) {
    const index = (start + step) % count;
    const playerId = playerIds[index];
    if (playerId && !concededIds.has(playerId)) return index;
  }

  return start;
}

/** The seat itself if it is active, otherwise the next active seat. */
export function resolveActiveTurnIndex(
  currentIndex: number,
  playerIds: string[],
  concededIds: Set<string>,
): number {
  const count = playerIds.length;
  if (count <= 0) return 0;
  const index = ((Math.floor(n(currentIndex)) % count) + count) % count;
  const playerId = playerIds[index];
  if (playerId && !concededIds.has(playerId)) return index;
  return getNextActiveTurnIndex(index, playerIds, concededIds);
}

export function countTurnsPlayed(rounds: RoundRef[], playerId: string): number {
  return rounds.filter(
    (round) => round.playerId === playerId && isPlayableTurnMetaType(round.metaType),
  ).length;
}

function prestigeOf(totals: TotalsRef, playerId: string): number {
  return n(totals[playerId]?.totalPrestige);
}

function scoreOf(totals: TotalsRef, playerId: string): number {
  return n(totals[playerId]?.score);
}

/** Most prestige first, then score, then seat order: the leaderboard's ordering. */
function rankPlayerIds(playerIds: string[], totals: TotalsRef): string[] {
  return playerIds
    .map((id, seat) => ({ id, seat }))
    .sort(
      (a, b) =>
        prestigeOf(totals, b.id) - prestigeOf(totals, a.id) ||
        scoreOf(totals, b.id) - scoreOf(totals, a.id) ||
        a.seat - b.seat,
    )
    .map((entry) => entry.id);
}

export type TargetWinReason = "active_turn" | "only_player" | "most_prestige";

export type TargetOutcome = {
  winnerId: string;
  /** Every active player at or above the target, winner first. */
  reachedPlayerIds: string[];
  reason: TargetWinReason;
};

/**
 * Whether the end-of-turn totals end the game, and who wins.
 *
 * 1. The player whose turn it is, if they reached the target.
 * 2. Otherwise the one player who reached it.
 * 3. Otherwise the player with the most prestige among those who reached it.
 *
 * Players who conceded are ignored. Returns null while nobody has reached the
 * target, and always when the game has no target.
 */
export function resolveTargetOutcome(input: {
  targetPrestige: number | null | undefined;
  totals: TotalsRef;
  activePlayerIds: string[];
  turnPlayerId: string | null | undefined;
}): TargetOutcome | null {
  const target = normalizeTargetPrestige(input.targetPrestige);
  if (target === null) return null;

  const reached = rankPlayerIds(
    input.activePlayerIds.filter((id) => prestigeOf(input.totals, id) >= target),
    input.totals,
  );

  if (!reached.length) return null;

  if (input.turnPlayerId && reached.includes(input.turnPlayerId)) {
    return {
      winnerId: input.turnPlayerId,
      reachedPlayerIds: [
        input.turnPlayerId,
        ...reached.filter((id) => id !== input.turnPlayerId),
      ],
      reason: "active_turn",
    };
  }

  return {
    winnerId: reached[0]!,
    reachedPlayerIds: reached,
    reason: reached.length === 1 ? "only_player" : "most_prestige",
  };
}

export type CalledGameStandings = {
  /** Active players, leader first. */
  ranking: string[];
  /** The active players tied for the lead; one entry when there is a clear leader. */
  leaderIds: string[];
};

/**
 * Standings for a table that calls the game. Ties are on prestige alone, so
 * the table picks between tied leaders rather than score settling it.
 */
export function resolveCalledGameStandings(input: {
  totals: TotalsRef;
  activePlayerIds: string[];
}): CalledGameStandings {
  const ranking = rankPlayerIds(input.activePlayerIds, input.totals);
  const leader = ranking[0];
  if (!leader) return { ranking, leaderIds: [] };
  const best = prestigeOf(input.totals, leader);
  return {
    ranking,
    leaderIds: ranking.filter((id) => prestigeOf(input.totals, id) === best),
  };
}

/** A game can be called only once every active player has taken a turn. */
export function canCallGame(input: {
  rounds: RoundRef[];
  activePlayerIds: string[];
}): boolean {
  if (input.activePlayerIds.length < 2) return false;
  return input.activePlayerIds.every((id) => countTurnsPlayed(input.rounds, id) > 0);
}

export function buildConcession(input: {
  playerId: string;
  rounds: RoundRef[];
  totals: TotalsRef;
  existing: GameConcession[];
  reason: ConcessionReason;
  now?: () => number;
}): GameConcession {
  return {
    playerId: input.playerId,
    order: input.existing.length + 1,
    turnsPlayed: countTurnsPlayed(input.rounds, input.playerId),
    prestigeAtConcession: prestigeOf(input.totals, input.playerId),
    reason: input.reason,
    createdAt: (input.now ?? Date.now)(),
  };
}

/**
 * Undoing a turn must not reach back past a later concession: the conceded
 * player would get a turn they can no longer take. The latest concession is
 * undone first instead.
 */
export function isTurnUndoBlockedByConcession(input: {
  rounds: RoundRef[];
  concessions: GameConcession[];
}): boolean {
  const latestConcession = input.concessions[input.concessions.length - 1];
  if (!latestConcession) return false;
  const playable = input.rounds.filter((round) => isPlayableTurnMetaType(round.metaType));
  const lastTurn = playable[playable.length - 1];
  if (!lastTurn) return true;
  return n(latestConcession.createdAt) >= n(lastTurn.createdAt);
}

export type ParticipantConcessionFields = {
  conceded_after_round: number | null;
  concession_order: number | null;
  concession_reason: ConcessionReason | null;
};

export function buildParticipantConcessionFields(
  playerId: string,
  concessions: GameConcession[] | null | undefined,
): ParticipantConcessionFields {
  const concession = (concessions ?? []).find((entry) => entry.playerId === playerId);
  if (!concession) {
    return { conceded_after_round: null, concession_order: null, concession_reason: null };
  }
  return {
    conceded_after_round: concession.turnsPlayed,
    concession_order: concession.order,
    concession_reason: concession.reason,
  };
}

export function describeTargetWinReason(reason: TargetWinReason, winnerName: string): string {
  switch (reason) {
    case "active_turn":
      return `${winnerName} wins on their own turn.`;
    case "only_player":
      return `${winnerName} is the only player to reach the target.`;
    case "most_prestige":
      return `${winnerName} has the most prestige of the players who reached the target.`;
    default:
      return "";
  }
}

// ---------------------------------------------------------------------------
// Saved-game labels (history and summary)
// ---------------------------------------------------------------------------

export type GameEndBadge = {
  /** Short label for a chip, e.g. "Played to 15" or "Called at 9 / 12". */
  label: string;
  tone: "neutral" | "warning" | "danger";
};

/**
 * How a saved game ended, as a short chip. Returns null for a game with no
 * target that was played out, which is every game saved before targets
 * existed: there is nothing to say about it.
 */
export function describeGameEnd(input: {
  endReason?: GameEndReason | null;
  targetPrestige?: number | null;
  /** The best prestige among players who did not concede. */
  leaderPrestige?: number | null;
}): GameEndBadge | null {
  const target = normalizeTargetPrestige(input.targetPrestige);
  const reason = normalizeGameEndReason(input.endReason) ?? "played_out";

  if (reason === "called") {
    const leader = Number(input.leaderPrestige);
    return {
      label:
        target && Number.isFinite(leader)
          ? `Called at ${Math.max(0, leader)} / ${target}`
          : target
            ? `Called early · Play to ${target}`
            : "Called early",
      tone: "warning",
    };
  }

  if (reason === "last_standing") {
    return {
      label: target ? `Won by concession · Play to ${target}` : "Won by concession",
      tone: "danger",
    };
  }

  return target ? { label: `Played to ${target}`, tone: "neutral" } : null;
}

/** "Conceded after 4 turns" / "Had to leave after 1 turn". */
export function describeConcession(concession: Pick<GameConcession, "reason" | "turnsPlayed">): string {
  const turns = Math.max(0, Math.floor(n(concession.turnsPlayed)));
  const verb = concession.reason === "left_table" ? "Had to leave" : "Conceded";
  return `${verb} after ${turns} turn${turns === 1 ? "" : "s"}`;
}

// ---------------------------------------------------------------------------
// Corrections
// ---------------------------------------------------------------------------

export type CorrectionEnd =
  | { kind: "decided"; winnerId: string; endReason: GameEndReason }
  /** Nobody reached the target and the lead is tied: the host picks. */
  | { kind: "pick_winner"; leaderIds: string[] };

/**
 * How a corrected game ended, worked out again from its corrected turns and
 * concessions, the same way the game would have ended live:
 *   - one player left in: they win by concession;
 *   - someone at the target: played out, decided as resolveTargetOutcome
 *     decides it, with the player who took the last turn as the turn player;
 *   - otherwise: the game was called, and the leader wins. A tied lead keeps
 *     the originally saved winner when they are one of the tied leaders.
 */
export function resolveCorrectionEnd(input: {
  targetPrestige: number | null | undefined;
  totals: TotalsRef;
  activePlayerIds: string[];
  lastTurnPlayerId: string | null | undefined;
  savedWinnerId?: string | null;
}): CorrectionEnd | null {
  if (input.activePlayerIds.length === 0) return null;

  if (input.activePlayerIds.length === 1) {
    return { kind: "decided", winnerId: input.activePlayerIds[0]!, endReason: "last_standing" };
  }

  const outcome = resolveTargetOutcome({
    targetPrestige: input.targetPrestige,
    totals: input.totals,
    activePlayerIds: input.activePlayerIds,
    turnPlayerId: input.lastTurnPlayerId,
  });
  if (outcome) {
    return { kind: "decided", winnerId: outcome.winnerId, endReason: "played_out" };
  }

  const { leaderIds } = resolveCalledGameStandings({
    totals: input.totals,
    activePlayerIds: input.activePlayerIds,
  });
  if (leaderIds.length === 1) {
    return { kind: "decided", winnerId: leaderIds[0]!, endReason: "called" };
  }
  if (input.savedWinnerId && leaderIds.includes(input.savedWinnerId)) {
    return { kind: "decided", winnerId: input.savedWinnerId, endReason: "called" };
  }
  return { kind: "pick_winner", leaderIds };
}
