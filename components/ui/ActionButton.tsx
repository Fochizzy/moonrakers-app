import React, { useState } from "react";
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
import { MOONRAKERS_PALETTE } from "@/theme/moonrakersPalette";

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
        backgroundColor: `${MOONRAKERS_PALETTE.accent}22`,
        borderColor: `${MOONRAKERS_PALETTE.accent}66`,
        pressedBackgroundColor: `${MOONRAKERS_PALETTE.accent}40`,
        titleColor: MOONRAKERS_PALETTE.accent,
        subtitleColor: MOONRAKERS_PALETTE.secondaryText,
      } satisfies ActionTone;
    case "ghost":
      return {
        backgroundColor: `${MOONRAKERS_PALETTE.alloy}14`,
        borderColor: `${MOONRAKERS_PALETTE.alloy}38`,
        pressedBackgroundColor: `${MOONRAKERS_PALETTE.alloy}26`,
        titleColor: MOONRAKERS_PALETTE.secondaryText,
        subtitleColor: MOONRAKERS_PALETTE.mutedText,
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
        backgroundColor: MOONRAKERS_PALETTE.accent,
        borderColor: MOONRAKERS_PALETTE.accent,
        pressedBackgroundColor: MOONRAKERS_PALETTE.accentPressed,
        titleColor: MOONRAKERS_PALETTE.onAccent,
        subtitleColor: MOONRAKERS_PALETTE.onAccent,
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
  const underlined = !icon && (variant === "secondary" || variant === "ghost");
  const [focused, setFocused] = useState(false);

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      accessibilityRole="button"
      // Title and subtitle are separate Text nodes; joining them gives a
      // screen reader the whole button in one announcement.
      accessibilityLabel={accessibilityLabel ?? [title, subtitle].filter(Boolean).join(". ")}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={({ pressed }) => [
        styles.base,
        underlined
          ? {
              borderWidth: 0,
              borderBottomWidth: 2,
              borderBottomColor: pressed ? tone.titleColor : tone.borderColor,
              opacity: pressed && !disabled ? 0.8 : 1,
            }
          : {
              borderRadius: theme.shape.radius.button,
              backgroundColor: pressed && !disabled
                ? tone.pressedBackgroundColor
                : tone.backgroundColor,
              borderColor: tone.borderColor,
            },
        style,
        focused && !disabled && {
          outlineWidth: 2,
          outlineColor: theme.colors.accent.primary,
          outlineStyle: "solid",
          outlineOffset: -2,
        },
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
