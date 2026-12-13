import {
  PLAYER_COLOR_ACCENTS,
  normalizeStoredPlayerColor,
  type PlayerColorName,
} from './playerColor.ts';
import { darken, lighten } from './turnTheme.ts';
import { MOONRAKERS_PALETTE } from '../theme/moonrakersPalette.ts';

export type { PlayerColorName } from './playerColor.ts';

export type PlayerColorSet = {
  base: string;
  light: string;
  border: string;
  text: string;
  subtext: string;
};

function buildPlayerPalette(base: string): PlayerColorSet {
  return {
    base,
    light: darken(base, 0.78),
    border: darken(base, 0.61),
    text: lighten(base, 0.82),
    subtext: lighten(base, 0.6),
  };
}

const PLAYER_COLOR_MAP: Record<PlayerColorName, PlayerColorSet> = {
  green: buildPlayerPalette(PLAYER_COLOR_ACCENTS.green),
  purple: buildPlayerPalette(PLAYER_COLOR_ACCENTS.purple),
  blue: buildPlayerPalette(PLAYER_COLOR_ACCENTS.blue),
  yellow: buildPlayerPalette(PLAYER_COLOR_ACCENTS.yellow),
  orange: buildPlayerPalette(PLAYER_COLOR_ACCENTS.orange),
};

export const DEFAULT_PLAYER_COLOR: PlayerColorName = 'blue';

export function normalizePlayerColor(value?: string | null): PlayerColorName {
  return normalizeStoredPlayerColor(value, DEFAULT_PLAYER_COLOR);
}

export function getPlayerColors(color?: string | null): PlayerColorSet {
  return PLAYER_COLOR_MAP[normalizePlayerColor(color)];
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
  purple: PLAYER_COLOR_ACCENTS.purple,
  blue: PLAYER_COLOR_ACCENTS.blue,
  blueSoft: `${PLAYER_COLOR_ACCENTS.blue}2E`,
  blueGlow: MOONRAKERS_PALETTE.accent,
  green: "#22C55E",
  greenSoft: "rgba(34,197,94,0.16)",
  success: "#22C55E",
  red: "#EF4444",
  redSoft: "rgba(239,68,68,0.16)",
  danger: "#EF4444",
  dangerSoft: "rgba(239,68,68,0.16)",
  gold: "#2DD4BF",
  cyan: "#67E8F9",
  border: "rgba(255,255,255,0.08)",
  borderSoft: "rgba(148,163,184,0.18)",
  borderStrong: `${MOONRAKERS_PALETTE.alloy}5C`,
  whiteSoft: "rgba(255,255,255,0.06)",
  input: "rgba(255,255,255,0.045)",
} as const;
