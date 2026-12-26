import type { OnlineDataGame } from "@/lib/online-data/onlineGameStats";
import type { OnlineGameLog } from "@/lib/online-game/onlineGameLog";
import type {
  AiLevel,
  OnlineGamePlayer,
  OnlineGameResult,
  OnlineGameTurn,
} from "@/lib/online-game/onlineGameResult";

/**
 * An AI crew game for the missions and cards view. Over many games AI crew are
 * counted by level; in one game each seat keeps its own line.
 */
export function toAiCrewDataGame(
  game: AiCrewGameSummary,
  log: OnlineGameLog,
  bySeat = false,
): OnlineDataGame {
  return {
    gameId: game.gameId,
    finishedAt: game.finishedAt,
    winner: game.winner,
    mySeat: game.seat,
    seats: game.players.map((player) => {
      if (player.seat === game.seat) return { key: "me", name: "You" };
      if (bySeat) return { key: `seat-${player.seat}`, name: player.name };
      const ai = describeSeatAi(player);
      return ai
        ? { key: `ai-${getSeatAiLevel(player)}`, name: ai }
        : { key: `name:${player.name}`, name: player.name };
    }),
    prestige: [...game.players].sort((a, b) => a.seat - b.seat).map((player) => player.finalPrestige),
    log,
  };
}

/** One row of the AI crew games list. The turns are read when a game is opened. */
export type AiCrewGameSummary = {
  id: string;
  gameId: string;
  /** The seat the signed-in player had. */
  seat: number;
  finishedAt: string;
  winner: number;
  players: OnlineGamePlayer[];
};

type SeatAiLevel = AiLevel | "legend";
export type AiCrewLevel = SeatAiLevel | "mixed" | "stand-in";

export const AI_CREW_LEVEL_LABELS: Record<AiCrewLevel, string> = {
  easy: "Easy",
  normal: "Normal",
  hard: "Hard",
  legend: "Legendary",
  mixed: "Mixed",
  // No AI crew at the start: an AI took over for somebody who left.
  "stand-in": "Stand-in",
};

/** How strong the AI in this seat was, or null for a person. */
export function getSeatAiLevel(
  player: Pick<OnlineGamePlayer, "aiLevel" | "aiStrength">,
): SeatAiLevel | null {
  return player.aiLevel && player.aiStrength === "legend" ? "legend" : player.aiLevel;
}

/** "AI crew, legendary", or null for a person. */
export function describeSeatAi(player: Pick<OnlineGamePlayer, "aiLevel" | "aiStrength">) {
  const level = getSeatAiLevel(player);
  return level && `AI crew, ${AI_CREW_LEVEL_LABELS[level].toLowerCase()}`;
}

export function getAiCrewLevel(players: readonly OnlineGamePlayer[]): AiCrewLevel {
  const levels = new Set(players.flatMap((player) => getSeatAiLevel(player) ?? []));
  if (levels.size > 1) return "mixed";
  return [...levels][0] ?? "stand-in";
}

/** Seats from first to last: the winner, then by prestige and net worth. */
export function rankSeats(game: Pick<AiCrewGameSummary, "players" | "winner">) {
  return [...game.players].sort(
    (a, b) =>
      Number(b.seat === game.winner) - Number(a.seat === game.winner) ||
      b.finalPrestige - a.finalPrestige ||
      b.netWorth - a.netWorth ||
      a.seat - b.seat,
  );
}

export function getYourFinish(game: Pick<AiCrewGameSummary, "players" | "winner" | "seat">) {
  return rankSeats(game).findIndex((player) => player.seat === game.seat) + 1;
}

export type AiCrewRecordLine = { level: AiCrewLevel; label: string; games: number; wins: number };

/** The page's own small record. Nothing outside the page reads it. */
export function buildAiCrewRecord(games: readonly AiCrewGameSummary[]) {
  const won = (game: AiCrewGameSummary) => game.winner === game.seat;
  const levels = (Object.keys(AI_CREW_LEVEL_LABELS) as AiCrewLevel[]).flatMap((level) => {
    const played = games.filter((game) => getAiCrewLevel(game.players) === level);
    return played.length
      ? [{ level, label: AI_CREW_LEVEL_LABELS[level], games: played.length, wins: played.filter(won).length }]
      : [];
  });
  return { games: games.length, wins: games.filter(won).length, levels: levels as AiCrewRecordLine[] };
}

export function toAiCrewSummary(id: string, seat: number, result: OnlineGameResult): AiCrewGameSummary {
  return {
    id,
    gameId: result.gameId,
    seat,
    finishedAt: result.finishedAt,
    winner: result.winner,
    players: result.players,
  };
}

export function sortAiCrewGames(games: readonly AiCrewGameSummary[]) {
  return [...games].sort((a, b) => Date.parse(b.finishedAt) - Date.parse(a.finishedAt));
}

const TURN_ACTION_LABELS: Record<OnlineGameTurn["action"], string> = {
  success: "Contract completed",
  fail: "Contract failed",
  base: "Stayed at base",
};

/** One line on what a turn was and one on whose prestige it moved. */
export function describeAiCrewTurn(turn: OnlineGameTurn, players: readonly OnlineGamePlayer[]) {
  const nameOf = (seat: number) => players[seat]?.name ?? "Unknown player";
  const helpers = turn.helpers.map((helper) => nameOf(helper.seat));
  const objectives = Object.entries(turn.objectives);
  const losses = Object.entries(turn.losses);
  const changes = [
    ...(turn.prestige ? [`${nameOf(turn.seat)} +${turn.prestige}`] : []),
    ...turn.helpers
      .filter((helper) => helper.prestige)
      .map((helper) => `${nameOf(helper.seat)} +${helper.prestige}`),
    ...losses.map(([seat, amount]) => `${nameOf(Number(seat))} -${amount} from hazards`),
    ...objectives.map(([seat, amount]) => `${nameOf(Number(seat))} +${amount} from objectives`),
  ];
  return {
    title: nameOf(turn.seat),
    action: `${TURN_ACTION_LABELS[turn.action]}${helpers.length ? ` with ${helpers.join(", ")}` : ""}`,
    changes: changes.length ? changes.join(", ") : "No prestige",
  };
}
