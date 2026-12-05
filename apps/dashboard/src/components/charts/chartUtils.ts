import { getPlayerChartColor } from "@/lib/playerColor";

export function asRecord(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function asArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object")
    : [];
}

export function toText(value: unknown, fallback = "") {
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : fallback;
}

export function toNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string") {
    const cleaned = value.replace(/[^0-9.-]+/g, "");
    if (!/[0-9]/.test(cleaned)) {
      return null;
    }

    const normalized = Number(cleaned);
    return Number.isFinite(normalized) ? normalized : null;
  }

  return null;
}

export type ChartPlayer = {
  color: string;
  id: string;
  label: string;
};

export function resolveChartPlayer(
  data: Record<string, unknown>,
  playerId: unknown,
  playerLabel: unknown,
  fallbackLabel: string,
  fallbackColor = "var(--blue)",
): ChartPlayer {
  const id = toText(playerId).trim();
  const label = toText(playerLabel).trim();
  const directory = [...asArray(data.sourcePlayers), ...asArray(data.players), ...asArray(data.nodes)];
  const nameOf = (player: Record<string, unknown>) =>
    toText(player.name ?? player.playerName ?? player.displayName ?? player.label).trim();
  const player = (id && directory.find((entry) => toText(entry.id) === id)) ||
    (label && directory.find((entry) => nameOf(entry) === label)) || {};
  const identity = id || toText(player.id).trim() || label;

  return {
    id: identity,
    label: label || nameOf(player) || fallbackLabel,
    color: identity ? getPlayerChartColor(identity, toText(player.color)) : fallbackColor,
  };
}

export function resolveComparisonPlayers(data: Record<string, unknown>) {
  const meta = asRecord(data.meta);
  return {
    focus: resolveChartPlayer(
      data,
      data.focusPlayerId ?? data.playerId ?? meta.focusPlayerId,
      data.primaryLabel,
      "Focus player",
    ),
    compare: resolveChartPlayer(
      data,
      data.opponentId ?? data.comparePlayerId ?? data.compareId ?? meta.comparePlayerId,
      data.comparisonLabel,
      "Comparison player",
      "var(--accent)",
    ),
  };
}

export function extractNumericKeys(rows: Array<Record<string, unknown>>) {
  const keySet = new Set<string>();

  for (const row of rows) {
    for (const [key, value] of Object.entries(row)) {
      if (toNumber(value) !== null) {
        keySet.add(key);
      }
    }
  }

  return Array.from(keySet);
}
