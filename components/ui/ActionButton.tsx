import React from "react";
import {
  GestureResponderEvent,
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from "react-native";
import Text from "@/components/ui/Text";
import { useTheme } from "@/theme";

import { colors as themeColors, palette as themePalette } from '@/theme/colors';
type ActionButtonVariant = "primary" | "secondary" | "ghost" | "danger";

type ActionButtonProps = {
  accessibilityHint?: string;
  /** Overrides the label derived from title + subtitle. */
  accessibilityLabel?: string;
  disabled?: boolean;
  icon?: React.ReactNode;
  onPress?: (event: GestureResponderEvent) => void;
  style?: StyleProp<ViewStyle>;
  subtitle?: string;
  title: string;
  variant?: ActionButtonVariant;
};

type ActionTone = {
  backgroundColor: string;
  borderColor: string;
  pressedBackgroundColor: string;
  titleColor: string;
  subtitleColor: string;
};

function getTone(variant: ActionButtonVariant) {
  switch (variant) {
    case "secondary":
      return {
        backgroundColor: "rgba(96,165,250,0.24)",
        borderColor: "rgba(96,165,250,0.34)",
        pressedBackgroundColor: "rgba(96,165,250,0.3)",
        titleColor: themePalette.slate[100],
        subtitleColor: "rgba(224,242,254,0.82)",
      } satisfies ActionTone;
    case "ghost":
      return {
        backgroundColor: "rgba(255,255,255,0.08)",
        borderColor: "rgba(148,163,184,0.22)",
        pressedBackgroundColor: "rgba(255,255,255,0.12)",
        titleColor: themePalette.slate[100],
        subtitleColor: "rgba(215,231,255,0.72)",
      } satisfies ActionTone;
    case "danger":
      return {
        backgroundColor: "rgba(239,68,68,0.24)",
        borderColor: "rgba(248,113,113,0.36)",
        pressedBackgroundColor: "rgba(239,68,68,0.32)",
        titleColor: themePalette.red[200],
        subtitleColor: "rgba(254,202,202,0.82)",
      } satisfies ActionTone;
    case "primary":
    default:
      return {
        backgroundColor: "rgba(168,85,247,0.34)",
        borderColor: "rgba(192,132,252,0.5)",
        pressedBackgroundColor: "rgba(168,85,247,0.42)",
        titleColor: themeColors.text.primary,
        subtitleColor: "rgba(232,240,255,0.86)",
      } satisfies ActionTone;
  }
}

// Disabled buttons drop their variant color entirely, so a button that
// cannot be pressed never looks like a dimmed version of one that can.
const DISABLED_TONE: ActionTone = {
  backgroundColor: "rgba(255,255,255,0.035)",
  borderColor: "rgba(148,163,184,0.16)",
  pressedBackgroundColor: "rgba(255,255,255,0.035)",
  titleColor: themeColors.text.secondary,
  subtitleColor: themeColors.text.muted,
};

export default function ActionButton({
  accessibilityHint,
  accessibilityLabel,
  disabled = false,
  icon,
  onPress,
  style,
  subtitle,
  title,
  variant = "primary",
}: ActionButtonProps) {
  const theme = useTheme();
  const tone = disabled ? DISABLED_TONE : getTone(variant);

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      // Title and subtitle are separate Text nodes; joining them gives a
      // screen reader the whole button in one announcement.
      accessibilityLabel={accessibilityLabel ?? [title, subtitle].filter(Boolean).join(". ")}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={({ pressed }) => [
        styles.base,
        {
          borderRadius: theme.shape.radius.button,
          backgroundColor: pressed && !disabled
            ? tone.pressedBackgroundColor
            : tone.backgroundColor,
          borderColor: tone.borderColor,
        },
        style,
      ]}
    >
      <View style={styles.content}>
        {icon}
        <View style={styles.copy}>
          <Text style={[styles.title, { color: tone.titleColor }]}>{title}</Text>
          {subtitle ? (
            <Text style={[styles.subtitle, { color: tone.subtitleColor }]}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 46,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  content: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  copy: {
    flexShrink: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  title: {
    fontSize: 14,
    fontWeight: "800",
    textAlign: "center",
    backgroundColor: "transparent",
  },
  subtitle: {
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
    backgroundColor: "transparent",
  },
});
