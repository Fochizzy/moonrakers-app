import { getChartMetricValueOrNull } from "@/utils/chartMetricValue";
import { getKnownPlayerAccent, resolveStoredPlayerColor } from "@/utils/playerColor";
import { getPlayerAccentColor } from "@/utils/turnTheme";
import type { SnapshotPoint, StorePlayer } from "@/utils/charts";

import { colors as themeColors, palette as themePalette } from '@/theme/colors';
type SimplePlayer = Pick<StorePlayer, "id" | "name" | "color">;

export type BumpSeriesRow = {
  playerId: string;
  name: string;
  color: string;
  /** One entry per game; null where the player did not play. */
  values: Array<number | null>;
  /** Rank among that game's participants; null where the player did not play. */
  ranks: Array<number | null>;
  startRank: number;
  latestRank: number;
  /** Index of the first and last games the player played. */
  startGameIndex: number;
  latestGameIndex: number;
  rankChange: number;
};

export type BumpChartModel = {
  series: BumpSeriesRow[];
  /**
   * Series in legend order: players in the latest game first, by their rank
   * in it; then players who missed it, most recent game first.
   */
  legendSeries: BumpSeriesRow[];
  labels: string[];
  maxRank: number;
  /** Index of the most recent game any charted player played; -1 if none. */
  latestGameIndex: number;
  leader: BumpSeriesRow | null;
  biggestClimber: BumpSeriesRow | null;
};

const FALLBACK_COLORS = [themeColors.accent.primary, themePalette.sky[500], themeColors.accent.success, themeColors.accent.signal, themeColors.accent.error];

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

/**
 * Ranks the players who took part in one game, highest value first. Tied
 * values share a rank and the next rank is skipped (1, 1, 3). Players with a
 * null value did not play that game: they get no rank and push nobody down.
 */
export function rankGameParticipants(
  valuesByPlayer: Record<string, number | null>
): Record<string, number> {
  const participants = Object.entries(valuesByPlayer).filter(
    (entry): entry is [string, number] =>
      typeof entry[1] === "number" && Number.isFinite(entry[1])
  );

  const ranks: Record<string, number> = {};
  for (const [playerId, value] of participants) {
    ranks[playerId] = 1 + participants.filter(([, other]) => other > value).length;
  }
  return ranks;
}

/**
 * A player's latest rank for the legend: "#2" when it is from the latest
 * game, "#2 · G3" when they missed it and the rank is from an earlier game.
 */
export function describeLatestRank(
  row: Pick<BumpSeriesRow, "latestRank" | "latestGameIndex">,
  model: Pick<BumpChartModel, "labels" | "latestGameIndex">
): string {
  const rank = `#${row.latestRank}`;
  if (row.latestGameIndex === model.latestGameIndex) return rank;
  const label = model.labels[row.latestGameIndex];
  return label ? `${rank} · ${label.replace("Game ", "G")}` : rank;
}

export function buildBumpChartModel(args: {
  players?: SimplePlayer[];
  data?: SnapshotPoint[];
  metricKey?: string | null;
}): BumpChartModel {
  const players = Array.isArray(args.players) ? args.players : [];
  const data = Array.isArray(args.data) ? args.data : [];
  const metricKey = String(args.metricKey || "totalPrestige");

  const valuesByGame = data.map((point) => {
    const values: Record<string, number | null> = {};
    for (const player of players) {
      const value = getChartMetricValueOrNull(point?.snapshot?.[player.id], metricKey);
      values[player.id] = value != null && Number.isFinite(value) ? value : null;
    }
    return values;
  });

  const rankSnapshots = valuesByGame.map(rankGameParticipants);

  // A player with no game in scope has no line to draw and gets no row.
  const series = players.flatMap<BumpSeriesRow>((player, index) => {
    const values = valuesByGame.map((game) => game[player.id] ?? null);
    const ranks = rankSnapshots.map((snapshot) => snapshot[player.id] ?? null);
    const playedGameIndexes = ranks.flatMap((rank, gameIndex) =>
      rank == null ? [] : [gameIndex]
    );
    const startGameIndex = playedGameIndexes[0];
    const latestGameIndex = playedGameIndexes[playedGameIndexes.length - 1];
    if (startGameIndex === undefined || latestGameIndex === undefined) return [];

    const startRank = ranks[startGameIndex] ?? 1;
    const latestRank = ranks[latestGameIndex] ?? 1;

    return [
      {
        playerId: player.id,
        name: playerName(player),
        color: playerColor(player, index),
        values,
        ranks,
        startRank,
        latestRank,
        startGameIndex,
        latestGameIndex,
        rankChange: startRank - latestRank,
      },
    ];
  });

  let latestGameIndex = -1;
  for (let gameIndex = rankSnapshots.length - 1; gameIndex >= 0; gameIndex -= 1) {
    if (Object.keys(rankSnapshots[gameIndex] ?? {}).length > 0) {
      latestGameIndex = gameIndex;
      break;
    }
  }

  // Each player's latest rank can come from a different game, so ranks are
  // only compared within the latest game. Players who missed it go after
  // everyone who played it, most recent game first: a #1 from weeks ago in a
  // smaller game does not hold the current lead.
  const legendSeries = [...series].sort((left, right) => {
    const leftInLatest = left.latestGameIndex === latestGameIndex;
    const rightInLatest = right.latestGameIndex === latestGameIndex;
    if (leftInLatest !== rightInLatest) return leftInLatest ? -1 : 1;
    if (left.latestGameIndex !== right.latestGameIndex) {
      return right.latestGameIndex - left.latestGameIndex;
    }
    if (left.latestRank !== right.latestRank) return left.latestRank - right.latestRank;
    if (right.rankChange !== left.rankChange) return right.rankChange - left.rankChange;
    return left.name.localeCompare(right.name);
  });

  // The leader is the best rank in the latest game, which the legend puts first.
  const leader = legendSeries[0] ?? null;

  const biggestClimber =
    [...series].sort((left, right) => {
      if (right.rankChange !== left.rankChange) return right.rankChange - left.rankChange;
      return left.latestRank - right.latestRank;
    })[0] ?? null;

  // The rank axis only needs to reach the largest field of any one game.
  const largestField = Math.max(
    0,
    ...rankSnapshots.map((snapshot) => Object.keys(snapshot).length)
  );

  return {
    series,
    legendSeries,
    labels: data.map((point, index) => String(point?.label || `Game ${index + 1}`)),
    maxRank: Math.max(1, largestField),
    latestGameIndex,
    leader,
    biggestClimber,
  };
}
