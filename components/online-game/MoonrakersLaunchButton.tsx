import React, { useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import Text from "@/components/ui/Text";
import { MOONRAKERS_PALETTE as ink, palette } from "@/theme/colors";

// The transparent Moonrakers wordmark is the publisher's original artwork.
const wordmark = require("@/assets/moonrakers-wordmark.png");
const fleet = require("@/assets/launch-fleet.png");
const sky = require("@/assets/launch-sky.jpg");

type Props = { busy: boolean; disabled: boolean; name: string; onPress: () => void };

export default function MoonrakersLaunchButton({ busy, disabled, name, onPress }: Props) {
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={busy ? "Opening Moonrakers" : "Moonrakers Launch"}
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
          <Image accessible={false} source={fleet} resizeMode="contain" style={styles.fleet} />
          <Image accessible={false} source={wordmark} resizeMode="contain" style={styles.wordmark} />
          <View style={styles.launch}>
            <Svg width="100%" height="100%" viewBox="0 0 174 24" fill="none">
              <Path
                d="M2 2v20h16 M30 22l8-20h3l8 20m-16-7h13 M61 2v16l4 4h9l4-4V2 M91 22V2h2l15 20h2V2 M139 5l-3-3h-10l-4 4v12l4 4h10l3-3 M153 2v20m0-10h17m0-10v20"
                stroke={ink.text} strokeWidth={2.8} strokeLinejoin="bevel" strokeLinecap="square"
              />
            </Svg>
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
  fleet: { position: "absolute", top: "3%", width: "44%", height: "36.5%" },
  wordmark: { position: "absolute", top: "42%", width: "73%", height: "12%" },
  launch: { position: "absolute", top: "55.5%", width: "28%", height: "7.8%" },
  account: { color: ink.secondaryText, textAlign: "center", fontSize: 12, lineHeight: 16 },
  hovered: { borderColor: ink.accent },
  pressed: { opacity: 0.84, transform: [{ scale: 0.985 }] },
  disabled: { opacity: 0.65 },
  focused: { outlineColor: palette.amber[300], outlineStyle: "solid", outlineWidth: 2, outlineOffset: -3 },
});
