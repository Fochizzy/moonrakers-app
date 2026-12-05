"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { EmptyStatePanel } from "@/components/ui/EmptyStatePanel";

import { asArray, asRecord, extractNumericKeys, resolveComparisonPlayers, toNumber, toText } from "../chartUtils";
import styles from "../AnalyticsChart.module.css";
import { ChartFigure, chartTooltipStyle, formatChartValue, formatMetricLabel } from "./ChartLabels";

function resolveMetricKey(data: Record<string, unknown>) {
  const preferredMetricKey = toText(data.metricKey).trim();
  if (preferredMetricKey) {
    return preferredMetricKey;
  }

  const numericKeys = extractNumericKeys([
    ...asArray(data.data),
    ...asArray(data.comparisonData),
  ]).filter((key) => !["round"].includes(key));

  return numericKeys[0] ?? null;
}

function readRowValue(row: Record<string, unknown>, metricKey: string | null) {
  if (metricKey && toNumber(row[metricKey]) !== null) {
    return toNumber(row[metricKey]);
  }

  return toNumber(row.value ?? row.metricValue ?? row.y);
}

function buildRows(data: Record<string, unknown>) {
  const primaryRows = asArray(data.data);
  const comparisonRows = asArray(data.comparisonData);
  const metricKey = resolveMetricKey(data);
  const totalRows = Math.max(primaryRows.length, comparisonRows.length);

  return Array.from({ length: totalRows }, (_, index) => {
    const primary = asRecord(primaryRows[index]);
    const comparison = asRecord(comparisonRows[index]);

    return {
      label: toText(
        primary.label ??
          comparison.label ??
          primary.xLabel ??
          comparison.xLabel ??
          primary.round ??
          comparison.round,
        `Point ${index + 1}`,
      ),
      focus: readRowValue(primary, metricKey),
      compare: readRowValue(comparison, metricKey),
    };
  }).filter((row) => row.focus !== null || row.compare !== null);
}

export function SparklineChartPanel({
  payload,
}: {
  payload: { data: Record<string, unknown>; subtitle?: string; title?: string };
}) {
  const rows = buildRows(payload.data);
  const { focus, compare } = resolveComparisonPlayers(payload.data);
  const metricLabel = formatMetricLabel(resolveMetricKey(payload.data) ?? "Recorded value");

  if (!rows.length) {
    return (
      <EmptyStatePanel
        eyebrow="Sparkline Family"
        title={payload.title ?? "No renderable sparkline rows returned"}
        copy="This metric has no values across the selected games yet."
      />
    );
  }

  const hasCompare = rows.some((row) => row.compare !== null);
  const series = [
    ...(rows.some((row) => row.focus !== null) ? [{ ...focus, key: "focus" as const, dashed: false }] : []),
    ...(hasCompare ? [{ ...compare, key: "compare" as const, dashed: true }] : []),
  ];

  return (
    <ChartFigure
      data={{
        columns: ["Game", ...series.map((player) => player.label)],
        rows: rows.map((row) => [row.label, ...series.map((player) => row[player.key])]),
      }}
      family="Sparkline Family"
      series={series}
      title={`${metricLabel} trend for ${series.map((player) => player.label).join(" and ")}`}
      xLabel="Game"
      yLabel={metricLabel}
    >
      <div aria-hidden="true" className={styles.plot}>
        <ResponsiveContainer minWidth={0}>
          <LineChart accessibilityLayer={false} data={rows} margin={{ right: 16, top: 12 }}>
            <CartesianGrid stroke="var(--grid)" vertical={false} />
            <XAxis dataKey="label" minTickGap={24} stroke="var(--sub)" />
            <YAxis stroke="var(--sub)" tickFormatter={formatChartValue} width={52} />
            <Tooltip {...chartTooltipStyle} />
            {series.map((player) => (
              <Line
                key={player.key}
                dataKey={player.key}
                name={player.label}
                stroke={player.color}
                strokeDasharray={player.dashed ? "6 4" : undefined}
                strokeWidth={3}
                dot={{ r: 3, fill: player.color }}
                type="monotone"
                connectNulls
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartFigure>
  );
}
