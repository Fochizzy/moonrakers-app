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
    base: '#22C55E',
    light: '#183126',
    border: '#24543A',
    text: '#DCFCE7',
    subtext: '#A7F3D0',
  },
  purple: {
    base: '#A855F7',
    light: '#2B1F3D',
    border: '#5B3B83',
    text: '#F3E8FF',
    subtext: '#D8B4FE',
  },
  blue: {
    base: '#3B82F6',
    light: '#1A2C45',
    border: '#31527F',
    text: '#DBEAFE',
    subtext: '#93C5FD',
  },
  yellow: {
    base: '#EAB308',
    light: '#3B3317',
    border: '#7C6720',
    text: '#FEF3C7',
    subtext: '#FDE68A',
  },
  orange: {
    base: '#F97316',
    light: '#3B2619',
    border: '#7C4421',
    text: '#FFEDD5',
    subtext: '#FDBA74',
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

const PLAYER_CHART_PALETTE = [
  ...CHART_COLOR_ORDER.map(getPlayerBaseColor),
  '#2DD4BF',
  '#F472B6',
  '#67E8F9',
  '#A3E635',
  '#FB7185',
  '#A5B4FC',
  '#FBBF86',
  '#C084FC',
  '#FDA4AF',
  '#34D399',
  '#60A5FA',
  '#FDBA74',
  '#F0ABFC',
  '#38BDF8',
  '#FDE047',
  '#86EFAC',
  '#E879F9',
  '#C4B5FD',
] as const;

function linearChannel(hex: string, offset: number): number {
  const channel = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  return linearChannel(hex, 1) * 0.2126 +
    linearChannel(hex, 3) * 0.7152 +
    linearChannel(hex, 5) * 0.0722;
}

const chartSurfaceLuminance = relativeLuminance('#202941');

/** Keep a player's chart marks consistent even when a dataset omits their saved
 * accent. Legacy rows without an identity can still use their saved color. */
export function getPlayerChartColor(playerId: string, storedColor?: string | null): string {
  const identity = playerId.trim().toLowerCase();
  if (identity) {
    let hash = 2166136261;
    for (let index = 0; index < identity.length; index += 1) {
      hash = Math.imul(hash ^ identity.charCodeAt(index), 16777619);
    }
    return PLAYER_CHART_PALETTE[(hash >>> 0) % PLAYER_CHART_PALETTE.length] ?? PLAYER_COLOR_MAP.blue.base;
  }

  const value = storedColor?.trim().toLowerCase() ?? '';
  const namedColor = CHART_COLOR_ORDER.find((name) => name === value);
  if (namedColor) return PLAYER_COLOR_MAP[namedColor].base;

  if (/^#[\da-f]{6}$/.test(value)) {
    const contrast = (relativeLuminance(value) + 0.05) / (chartSurfaceLuminance + 0.05);
    if (contrast >= 3) return value.toUpperCase();
  }

  return PLAYER_COLOR_MAP.blue.base;
}

export const APP_COLORS = {
  background: '#0B1020',
  card: '#162033',
  cardBorder: '#253247',
  overlay: 'rgba(0,0,0,0.16)',

  textPrimary: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
};

export const COLORS = {
  bg: "#081120",
  bgDeep: "#040814",
  card: "rgba(12,18,38,0.92)",
  cardAlt: "rgba(16,24,48,0.95)",
  surface: "#0A1428",
  surfaceAlt: "#0F172A",
  surfaceGlass: "#0B1323",
  text: "#E2E8F0",
  textPrimary: "#F8FBFF",
  textSecondary: "#C7D6F3",
  textMuted: "#8EA6C8",
  sub: "#94A3B8",
  muted: "#64748B",
  accent: "#A855F7",
  accentSoft: "rgba(168,85,247,0.18)",
  purple: "#A855F7",
  blue: "#3B82F6",
  blueSoft: "rgba(59,130,246,0.18)",
  blueGlow: "#60A5FA",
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
  borderStrong: "rgba(139,92,246,0.36)",
  whiteSoft: "rgba(255,255,255,0.06)",
  input: "rgba(255,255,255,0.045)",
} as const;
