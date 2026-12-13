import { normalizeStoredPlayerColor, type PlayerColorName } from "./playerColor.ts";
import { colors as themeColors, MOONRAKERS_PALETTE, palette } from "@/theme/colors";

export type { PlayerColorName } from "./playerColor.ts";

export type PlayerColorSet = {
  base: string;
  light: string;
  border: string;
  text: string;
  subtext: string;
};

const PLAYER_COLOR_MAP: Record<PlayerColorName, PlayerColorSet> = {
  green: {
    base: palette.player.green.accent,
    light: palette.player.green.light,
    border: palette.player.green.border,
    text: palette.player.green.text,
    subtext: palette.player.green.subtext,
  },
  purple: {
    base: palette.player.purple.accent,
    light: palette.player.purple.light,
    border: palette.player.purple.border,
    text: palette.player.purple.text,
    subtext: palette.player.purple.subtext,
  },
  blue: {
    base: palette.player.blue.accent,
    light: palette.player.blue.light,
    border: palette.player.blue.border,
    text: palette.player.blue.text,
    subtext: palette.player.blue.subtext,
  },
  yellow: {
    base: palette.player.yellow.accent,
    light: palette.player.yellow.light,
    border: palette.player.yellow.border,
    text: palette.player.yellow.text,
    subtext: palette.player.yellow.subtext,
  },
  orange: {
    base: palette.player.orange.accent,
    light: palette.player.orange.light,
    border: palette.player.orange.border,
    text: palette.player.orange.text,
    subtext: palette.player.orange.subtext,
  },
};

export const DEFAULT_PLAYER_COLOR: PlayerColorName = 'blue';

export function normalizePlayerColor(value?: string | null): PlayerColorName {
  return normalizeStoredPlayerColor(value, DEFAULT_PLAYER_COLOR);
}

export function getPlayerColors(
  color?: string | null
): PlayerColorSet {
  const normalized = normalizePlayerColor(color);

  // ðŸ”’ HARD GUARANTEE: always return a valid object
  return PLAYER_COLOR_MAP[normalized] ?? PLAYER_COLOR_MAP[DEFAULT_PLAYER_COLOR];
}

export function getPlayerBaseColor(color?: string | null) {
  return getPlayerColors(color).base;
}

export function getPlayerLightColor(color?: string | null) {
  return getPlayerColors(color).light;
}

export function getPlayerBorderColor(color?: string | null) {
  return getPlayerColors(color).border;
}

export const CHART_COLOR_ORDER: PlayerColorName[] = [
  'green',
  'purple',
  'blue',
  'yellow',
  'orange',
];

export function getChartColor(index: number): string {
  const key = CHART_COLOR_ORDER[index % CHART_COLOR_ORDER.length] ?? 'blue';
  return PLAYER_COLOR_MAP[key]?.base ?? PLAYER_COLOR_MAP.blue.base;
}

/** Legacy aliases. Prefer `colors` from '@/theme' in new code. */
export const APP_COLORS = {
  background: MOONRAKERS_PALETTE.background,
  card: MOONRAKERS_PALETTE.surface,
  cardBorder: MOONRAKERS_PALETTE.steel,
  overlay: 'rgba(0,0,0,0.16)',

  textPrimary: MOONRAKERS_PALETTE.text,
  textSecondary: MOONRAKERS_PALETTE.secondaryText,
  textMuted: MOONRAKERS_PALETTE.mutedText,
};

export const COLORS = {
  bg: MOONRAKERS_PALETTE.background,
  bgDeep: MOONRAKERS_PALETTE.deep,
  card: `${MOONRAKERS_PALETTE.surface}EB`,
  cardAlt: `${MOONRAKERS_PALETTE.raised}F2`,
  surface: MOONRAKERS_PALETTE.surface,
  surfaceAlt: MOONRAKERS_PALETTE.raised,
  surfaceGlass: MOONRAKERS_PALETTE.surface,
  text: MOONRAKERS_PALETTE.secondaryText,
  textPrimary: MOONRAKERS_PALETTE.text,
  textSecondary: MOONRAKERS_PALETTE.secondaryText,
  textMuted: MOONRAKERS_PALETTE.mutedText,
  sub: MOONRAKERS_PALETTE.mutedText,
  muted: MOONRAKERS_PALETTE.mutedText,
  accent: MOONRAKERS_PALETTE.accent,
  accentSoft: `${MOONRAKERS_PALETTE.accent}2E`,
  purple: palette.player.purple.accent,
  blue: palette.player.blue.accent,
  blueSoft: `${palette.player.blue.accent}2E`,
  blueGlow: MOONRAKERS_PALETTE.accent,
  green: palette.green[500],
  greenSoft: "rgba(34,197,94,0.16)",
  success: themeColors.accent.success,
  red: palette.red[500],
  redSoft: "rgba(239,68,68,0.16)",
  danger: themeColors.accent.error,
  dangerSoft: "rgba(239,68,68,0.16)",
  gold: themeColors.accent.signal,
  warning: themeColors.accent.warning,
  warningSoft: themeColors.accent.warningSoft,
  signal: themeColors.accent.signal,
  signalSoft: themeColors.accent.signalSoft,
  cyan: "#67E8F9",
  border: "rgba(255,255,255,0.08)",
  borderSoft: "rgba(148,163,184,0.18)",
  borderStrong: `${MOONRAKERS_PALETTE.alloy}5C`,
  whiteSoft: "rgba(255,255,255,0.06)",
  input: "rgba(255,255,255,0.045)",
} as const;
