import { getChartMetricValueOrNull } from "@/utils/chartMetricValue";

export type LineMode = "raw" | "cumulative" | "average";

type LineDatum = {
  snapshot?: Record<string, unknown> | null;
};

/**
 * One value per game for a player, or null for a game they did not play.
 *
 * - raw: the game's value.
 * - cumulative: running total over the games they played.
 * - average: running mean over the games they played (divided by games
 *   played, not by the game's position in the list).
 *
 * An absent game stays null in every mode. The chart breaks the line there
 * instead of drawing a value for a game the player was not in.
 */
export function buildLineValues(
  data: readonly LineDatum[],
  playerId: string,
  statKey: string,
  mode: LineMode,
): Array<number | null> {
  let runningTotal = 0;
  let gamesPlayed = 0;

  return (data ?? []).map((point) => {
    const value = getChartMetricValueOrNull(point?.snapshot?.[playerId], statKey);
    if (value == null || !Number.isFinite(value)) return null;

    if (mode === "raw") return value;

    runningTotal += value;
    gamesPlayed += 1;
    return mode === "cumulative" ? runningTotal : runningTotal / gamesPlayed;
  });
}

/** The finite values in a series, skipping absent games. */
export function presentLineValues(values: ReadonlyArray<number | null>): number[] {
  return values.filter(
    (value): value is number => typeof value === "number" && Number.isFinite(value),
  );
}

/**
 * Splits plotted points into runs of consecutive games. Each run is drawn as
 * its own subpath, so the line has a gap wherever the player missed a game.
 */
export function splitIntoContiguousRuns<T extends { index: number }>(
  points: readonly T[],
): T[][] {
  const runs: T[][] = [];
  let current: T[] = [];

  for (const point of points) {
    const previous = current[current.length - 1];
    if (previous && point.index !== previous.index + 1) {
      runs.push(current);
      current = [];
    }
    current.push(point);
  }

  if (current.length) runs.push(current);
  return runs;
}

/** The plotted point for a game, or null if the player did not play it. */
export function findPointForGame<T extends { index: number }>(
  points: readonly T[],
  gameIndex: number,
): T | null {
  return points.find((point) => point.index === gameIndex) ?? null;
}
