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

import { asArray, asRecord, resolveComparisonPlayers, toNumber, toText } from "../chartUtils";
import styles from "../AnalyticsChart.module.css";
import { ChartFigure, chartTooltipStyle } from "./ChartLabels";

function buildRows(data: Record<string, unknown>, showOpponent: boolean) {
  return asArray(data.data)
    .map((entry, index) => {
      const row = asRecord(entry);
      const elo = toNumber(row.elo ?? row.focusElo ?? row.value);
      const compareElo = showOpponent
        ? toNumber(row.compareElo ?? row.opponentElo ?? row.rivalElo)
        : null;

      return {
        label: toText(row.label ?? row.gameLabel ?? row.round, `Game ${index + 1}`),
        elo,
        compareElo,
      };
    })
    .filter((row) => row.elo !== null || row.compareElo !== null);
}

export function EloTrendPanel({
  payload,
}: {
  payload: {
    data: Record<string, unknown>;
    subtitle?: string;
    title?: string;
  };
}) {
  const opponentId = toText(payload.data.opponentId).trim().toLowerCase();
  const showOpponent = payload.data.opponentId === undefined ||
    (opponentId !== "" && opponentId !== "none");
  const rows = buildRows(payload.data, showOpponent);
  const hasFocus = rows.some((row) => row.elo !== null);
  const hasCompare = rows.some((row) => row.compareElo !== null);

  if (!rows.length) {
    return (
      <EmptyStatePanel
        eyebrow="Elo Trend"
        title={payload.title ?? "No Elo rows returned"}
        copy="No rated games are saved for this player yet."
      />
    );
  }

  const { focus, compare } = resolveComparisonPlayers(payload.data);
  const series = [
    ...(hasFocus ? [{ ...focus, key: "elo" as const, dashed: false }] : []),
    ...(hasCompare ? [{ ...compare, key: "compareElo" as const, dashed: true }] : []),
  ];
  const ratings = rows.flatMap(({ elo, compareElo }) => [elo, compareElo])
    .filter((rating): rating is number => rating !== null);
  const minRating = Math.min(...ratings);
  const maxRating = Math.max(...ratings);
  const padding = Math.max(5, Math.ceil((maxRating - minRating) * 0.1));

  return (
    <ChartFigure
      data={{
        columns: ["Rated game", ...series.map((player) => player.label)],
        rows: rows.map((row) => [row.label, ...series.map((player) => row[player.key])]),
      }}
      family="Elo Trend"
      series={series}
      title={`ELO rating history for ${series.map((player) => player.label).join(" and ")}`}
      xLabel="Rated game"
      yLabel="ELO rating"
    >
      <div aria-hidden="true" className={styles.plot}>
        <ResponsiveContainer minWidth={0}>
          <LineChart accessibilityLayer={false} data={rows} margin={{ right: 16, top: 12 }}>
            <CartesianGrid stroke="var(--grid)" vertical={false} />
            <XAxis dataKey="label" minTickGap={24} stroke="var(--sub)" />
            <YAxis allowDecimals={false} domain={[minRating - padding, maxRating + padding]} stroke="var(--sub)" width={49} />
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
                type="linear"
                connectNulls={false}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartFigure>
  );
}
