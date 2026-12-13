import React, { useMemo } from "react";
import { Image, StyleSheet, Text, View } from "react-native";

import { palette as themePalette } from "@/theme/colors";
import { MOONRAKERS_PALETTE } from "@/theme/moonrakersPalette";
import type { PlayerIconIdentity } from "@/utils/playerPortraitCatalog";
import { resolvePlayerIconArtwork } from "@/utils/playerPortraits";
import { getPlayerAccentColor } from "@/utils/turnTheme";

export type PlayerCardIconPlayer = PlayerIconIdentity & {
  initials?: string;
};

type Props = {
  player?: PlayerCardIconPlayer | null;
  size?: number;
  height?: number;
  borderRadius?: number;
  showInitial?: boolean;
  showInitialBadge?: boolean;
  showBorder?: boolean;
};

function getSingleInitial(value?: string) {
  const safe = typeof value === "string" ? value.trim() : "";
  return safe ? safe.charAt(0).toUpperCase() : "?";
}

export default function PlayerCardIcon({
  player,
  size = 44,
  height = Math.round(size * 1.35),
  borderRadius = 12,
  showInitial = true,
  showInitialBadge = showInitial,
  showBorder = true,
}: Props) {
  const { color, source } = useMemo(
    () => resolvePlayerIconArtwork(player),
    [player],
  );
  const accent = getPlayerAccentColor(color);
  const initial = getSingleInitial(
    typeof player?.initials === "string" && player.initials.trim()
      ? player.initials
      : player?.name
  );

  return (
    <View
      style={[
        styles.shell,
        {
          width: size,
          height,
          borderRadius,
          borderColor: showBorder ? `${accent}55` : "transparent",
        },
      ]}
    >
      {source ? (
        <Image source={source} resizeMode="cover" style={styles.image} accessible={false} />
      ) : null}
      {showInitial && !source ? (
        <Text style={[styles.emptyInitial, { color: accent, fontSize: Math.min(18, size * 0.5) }]}>
          {initial}
        </Text>
      ) : null}

      {source && showInitialBadge ? (
        <View style={[styles.initialBadge, { borderColor: `${accent}88` }]}>
          <Text style={styles.initialText}>{initial}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 1,
    backgroundColor: MOONRAKERS_PALETTE.surface,
    position: "relative",
  },
  image: {
    ...StyleSheet.absoluteFill,
    width: "100%",
    height: "100%",
  },
  emptyInitial: {
    fontWeight: "900",
  },
  initialBadge: {
    position: "absolute",
    left: 4,
    top: 4,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: "rgba(8,17,32,0.84)",
    alignItems: "center",
    justifyContent: "center",
  },
  initialText: {
    color: themePalette.white,
    fontSize: 12,
    fontWeight: "800",
  },
});
