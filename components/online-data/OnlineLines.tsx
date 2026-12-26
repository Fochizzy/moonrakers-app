import React, { useState } from "react";
import { StyleSheet, View } from "react-native";

import ActionButton from "@/components/ui/ActionButton";
import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import { colors as themeColors } from "@/theme/colors";

const FIRST_ROWS = 12;

export const count = (amount: number, one: string, many = `${one}s`) =>
  `${amount} ${amount === 1 ? one : many}`;
export const times = (amount: number) =>
  amount === 1 ? "once" : amount === 2 ? "twice" : `${amount} times`;

export type Line = { key: string; title: string; value: string; detail: string };

/** A card of rows with a value on the right. Long lists open on request. */
export default function OnlineLines({ title, lines, empty }: { title: string; lines: Line[]; empty: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? lines : lines.slice(0, FIRST_ROWS);
  return (
    <SectionCard title={title} plainTitle>
      {lines.length ? null : <Text style={styles.detail}>{empty}</Text>}
      {shown.map((line) => (
        <View key={line.key} style={styles.row} accessible>
          <View style={styles.top}>
            <Text style={styles.name}>{line.title}</Text>
            <Text style={styles.value}>{line.value}</Text>
          </View>
          {line.detail ? (
            <Text style={styles.detail}>{line.detail.charAt(0).toUpperCase() + line.detail.slice(1)}</Text>
          ) : null}
        </View>
      ))}
      {lines.length > FIRST_ROWS ? (
        <ActionButton
          title={all ? "Show fewer" : `Show all ${lines.length}`}
          variant="ghost"
          onPress={() => setAll(!all)}
        />
      ) : null}
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: 2,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: themeColors.border.subtle,
  },
  top: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 12,
  },
  name: {
    flex: 1,
    minWidth: 0,
    color: themeColors.text.primary,
    fontSize: 16,
    fontWeight: "700",
  },
  value: {
    color: themeColors.text.body,
    fontSize: 14,
    fontVariant: ["tabular-nums"],
  },
  detail: {
    color: themeColors.text.secondary,
    fontSize: 13,
    lineHeight: 18,
  },
});
