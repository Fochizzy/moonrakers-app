/** Shared colors for the app and dashboard. Use semantic colors in screens. */
// The front of the box sets the surface colors, and its side panel sets the highlights.
export const MOONRAKERS_PALETTE = {
  deep: "#1A1731",
  background: "#252241",
  surface: "#2E2C4F",
  raised: "#3B375C",
  steel: "#605B83",
  highlight: "#7B79AB",
  alloy: "#B9B2A3",
  accent: "#D0CAEF",
  accentPressed: "#B5AED9",
  onAccent: "#101821",
  text: "#F2F5F7",
  secondaryText: "#DDD8EC",
  mutedText: "#BBB4D1",
} as const;

export const palette = {
  ink: {
    950: MOONRAKERS_PALETTE.deep,
    900: MOONRAKERS_PALETTE.background,
    850: '#292646',
    800: '#2C294C',
    750: MOONRAKERS_PALETTE.surface,
    700: '#343153',
    600: MOONRAKERS_PALETTE.raised,
  },

  /** Near-black surfaces for the live game screen, darker than `ink`. */
  void: {
    base: MOONRAKERS_PALETTE.deep,
    panel: MOONRAKERS_PALETTE.background,
    muted: MOONRAKERS_PALETTE.background,
    elevated: MOONRAKERS_PALETTE.raised,
    soft: MOONRAKERS_PALETTE.background,
    card: MOONRAKERS_PALETTE.surface,
  },

  slate: {
    50: '#F8FBFF',
    100: '#E2E8F0',
    200: '#C7D6F3',
    300: '#CBD5E1',
    400: '#94A3B8',
    450: '#8EA6C8',
    500: '#7D8CA3',
    /** Lightest gray that still clears 4.5:1 for small text on every card surface. */
    550: '#8191A8',
    600: '#64748B',
  },

  white: '#FFFFFF',
  black: '#000000',

  violet: {
    200: '#D8B4FE',
    300: '#C084FC',
    500: '#A855F7',
    600: '#9333EA',
  },

  sky: {
    200: '#BFDBFE',
    300: '#93C5FD',
    400: '#60A5FA',
    500: '#3B82F6',
  },

  teal: {
    200: '#99F6E4',
    300: '#5EEAD4',
    400: '#2DD4BF',
  },

  cyan: {
    300: '#67E8F9',
    400: '#38BDF8',
  },

  green: {
    100: '#DCFCE7',
    300: '#86EFAC',
    400: '#4ADE80',
    500: '#22C55E',
  },

  amber: {
    300: '#FCD34D',
    400: '#FBBF24',
    500: '#F59E0B',
  },

  yellow: {
    400: '#FACC15',
  },

  orange: {
    500: '#F97316',
  },

  pink: {
    400: '#F472B6',
  },

  red: {
    200: '#FECACA',
    300: '#FCA5A5',
    400: '#F87171',
    500: '#EF4444',
  },

  /**
   * Player colors — the single source for every surface that paints a player
   * (game screen, history rails, charts, cards, dashboard). Tuned to the
   * physical game's pieces and kept apart from the violet/sky UI accents so a
   * player never reads as a button.
   */
  player: {
    green: { accent: '#93B241', background: '#151B0D', light: '#212F2D', border: '#455C3D', text: '#ECF4E2', subtext: '#C5DDA8' },
    purple: { accent: '#D283C4', background: '#1D121E', light: '#2B2540', border: '#5E426F', text: '#F7E8F8', subtext: '#E5BAE9' },
    blue: { accent: '#00C5FF', background: '#09181C', light: '#132B3E', border: '#215369', text: '#DDF0F5', subtext: '#96D1E1' },
    orange: { accent: '#FE8E3E', background: '#221203', light: '#302520', border: '#6C421C', text: '#FDE9D5', subtext: '#F8BB7D' },
    yellow: { accent: '#FFC800', background: '#211C13', light: '#2F2F33', border: '#695E4E', text: '#FCF5EA', subtext: '#F5DFBF' },
  },

  metal: {
    bronze: '#C08457',
    silver: '#C0C7D1',
    gold: '#E6B84F',
    platinum: '#E5E4E2',
    diamond: '#7DD3FC',
  },
} as const;

/** `#RRGGBB` + alpha → `rgba(...)`. For building translucent tokens. */
export function alpha(hex: string, opacity: number): string {
  const value = hex.replace('#', '');
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${opacity})`;
}

export const colors = {
  background: {
    primary: palette.ink[900],
    deep: palette.ink[950],
    secondary: palette.ink[800],
    tertiary: palette.ink[700],
  },

  text: {
    /** Headings, numbers, primary labels. */
    primary: MOONRAKERS_PALETTE.text,
    /** Body copy. */
    body: MOONRAKERS_PALETTE.secondaryText,
    /** Supporting copy, metadata. */
    secondary: MOONRAKERS_PALETTE.mutedText,
    /** Blue-gray metadata on dark cards (axis labels, captions). */
    subtle: MOONRAKERS_PALETTE.mutedText,
    /** Hints, placeholders, disabled — one step dimmer than secondary. */
    muted: MOONRAKERS_PALETTE.mutedText,
    /** Eyebrows and small labels on dark surfaces. */
    label: palette.sky[300],
    brand: MOONRAKERS_PALETTE.accent,
    onBrand: MOONRAKERS_PALETTE.onAccent,
    onAccent: MOONRAKERS_PALETTE.onAccent,
  },

  border: {
    subtle: 'rgba(255,255,255,0.06)',
    tile: 'rgba(255,255,255,0.08)',
    strong: 'rgba(255,255,255,0.12)',
    emphasis: 'rgba(255,255,255,0.18)',
    brand: alpha(MOONRAKERS_PALETTE.accent, 0.36),
  },

  surface: {
    card: MOONRAKERS_PALETTE.surface,
    elevated: palette.ink[600],
    hero: palette.ink[750],
    glass: alpha(MOONRAKERS_PALETTE.raised, 0.86),
    tile: 'rgba(255,255,255,0.05)',
    overlay: alpha(MOONRAKERS_PALETTE.deep, 0.28),
    /** Dims the screen behind a popup. */
    scrim: alpha(MOONRAKERS_PALETTE.deep, 0.84),
    alloy: 'rgba(255,255,255,0.04)',
  },

  accent: {
    /** Brand primary: main actions, selection, focus. */
    primary: MOONRAKERS_PALETTE.accent,
    primarySoft: alpha(MOONRAKERS_PALETTE.accent, 0.18),
    /** Brand secondary: comparison, links, secondary actions. */
    secondary: palette.sky[400],
    secondarySoft: alpha(palette.sky[400], 0.18),
    /** Neutral highlight for "special" states (stay at base, edits, top marks). */
    signal: palette.teal[400],
    signalSoft: alpha(palette.teal[400], 0.14),
    success: palette.green[500],
    successSoft: alpha(palette.green[500], 0.16),
    warning: palette.amber[500],
    warningSoft: alpha(palette.amber[500], 0.16),
    error: palette.red[500],
    errorSoft: alpha(palette.red[500], 0.16),
    info: palette.sky[400],
  },

  interaction: {
    pressed: 'rgba(255,255,255,0.05)',
    hover: 'rgba(255,255,255,0.08)',
    selected: alpha(MOONRAKERS_PALETTE.accent, 0.18),
  },

  rank: palette.metal,
} as const;

export type Colors = typeof colors;
