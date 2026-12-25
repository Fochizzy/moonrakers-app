import React from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { Image, StyleSheet, View, type ImageSourcePropType } from "react-native";

import { MOONRAKERS_PALETTE } from "@/theme/moonrakersPalette";
import { APP_ICONS, type AppIconKey } from "@/utils/iconAccess";

type ArtworkButtonIconProps = {
  iconKey?: AppIconKey | null;
  symbol?: React.ComponentProps<typeof Ionicons>["name"];
  artwork?: ImageSourcePropType;
  size: number;
  accent?: string;
  highlighted?: boolean;
  pressed?: boolean;
};

export default function ArtworkButtonIcon({
  iconKey,
  symbol,
  artwork,
  size,
  accent = MOONRAKERS_PALETTE.accent,
  highlighted = false,
  pressed = false,
}: ArtworkButtonIconProps) {
  const radius = Math.round(size * 0.22);

  return (
    <View
      accessible={false}
      aria-hidden
      pointerEvents="none"
      style={[styles.base, { width: size, height: size, borderRadius: radius }]}
    >
      <View
        style={[
          styles.face,
          {
            top: pressed ? 3 : 0,
            bottom: pressed ? 1 : 4,
            borderRadius: radius,
            borderTopColor: highlighted ? accent : `${accent}AB`,
            borderLeftColor: `${accent}63`,
            padding: Math.round(size * 0.072),
          },
        ]}
      >
        <LinearGradient
          colors={[
            highlighted ? MOONRAKERS_PALETTE.highlight : MOONRAKERS_PALETTE.steel,
            MOONRAKERS_PALETTE.raised,
            MOONRAKERS_PALETTE.background,
          ]}
          locations={[0, 0.54, 1]}
          style={StyleSheet.absoluteFill}
        />
        {iconKey ? (
          <Image source={artwork ?? APP_ICONS[iconKey]} resizeMode="contain" style={styles.artwork} />
        ) : symbol ? (
          <View style={styles.symbol}>
            <Ionicons name={symbol} size={Math.round(size * 0.58)} color={accent} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    flexShrink: 0,
    backgroundColor: MOONRAKERS_PALETTE.deep,
  },
  face: {
    position: "absolute",
    left: 0,
    right: 0,
    overflow: "hidden",
    borderWidth: 1,
    borderRightColor: MOONRAKERS_PALETTE.steel,
    borderBottomColor: MOONRAKERS_PALETTE.deep,
    backgroundColor: MOONRAKERS_PALETTE.raised,
  },
  symbol: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  artwork: {
    width: "100%",
    height: "100%",
    borderRadius: 7,
  },
});
