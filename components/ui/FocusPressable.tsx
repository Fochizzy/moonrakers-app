import React from "react";
import { Platform, Pressable, StyleSheet, type PressableProps } from "react-native";

type Props = PressableProps & { "aria-pressed"?: boolean };

export default function FocusPressable({
  style,
  accessibilityState,
  "aria-pressed": pressed,
  ...props
}: Props) {
  return (
    <Pressable
      {...props}
      aria-pressed={Platform.OS === "web" ? pressed : undefined}
      accessibilityState={Platform.OS === "web" || pressed === undefined
        ? accessibilityState
        : { ...accessibilityState, selected: pressed }}
      style={(state) => [
        typeof style === "function" ? style(state) : style,
        // React Native for Web includes keyboard focus in the interaction state.
        "focused" in state && state.focused === true && styles.focused,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  focused: {
    outlineColor: "#93C5FD",
    outlineStyle: "solid",
    outlineWidth: 2,
    outlineOffset: -2,
  },
});
