import React, { memo, useMemo } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import Text from "@/components/ui/Text";
import ChartFocusCard from "@/components/charts/ChartFocusCard";
import SeriesIdentityBadge from "@/components/charts/SeriesIdentityBadge";
import ChartStage from "@/components/charts/ChartStage";
import { buildLineSeriesIdentities } from "@/components/charts/lineSeriesIdentity";
import { getMetricOrFallback } from "@/utils/metricMap";
import {
  aggregateRows,
  buildResolvedPlayers,
  getResolvedValue,
  sanitizeArray,
  type ChartDatum,
  type Player,
  type ValueMode,
} from "./barChartModel";

import { colors as themeColors, palette as themePalette } from '@/theme/colors';
export type { ChartDatum, Player } from "./barChartModel";

type Props = {
  data?: ChartDatum[];
  players?: Player[];
  statKey: string;
  scopedPlayerIds?: string[];
  title?: string;
  subtitle?: string;
  mode?: ValueMode;
  emptyTitle?: string;
  emptySubtitle?: string;
  emptyBehavior?: "empty-chart" | "hide";
  maxPlayers?: number;
  onPressRow?: (playerId: string) => void;
  showHeader?: boolean;
};

const COLORS = {
  bg: themeColors.background.primary,
  card: "rgba(12,18,38,0.92)",
  cardAlt: "rgba(16,24,48,0.95)",
  text: themeColors.text.body,
  sub: themeColors.text.secondary,
  muted: themeColors.text.muted,
  accent: themeColors.accent.primary,
  accentSoft: "rgba(168,85,247,0.18)",
  blue: themePalette.sky[500],
  blueSoft: "rgba(59,130,246,0.18)",
  green: themeColors.accent.success,
  greenSoft: "rgba(34,197,94,0.16)",
  red: themeColors.accent.error,
  redSoft: "rgba(239,68,68,0.16)",
  border: "rgba(255,255,255,0.08)",
  whiteSoft: "rgba(255,255,255,0.06)",
  signal: themeColors.accent.signal,
};

function withAlpha(hex: string, alphaHex: string) {
  if (hex.startsWith("#") && hex.length === 7) return `${hex}${alphaHex}`;
  return hex;
}

function titleCase(value: string) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatMetricValue(metricKey: string, value: number, mode: ValueMode) {
  const metric = getMetricOrFallback(metricKey);

  if (mode === "share" || metric.format === "percent") {
    return `${value.toFixed(1)}%`;
  }

  if (metric.format === "elo") {
    return `${Math.round(value)}`;
  }

  if (metric.format === "signed") {
    const rounded = Math.abs(value) >= 100 ? value.toFixed(0) : value.toFixed(1);
    return value > 0 ? `+${rounded}` : `${rounded}`;
  }

  const decimals = metric.decimals ?? 1;
  if (Math.abs(value) >= 100) return `${value.toFixed(0)}`;
  return `${value.toFixed(decimals)}`;
}

function buildSub(metricKey: string, mode: ValueMode) {
  const metric = getMetricOrFallback(metricKey);
  const higherIsBetter = metric.direction !== "lower";
  return `${mode.charAt(0).toUpperCase()}${mode.slice(1)} · ${metric.label} · ${
    higherIsBetter ? "Higher is better" : "Lower is better"
  }`;
}

function SectionHeader({
  title,
  sub,
}: {
  title: string;
  sub: string;
}) {
  return (
    <View style={styles.sectionHeaderRow}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Text style={styles.sectionSub}>{sub}</Text>
    </View>
  );
}

function BarChart({
  data,
  players,
  statKey,
  scopedPlayerIds,
  title,
  subtitle,
  mode = "total",
  emptyTitle = "No chart data yet",
  emptySubtitle = "Add games or snapshots to render this bar chart.",
  emptyBehavior = "empty-chart",
  maxPlayers = 12,
  onPressRow,
  showHeader = true,
}: Props) {
  const safeData = useMemo(() => sanitizeArray(data), [data]);
  const safePlayers = useMemo(() => sanitizeArray(players), [players]);
  const resolvedPlayers = useMemo(() => buildResolvedPlayers(safePlayers), [safePlayers]);

  const visiblePlayers = useMemo(() => {
    if (!scopedPlayerIds?.length) return resolvedPlayers;
    const wanted = new Set(scopedPlayerIds.map(String));
    return resolvedPlayers.filter((player) => wanted.has(String(player.id)));
  }, [resolvedPlayers, scopedPlayerIds]);

  const metric = getMetricOrFallback(statKey);
  const metricKeys = useMemo(() => [statKey], [statKey]);

  const allRows = useMemo(
    () => aggregateRows(safeData, visiblePlayers, metricKeys),
    [safeData, visiblePlayers, metricKeys]
  );
  const identifiedRows = useMemo(
    () =>
      buildLineSeriesIdentities(
        allRows.map((row) => ({
          ...row,
          name: row.label,
        }))
      ),
    [allRows]
  );

  const decoratedRows = useMemo(() => {
    const rows = identifiedRows.map((row) => ({
      ...row,
      value: getResolvedValue(row, statKey, mode, allRows),
    }));

    return [...rows]
      .sort((a, b) => {
        const primary = b.value - a.value;
        if (primary !== 0) return primary;
        return a.label.localeCompare(b.label);
      })
      .slice(0, Math.max(1, maxPlayers));
  }, [allRows, identifiedRows, statKey, mode, maxPlayers]);

  const values = decoratedRows.map((row) => row.value);
  const minValue = values.length ? Math.min(...values, 0) : 0;
  const maxValue = values.length ? Math.max(...values, 0) : 0;
  const totalRange = Math.max(1, maxValue - minValue);
  const average = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
  const zeroLeftPercent = Math.abs(minValue) / totalRange;
  const strongestRow = decoratedRows[0] ?? null;
  const strongestTotal = strongestRow?.value ?? 0;
  const grandTotal = values.reduce((sum, value) => sum + Math.max(0, value), 0);
  const leaderShare = grandTotal > 0 ? (strongestTotal / grandTotal) * 100 : 0;
  const runnerUp = decoratedRows[1] ?? null;

  const resolvedTitle = title ?? `${titleCase(statKey)} Comparison`;
  const resolvedSubtitle = subtitle ?? buildSub(statKey, mode);

  if (!safeData.length || !visiblePlayers.length) {
    if (emptyBehavior === "hide") return null;

    return (
      <View style={styles.sectionCompact}>
        <Text style={styles.emptyTitle}>{emptyTitle}</Text>
        <Text style={styles.emptyText}>{emptySubtitle}</Text>
      </View>
    );
  }

  if (!decoratedRows.length) {
    if (emptyBehavior === "hide") return null;

    return (
      <View style={styles.sectionCompact}>
        <Text style={styles.emptyTitle}>{emptyTitle}</Text>
        <Text style={styles.emptyText}>No visible player rows for this metric and scope.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {showHeader ? (
        <View style={styles.header}>
          <Text style={styles.title}>{resolvedTitle}</Text>
          <Text style={styles.subtitle}>{metric.description || resolvedSubtitle}</Text>
        </View>
      ) : null}

      {strongestRow ? (
        <ChartFocusCard
          title={strongestRow.label}
          value={formatMetricValue(statKey, strongestTotal, mode)}
          helper={`${metric.label} leader · ${mode.charAt(0).toUpperCase() + mode.slice(1)}`}
          story={
            runnerUp
              ? `Share ${leaderShare.toFixed(0)}% of visible total | Ahead of ${runnerUp.label} by ${formatMetricValue(
                  statKey,
                  strongestTotal - runnerUp.value,
                  mode
                )}`
              : `Share ${leaderShare.toFixed(0)}% of visible total across ${decoratedRows.length} player${decoratedRows.length === 1 ? "" : "s"}`
          }
          tone="comparison"
          accentColor={strongestRow.color}
          compact
        />
      ) : null}

      <ChartStage
        tone="comparison"
        style={styles.chartStage}
        plotStyle={styles.chartStagePlot}
        header={<SectionHeader title="Bars" sub={resolvedSubtitle} />}
      >
        <View style={styles.leaderboardList}>
          {decoratedRows.map((row, index) => {
            const value = row.value;
            const isLeader = index === 0;

            const positiveShare = value >= 0 ? value / totalRange : 0;
            const negativeShare = value < 0 ? Math.abs(value) / totalRange : 0;

            return (
              <TouchableOpacity
                key={row.id}
                style={[
                  styles.leaderboardRow,
                  {
                    borderColor: isLeader ? withAlpha(row.color, "66") : COLORS.border,
                    backgroundColor: isLeader ? withAlpha(row.color, "1F") : COLORS.cardAlt,
                  },
                ]}
                disabled={!onPressRow}
                onPress={() => onPressRow?.(row.id)}
                activeOpacity={0.9}
              >
                <View style={styles.leaderboardLeft}>
                  <View style={[styles.rankBadge, isLeader && styles.rankBadgeSelected]}>
                    <Text style={[styles.rankText, isLeader && styles.rankTextSelected]}>
                      {index + 1}
                    </Text>
                  </View>

                  <View style={{ flex: 1 }}>
                    <View style={styles.nameRow}>
                      <View style={[styles.legendColor, { backgroundColor: row.color }]} />
                      <Text style={styles.leaderboardName}>{row.label}</Text>
                      <SeriesIdentityBadge
                        label={row.collisionBadgeText}
                        color={row.color}
                      />
                    </View>

                    <Text style={styles.leaderboardMeta}>
                      {metric.label} · {metric.description}
                    </Text>
                  </View>
                </View>

                <View style={styles.leaderboardRight}>
                  <Text style={styles.leaderboardValue}>
                    {formatMetricValue(statKey, value, mode)}
                  </Text>
                  <Text style={styles.leaderboardMeta}>
                    {mode.charAt(0).toUpperCase() + mode.slice(1)}
                  </Text>
                </View>

                <View style={styles.trackWrap}>
                  <View style={styles.track}>
                    {minValue < 0 ? (
                      <View
                        style={[styles.zeroLine, { left: `${zeroLeftPercent * 100}%` }]}
                      />
                    ) : null}

                    <View
                      style={[
                        styles.averageLine,
                        { left: `${((average - minValue) / totalRange) * 100}%` },
                      ]}
                    />

                    {value < 0 ? (
                      <View
                        style={[
                          styles.negativeBar,
                          {
                            left: `${(zeroLeftPercent - negativeShare) * 100}%`,
                            width: `${negativeShare * 100}%`,
                            backgroundColor: withAlpha(row.color, "CC"),
                          },
                        ]}
                      />
                    ) : (
                      <View
                        style={[
                          styles.positiveBar,
                          {
                            left: `${zeroLeftPercent * 100}%`,
                            width: `${positiveShare * 100}%`,
                            backgroundColor: withAlpha(row.color, "DD"),
                          },
                        ]}
                      />
                    )}
                  </View>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </ChartStage>
    </View>
  );
}

export default memo(BarChart);

const styles = StyleSheet.create({
  container: {
    gap: 10,
  },
  header: {
    gap: 2,
  },
  title: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "800",
  },
  sectionCompact: {
    backgroundColor: COLORS.card,
    borderRadius: 14,
    padding: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 6,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    gap: 12,
    marginBottom: 6,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "800",
    flexShrink: 1,
  },
  sectionSub: {
    color: COLORS.sub,
    fontSize: 12,
    textAlign: "right",
    flexShrink: 1,
  },
  subtitle: {
    color: COLORS.sub,
    fontSize: 12,
    lineHeight: 16,
  },
  emptyTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "800",
    marginBottom: 4,
  },
  emptyText: {
    color: COLORS.sub,
    fontSize: 12,
  },
  chartStage: {
    marginBottom: 6,
  },
  chartStagePlot: {
    gap: 8,
  },
  leaderboardList: {
    gap: 4,
  },
  leaderboardRow: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  leaderboardLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  leaderboardRight: {
    position: "absolute",
    right: 8,
    top: 8,
    alignItems: "flex-end",
  },
  rankBadge: {
    width: 24,
    height: 24,
    borderRadius: 999,
    backgroundColor: COLORS.whiteSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  rankBadgeSelected: {
    backgroundColor: COLORS.accentSoft,
    borderColor: COLORS.accent,
  },
  rankText: {
    color: COLORS.sub,
    fontSize: 12,
    fontWeight: "800",
  },
  rankTextSelected: {
    color: COLORS.accent,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingRight: 92,
  },
  legendColor: {
    width: 10,
    height: 10,
    borderRadius: 999,
  },
  leaderboardName: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "800",
    flexShrink: 1,
  },
  statusLeader: {
    color: COLORS.signal,
    fontSize: 12,
    fontWeight: "800",
  },
  leaderboardMeta: {
    color: COLORS.sub,
    fontSize: 12,
    marginTop: 2,
  },
  leaderboardValue: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "800",
  },
  trackWrap: {
    marginTop: 8,
  },
  track: {
    position: "relative",
    height: 10,
    borderRadius: 999,
    backgroundColor: COLORS.whiteSoft,
    overflow: "hidden",
  },
  zeroLine: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: "rgba(255,255,255,0.25)",
    zIndex: 2,
  },
  averageLine: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: "rgba(255,255,255,0.55)",
    zIndex: 3,
  },
  positiveBar: {
    position: "absolute",
    top: 0,
    bottom: 0,
    borderRadius: 999,
  },
  negativeBar: {
    position: "absolute",
    top: 0,
    bottom: 0,
    borderRadius: 999,
  },
});
