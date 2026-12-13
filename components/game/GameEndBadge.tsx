import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import Text from "@/components/ui/Text";
import {
  describeGameEnd,
  getConcededPlayerIds,
  normalizeConcessions,
  type GameEndReason,
} from "@/engine/concessions";
import { COLORS } from "@/utils/colors";

import { palette as themePalette } from '@/theme/colors';
type SavedGameLike = {
  endReason?: GameEndReason | null;
  targetPrestige?: number | null;
  concessions?: unknown;
  totals?: Record<string, { totalPrestige?: number; prestige?: number } | undefined> | null;
};

const AMBER = themePalette.amber[400];

const TONES = {
  neutral: { color: COLORS.blueGlow, backgroundColor: COLORS.blueSoft, borderColor: "rgba(96,165,250,0.4)" },
  warning: { color: AMBER, backgroundColor: "rgba(251,191,36,0.14)", borderColor: "rgba(251,191,36,0.4)" },
  danger: { color: themePalette.red[300], backgroundColor: COLORS.dangerSoft, borderColor: "rgba(239,68,68,0.4)" },
} as const;

/** The best prestige among the players who did not concede. */
function leaderPrestige(game: SavedGameLike): number | null {
  const conceded = getConcededPlayerIds(normalizeConcessions(game.concessions));
  let best: number | null = null;
  for (const [playerId, totals] of Object.entries(game.totals ?? {})) {
    if (conceded.has(playerId)) continue;
    const value = Number(totals?.totalPrestige ?? totals?.prestige);
    if (Number.isFinite(value) && (best === null || value > best)) best = value;
  }
  return best;
}

/**
 * A chip that says how a saved game ended: the target it was played to, that
 * it was called early, or that the last player standing won by concession.
 * Renders nothing for an ordinary game saved before targets existed.
 */
export default function GameEndBadge({
  game,
  style,
}: {
  game: SavedGameLike;
  style?: StyleProp<ViewStyle>;
}) {
  const badge = describeGameEnd({
    endReason: game.endReason,
    targetPrestige: game.targetPrestige,
    leaderPrestige: game.endReason === "called" ? leaderPrestige(game) : null,
  });
  if (!badge) return null;

  const tone = TONES[badge.tone];
  return (
    <View
      style={[styles.chip, { backgroundColor: tone.backgroundColor, borderColor: tone.borderColor }, style]}
      accessible
      accessibilityLabel={badge.label}
    >
      <Text style={[styles.label, { color: tone.color }]} numberOfLines={1}>
        {badge.label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  label: {
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
});
