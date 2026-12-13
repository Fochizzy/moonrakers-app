import { palette } from "@/theme/colors";

export const PLAYER_COLOR_NAMES = [
  "green",
  "purple",
  "blue",
  "orange",
  "yellow",
] as const;

export type PlayerColorName = (typeof PLAYER_COLOR_NAMES)[number];

export const PLAYER_COLOR_ACCENTS = {
  green: palette.player.green.accent,
  purple: palette.player.purple.accent,
  blue: palette.player.blue.accent,
  orange: palette.player.orange.accent,
  yellow: palette.player.yellow.accent,
} as const satisfies Record<PlayerColorName, string>;

const LEGACY_COLOR_MAP: Record<string, PlayerColorName> = {
  green: "green",
  lime: "green",
  "#22c55e": "green",
  "#96c260": "green",
  "#14b8a6": "green",

  purple: "purple",
  violet: "purple",
  indigo: "purple",
  "#8b5cf6": "purple",
  "#a855f7": "purple",
  "#d082d7": "purple",
  "#ec4899": "purple",

  blue: "blue",
  sky: "blue",
  cyan: "blue",
  "#38bdf8": "blue",
  "#3b82f6": "blue",
  "#40acc9": "blue",
  "#60a5fa": "blue",

  orange: "orange",
  amber: "orange",
  "#f59e0b": "orange",
  "#f97316": "orange",
  "#ff8c00": "orange",
  "#f28413": "orange",
  "#ef4444": "orange",

  yellow: "yellow",
  gold: "yellow",
  "#eab308": "yellow",
  "#facc15": "yellow",
  "#ecc58a": "yellow",
};

const ACCENT_COLOR_MAP = new Map(
  PLAYER_COLOR_NAMES.map((name) => [
    PLAYER_COLOR_ACCENTS[name].toLowerCase(),
    name,
  ]),
);

export function recognizePlayerColor(color?: string | null): PlayerColorName | undefined {
  if (typeof color !== "string") return undefined;
  const normalized = color.trim().toLowerCase();
  return ACCENT_COLOR_MAP.get(normalized) ??
    (Object.prototype.hasOwnProperty.call(LEGACY_COLOR_MAP, normalized)
      ? LEGACY_COLOR_MAP[normalized]
      : undefined);
}

export function getKnownPlayerAccent(color?: string | null): string | undefined {
  const name = recognizePlayerColor(color);
  return name ? PLAYER_COLOR_ACCENTS[name] : undefined;
}

export function isPlayerColorName(value: unknown): value is PlayerColorName {
  return (
    typeof value === "string" &&
    PLAYER_COLOR_NAMES.includes(value.trim().toLowerCase() as PlayerColorName)
  );
}

export function normalizeStoredPlayerColor(
  color?: string | null,
  fallback: PlayerColorName = "blue"
): PlayerColorName {
  return recognizePlayerColor(color) ?? fallback;
}

export function getFallbackPlayerColor(index = 0): PlayerColorName {
  return PLAYER_COLOR_NAMES[index % PLAYER_COLOR_NAMES.length] ?? "blue";
}

export function resolveStoredPlayerColor(
  color?: string | null,
  index = 0
): PlayerColorName {
  return normalizeStoredPlayerColor(color, getFallbackPlayerColor(index));
}

export function serializePlayerColor(
  color?: string | null,
  index = 0
): PlayerColorName {
  return resolveStoredPlayerColor(color, index);
}

export function migratePlayersToThemeColors<T extends { color?: string | null }>(
  players: T[]
): Array<Omit<T, "color"> & { color: PlayerColorName }> {
  return players.map((player, index) => ({
    ...player,
    color: resolveStoredPlayerColor(player.color, index),
  }));
}
