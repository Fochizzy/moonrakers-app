"use client";

import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Text,
  Tooltip,
} from "recharts";

import { EmptyStatePanel } from "@/components/ui/EmptyStatePanel";

import { asArray, asRecord, resolveComparisonPlayers, toNumber, toText } from "../chartUtils";
import styles from "../AnalyticsChart.module.css";
import { ChartFigure, chartTooltipStyle } from "./ChartLabels";

function buildRows(data: Record<string, unknown>) {
  const directRows = asArray(data.rows).map((entry, index) => {
    const row = asRecord(entry);
    return {
      axis: toText(row.label ?? row.metricLabel ?? row.title, `Trait ${index + 1}`),
      focus: toNumber(row.focusValue ?? row.focus ?? row.playerValue),
      compare: toNumber(row.compareValue ?? row.compare ?? row.rivalValue),
    };
  });

  if (directRows.length > 0) {
    return directRows.filter((row) => row.focus !== null || row.compare !== null);
  }

  const primary = asRecord(data.primary);
  const comparison = asRecord(data.comparison);
  const keys = Array.from(new Set([...Object.keys(primary), ...Object.keys(comparison)]));

  return keys
    .map((key) => ({
      axis: key.replace(/_/g, " "),
      focus: toNumber(primary[key]),
      compare: toNumber(comparison[key]),
    }))
    .filter((row) => row.focus !== null || row.compare !== null);
}

function resolveMaxValue(rows: Array<{ focus: number | null; compare: number | null }>) {
  const maxValue = Math.max(
    1,
    ...rows.flatMap((row) => [row.focus, row.compare]).filter((value): value is number => value !== null),
  );

  return maxValue <= 1 ? 1 : Math.ceil(maxValue);
}

function MeasuredRadarDots({
  points,
  stroke,
}: {
  points?: ReadonlyArray<{ x?: number; y?: number; value?: unknown; name?: string | number }>;
  stroke?: string;
}) {
  return (
    <g>
      {points?.filter((point) => typeof point.value === "number").map((point) => (
        <circle key={point.name} cx={point.x} cy={point.y} r={4} fill={stroke} />
      ))}
    </g>
  );
}

function RadarSpoke({
  index = 0,
  payload,
  textAnchor,
  verticalAnchor,
  x,
  y,
}: {
  index?: number;
  payload?: { value: string };
  textAnchor?: "start" | "middle" | "end";
  verticalAnchor?: "start" | "middle" | "end";
  x?: number;
  y?: number;
}) {
  return (
    <g>
      <Text className={styles.radarTick} textAnchor={textAnchor} verticalAnchor={verticalAnchor} x={x} y={y}>
        {payload?.value}
      </Text>
      <Text className={styles.radarNumber} textAnchor={textAnchor} verticalAnchor={verticalAnchor} x={x} y={y}>
        {index + 1}
      </Text>
    </g>
  );
}

export function RadarChartPanel({
  payload,
}: {
  payload: { data: Record<string, unknown>; subtitle?: string; title?: string };
}) {
  const rows = buildRows(payload.data);
  if (!rows.length) {
    return (
      <EmptyStatePanel
        eyebrow="Radar Profile"
        title={payload.title ?? "No radar rows returned"}
        copy="This player has no finished games to build a trait profile from yet."
      />
    );
  }

  const { focus, compare } = resolveComparisonPlayers(payload.data);
  const hasCompare = rows.some((row) => row.compare !== null);
  const maxValue = Math.max(resolveMaxValue(rows), toNumber(payload.data.scaleMax) ?? 0);
  const series = [
    ...(rows.some((row) => row.focus !== null) ? [{ ...focus, key: "focus" as const, dashed: false }] : []),
    ...(hasCompare ? [{ ...compare, key: "compare" as const, dashed: true }] : []),
  ];

  return (
    <ChartFigure
      data={{
        columns: ["Trait", ...series.map((player) => player.label)],
        rows: rows.map((row) => [row.axis, ...series.map((player) => row[player.key])]),
      }}
      description={`Trait scores on a 0–${maxValue} scale`}
      family="Radar Profile"
      series={series}
      title={`Trait profile for ${series.map((player) => player.label).join(" and ")}`}
      tone="blue"
    >
      <div aria-hidden="true" className={`${styles.plot} ${styles.radarPlot}`}>
        <ResponsiveContainer minWidth={0}>
          <RadarChart accessibilityLayer={false} data={rows} outerRadius="67%">
            <PolarGrid stroke="var(--border-strong)" />
            <PolarAngleAxis dataKey="axis" stroke="var(--sub)" tick={<RadarSpoke />} tickLine={false} />
            <PolarRadiusAxis axisLine={false} domain={[0, maxValue]} tick={false} tickCount={5} />
            <Tooltip {...chartTooltipStyle} />
            {series.map((player) => (
              <Radar
                key={player.key}
                dataKey={player.key}
                fill={player.color}
                fillOpacity={0.22}
                isAnimationActive={false}
                name={player.label}
                stroke={player.color}
                strokeDasharray={player.dashed ? "6 4" : undefined}
                strokeWidth={3}
                shape={rows.some((row) => row[player.key] === null) ? <MeasuredRadarDots /> : undefined}
              />
            ))}
          </RadarChart>
        </ResponsiveContainer>
      </div>
      <ol aria-label="Numbered radar traits" className={styles.radarKey}>
        {rows.map((row, index) => <li key={index}>{row.axis}</li>)}
      </ol>
    </ChartFigure>
  );
}
