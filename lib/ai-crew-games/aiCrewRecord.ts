import type { OnlineDataGame } from "@/lib/online-data/onlineGameStats";
import type { OnlineGameLog } from "@/lib/online-game/onlineGameLog";
import {
  isCompletedOnlineGame,
  type AiLevel,
  type OnlineGamePlayer,
  type OnlineGameResult,
  type OnlineGameTurn,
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
  const seats = game.players.map((player) => {
    if (player.seat === game.seat) return { key: "me", name: "You" };
    if (bySeat) return { key: `seat-${player.seat}`, name: player.name };
    const ai = describeSeatAi(player);
    return ai
      ? { key: `ai-${getSeatAiLevel(player)}`, name: ai }
      : { key: `name:${player.name}`, name: player.name };
  });
  const prestige = game.players.map((player) => player.finalPrestige);
  const data = { gameId: game.gameId, finishedAt: game.finishedAt, winner: game.winner, mySeat: game.seat, seats, prestige, log };

  // A seat has a single ledger in the replay. Give its replacement a separate
  // identity in the stats, so its win, purchases and assists never go to "You".
  const replacements = new Map<number, { turn: number; seat: number }>();
  for (const entry of game.concessions ?? []) {
    if (entry.mode !== "ai") continue;
    const seat = seats.length;
    replacements.set(entry.seat, { turn: entry.turn, seat });
    seats.push({
      key: bySeat ? `replacement-${entry.seat}` : "ai-replacement",
      name: bySeat ? replacementName(game, entry.seat) : "Replacement AI",
    });
    prestige.push(prestige[entry.seat] ?? 0);
    prestige[entry.seat] = entry.prestige;
    if (data.winner === entry.seat) data.winner = seat;
  }
  if (!replacements.size) return data;
  const actor = (seat: number, turn: number) => {
    const replacement = replacements.get(seat);
    return replacement && turn >= replacement.turn ? replacement.seat : seat;
  };
  data.log = {
    ...log,
    missions: log.missions.map((mission) => ({
      ...mission,
      leader: actor(mission.leader, mission.turn),
      crew: mission.crew.map((member) => ({ ...member, seat: actor(member.seat, mission.turn) })),
      refused: mission.refused.map((seat) => actor(seat, mission.turn)),
    })),
    armory: log.armory.map((card) => ({
      ...card,
      seat: card.seat === null || card.to === null ? card.seat : actor(card.seat, card.to),
    })),
    gained: log.gained.map((card) => ({ ...card, seat: actor(card.seat, card.turn) })),
    upgrades: log.upgrades.map((card) => ({ ...card, seat: actor(card.seat, card.turn) })),
  };
  return data;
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
  concessions?: OnlineGameResult["concessions"] | null;
  endReason?: OnlineGameResult["endReason"] | null;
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

export function concessionAt(game: Pick<AiCrewGameSummary, "concessions">, seat: number) {
  return game.concessions?.find((entry) => entry.seat === seat);
}

export function replacementName(game: Pick<AiCrewGameSummary, "players">, seat: number) {
  return `AI (replaced ${game.players[seat]?.name ?? "player"})`;
}

export function winningName(game: Pick<AiCrewGameSummary, "players" | "winner" | "concessions">) {
  if (concessionAt(game, game.winner)?.mode === "ai") return replacementName(game, game.winner);
  return game.players[game.winner]?.name ?? "Unknown player";
}

export function didYouWin(game: AiCrewGameSummary) {
  return game.winner === game.seat && !concessionAt(game, game.seat);
}

export function getYourFinish(game: AiCrewGameSummary) {
  if (concessionAt(game, game.seat)) return null;
  return rankSeats(game).findIndex((player) => player.seat === game.seat) + 1;
}

export type AiCrewRecordLine = { level: AiCrewLevel; label: string; games: number; wins: number };

/** The page's own small record. Nothing outside the page reads it. */
export function buildAiCrewRecord(games: readonly AiCrewGameSummary[]) {
  const levels = (Object.keys(AI_CREW_LEVEL_LABELS) as AiCrewLevel[]).flatMap((level) => {
    const played = games.filter((game) => getAiCrewLevel(game.players) === level);
    return played.length
      ? [{ level, label: AI_CREW_LEVEL_LABELS[level], games: played.length, wins: played.filter(didYouWin).length }]
      : [];
  });
  return { games: games.length, wins: games.filter(didYouWin).length, levels: levels as AiCrewRecordLine[] };
}

export function toAiCrewSummary(id: string, seat: number, result: OnlineGameResult): AiCrewGameSummary {
  return {
    id,
    gameId: result.gameId,
    seat,
    finishedAt: result.finishedAt,
    winner: result.winner,
    players: result.players,
    ...(result.concessions && { concessions: result.concessions }),
    ...(result.endReason && { endReason: result.endReason }),
  };
}

export function sortAiCrewGames(games: readonly AiCrewGameSummary[]) {
  return games.filter(isCompletedOnlineGame).sort((a, b) => Date.parse(b.finishedAt) - Date.parse(a.finishedAt));
}

const TURN_ACTION_LABELS: Record<OnlineGameTurn["action"], string> = {
  success: "Contract completed",
  fail: "Contract failed",
  base: "Stayed at base",
};

/** One line on what a turn was and one on whose prestige it moved. */
export function describeAiCrewTurn(
  turn: OnlineGameTurn,
  players: readonly OnlineGamePlayer[],
  concessions?: OnlineGameResult["concessions"],
) {
  const nameOf = (seat: number) => {
    const change = concessions?.find((entry) => entry.seat === seat && entry.mode === "ai");
    const name = players[seat]?.name ?? "Unknown player";
    if (!change || turn.n < change.turn) return name;
    return turn.n === change.turn ? `${name} / AI` : `AI (replaced ${name})`;
  };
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
