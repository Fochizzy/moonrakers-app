import React, { type ReactNode } from "react";
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native";

// The screens are designed for a phone. In a wide browser window they sit in a
// centered, phone-width column over the full-bleed starfield; a phone-sized
// window gets them edge to edge, and native builds render them untouched.

export const WEB_APP_COLUMN_WIDTH = 560;

type Props = {
  children: ReactNode;
};

function WebColumn({ children }: Props) {
  const { width } = useWindowDimensions();
  const framed = width > WEB_APP_COLUMN_WIDTH;

  // The same element at every width, so resizing or rotating across the
  // breakpoint restyles the column instead of remounting the navigator.
  return (
    <View style={[styles.column, framed && styles.framed]}>{children}</View>
  );
}

export default function WebAppFrame({ children }: Props) {
  if (Platform.OS !== "web") {
    return <>{children}</>;
  }

  return <WebColumn>{children}</WebColumn>;
}

const styles = StyleSheet.create({
  column: {
    flex: 1,
    width: "100%",
    maxWidth: WEB_APP_COLUMN_WIDTH,
    alignSelf: "center",
  },
  framed: {
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: "rgba(148,163,184,0.14)",
    overflow: "hidden",
  },
});
