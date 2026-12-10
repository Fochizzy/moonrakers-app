// Pure data model for the efficiency/failure scatter: one point per player at
// their average x and y over the games they played. Kept free of React so it
// can be tested by running it.
import { getChartMetricValue, hasChartMetricEntry } from "@/utils/chartMetricValue";

export type ScatterPlayer = { id: string; name?: string; color?: string };
export type ScatterSnapshotPoint = {
  snapshot?: Record<string, unknown> | null;
};

export type ScatterPoint = {
  id: string;
  name: string;
  /** The player's position in the input list, for colour fallbacks. */
  index: number;
  x: number;
  y: number;
  gamesPlayed: number;
};

/**
 * A player with no games in range gets no point: drawing them at (0, 0)
 * would plot averages they never had and pull the chart's means toward 0.
 */
export function buildScatterPoints(
  data: readonly ScatterSnapshotPoint[],
  players: readonly ScatterPlayer[],
  xMetric: string,
  yMetric: string
): ScatterPoint[] {
  return players.flatMap((player, index) => {
    let x = 0;
    let y = 0;
    let count = 0;

    for (const snap of data) {
      const entry = snap?.snapshot?.[player.id];
      if (!hasChartMetricEntry(entry)) continue;
      x += getChartMetricValue(entry, xMetric);
      y += getChartMetricValue(entry, yMetric);
      count += 1;
    }

    if (!count) return [];

    return [
      {
        id: player.id,
        name: player.name || `Player ${index + 1}`,
        index,
        x: x / count,
        y: y / count,
        gamesPlayed: count,
      },
    ];
  });
}
