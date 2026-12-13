// Pure data model for the heatmap: per-player rows of cells, one per game
// (or per round on a single-game replay). Kept free of React so it can be
// tested by running it.
//
// A game a player did not play has no snapshot entry. Its cell is marked
// absent and left blank, and every summary (average, peak, latest,
// consistency) covers only the games the player played.
import { getAssistEfficiency, getDirectEfficiency } from "@/engine/gameEngine";
import { hasChartMetricEntry } from "@/utils/chartMetricValue";
import { getMetricOrFallback } from "@/utils/metricMap";
import { resolveStoredPlayerColor } from "@/utils/playerColor";
import { getPlayerAccentColor } from "@/utils/turnTheme";
import type { HeatmapMode, MatrixCell, MatrixRow, MatrixSummary } from "./heatmapUtils";

import { colors as themeColors } from '@/theme/colors';
// Rows built by this screen always carry a summary; the optionality on
// MatrixRow exists for server-resolved grid rows.
export type SummarizedMatrixRow = MatrixRow & { summary: MatrixSummary };

export type SortMode =
  | "default"
  | "highestAvg"
  | "lowestAvg"
  | "highestPeak"
  | "consistency"
  | "latest";

export type HeatmapPlayer = { id: string; name: string; color?: string };
export type HeatmapSnapshotPoint = {
  round: number;
  gameIndex?: number;
  label?: string;
  winnerId?: string;
  selectedWinnerId?: string;
  manualWinnerId?: string;
  snapshot: Record<string, unknown>;
};
type SnapshotPoint = HeatmapSnapshotPoint;

/**
 * Steadiest, the Stable sort and the heatmap lead need two games. One game
 * always has a spread of 0 and one high game is not a lead; every unlinked
 * guest seat is a one-game player, so this is common.
 */
export const MIN_GAMES_FOR_HEATMAP_LABELS = 2;

function n(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function average(values: number[]): number {
  const clean = values.filter(Number.isFinite);
  return clean.length
    ? clean.reduce((sum, value) => sum + value, 0) / clean.length
    : 0;
}

function stdDev(values: number[]): number {
  if (values.length <= 1) return 0;
  const avg = average(values);
  const variance =
    values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

function safeDivide(numerator: number, denominator: number): number {
  return denominator > 0 ? numerator / denominator : 0;
}

function getPlayerColor(color?: string, index = 0): string {
  return getPlayerAccentColor(resolveStoredPlayerColor(color, index));
}

export function formatDisplayValue(
  value: number,
  mode: HeatmapMode,
  metricKey: string
): string {
  if (mode === "rank") return `#${Math.round(value)}`;

  const metric = getMetricOrFallback(metricKey);

  if (metric.format === "percent") {
    const rounded = Math.abs(value) >= 100 ? value.toFixed(0) : value.toFixed(1);
    return `${value > 0 && mode !== "raw" ? "+" : ""}${rounded}%`;
  }

  if (metric.format === "elo") {
    return `${Math.round(value)}`;
  }

  if (metric.format === "signed") {
    const rounded =
      Math.abs(value) >= 100 ? value.toFixed(0) : value.toFixed(metric.decimals ?? 1);
    return `${value > 0 && mode !== "raw" ? "+" : ""}${rounded}`;
  }

  const rounded =
    Math.abs(value) >= 100 ? value.toFixed(0) : value.toFixed(metric.decimals ?? 1);
  return `${value > 0 && mode !== "raw" ? "+" : ""}${rounded}`;
}

function buildFill(mode: HeatmapMode, value: number) {
  if (mode === "rank") {
    const opacity = Math.max(0.18, Math.min(0.82, 0.9 - value * 0.12));
    return { fill: `rgba(59,130,246,${opacity})`, intensity: opacity };
  }

  if (Math.abs(value) < 0.0001) {
    return { fill: "rgba(255,255,255,0.08)", intensity: 0.12 };
  }

  const opacity = Math.max(0.14, Math.min(0.85, Math.abs(value) / 10));
  return {
    fill: value >= 0 ? `rgba(34,197,94,${opacity})` : `rgba(239,68,68,${opacity})`,
    intensity: opacity,
  };
}

function getWinnerId(point: SnapshotPoint): string | null {
  const winner =
    point?.winnerId ?? point?.selectedWinnerId ?? point?.manualWinnerId ?? null;

  return typeof winner === "string" && winner.trim() ? winner : null;
}

function sumPrestigeLikeRecord(record: Record<string, unknown>) {
  const totalPrestige =
    typeof record.totalPrestige === "number" ? record.totalPrestige : null;
  if (totalPrestige != null) return totalPrestige;

  const prestige = typeof record.prestige === "number" ? record.prestige : null;
  if (prestige != null) return prestige;

  return (
    n(record.directPrestige) +
    n(record.assistPrestigeReceived) +
    n(record.objectivePrestige)
  );
}

export function resolveMetricValue(
  playerEntry: unknown,
  metricKey: string,
  point?: SnapshotPoint,
  playerId?: string
): number {
  if (typeof playerEntry === "number") {
    if (
      metricKey === "score" ||
      metricKey === "value" ||
      metricKey === "totalPrestige" ||
      metricKey === "prestige"
    ) {
      return playerEntry;
    }
    return 0;
  }

  const record =
    playerEntry && typeof playerEntry === "object"
      ? (playerEntry as Record<string, unknown>)
      : null;

  const directPrestige =
    n(record?.directPrestige) ||
    n(record?.selfPrestige) ||
    n(record?.prestigeFromSelf);

  const assistPrestigeReceived =
    n(record?.assistPrestigeReceived) ||
    n(record?.assistsReceived) ||
    n(record?.assistIn);

  const assistPrestigeSent =
    n(record?.assistPrestigeSent) || n(record?.assistsSent);

  const objectivePrestige =
    n(record?.objectivePrestige) || n(record?.objectiveCount);

  const contracts =
    n(record?.contracts) ||
    n(record?.successes) ||
    n(record?.contractSuccesses) ||
    n(record?.successfulContracts);

  const failures =
    n(record?.failures) ||
    n(record?.contractFailures) ||
    n(record?.failedContracts);

  const assists =
    n(record?.assists) ||
    n(record?.assistsGiven) ||
    n(record?.assistGiven);

  const turns = n(record?.turns) || n(record?.turnCount) || 1;

  const totalPrestige = record ? sumPrestigeLikeRecord(record) : 0;
  const score = n(record?.score) || totalPrestige;
  const wins =
    n(record?.win) ||
    (point && playerId && getWinnerId(point) === playerId ? 1 : 0);

  switch (metricKey) {
    case "score":
      return score;
    case "totalPrestige":
      return totalPrestige;
    case "prestige":
      return n(record?.prestige) || totalPrestige;
    case "directPrestige":
      return directPrestige;
    case "assistPrestigeReceived":
      return assistPrestigeReceived;
    case "assistPrestigeSent":
      return assistPrestigeSent;
    case "objectivePrestige":
      return objectivePrestige;
    case "assists":
      return assists;
    case "contracts":
      return contracts;
    case "failures":
      return failures;
    case "turns":
      return turns;
    case "wins":
      return wins;
    case "efficiency":
      return turns > 0 ? score / turns : 0;
    // Per assist and per contract, as the game engine defines them.
    case "assistEfficiency":
      return getAssistEfficiency(assistPrestigeReceived, assists);
    case "directEfficiency":
      return getDirectEfficiency(directPrestige, contracts);
    case "contractSuccessRate":
      return safeDivide(contracts, contracts + failures) * 100;
    // Same as the server's get_chart_dataset snapshot and the shared reader.
    case "netPrestige":
      return totalPrestige;
    case "supportBalance":
      return assistPrestigeReceived - directPrestige;
    case "elo":
      // Ratings start at 0, so 0 is a real value; fall back only when missing.
      return Number.isFinite(Number(record?.elo))
        ? n(record?.elo)
        : Number.isFinite(Number(record?.rating))
          ? n(record?.rating)
          : 0;
    case "eloDelta":
      return n(record?.eloDelta);
    case "closeGames":
      return n(record?.closeGames);
    case "prestigeMargin":
      return n(record?.prestigeMargin);
    case "avgStartSeat":
      return (
        n(record?.avgStartSeat) ||
        n(record?.startSeat) ||
        n(record?.seat) ||
        n(record?.turnOrder)
      );
    case "recentFormDelta":
      return n(record?.recentFormDelta);
    case "leadConversion":
      return n(record?.leadConversion);
    case "lateLeadConversion":
      return n(record?.lateLeadConversion);
    default:
      return n(record?.[metricKey]);
  }
}

function hasEnoughGames(row: SummarizedMatrixRow) {
  return (row.summary.gamesPlayed ?? 0) >= MIN_GAMES_FOR_HEATMAP_LABELS;
}

export function sortRows(rows: SummarizedMatrixRow[], sortMode: SortMode) {
  const cloned = [...rows];

  switch (sortMode) {
    case "highestAvg":
      return cloned.sort((a, b) => b.summary.average - a.summary.average);
    case "lowestAvg":
      return cloned.sort((a, b) => a.summary.average - b.summary.average);
    case "highestPeak":
      return cloned.sort((a, b) => b.summary.peak - a.summary.peak);
    case "consistency":
      // A one-game row has a spread of 0 by definition: list it after the
      // rows that have enough games to show a real spread.
      return cloned.sort((a, b) => {
        const aEnough = hasEnoughGames(a);
        const bEnough = hasEnoughGames(b);
        if (aEnough !== bEnough) return aEnough ? -1 : 1;
        return a.summary.consistency - b.summary.consistency;
      });
    case "latest": {
      // Each row's latest value can come from a different game. Rows from
      // the latest game come first, by their value there; then rows whose
      // last game was earlier, most recent first.
      const lastRound = Math.max(0, ...cloned.map((row) => row.summary.latestRound ?? 0));
      return cloned.sort((a, b) => {
        const aRound = a.summary.latestRound ?? 0;
        const bRound = b.summary.latestRound ?? 0;
        const aInLatest = aRound === lastRound;
        const bInLatest = bRound === lastRound;
        if (aInLatest !== bInLatest) return aInLatest ? -1 : 1;
        if (aRound !== bRound) return bRound - aRound;
        return b.summary.latest - a.summary.latest;
      });
    }
    case "default":
    default:
      return cloned;
  }
}

function buildAbsentCell(round: number): MatrixCell {
  return {
    round,
    rawValue: 0,
    displayValue: 0,
    fill: "rgba(255,255,255,0.03)",
    intensity: 0,
    text: "—",
    textColor: themeColors.text.muted,
    absent: true,
  };
}

export function buildMatrixRow(
  player: HeatmapPlayer,
  points: SnapshotPoint[],
  metricKey: string,
  mode: HeatmapMode,
  playerIndex: number
): SummarizedMatrixRow {
  // null = the player has no entry for that game: they did not play it.
  const rawValues = points.map((point) => {
    const entry = point.snapshot?.[player.id];
    return hasChartMetricEntry(entry)
      ? resolveMetricValue(entry, metricKey, point, player.id)
      : null;
  });
  const playedValues = rawValues.filter((value): value is number => value != null);
  const playerAverage = average(playedValues);

  let previousPlayed: number | null = null;
  const cells = rawValues.map((rawValue, index): MatrixCell => {
    if (rawValue == null) return buildAbsentCell(index + 1);

    const point = points[index];
    // Lobby and rank only count the players who have an entry in that game.
    const lobbyValues = Object.entries(point?.snapshot ?? {})
      .filter(([, entry]) => hasChartMetricEntry(entry))
      .map(([id, entry]) => resolveMetricValue(entry, metricKey, point, id));
    const lobbyAverage = average(lobbyValues);
    const rank = 1 + lobbyValues.filter((value) => value > rawValue).length;

    // Swing compares with the player's previous game played, not with the
    // previous column, which may be a game they missed.
    const previousRaw: number = previousPlayed ?? rawValue;
    previousPlayed = rawValue;

    let displayValue = rawValue;

    switch (mode) {
      case "relativeToLobby":
        displayValue = rawValue - lobbyAverage;
        break;
      case "relativeToPlayerAverage":
        displayValue = rawValue - playerAverage;
        break;
      case "rank":
        displayValue = rank;
        break;
      case "swing":
        displayValue = rawValue - previousRaw;
        break;
      case "raw":
      default:
        displayValue = rawValue;
        break;
    }

    const fill = buildFill(mode, displayValue);

    return {
      round: index + 1,
      rawValue,
      displayValue,
      fill: fill.fill,
      intensity: fill.intensity,
      text: formatDisplayValue(displayValue, mode, metricKey),
      textColor:
        mode === "rank"
          ? themeColors.text.body
          : Math.abs(displayValue) > 6
            ? themeColors.text.primary
            : themeColors.text.body,
    };
  });

  let latestRound = 0;
  rawValues.forEach((value, index) => {
    if (value != null) latestRound = index + 1;
  });

  return {
    id: player.id,
    label: player.name,
    shortLabel: player.name,
    color: getPlayerColor(player.color, playerIndex),
    cells,
    summary: {
      average: playerAverage,
      peak: playedValues.length ? Math.max(...playedValues) : 0,
      latest: playedValues[playedValues.length - 1] ?? 0,
      consistency: stdDev(playedValues),
      gamesPlayed: playedValues.length,
      latestRound,
    },
  };
}

export type HeatmapInsight = {
  topAverage: SummarizedMatrixRow | null;
  topPeak: SummarizedMatrixRow | null;
  mostStable: SummarizedMatrixRow | null;
};

/**
 * The focus card's picks. The lead (top average) and Steadiest need two
 * games; if nobody has two, the best average among players with a game
 * still leads. A peak is one game by nature, so anyone can hold it.
 */
export function buildHeatmapInsight(matrix: SummarizedMatrixRow[]): HeatmapInsight | null {
  if (!matrix.length) return null;

  const playedRows = matrix.filter((row) => (row.summary.gamesPlayed ?? 0) > 0);
  const labelledRows = playedRows.filter(hasEnoughGames);
  const leadPool = labelledRows.length ? labelledRows : playedRows;

  return {
    topAverage: [...leadPool].sort((a, b) => b.summary.average - a.summary.average)[0] ?? null,
    topPeak: [...playedRows].sort((a, b) => b.summary.peak - a.summary.peak)[0] ?? null,
    mostStable:
      [...labelledRows].sort((a, b) => a.summary.consistency - b.summary.consistency)[0] ??
      null,
  };
}
