import { MOONRAKERS_PALETTE } from './moonrakersPalette';

const palette = {
  green: {
    500: '#22C55E',
  },

  yellow: {
    400: '#2DD4BF',
  },

  red: {
    500: '#EF4444',
  },

  rank: {
    bronze: '#0F766E',
    silver: '#C0C0C0',
    gold: '#5EEAD4',
    platinum: '#E5E4E2',
    diamond: '#0DCAF0',
  },
} as const;

export const colors = {
  background: {
    primary: MOONRAKERS_PALETTE.background,
    secondary: MOONRAKERS_PALETTE.surface,
    tertiary: MOONRAKERS_PALETTE.raised,
  },

  text: {
    primary: MOONRAKERS_PALETTE.text,
    secondary: MOONRAKERS_PALETTE.secondaryText,
    muted: MOONRAKERS_PALETTE.mutedText,
    brand: MOONRAKERS_PALETTE.accent,
    onAccent: MOONRAKERS_PALETTE.onAccent,
  },

  border: {
    subtle: 'rgba(255,255,255,0.06)',
    strong: `${MOONRAKERS_PALETTE.alloy}45`,
    tile: `${MOONRAKERS_PALETTE.alloy}30`,
    brand: `${MOONRAKERS_PALETTE.accent}66`,
    emphasis: 'rgba(255,255,255,0.18)',
  },

  surface: {
    card: MOONRAKERS_PALETTE.surface,
    elevated: MOONRAKERS_PALETTE.raised,
    hero: MOONRAKERS_PALETTE.surface,
    glass: `${MOONRAKERS_PALETTE.raised}DB`,
    tile: 'rgba(255,255,255,0.05)',
    overlay: `${MOONRAKERS_PALETTE.deep}47`,
    alloy: 'rgba(255,255,255,0.04)',
  },

  accent: {
    primary: MOONRAKERS_PALETTE.accent,
    success: palette.green[500],
    warning: palette.yellow[400],
    error: palette.red[500],
    info: MOONRAKERS_PALETTE.accent,
  },

  interaction: {
    pressed: 'rgba(255,255,255,0.05)',
    hover: 'rgba(255,255,255,0.08)',
    selected: `${MOONRAKERS_PALETTE.accent}2E`,
  },

  rank: palette.rank,
} as const;

export type Colors = typeof colors;
