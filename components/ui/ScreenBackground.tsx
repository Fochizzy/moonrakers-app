import React from "react";
import {
  Image,
  ImageSourcePropType,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from "react-native";
import { MOONRAKERS_PALETTE } from "@/theme/moonrakersPalette";

const BACKGROUND_ALT = require("@/assets/Background 2.png");
const AUTH_BACKGROUND = require("@/assets/Background.png");
const MOONRISE = require("@/assets/Moonrise.png");
const RINGS = require("@/assets/Rings.png");

export const BACKGROUND_PRESETS = {
  quiet: "quiet",
  auth: "auth",
  authHero: "authHero",
  launch: "launch",
  analytics: "analytics",
  command: "command",
  archive: "archive",
  intel: "intel",
  detail: "detail",
  database: "database",
  tactical: "tactical",
} as const;

export type ScreenBackgroundPreset = keyof typeof BACKGROUND_PRESETS;

type BackgroundPresetConfig = {
  overlayAlpha: string;
  artSource: ImageSourcePropType;
  artVariant: "fill" | "identity";
  artOpacity: number;
  artTop?: number;
  artRight?: number;
  artWidth?: number;
  artHeight?: number;
};

const PRESET_CONFIGS: Record<ScreenBackgroundPreset, BackgroundPresetConfig> = {
  quiet: {
    overlayAlpha: "BD",
    artSource: BACKGROUND_ALT,
    artVariant: "fill",
    artOpacity: 0.42,
  },
  auth: {
    overlayAlpha: "AD",
    artSource: AUTH_BACKGROUND,
    artVariant: "fill",
    artOpacity: 0.58,
  },
  authHero: {
    overlayAlpha: "70",
    artSource: AUTH_BACKGROUND,
    artVariant: "fill",
    artOpacity: 0.86,
  },
  launch: {
    overlayAlpha: "9E",
    artSource: AUTH_BACKGROUND,
    artVariant: "fill",
    artOpacity: 0.64,
  },
  analytics: {
    overlayAlpha: "C7",
    artSource: RINGS,
    artVariant: "fill",
    artOpacity: 0.28,
  },
  command: {
    overlayAlpha: "BD",
    artSource: BACKGROUND_ALT,
    artVariant: "fill",
    artOpacity: 0.46,
  },
  archive: {
    overlayAlpha: "CC",
    artSource: MOONRISE,
    artVariant: "fill",
    artOpacity: 0.32,
  },
  intel: {
    overlayAlpha: "C2",
    artSource: MOONRISE,
    artVariant: "fill",
    artOpacity: 0.34,
  },
  detail: {
    overlayAlpha: "CC",
    artSource: MOONRISE,
    artVariant: "fill",
    artOpacity: 0.3,
  },
  database: {
    overlayAlpha: "CC",
    artSource: RINGS,
    artVariant: "fill",
    artOpacity: 0.22,
  },
  tactical: {
    overlayAlpha: "D1",
    artSource: BACKGROUND_ALT,
    artVariant: "fill",
    artOpacity: 0.2,
  },
};

type ScreenBackgroundProps = {
  preset?: ScreenBackgroundPreset;
  style?: StyleProp<ViewStyle>;
};

export default function ScreenBackground({
  preset = "quiet",
  style,
}: ScreenBackgroundProps) {
  const config = PRESET_CONFIGS[preset] ?? PRESET_CONFIGS.quiet;

  return (
    <View pointerEvents="none" style={[styles.root, style]}>
      <View
        style={[
          styles.fill,
          {
            backgroundColor: MOONRAKERS_PALETTE.background,
          },
        ]}
      >
        {config.artVariant === "fill" ? (
          <Image
            source={config.artSource}
            resizeMode="cover"
            style={[
              styles.fillArt,
              {
                opacity: config.artOpacity,
              },
            ]}
          />
        ) : (
          <Image
            source={config.artSource}
            resizeMode="contain"
            style={[
              styles.identity,
              {
                opacity: config.artOpacity,
                top: config.artTop,
                right: config.artRight,
                width: config.artWidth,
                height: config.artHeight,
              },
            ]}
          />
        )}

        <View
          style={[
            styles.overlay,
            {
              backgroundColor: `${MOONRAKERS_PALETTE.background}${config.overlayAlpha}`,
            },
          ]}
        />

        <View
          style={[
            styles.topGlow,
            {
              backgroundColor: `${MOONRAKERS_PALETTE.accent}15`,
            },
          ]}
        />

        <View
          style={[
            styles.sideGlow,
            {
              backgroundColor: `${MOONRAKERS_PALETTE.alloy}11`,
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    overflow: "hidden",
  },
  fill: {
    flex: 1,
  },
  fillArt: {
    ...StyleSheet.absoluteFill,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
  },
  topGlow: {
    position: "absolute",
    top: -104,
    left: -56,
    right: -56,
    height: 280,
    borderRadius: 999,
  },
  sideGlow: {
    position: "absolute",
    right: -92,
    top: "24%",
    width: 248,
    height: 248,
    borderRadius: 999,
  },
  identity: {
    position: "absolute",
  },
});
