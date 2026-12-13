import { chartColors, withAlpha } from "@/utils/chartTheme";
import { MOONRAKERS_PALETTE } from "@/theme/moonrakersPalette";
import { PLAYER_COLOR_ACCENTS } from "@/utils/playerColor";

import { colors as themeColors, palette as themePalette } from '@/theme/colors';
export type ChartTone =
  | "neutral"
  | "accent"
  | "blue"
  | "green"
  | "danger"
  | "warning";

export type ChartStageTone = "standard" | "comparison" | "compact";

export type ChartStagePreset = {
  shellFill: string;
  shellBorder: string;
  plotFill: string;
  plotBorder: string;
  beamFill: string;
  beamStroke: string;
  glowColor: string;
  inactiveOpacity: number;
  focusCardFill: string;
  focusCardBorder: string;
};

export const CHART_COLORS = {
  bg: chartColors.bg,
  card: chartColors.panelBg,
  cardAlt: MOONRAKERS_PALETTE.raised,
  panel: chartColors.surfaceBg,
  panelStrong: chartColors.panelBgStrong,
  text: chartColors.text,
  textStrong: chartColors.textStrong,
  wrap: themeColors.text.body,
  sub: themeColors.text.secondary,
  muted: chartColors.muted,
  accent: chartColors.primary,
  accentSoft: withAlpha(chartColors.primary, 0.18),
  blue: PLAYER_COLOR_ACCENTS.blue,
  blueSoft: withAlpha(PLAYER_COLOR_ACCENTS.blue, 0.18),
  green: themeColors.accent.success,
  greenSoft: "rgba(34,197,94,0.16)",
  danger: themePalette.red[400],
  dangerSoft: "rgba(248,113,113,0.14)",
  red: themeColors.accent.error,
  redSoft: "rgba(239,68,68,0.16)",
  warning: themeColors.accent.warning,
  warningSoft: "rgba(245,158,11,0.18)",
  signal: themeColors.accent.signal,
  signalSoft: "rgba(45,212,191,0.16)",
  border: "rgba(255,255,255,0.08)",
  borderStrong: "rgba(255,255,255,0.16)",
  grid: "rgba(255,255,255,0.06)",
  whiteSoft: "rgba(255,255,255,0.06)",
  backgroundDim: "rgba(5,10,22,0.70)",
} as const;

export const CHART_LAYOUT = {
  screenPadding: 12,
  sectionGap: 8,
  cardGap: 6,
  sectionRadius: 18,
  cardRadius: 16,
  chipRadius: 14,
} as const;

export const CHART_STAGE_PRESETS: Record<ChartStageTone, ChartStagePreset> = {
  standard: {
    shellFill: CHART_COLORS.cardAlt,
    shellBorder: CHART_COLORS.border,
    plotFill: withAlpha(chartColors.panelBgStrong, 0.9),
    plotBorder: withAlpha(themePalette.white, 0.06),
    beamFill: withAlpha(CHART_COLORS.accent, 0.16),
    beamStroke: withAlpha(CHART_COLORS.accent, 0.32),
    glowColor: withAlpha(CHART_COLORS.accent, 0.28),
    inactiveOpacity: 0.34,
    focusCardFill: withAlpha(CHART_COLORS.accent, 0.08),
    focusCardBorder: withAlpha(CHART_COLORS.accent, 0.34),
  },
  comparison: {
    shellFill: CHART_COLORS.cardAlt,
    shellBorder: CHART_COLORS.borderStrong,
    plotFill: withAlpha(chartColors.panelBgStrong, 0.94),
    plotBorder: withAlpha(themePalette.white, 0.08),
    beamFill: withAlpha(CHART_COLORS.blue, 0.16),
    beamStroke: withAlpha(CHART_COLORS.blue, 0.32),
    glowColor: withAlpha(CHART_COLORS.blue, 0.24),
    inactiveOpacity: 0.3,
    focusCardFill: withAlpha(CHART_COLORS.blue, 0.08),
    focusCardBorder: withAlpha(CHART_COLORS.blue, 0.3),
  },
  compact: {
    shellFill: CHART_COLORS.card,
    shellBorder: CHART_COLORS.border,
    plotFill: withAlpha(chartColors.panelBgStrong, 0.88),
    plotBorder: withAlpha(themePalette.white, 0.04),
    beamFill: withAlpha(CHART_COLORS.accent, 0.12),
    beamStroke: withAlpha(CHART_COLORS.accent, 0.24),
    glowColor: withAlpha(CHART_COLORS.accent, 0.2),
    inactiveOpacity: 0.26,
    focusCardFill: withAlpha(CHART_COLORS.cardAlt, 0.96),
    focusCardBorder: CHART_COLORS.border,
  },
} as const;

export function getChartStagePreset(tone: ChartStageTone = "standard") {
  return CHART_STAGE_PRESETS[tone] ?? CHART_STAGE_PRESETS.standard;
}

export function getChartToneStyles(tone: ChartTone = "neutral") {
  switch (tone) {
    case "accent":
      return { bg: CHART_COLORS.accentSoft, value: CHART_COLORS.accent };
    case "blue":
      return { bg: CHART_COLORS.blueSoft, value: CHART_COLORS.blue };
    case "green":
      return { bg: CHART_COLORS.greenSoft, value: CHART_COLORS.green };
    case "danger":
      return { bg: CHART_COLORS.dangerSoft, value: CHART_COLORS.danger };
    case "warning":
      return { bg: CHART_COLORS.warningSoft, value: CHART_COLORS.warning };
    case "neutral":
    default:
      return { bg: CHART_COLORS.whiteSoft, value: CHART_COLORS.textStrong };
  }
}

export function getChartCardBackground(
  variant: "default" | "alt" | "highlight" = "default"
) {
  switch (variant) {
    case "alt":
      return CHART_COLORS.cardAlt;
    case "highlight":
      return withAlpha(CHART_COLORS.accent, 0.12);
    case "default":
    default:
      return CHART_COLORS.card;
  }
}

export function getChartCardBorder(
  tone: ChartTone = "neutral",
  emphasized = false
) {
  if (!emphasized || tone === "neutral") return CHART_COLORS.border;
  return withAlpha(getChartToneStyles(tone).value, 0.42);
}

export function getQuietChipStyle(tone: ChartTone = "neutral") {
  const resolved = getChartToneStyles(tone);
  return {
    backgroundColor: withAlpha(resolved.value, tone === "neutral" ? 0.08 : 0.14),
    borderColor: withAlpha(resolved.value, tone === "neutral" ? 0.14 : 0.26),
    textColor: tone === "neutral" ? CHART_COLORS.sub : resolved.value,
  };
}

export { withAlpha as withChartAlpha };
