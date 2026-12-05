import React from "react";
import {
  GestureResponderEvent,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from "react-native";
import FocusPressable from "@/components/ui/FocusPressable";
import Text from "@/components/ui/Text";
import { useTheme } from "@/theme";

type ActionButtonVariant = "primary" | "secondary" | "ghost" | "danger";

type ActionButtonProps = {
  accessibilityHint?: string;
  /** Overrides the label derived from title + subtitle. */
  accessibilityLabel?: string;
  disabled?: boolean;
  expanded?: boolean;
  selected?: boolean;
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
        titleColor: "#E0F2FE",
        subtitleColor: "rgba(224,242,254,0.82)",
      } satisfies ActionTone;
    case "ghost":
      return {
        backgroundColor: "rgba(255,255,255,0.08)",
        borderColor: "rgba(148,163,184,0.22)",
        pressedBackgroundColor: "rgba(255,255,255,0.12)",
        titleColor: "#D7E7FF",
        subtitleColor: "rgba(215,231,255,0.72)",
      } satisfies ActionTone;
    case "danger":
      return {
        backgroundColor: "rgba(239,68,68,0.24)",
        borderColor: "rgba(248,113,113,0.36)",
        pressedBackgroundColor: "rgba(239,68,68,0.32)",
        titleColor: "#FECACA",
        subtitleColor: "rgba(254,202,202,0.82)",
      } satisfies ActionTone;
    case "primary":
    default:
      return {
        backgroundColor: "rgba(99,102,241,0.34)",
        borderColor: "rgba(129,140,248,0.42)",
        pressedBackgroundColor: "rgba(99,102,241,0.42)",
        titleColor: "#F8FBFF",
        subtitleColor: "rgba(232,240,255,0.86)",
      } satisfies ActionTone;
  }
}

export default function ActionButton({
  accessibilityHint,
  accessibilityLabel,
  disabled = false,
  expanded,
  selected,
  icon,
  onPress,
  style,
  subtitle,
  title,
  variant = "primary",
}: ActionButtonProps) {
  const theme = useTheme();
  const tone = getTone(variant);

  return (
    <FocusPressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      // Title and subtitle are separate Text nodes; joining them gives a
      // screen reader the whole button in one announcement.
      accessibilityLabel={accessibilityLabel ?? [title, subtitle].filter(Boolean).join(". ")}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled, expanded }}
      aria-expanded={expanded}
      aria-pressed={selected}
      style={({ pressed }) => [
        styles.base,
        {
          borderRadius: theme.shape.radius.button,
          backgroundColor: pressed && !disabled
            ? tone.pressedBackgroundColor
            : tone.backgroundColor,
          borderColor: tone.borderColor,
          opacity: disabled ? 0.55 : 1,
        },
        style,
      ]}
    >
      <View style={styles.content}>
        {icon}
        <View style={styles.copy}>
          <Text variant="button" style={[styles.title, { color: tone.titleColor }]}>{title}</Text>
          {subtitle ? (
            <Text variant="caption" style={[styles.subtitle, { color: tone.subtitleColor }]}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
    </FocusPressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    maxWidth: "100%",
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
    textTransform: "none",
    fontWeight: "700",
    textAlign: "center",
    backgroundColor: "transparent",
  },
  subtitle: {
    fontWeight: "600",
    textAlign: "center",
    backgroundColor: "transparent",
  },
});
