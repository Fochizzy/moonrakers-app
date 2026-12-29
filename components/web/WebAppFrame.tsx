import React, { useEffect, useRef, type ReactNode } from "react";
import { Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import { usePathname } from "expo-router";
import { scrollFromGutter } from "@/lib/web/gutterWheel";
import { MOONRAKERS_PALETTE } from "@/theme/moonrakersPalette";

// Most screens use a centered phone-width column over the starfield.
// The ranking grid can fill the window. Combos and Game Coach use a wider column.

export const WEB_APP_COLUMN_WIDTH = 560;

export const WIDE_SCREEN_MIN_WIDTH = 1040;
const WIDE_COLUMN_WIDTH = 1480;

type Props = {
  children: ReactNode;
};

function WebColumn({ children }: Props) {
  const { width } = useWindowDimensions();
  const pathname = usePathname();
  const wide = pathname === "/combos" || (pathname === "/game-coach" && width >= WIDE_SCREEN_MIN_WIDTH);
  const fullWidth = pathname === "/card-rankings";
  const framed = width > WEB_APP_COLUMN_WIDTH;
  const columnRef = useRef<React.ComponentRef<typeof View>>(null);

  useEffect(() => {
    const column = columnRef.current;
    if (!framed || !(column instanceof HTMLElement)) return;
    const frame = column.parentElement;
    if (!frame) return;

    const onWheel = (event: WheelEvent) => {
      if (event.target === frame && scrollFromGutter(event, column)) {
        event.preventDefault();
      }
    };

    frame.addEventListener("wheel", onWheel, { passive: false });
    return () => frame.removeEventListener("wheel", onWheel);
  }, [framed]);

  // The same element at every width, so resizing or rotating across the
  // breakpoint restyles the column instead of remounting the navigator.
  return (
    <View style={styles.frame}>
      <View ref={columnRef} style={[styles.column, framed && styles.framed, wide && styles.wide, fullWidth && styles.fullWidth]}>
        {process.env.EXPO_BASE_URL === "/app" && (
          <a href="/" style={{
            alignSelf: "flex-start", color: MOONRAKERS_PALETTE.text,
            fontFamily: "system-ui, sans-serif", fontSize: 14, padding: "10px 16px",
          }}>
            Back to dashboard
          </a>
        )}
        {children}
      </View>
    </View>
  );
}

export default function WebAppFrame({ children }: Props) {
  if (Platform.OS !== "web") {
    return <>{children}</>;
  }

  return <WebColumn>{children}</WebColumn>;
}

const styles = StyleSheet.create({
  frame: {
    flex: 1,
  },
  column: {
    flex: 1,
    width: "100%",
    maxWidth: WEB_APP_COLUMN_WIDTH,
    alignSelf: "center",
  },
  wide: {
    maxWidth: WIDE_COLUMN_WIDTH,
  },
  fullWidth: {
    maxWidth: "100%",
  },
  framed: {
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: `${MOONRAKERS_PALETTE.alloy}24`,
    overflow: "hidden",
  },
});
