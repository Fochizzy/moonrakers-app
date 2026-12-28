import React, { useState } from "react";
import { Image, Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import Text from "@/components/ui/Text";
import { MOONRAKERS_PALETTE as ink, palette } from "@/theme/colors";

// The original wordmark is framed with white dots. Both formations use the table's ship pieces.
const wordmark = require("@/assets/moonrakers-wordmark.png");
const fleet = require("@/assets/launch-fleet.png");
const sideFleet = require("@/assets/launch-fleet-right.png");
const wakes = require("@/assets/launch-wakes.png");
const sky = require("@/assets/launch-sky.jpg");

type Props = { busy: boolean; disabled: boolean; name: string; onPress: () => void };

export default function MoonrakersLaunchButton({ busy, disabled, name, onPress }: Props) {
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === "web" && width >= 768;

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={busy ? "Opening Moonrakers" : "Moonrakers, Launch Game"}
        accessibilityHint={name ? `Continue as ${name}` : undefined}
        accessibilityState={{ busy, disabled }}
        disabled={disabled}
        onPress={onPress}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        style={({ pressed }) => [
          styles.button,
          hovered && !disabled && styles.hovered,
          pressed && styles.pressed,
          disabled && styles.disabled,
          focused && !disabled && styles.focused,
        ]}
      >
        <View aria-hidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={styles.art}>
          <Image accessible={false} source={sky} resizeMode="cover" style={styles.full} />
          {desktop ? <Image accessible={false} source={wakes} resizeMode="stretch" style={styles.wakes} /> : null}
          <Image accessible={false} source={desktop ? sideFleet : fleet} resizeMode="contain" style={desktop ? styles.sideFleet : styles.fleet} />
          <View style={[styles.title, desktop && styles.desktopTitle]}>
            <View style={styles.wordmark}>
              <Image accessible={false} source={wordmark} resizeMode="contain" style={styles.full} />
            </View>
            <Text style={[styles.action, width < 360 && styles.smallAction]}>Launch Game</Text>
          </View>
        </View>
      </Pressable>
      {(busy || name) ? (
        <Text style={styles.account} accessibilityLiveRegion="polite">
          {busy ? "Opening game…" : `Continue as ${name}`}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { alignSelf: "center", width: "100%", maxWidth: 500, gap: 5 },
  button: {
    width: "100%",
    aspectRatio: 2,
    overflow: "hidden",
    borderColor: ink.highlight,
    borderWidth: 1,
    borderRadius: 14,
    backgroundColor: ink.deep,
  },
  art: { ...StyleSheet.absoluteFill, alignItems: "center" },
  full: { ...StyleSheet.absoluteFill, width: "100%", height: "100%" },
  fleet: { position: "absolute", top: "2%", width: "52%", height: "32%" },
  wakes: { position: "absolute", left: "1%", top: "43%", width: "17.5%", height: "17%" },
  sideFleet: { position: "absolute", right: "1.5%", top: "37%", width: "23%", height: "35%" },
  title: { position: "absolute", top: "34%", width: "84%", alignItems: "center" },
  desktopTitle: { top: "40%", left: "18.5%", width: "57%" },
  wordmark: { width: "100%", aspectRatio: 2048 / 230 },
  action: { color: ink.text, fontSize: 15, lineHeight: 18, fontWeight: "700", letterSpacing: 1, textAlign: "center" },
  smallAction: { fontSize: 12, lineHeight: 14 },
  account: { color: ink.secondaryText, textAlign: "center", fontSize: 12, lineHeight: 16 },
  hovered: { borderColor: ink.accent },
  pressed: { opacity: 0.84, transform: [{ scale: 0.985 }] },
  disabled: { opacity: 0.65 },
  focused: { outlineColor: palette.amber[300], outlineStyle: "solid", outlineWidth: 2, outlineOffset: -3 },
});
