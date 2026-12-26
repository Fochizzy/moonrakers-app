import React from "react";
import { Pressable, StyleSheet, View } from "react-native";

import Text from "@/components/ui/Text";
import { colors as themeColors } from "@/theme/colors";
import { getKnownPlayerAccent } from "@/utils/playerColor";

export type OnlineGameSeatRow = {
  seat: number;
  name: string;
  color: string;
  prestige: number;
  won: boolean;
  /** Second line: who this is in the app, or which AI crew. */
  detail: string;
  /** The person still has to say who this is. */
  waiting?: boolean;
  onPress?: () => void;
  pressLabel?: string;
};

/** Everyone in an online game with their final prestige. */
export default function OnlineGameSeats({ rows }: { rows: OnlineGameSeatRow[] }) {
  return (
    <View style={styles.list}>
      {rows.map((row) => (
        <Pressable
          key={row.seat}
          disabled={!row.onPress}
          onPress={row.onPress}
          accessibilityRole={row.onPress ? "button" : undefined}
          accessibilityLabel={
            row.pressLabel ??
            `${row.name}, ${row.prestige} prestige${row.won ? ", winner" : ""}, ${row.detail}`
          }
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
        >
          <View
            style={[
              styles.dot,
              { backgroundColor: getKnownPlayerAccent(row.color) ?? themeColors.text.secondary },
            ]}
          />
          <View style={styles.copy}>
            <Text style={styles.name} numberOfLines={1}>
              {row.name}
              {row.won ? <Text style={styles.won}>  Won</Text> : null}
            </Text>
            <Text style={[styles.detail, row.waiting && styles.waiting]} numberOfLines={2}>
              {row.detail}
            </Text>
          </View>
          <Text style={styles.prestige}>{row.prestige}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: 2,
  },
  row: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: themeColors.border.subtle,
  },
  rowPressed: {
    opacity: 0.7,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  name: {
    color: themeColors.text.primary,
    fontSize: 16,
    fontWeight: "700",
  },
  won: {
    color: themeColors.accent.signal,
    fontSize: 13,
    fontWeight: "800",
  },
  detail: {
    color: themeColors.text.secondary,
    fontSize: 13,
  },
  waiting: {
    color: themeColors.text.brand,
    fontWeight: "700",
  },
  prestige: {
    color: themeColors.text.primary,
    fontSize: 20,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
});
