import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import Text from "@/components/ui/Text";
import { getMetricOrFallback } from "@/utils/metricMap";
import { CHART_COLORS } from "./chartVisualSystem";
import ChartFocusCard from "./ChartFocusCard";
import ChartStage from "./ChartStage";
import ChartUnderlineTabs from "./ChartUnderlineTabs";
import HeatmapGrid from "./HeatmapGrid";
import type { HeatmapMode, SelectedCell } from "./heatmapUtils";
import {
  buildHeatmapInsight,
  buildMatrixRow,
  formatDisplayValue,
  sortRows,
  type HeatmapPlayer as Player,
  type HeatmapSnapshotPoint as SnapshotPoint,
  type SortMode,
} from "./heatmapMatrixModel";

type Props = {
  data?: SnapshotPoint[];
  players?: Player[];
  statKey: string;
  scopedPlayerIds?: string[];
  title?: string;
  subtitle?: string;
  initialMode?: HeatmapMode;
  allowedModes?: HeatmapMode[];
  emptyBehavior?: "empty-chart" | "hide";
  showHeader?: boolean;
};

const COLORS = CHART_COLORS;

const MODE_OPTIONS: readonly { key: HeatmapMode; label: string }[] = [
  { key: "raw", label: "Raw" },
  { key: "relativeToLobby", label: "Relative To Lobby" },
  { key: "relativeToPlayerAverage", label: "Relative To Player Avg" },
  { key: "rank", label: "Rank" },
  { key: "swing", label: "Swing" },
] as const;

const SORT_OPTIONS: readonly { key: SortMode; label: string }[] = [
  { key: "default", label: "Default" },
  { key: "highestAvg", label: "Hottest" },
  { key: "lowestAvg", label: "Coldest" },
  { key: "highestPeak", label: "Peak" },
  { key: "consistency", label: "Stable" },
  { key: "latest", label: "Latest" },
] as const;

function titleCase(value: string) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function buildSub(metricKey: string, mode: HeatmapMode) {
  const metric = getMetricOrFallback(metricKey);
  return `${metric.label} · ${mode === "raw" ? "Raw values" : titleCase(mode)}`;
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

export default function Heatmap({
  data = [],
  players = [],
  statKey,
  scopedPlayerIds,
  title,
  subtitle,
  initialMode = "raw",
  allowedModes = ["raw", "relativeToLobby", "relativeToPlayerAverage", "rank", "swing"],
  emptyBehavior = "empty-chart",
  showHeader = true,
}: Props) {
  const safeData = Array.isArray(data) ? data : [];
  const safePlayers = Array.isArray(players) ? players : [];
  const metric = getMetricOrFallback(statKey);

  const visiblePlayers = useMemo(() => {
    if (!scopedPlayerIds?.length) return safePlayers;
    const wanted = new Set(scopedPlayerIds.map(String));
    return safePlayers.filter((player) => wanted.has(String(player.id)));
  }, [safePlayers, scopedPlayerIds]);

  const resolvedAllowedModes = useMemo(() => {
    const valid = (Array.isArray(allowedModes) ? allowedModes : [])
      .filter(Boolean)
      .map((mode) => mode);
    return valid.length ? valid : (["raw"] as HeatmapMode[]);
  }, [allowedModes]);

  const [selectedMode, setSelectedMode] = useState<HeatmapMode>(
    resolvedAllowedModes.includes(initialMode) ? initialMode : resolvedAllowedModes[0] ?? "raw"
  );
  const [sortMode, setSortMode] = useState<SortMode>("default");
  const [selectedCell, setSelectedCell] = useState<SelectedCell | null>(null);

  useEffect(() => {
    if (!resolvedAllowedModes.includes(selectedMode)) {
      setSelectedMode(resolvedAllowedModes[0] ?? "raw");
    }
  }, [resolvedAllowedModes, selectedMode]);

  useEffect(() => {
    setSelectedCell(null);
  }, [statKey, selectedMode, sortMode, scopedPlayerIds?.join("|")]);

  const matrix = useMemo(() => {
    const baseRows = visiblePlayers.map((player, index) =>
      buildMatrixRow(player, safeData, statKey, selectedMode, index)
    );
    return sortRows(baseRows, sortMode);
  }, [visiblePlayers, safeData, statKey, selectedMode, sortMode]);

  const resolvedTitle = title ?? `${metric.label} Heatmap`;
  const resolvedSubtitle = subtitle ?? buildSub(statKey, selectedMode);
  const selectedModeLabel =
    MODE_OPTIONS.find((option) => option.key === selectedMode)?.label ?? "Raw";

  const insight = useMemo(() => buildHeatmapInsight(matrix), [matrix]);

  const selectedRow = selectedCell
    ? matrix.find((row) => row.id === selectedCell.playerId) ?? null
    : null;

  const focusTitle = selectedCell
    ? selectedCell.playerName
    : insight?.topAverage?.label ?? "Heatmap Lead";
  const focusValue = selectedCell
    ? selectedCell.text ??
      formatDisplayValue(selectedCell.displayValue, selectedMode, statKey)
    : insight
      ? formatDisplayValue(insight.topAverage?.summary.average ?? 0, "raw", statKey)
      : undefined;
  const focusHelper = selectedCell
    ? selectedCell.absent
      ? `Round ${selectedCell.round} · did not play`
      : `Round ${selectedCell.round} · Raw ${formatDisplayValue(
          selectedCell.rawValue,
          "raw",
          statKey
        )}`
    : insight
      ? `${focusTitle} is running ${formatDisplayValue(
          insight.topAverage?.summary.average ?? 0,
          "raw",
          statKey
        )} on average.`
      : undefined;
  const focusStory = selectedCell
    ? selectedRow
      ? `Peak ${formatDisplayValue(
          selectedRow.summary.peak,
          "raw",
          statKey
        )} | Latest ${formatDisplayValue(
          selectedRow.summary.latest,
          "raw",
          statKey
        )} | ${selectedModeLabel}`
      : `Viewing ${selectedModeLabel.toLowerCase()} heat at this exact round.`
    : insight
      ? `Peak ${formatDisplayValue(
          insight.topPeak?.summary.peak ?? 0,
          "raw",
          statKey
        )} | Steadiest ${insight.mostStable?.label ?? "-"}`
      : undefined;
  const focusAccentColor =
    selectedCell?.color ??
    selectedRow?.color ??
    insight?.topAverage?.color ??
    COLORS.accent;

  if (!safeData.length || !visiblePlayers.length) {
    if (emptyBehavior === "hide") return null;

    return (
      <View style={styles.sectionCompact}>
        <Text style={styles.emptyTitle}>No heatmap data yet</Text>
        <Text style={styles.emptyText}>
          Add games or snapshots to render this heatmap.
        </Text>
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

      {insight ? (
        <ChartFocusCard
          title={focusTitle}
          value={focusValue}
          helper={focusHelper}
          story={focusStory}
          tone="comparison"
          accentColor={focusAccentColor}
          compact
        />
      ) : null}

      <ChartStage
        tone="comparison"
        style={styles.gridStage}
        plotStyle={styles.gridStagePlot}
        header={<SectionHeader title="Grid" sub={resolvedSubtitle} />}
      >
        <HeatmapGrid
          dataLength={safeData.length}
          matrix={matrix}
          selectedCell={selectedCell}
          selectedMode={selectedMode}
          onSelectCell={setSelectedCell}
        />
      </ChartStage>

      <View style={styles.sectionCompact}>
        <Text style={styles.detailTitle}>Cell</Text>

        <View style={styles.controlGroup}>
          <Text style={styles.controlLabel}>Sort</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.underlineScroll}
          >
            <ChartUnderlineTabs
              items={SORT_OPTIONS.map((option) => ({
                key: option.key,
                label: option.label,
              }))}
              activeKey={sortMode}
              onChange={(nextKey) => setSortMode(nextKey as SortMode)}
            />
          </ScrollView>
        </View>

        <View style={styles.controlGroup}>
          <Text style={styles.controlLabel}>Color Mode</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.underlineScroll}
          >
            <ChartUnderlineTabs
              items={MODE_OPTIONS.filter((option) =>
                resolvedAllowedModes.includes(option.key)
              ).map((option) => ({
                key: option.key,
                label: option.label,
              }))}
              activeKey={selectedMode}
              onChange={(nextKey) => setSelectedMode(nextKey as HeatmapMode)}
            />
          </ScrollView>
        </View>

        {selectedCell ? (
          <View style={styles.selectedCellCard}>
            <Text style={styles.detailTitle}>
              {selectedCell.playerName} · Round {selectedCell.round}
            </Text>
            <Text style={styles.detailValue}>{selectedCell.text}</Text>
            <Text style={styles.detailSub}>
              Raw: {formatDisplayValue(selectedCell.rawValue, "raw", statKey)}
            </Text>
          </View>
        ) : (
          <Text style={styles.detailSub}>
            Tap a cell for the exact raw value and the current {selectedModeLabel.toLowerCase()} view.
          </Text>
        )}
      </View>
    </View>
  );
}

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
  gridStage: {
    marginBottom: 6,
  },
  gridStagePlot: {
    padding: 0,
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
    marginTop: 2,
  },
  readoutTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "800",
    marginTop: 10,
    marginBottom: 6,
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
  metricGridDense: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
  },
  metricCardDense: {
    minWidth: "31%",
    flexGrow: 1,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 7,
    minHeight: 52,
    justifyContent: "center",
    backgroundColor: COLORS.whiteSoft,
  },
  metricCardHot: {
    backgroundColor: COLORS.accentSoft,
  },
  legendCardDense: {
    minWidth: "48%",
  },
  metricLabelCompact: {
    color: COLORS.sub,
    fontSize: 11,
    lineHeight: 15,
    marginBottom: 4,
    textTransform: "uppercase",
  },
  metricValueCompact: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "800",
    lineHeight: 19,
  },
  metricHelperCompact: {
    color: COLORS.sub,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  controlGroup: {
    gap: 6,
    marginTop: 8,
  },
  underlineScroll: {
    paddingRight: 8,
  },
  controlLabel: {
    color: COLORS.sub,
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  detailTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "800",
    marginBottom: 4,
  },
  detailValue: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: "800",
    marginBottom: 4,
  },
  detailSub: {
    color: COLORS.sub,
    fontSize: 12,
    lineHeight: 15,
  },
  selectedCellCard: {
    marginTop: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.whiteSoft,
    padding: 10,
    gap: 4,
  },
});
