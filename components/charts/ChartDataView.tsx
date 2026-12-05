import React, { useState } from "react";
import { StyleSheet, View } from "react-native";

import ActionButton from "@/components/ui/ActionButton";
import Text from "@/components/ui/Text";
import { spacing } from "@/theme/spacing";
import { CHART_COLORS } from "./chartVisualSystem";

type DataRow = { label: string; value: string };
type DataSeries = { id: string; name: string; color?: string; rows: DataRow[] };
const PAGE_SIZE = 12;

export default function ChartDataView({ metric, series }: {
  metric: string;
  series: DataSeries[];
}) {
  const [open, setOpen] = useState(false);
  const [selection, setSelection] = useState<{ id: string; page: number } | null>(null);
  const active = series.find((entry) => entry.id === selection?.id) ?? series[0];
  if (!active) return null;

  const pageCount = Math.max(1, Math.ceil(active.rows.length / PAGE_SIZE));
  const page = Math.min(selection?.id === active.id ? selection.page : 0, pageCount - 1);
  const offset = page * PAGE_SIZE;
  const visibleRows = open ? active.rows.slice(offset, offset + PAGE_SIZE) : [];

  return (
    <View style={styles.container}>
      <ActionButton
        title={open ? "Hide chart data" : "View chart data"}
        accessibilityLabel={`${open ? "Hide chart data for" : "View chart data for"} ${metric}`}
        expanded={open}
        variant="ghost"
        onPress={() => setOpen(!open)}
      />
      {open ? (
        <View style={styles.data}>
          <Text variant="sectionTitle" accessibilityRole="header">{metric} data</Text>
          {series.length > 1 ? (
            <View style={styles.seriesOptions}>
              {series.map((entry) => (
                <ActionButton
                  key={entry.id}
                  title={entry.name}
                  accessibilityLabel={`View ${entry.name} data`}
                  selected={entry.id === active.id}
                  variant={entry.id === active.id ? "secondary" : "ghost"}
                  icon={entry.color ? <View style={[styles.swatch, { backgroundColor: entry.color }]} /> : undefined}
                  onPress={() => setSelection({ id: entry.id, page: 0 })}
                />
              ))}
            </View>
          ) : null}
          <Text variant="sectionTitle" accessibilityRole="header">{active.name}</Text>
          {visibleRows.map((row, index) => (
            <View key={offset + index} style={styles.row}>
              <Text variant="caption" style={styles.label}>{row.label}</Text>
              <Text variant="caption" style={styles.value}>{row.value}</Text>
            </View>
          ))}
          {pageCount > 1 ? (
            <>
              <Text variant="caption" accessibilityLiveRegion="polite">
                {`Rows ${offset + 1}–${offset + visibleRows.length} of ${active.rows.length}`}
              </Text>
              <View style={styles.seriesOptions}>
                <ActionButton title="Previous rows" variant="ghost" disabled={page === 0}
                  onPress={() => setSelection({ id: active.id, page: page - 1 })} />
                <ActionButton title="Next rows" variant="ghost" disabled={page === pageCount - 1}
                  onPress={() => setSelection({ id: active.id, page: page + 1 })} />
              </View>
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  data: {
    backgroundColor: CHART_COLORS.cardAlt,
    borderColor: CHART_COLORS.borderStrong,
    borderWidth: 1,
    borderRadius: 14,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  seriesOptions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  swatch: { width: 10, height: 10, borderRadius: 5 },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "baseline",
    borderBottomColor: CHART_COLORS.border,
    borderBottomWidth: 1,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  label: { flexShrink: 1 },
  value: { color: CHART_COLORS.textStrong, flexShrink: 1, fontVariant: ["tabular-nums"] },
});
