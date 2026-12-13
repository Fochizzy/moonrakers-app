// Pure data model for the bar chart: one row per player, aggregated over
// the games (snapshots) they played. Kept free of React so it can be tested
// by running it.
import { getAssistEfficiency, getDirectEfficiency } from "@/engine/gameEngine";
import { getKnownPlayerAccent, resolveStoredPlayerColor } from "@/utils/playerColor";
import { getPlayerAccentColor } from "@/utils/turnTheme";

import { colors as themeColors, palette as themePalette } from '@/theme/colors';
export type ChartDatum = {
  round?: number;
  gameIndex?: number;
  label?: string;
  snapshot?: Record<string, unknown>;
  winnerId?: string;
  selectedWinnerId?: string;
  manualWinnerId?: string;
  [key: string]: unknown;
};

export type Player = {
  id?: string;
  name?: string;
  color?: string;
  [key: string]: unknown;
};

export type ValueMode = "total" | "average" | "peak" | "latest" | "share";

export type ResolvedPlayer = {
  id: string;
  name: string;
  color: string;
};

export type AggregatedRow = {
  id: string;
  label: string;
  color: string;
  totals: Record<string, number>;
  pointCount: number;
};

export function sanitizeArray<T>(value: T[] | undefined): T[] {
  return Array.isArray(value) ? value : [];
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function safeDivide(numerator: number, denominator: number): number {
  return denominator > 0 ? numerator / denominator : 0;
}

function normalizePlayerId(player: Player, _index: number): string | null {
  if (typeof player?.id === "string" && player.id.trim()) {
    return player.id.trim();
  }
  return null;
}

function normalizePlayerName(player: Player, index: number): string {
  if (typeof player?.name === "string" && player.name.trim()) {
    return player.name.trim();
  }
  const id = normalizePlayerId(player, index);
  return id || `Player ${index + 1}`;
}

function normalizeColor(color?: string, index = 0): string {
  const raw = String(color ?? "").trim();
  if (raw.startsWith("#") || raw.startsWith("rgb") || raw.startsWith("hsl")) {
    return getKnownPlayerAccent(raw) ?? raw;
  }

  if (raw) {
    return getPlayerAccentColor(resolveStoredPlayerColor(raw, index));
  }

  const fallback = [
  themePalette.player.green.accent,
  themePalette.player.purple.accent,
  themePalette.player.blue.accent,
  themePalette.player.orange.accent,
  themePalette.player.yellow.accent,
  themeColors.accent.error,
];

  return fallback[index % fallback.length] ?? themeColors.accent.primary;
}

function uniquePlayers(players: Player[]) {
  const seen = new Set<string>();
  const result: Player[] = [];

  players.forEach((player, index) => {
    const id = normalizePlayerId(player, index);
    const key = id ? `id:${id}` : `idx:${index}`;
    if (seen.has(key)) return;
    seen.add(key);
    result.push(player);
  });

  return result;
}

function sumPrestigeLikeRecord(record: Record<string, unknown>) {
  const totalPrestige = asNumber(record.totalPrestige);
  if (totalPrestige != null) return totalPrestige;

  const prestige = asNumber(record.prestige);
  if (prestige != null) return prestige;

  return (
    (asNumber(record.directPrestige) ?? 0) +
    (asNumber(record.assistPrestigeReceived) ?? 0) +
    (asNumber(record.objectivePrestige) ?? 0)
  );
}

function getGameWinnerId(point: ChartDatum): string | null {
  const possible =
    point?.winnerId ??
    point?.selectedWinnerId ??
    point?.manualWinnerId ??
    null;

  return typeof possible === "string" && possible.trim() ? possible : null;
}

export function resolveBaseMetric(
  record: Record<string, unknown>,
  metricKey: string,
  point?: ChartDatum,
  playerId?: string
): number {
  const directPrestige =
    asNumber(record.directPrestige) ??
    asNumber(record.selfPrestige) ??
    asNumber(record.prestigeFromSelf) ??
    0;

  const assistPrestigeReceived =
    asNumber(record.assistPrestigeReceived) ??
    asNumber(record.assistsReceived) ??
    asNumber(record.assistIn) ??
    0;

  const assistPrestigeSent =
    asNumber(record.assistPrestigeSent) ??
    asNumber(record.assistsSent) ??
    0;

  const objectivePrestige =
    asNumber(record.objectivePrestige) ??
    asNumber(record.objectiveCount) ??
    0;

  const contracts =
    asNumber(record.contracts) ??
    asNumber(record.successes) ??
    asNumber(record.contractSuccesses) ??
    asNumber(record.successfulContracts) ??
    0;

  const failures =
    asNumber(record.failures) ??
    asNumber(record.contractFailures) ??
    asNumber(record.failedContracts) ??
    0;

  const assists =
    asNumber(record.assists) ??
    asNumber(record.assistGiven) ??
    asNumber(record.assistsGiven) ??
    0;

  const turns =
    asNumber(record.turns) ??
    asNumber(record.turnCount) ??
    1;

  const score =
    asNumber(record.score) ??
    sumPrestigeLikeRecord(record);

  const totalPrestige = sumPrestigeLikeRecord(record);
  const games = 1;
  const wins =
    asNumber(record.win) ??
    (point && playerId && getGameWinnerId(point) === playerId ? 1 : 0);

  const elo =
    asNumber(record.elo) ??
    asNumber(record.rating) ??
    1200;

  const eloDelta = asNumber(record.eloDelta) ?? 0;
  const closeGames = asNumber(record.closeGames) ?? 0;
  const prestigeMargin = asNumber(record.prestigeMargin) ?? 0;
  const avgStartSeat =
    asNumber(record.avgStartSeat) ??
    asNumber(record.startSeat) ??
    asNumber(record.seat) ??
    asNumber(record.turnOrder) ??
    0;
  const recentFormDelta = asNumber(record.recentFormDelta) ?? 0;
  const leadConversion = asNumber(record.leadConversion) ?? 0;
  const lateLeadConversion = asNumber(record.lateLeadConversion) ?? 0;

  switch (metricKey) {
    case "games":
      return games;
    case "wins":
      return wins;
    case "winRate":
      return wins * 100;
    case "score":
      return score;
    case "totalPrestige":
      return totalPrestige;
    case "prestige":
      return asNumber(record.prestige) ?? totalPrestige;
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
      return elo;
    case "eloDelta":
      return eloDelta;
    case "closeGames":
      return closeGames;
    case "prestigeMargin":
      return prestigeMargin;
    case "avgStartSeat":
      return avgStartSeat;
    case "recentFormDelta":
      return recentFormDelta;
    case "leadConversion":
      return leadConversion;
    case "lateLeadConversion":
      return lateLeadConversion;
    default:
      return asNumber(record[metricKey]) ?? 0;
  }
}

export function buildResolvedPlayers(players: Player[]): ResolvedPlayer[] {
  return uniquePlayers(players).map((player, index) => ({
    id: normalizePlayerId(player, index) ?? `player-${index + 1}`,
    name: normalizePlayerName(player, index),
    color: normalizeColor(player.color, index),
  }));
}

export function aggregateRows(
  data: ChartDatum[],
  players: ResolvedPlayer[],
  metricKeys: string[]
): AggregatedRow[] {
  const rows = new Map<string, AggregatedRow>();

  players.forEach((player) => {
    rows.set(player.id, {
      id: player.id,
      label: player.name,
      color: player.color,
      totals: {},
      pointCount: 0,
    });
  });

  data.forEach((point) => {
    const snapshot =
      point?.snapshot && typeof point.snapshot === "object"
        ? (point.snapshot as Record<string, unknown>)
        : null;

    if (!snapshot) return;

    players.forEach((player) => {
      const entry = snapshot[player.id];
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) return;

      const record = entry as Record<string, unknown>;
      const row = rows.get(player.id);
      if (!row) return;

      row.pointCount += 1;

      metricKeys.forEach((metricKey) => {
        const value = resolveBaseMetric(record, metricKey, point, player.id);
        row.totals[metricKey] = (row.totals[metricKey] ?? 0) + value;

        const ratio = POOLED_RATIO_METRICS[metricKey];
        if (ratio) {
          const sumOf = (keys: readonly string[]) =>
            keys.reduce(
              (sum, key) => sum + resolveBaseMetric(record, key, point, player.id),
              0
            );
          const denominator = sumOf(ratio.denominator);
          // A game with nothing to divide by (no attempts, no turns) adds
          // nothing, as its per-game rate reads 0 rather than a real rate.
          if (denominator > 0) {
            row.totals[`${metricKey}__num`] =
              (row.totals[`${metricKey}__num`] ?? 0) + sumOf(ratio.numerator);
            row.totals[`${metricKey}__den`] =
              (row.totals[`${metricKey}__den`] ?? 0) + denominator;
          }
        }

        const peakKey = `${metricKey}__peak`;
        row.totals[peakKey] = Math.max(
          row.totals[peakKey] ?? Number.NEGATIVE_INFINITY,
          value
        );

        row.totals[`${metricKey}__latest`] = value;
      });
    });
  });

  // A charted player with no games in range has nothing to show: leave them
  // out rather than draw a bar of 0 they never scored.
  return Array.from(rows.values()).filter((row) => row.pointCount > 0);
}

/**
 * Rates add up to nonsense across games: three games at 50% contract
 * success are not 150%. Their "total" is the rate over all the games
 * pooled: summed numerator over summed denominator.
 */
export const POOLED_RATIO_METRICS: Readonly<
  Record<string, { numerator: readonly string[]; denominator: readonly string[]; scale: number }>
> = {
  winRate: { numerator: ["wins"], denominator: ["games"], scale: 100 },
  contractSuccessRate: {
    numerator: ["contracts"],
    denominator: ["contracts", "failures"],
    scale: 100,
  },
  efficiency: { numerator: ["score"], denominator: ["turns"], scale: 1 },
  assistEfficiency: { numerator: ["assistPrestigeReceived"], denominator: ["assists"], scale: 1 },
  directEfficiency: { numerator: ["directPrestige"], denominator: ["contracts"], scale: 1 },
};

/**
 * Levels and per-game rates with no components to pool: their "total" is
 * the average over the games played, not a sum.
 */
export const AVERAGED_METRICS: ReadonlySet<string> = new Set([
  "elo",
  "avgStartSeat",
  "leadConversion",
  "lateLeadConversion",
]);

/** The row's value over all its games: a sum, a pooled rate or an average. */
export function resolveRowTotal(row: AggregatedRow, metricKey: string): number {
  const ratio = POOLED_RATIO_METRICS[metricKey];
  if (ratio) {
    return (
      safeDivide(row.totals[`${metricKey}__num`] ?? 0, row.totals[`${metricKey}__den`] ?? 0) *
      ratio.scale
    );
  }
  if (AVERAGED_METRICS.has(metricKey)) {
    return safeDivide(row.totals[metricKey] ?? 0, row.pointCount);
  }
  return row.totals[metricKey] ?? 0;
}

export function getResolvedValue(
  row: AggregatedRow,
  metricKey: string,
  mode: ValueMode,
  rows: AggregatedRow[]
): number {
  const total = row.totals[metricKey] ?? 0;
  const peak = row.totals[`${metricKey}__peak`] ?? 0;
  const latest = row.totals[`${metricKey}__latest`] ?? 0;

  switch (mode) {
    case "average":
      return safeDivide(total, row.pointCount);
    case "peak":
      return peak;
    case "latest":
      return latest;
    case "share": {
      const denominator = rows.reduce(
        (sum, item) => sum + Math.max(0, resolveRowTotal(item, metricKey)),
        0
      );
      return safeDivide(Math.max(0, resolveRowTotal(row, metricKey)), denominator) * 100;
    }
    case "total":
    default:
      return resolveRowTotal(row, metricKey);
  }
}
