import type { StoredGame } from "@/utils/advancedStats";
import { calculateElo } from "@/utils/elo";

import { STARTING_ELO } from "@/utils/ratingDisplay";

const DEFAULT_ELO = STARTING_ELO;

function finiteOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function buildPlayerCardEloMap(games: unknown[]): Record<string, number> {
  try {
    const ratings = calculateElo(Array.isArray(games) ? (games as StoredGame[]) : []);
    return ratings && typeof ratings === "object"
      ? (ratings as Record<string, number>)
      : {};
  } catch {
    return {};
  }
}

export function resolvePlayerCardElo(
  playerId: string,
  eloMap: Record<string, number>,
  fallback = DEFAULT_ELO,
): number {
  // 0 is a real rating, so only fall through when a value is missing.
  const resolved =
    finiteOrNull(eloMap?.[playerId]) ??
    finiteOrNull(fallback) ??
    DEFAULT_ELO;

  return Math.round(resolved);
}
