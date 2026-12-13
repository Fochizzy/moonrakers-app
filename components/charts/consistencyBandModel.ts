import { getChartMetricValueOrNull } from "@/utils/chartMetricValue";
import { getKnownPlayerAccent, resolveStoredPlayerColor } from "@/utils/playerColor";
import { getPlayerAccentColor } from "@/utils/turnTheme";
import type { SnapshotPoint, StorePlayer } from "@/utils/charts";

import { colors as themeColors, palette as themePalette } from '@/theme/colors';
type SimplePlayer = Pick<StorePlayer, "id" | "name" | "color">;

export type ConsistencyBandRow = {
  playerId: string;
  name: string;
  color: string;
  /** The player's values in the games they played, in game order. */
  values: number[];
  gamesPlayed: number;
  low: number;
  high: number;
  median: number;
  average: number;
  deviation: number;
  spread: number;
};

export type ConsistencyBandModel = {
  series: ConsistencyBandRow[];
  /** Rows in display order: highest median first, Median Leader on top. */
  rankedSeries: ConsistencyBandRow[];
  minValue: number;
  maxValue: number;
  mostStable: ConsistencyBandRow | null;
  mostSwingy: ConsistencyBandRow | null;
  medianLeader: ConsistencyBandRow | null;
};

const FALLBACK_COLORS = [themeColors.accent.primary, themePalette.sky[500], themeColors.accent.success, themeColors.accent.signal, themeColors.accent.error];

/**
 * The Most Stable, Swingiest and Median Leader labels need two games. One game
 * always has a deviation of 0, which would make anyone who played once the
 * "most stable" player, and one high game would make them Median Leader.
 * Every unlinked guest seat is a one-game player, so this is common.
 */
const MIN_GAMES_FOR_LABELS = 2;

function playerName(player?: SimplePlayer | null) {
  return String(player?.name || "Unknown").trim() || "Unknown";
}

function playerColor(player?: SimplePlayer | null, index = 0) {
  const color = String(player?.color || "").trim();
  if (/^#|^rgb|^hsl/i.test(color)) return getKnownPlayerAccent(color) ?? color;
  if (color) {
    return getPlayerAccentColor(resolveStoredPlayerColor(color, index));
  }
  return FALLBACK_COLORS[index % FALLBACK_COLORS.length]!;
}

function round(value: number, digits = 2) {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function median(values: number[]) {
  if (!values.length) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  const middleValue = sorted[middle];
  if (middleValue === undefined) return 0;
  const lowerValue = sorted[middle - 1];
  if (sorted.length % 2 === 0 && lowerValue !== undefined) {
    return (lowerValue + middleValue) / 2;
  }
  return middleValue;
}

function deviation(values: number[]) {
  if (values.length <= 1) return 0;
  const avg = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance =
    values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

export function buildConsistencyBandModel(args: {
  players?: SimplePlayer[];
  data?: SnapshotPoint[];
  metricKey?: string | null;
}): ConsistencyBandModel {
  const players = Array.isArray(args.players) ? args.players : [];
  const data = Array.isArray(args.data) ? args.data : [];
  const metricKey = String(args.metricKey || "totalPrestige");

  // Only the games each player actually played count. A game they missed has
  // no snapshot entry and is skipped, not read as a score of 0. A player with
  // no games in scope has nothing to plot and gets no row.
  const series = players.flatMap<ConsistencyBandRow>((player, index) => {
    const values = data.flatMap((point) => {
      const value = getChartMetricValueOrNull(point?.snapshot?.[player.id], metricKey);
      return value == null || !Number.isFinite(value) ? [] : [value];
    });
    if (!values.length) return [];

    const low = Math.min(...values);
    const high = Math.max(...values);
    const average = values.reduce((sum, value) => sum + value, 0) / values.length;

    return [
      {
        playerId: player.id,
        name: playerName(player),
        color: playerColor(player, index),
        values,
        gamesPlayed: values.length,
        low,
        high,
        median: median(values),
        average,
        deviation: round(deviation(values), 3),
        spread: high - low,
      },
    ];
  });

  const labelledSeries = series.filter((row) => row.gamesPlayed >= MIN_GAMES_FOR_LABELS);

  const mostStable =
    [...labelledSeries].sort((left, right) => {
      if (left.deviation !== right.deviation) return left.deviation - right.deviation;
      return left.spread - right.spread;
    })[0] ?? null;

  const mostSwingy =
    [...labelledSeries].sort((left, right) => {
      if (right.deviation !== left.deviation) return right.deviation - left.deviation;
      return right.spread - left.spread;
    })[0] ?? null;

  // A median, unlike a deviation, means something after one game, so when
  // nobody has two games everyone can lead rather than nobody.
  const medianEligible = new Set(
    (labelledSeries.length ? labelledSeries : series).map((row) => row.playerId)
  );

  // Eligible rows first, so the top row and the Median Leader always agree.
  // One-game rows still show, by median, below them.
  const rankedSeries = [...series].sort((left, right) => {
    const leftEligible = medianEligible.has(left.playerId);
    const rightEligible = medianEligible.has(right.playerId);
    if (leftEligible !== rightEligible) return leftEligible ? -1 : 1;
    if (right.median !== left.median) return right.median - left.median;
    return right.average - left.average;
  });

  const medianLeader = rankedSeries[0] ?? null;

  return {
    series,
    rankedSeries,
    minValue: series.length ? Math.min(...series.map((row) => row.low)) : 0,
    maxValue: series.length ? Math.max(...series.map((row) => row.high)) : 1,
    mostStable,
    mostSwingy,
    medianLeader,
  };
}
