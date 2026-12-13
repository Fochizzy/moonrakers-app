import { colors as themeColors, palette } from '@/theme/colors';

export type PlayerColorName =
  | 'green'
  | 'purple'
  | 'blue'
  | 'yellow'
  | 'orange';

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

const NORMALIZED: Record<string, PlayerColorName> = {
  green: 'green',
  purple: 'purple',
  blue: 'blue',
  yellow: 'yellow',
  orange: 'orange',
};

export const DEFAULT_PLAYER_COLOR: PlayerColorName = 'blue';

export function normalizePlayerColor(
  value?: string | null
): PlayerColorName {
  if (!value || typeof value !== 'string') return DEFAULT_PLAYER_COLOR;

  const key = value.trim().toLowerCase();

  return NORMALIZED[key] ?? DEFAULT_PLAYER_COLOR;
}

export function getPlayerColors(
  color?: string | null
): PlayerColorSet {
  const normalized = normalizePlayerColor(color);

  // 🔒 HARD GUARANTEE: always return a valid object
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
  background: themeColors.background.primary,
  card: palette.ink[750],
  cardBorder: '#253247',
  overlay: 'rgba(0,0,0,0.16)',

  textPrimary: themeColors.text.primary,
  textSecondary: palette.slate[300],
  textMuted: themeColors.text.secondary,
};

/** Legacy aliases. Prefer `colors` from '@/theme' in new code. */
export const COLORS = {
  bg: themeColors.background.primary,
  bgDeep: themeColors.background.deep,
  card: "rgba(12,18,38,0.92)",
  cardAlt: "rgba(16,24,48,0.95)",
  surface: palette.ink[850],
  surfaceAlt: palette.ink[800],
  surfaceGlass: "#0B1323",
  text: themeColors.text.body,
  textPrimary: themeColors.text.primary,
  textSecondary: palette.slate[200],
  textMuted: "#8EA6C8",
  sub: themeColors.text.secondary,
  muted: themeColors.text.muted,
  accent: themeColors.accent.primary,
  accentSoft: themeColors.accent.primarySoft,
  purple: palette.violet[500],
  blue: palette.sky[500],
  blueSoft: "rgba(59,130,246,0.18)",
  blueGlow: palette.sky[400],
  green: palette.green[500],
  greenSoft: themeColors.accent.successSoft,
  success: themeColors.accent.success,
  red: palette.red[500],
  redSoft: themeColors.accent.errorSoft,
  danger: themeColors.accent.error,
  dangerSoft: themeColors.accent.errorSoft,
  warning: themeColors.accent.warning,
  warningSoft: themeColors.accent.warningSoft,
  signal: themeColors.accent.signal,
  signalSoft: themeColors.accent.signalSoft,
  cyan: palette.cyan[300],
  border: "rgba(255,255,255,0.08)",
  borderSoft: "rgba(148,163,184,0.18)",
  borderStrong: themeColors.border.brand,
  whiteSoft: "rgba(255,255,255,0.06)",
  input: "rgba(255,255,255,0.045)",
} as const;
