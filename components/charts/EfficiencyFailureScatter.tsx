import { getPlayerChartColor } from "@/utils/colors";
import React, { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Line, Rect, Text as SvgText } from "react-native-svg";

import ChartAxes from "@/components/charts/ChartAxes";
import ChartDataView from "@/components/charts/ChartDataView";
import { getMetricOrFallback } from "@/utils/metricMap";
import Text from "@/components/ui/Text";
import {
  buildEfficiencyFailureScatterLayout,
  resolveEfficiencyFailureScatterLabelPlacement,
} from "@/components/charts/efficiencyFailureScatterLayout";
import { getChartMetricValue } from "@/utils/chartMetricValue";

type Player = { id: string; name?: string; color?: string };
type SnapshotPoint = {
  round?: number;
  gameIndex?: number;
  label?: string;
  snapshot: Record<string, Record<string, number> | unknown>;
};
type Props = {
  data?: SnapshotPoint[];
  players?: Player[];
  scopedPlayerIds?: string[];
  xMetric?: string;
  yMetric?: string;
  title?: string;
  subtitle?: string;
};

const COLORS = {
  card: "rgba(12,18,38,0.92)",
  cardAlt: "rgba(16,24,48,0.95)",
  text: "#E2E8F0",
  sub: "#94A3B8",
  border: "rgba(255,255,255,0.08)",
};

function compact(value: number) {
  if (Math.abs(value) >= 100) return `${Math.round(value)}`;
  return value.toFixed(1).replace(/\.0$/, "");
}

function buildVisiblePlayers(
  data: readonly SnapshotPoint[],
  players: readonly Player[],
  scopedPlayerIds?: readonly string[]
) {
  const playerMap = new Map<string, Player>();

  players.forEach((player, index) => {
    const id = String(player?.id ?? "").trim();
    if (!id) return;
    playerMap.set(id, {
      id,
      name: player.name || `Player ${index + 1}`,
      color: player.color,
    });
  });

  data.forEach((snap, snapIndex) => {
    const snapshot =
      snap?.snapshot && typeof snap.snapshot === "object"
        ? (snap.snapshot as Record<string, unknown>)
        : {};

    Object.keys(snapshot).forEach((rawId, index) => {
      const id = String(rawId ?? "").trim();
      if (!id || playerMap.has(id)) return;
      playerMap.set(id, {
        id,
        name: `Player ${snapIndex + index + 1}`,
      });
    });
  });

  const mergedPlayers = Array.from(playerMap.values());
  if (!scopedPlayerIds?.length) return mergedPlayers;

  const allowed = new Set(scopedPlayerIds.map((id) => String(id)));
  const filtered = mergedPlayers.filter((player) => allowed.has(String(player.id)));
  return filtered.length ? filtered : mergedPlayers;
}

export default function EfficiencyFailureScatter({
  data = [],
  players = [],
  scopedPlayerIds,
  xMetric = "failures",
  yMetric = "efficiency",
  title = "Efficiency vs Failure",
  subtitle = "Average per-player positioning across unified snapshots.",
}: Props) {
  const [containerWidth, setContainerWidth] = useState(200);
  const xLabel = getMetricOrFallback(xMetric).label;
  const yLabel = getMetricOrFallback(yMetric).label;
  const visiblePlayers = useMemo(
    () => buildVisiblePlayers(data, players, scopedPlayerIds),
    [data, players, scopedPlayerIds]
  );

  const points = useMemo(
    () =>
      visiblePlayers.map((player, index) => {
        let x = 0;
        let y = 0;
        let count = 0;

        for (const snap of data) {
          const entry = snap?.snapshot?.[player.id];
          if (entry == null) continue;
          x += getChartMetricValue(entry, xMetric);
          y += getChartMetricValue(entry, yMetric);
          count += 1;
        }

        return {
          id: player.id,
          name: player.name || `Player ${index + 1}`,
          color: getPlayerChartColor(player.id, player.color),
          x: count ? x / count : 0,
          y: count ? y / count : 0,
        };
      }),
    [data, visiblePlayers, xMetric, yMetric]
  );
  const chartMetrics = useMemo(
    () => buildEfficiencyFailureScatterLayout(containerWidth),
    [containerWidth]
  );

  const maxX = Math.max(1, ...points.map((point) => point.x));
  const maxY = Math.max(1, ...points.map((point) => point.y));
  const meanX = points.reduce((sum, point) => sum + point.x, 0) / Math.max(points.length, 1);
  const meanY = points.reduce((sum, point) => sum + point.y, 0) / Math.max(points.length, 1);
  const focusPoint = [...points].sort(
    (left, right) =>
      right.y / Math.max(1, maxY) -
      right.x / Math.max(1, maxX) -
      (left.y / Math.max(1, maxY) - left.x / Math.max(1, maxX))
  )[0];
  const chartW = chartMetrics.innerWidth;
  const chartH = chartMetrics.innerHeight;

  const xPos = (value: number) => chartMetrics.padLeft + (value / maxX) * chartW;
  const yPos = (value: number) => chartMetrics.padTop + chartH - (value / maxY) * chartH;

  if (!points.length) {
    return (
      <View style={styles.sectionCompact}>
        <Text style={styles.emptyTitle}>No scatter data yet</Text>
        <Text style={styles.emptyText}>
          Add games or scope more players to render the scatter chart.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.sectionCompact}>
        <View style={styles.chartHeader}>
          <Text accessibilityRole="header" style={styles.chartTitle}>{title}</Text>
          <ChartAxes horizontal={`Average ${xLabel.toLowerCase()}`} vertical={`Average ${yLabel.toLowerCase()}`} />
        </View>
        <View
          style={styles.chartShell}
          onLayout={(event) => setContainerWidth(event.nativeEvent.layout.width)}
        >
          <Svg width={chartMetrics.width} height={chartMetrics.height} aria-hidden>
            <Rect
              x={0}
              y={0}
              width={chartMetrics.width}
              height={chartMetrics.height}
              rx={16}
              fill={COLORS.cardAlt}
              stroke={COLORS.border}
            />

            <Line
              x1={chartMetrics.padLeft}
              y1={chartMetrics.height - chartMetrics.padBottom}
              x2={chartMetrics.width - chartMetrics.padRight}
              y2={chartMetrics.height - chartMetrics.padBottom}
              stroke="rgba(255,255,255,0.18)"
            />
            <Line
              x1={chartMetrics.padLeft}
              y1={chartMetrics.padTop}
              x2={chartMetrics.padLeft}
              y2={chartMetrics.height - chartMetrics.padBottom}
              stroke="rgba(255,255,255,0.18)"
            />

            <Line
              x1={xPos(meanX)}
              y1={chartMetrics.padTop}
              x2={xPos(meanX)}
              y2={chartMetrics.height - chartMetrics.padBottom}
              stroke="rgba(255,255,255,0.10)"
              strokeDasharray="4 4"
            />
            <Line
              x1={chartMetrics.padLeft}
              y1={yPos(meanY)}
              x2={chartMetrics.width - chartMetrics.padRight}
              y2={yPos(meanY)}
              stroke="rgba(255,255,255,0.10)"
              strokeDasharray="4 4"
            />

            <SvgText
              x={chartMetrics.padLeft}
              y={chartMetrics.height - 8}
              fill={COLORS.sub}
              fontSize="10"
            >
              0
            </SvgText>
            <SvgText
              x={chartMetrics.width - chartMetrics.padRight}
              y={chartMetrics.height - 8}
              fill={COLORS.sub}
              fontSize="10"
              textAnchor="end"
            >
              {compact(maxX)}
            </SvgText>
            <SvgText
              x={Math.max(10, chartMetrics.padLeft - 8)}
              y={chartMetrics.padTop + 4}
              fill={COLORS.sub}
              fontSize="10"
              textAnchor="end"
            >
              {compact(maxY)}
            </SvgText>

            {points.map((point) => {
              const pointX = xPos(point.x);
              const pointY = yPos(point.y);
              const labelPlacement = resolveEfficiencyFailureScatterLabelPlacement({
                pointX,
                pointY,
                chartWidth: chartMetrics.width,
                padLeft: chartMetrics.padLeft,
                padRight: chartMetrics.padRight,
              });

              return (
                <React.Fragment key={point.id}>
                  <Circle cx={pointX} cy={pointY} r={5} fill={point.color} />
                  <SvgText
                    x={labelPlacement.x}
                    y={labelPlacement.y}
                    fill={COLORS.text}
                    fontSize="10"
                    textAnchor={labelPlacement.textAnchor}
                  >
                    {point.name}
                  </SvgText>
                </React.Fragment>
              );
            })}
          </Svg>
        </View>
      </View>

      <View style={styles.proofRow}>
        <View style={styles.proofCard}>
          <Text style={styles.proofLabel}>{xLabel} average</Text>
          <Text style={styles.proofValue}>{compact(meanX)}</Text>
        </View>
        <View style={styles.proofCard}>
          <Text style={styles.proofLabel}>{yLabel} average</Text>
          <Text style={styles.proofValue}>{compact(meanY)}</Text>
        </View>
      </View>

      <ChartDataView
        metric={`${yLabel} versus ${xLabel}`}
        series={points.map((point) => ({
          id: point.id,
          name: point.name,
          color: point.color,
          rows: [
            { label: `Average ${xLabel.toLowerCase()}`, value: compact(point.x) },
            { label: `Average ${yLabel.toLowerCase()}`, value: compact(point.y) },
          ],
        }))}
      />

      <Text style={styles.takeaway}>
        {focusPoint
          ? `${focusPoint.name} sits closest to the efficient quadrant at ${compact(
              focusPoint.y
            )} ${yMetric} and ${compact(focusPoint.x)} ${xMetric}.`
          : subtitle}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 10,
  },
  sectionCompact: {
    borderRadius: 16,
    padding: 12,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chartShell: {
    width: "100%",
  },
  chartHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    gap: 10,
    marginBottom: 6,
  },
  chartTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "800",
  },
  chartSub: {
    color: COLORS.sub,
    fontSize: 11,
    fontWeight: "700",
  },
  emptyTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "800",
  },
  emptyText: {
    color: COLORS.sub,
    fontSize: 12,
    lineHeight: 18,
  },
  proofRow: {
    flexDirection: "row",
    gap: 8,
  },
  proofCard: {
    flex: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: COLORS.cardAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 3,
  },
  proofLabel: {
    color: COLORS.sub,
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  proofValue: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "900",
  },
  takeaway: {
    color: COLORS.sub,
    fontSize: 11,
    lineHeight: 16,
  },
});
