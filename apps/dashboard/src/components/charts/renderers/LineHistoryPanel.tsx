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

import { getPlayerChartColor } from "@/lib/playerColor";
import { EmptyStatePanel } from "@/components/ui/EmptyStatePanel";

import {
  asArray,
  asRecord,
  toNumber,
  toText,
} from "../chartUtils";
import styles from "../AnalyticsChart.module.css";
import { ChartFigure, chartTooltipStyle, formatChartValue, formatMetricLabel } from "./ChartLabels";

type LineMode = "raw" | "cumulative" | "average";

type ChartPlayer = {
  color?: string;
  id: string;
  name: string;
};

function normalizeLineMode(value: unknown): LineMode {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (normalized === "cumulative") {
    return "cumulative";
  }

  if (normalized === "average") {
    return "average";
  }

  return "raw";
}

function toStringArray(value: unknown) {
  return Array.isArray(value)
    ? value
        .map((entry) => toText(entry).trim())
        .filter(Boolean)
    : [];
}

function resolveMetricKey(data: Record<string, unknown>) {
  return (
    toText(data.metricKey).trim() ||
    toText(data.statKey).trim() ||
    toText(data.activeMetricKey).trim() ||
    "score"
  );
}

function buildAvailablePlayers(data: Record<string, unknown>) {
  const rows = asArray(data.data);
  const players = new Map<string, ChartPlayer>();

  asArray(data.players).forEach((entry) => {
    const player = asRecord(entry);
    const playerId = toText(player.id).trim();
    if (!playerId) {
      return;
    }

    players.set(playerId, {
      id: playerId,
      name: toText(player.name, "Player"),
      color: getPlayerChartColor(playerId, toText(player.color)),
    });
  });

  rows.forEach((entry) => {
    const snapshot = asRecord(asRecord(entry).snapshot);
    Object.entries(snapshot).forEach(([playerId, rawPlayer]) => {
      const normalizedPlayerId = toText(playerId).trim();
      if (!normalizedPlayerId || players.has(normalizedPlayerId)) {
        return;
      }

      const player = asRecord(rawPlayer);
      players.set(normalizedPlayerId, {
        id: normalizedPlayerId,
        name: toText(player.playerName ?? player.label ?? player.name, "Player"),
        color: getPlayerChartColor(normalizedPlayerId, toText(player.color)),
      });
    });
  });

  return [...players.values()];
}

function filterPlayers(data: Record<string, unknown>, availablePlayers: ChartPlayer[]) {
  const selectedIds = toStringArray(data.selectedPlayerIds);
  const scopedIds = toStringArray(data.scopedPlayerIds);
  const allowedIds = selectedIds.length > 0 ? selectedIds : scopedIds;

  if (allowedIds.length === 0) {
    return availablePlayers;
  }

  const allowedSet = new Set(allowedIds);
  const filteredPlayers = availablePlayers.filter((player) => allowedSet.has(player.id));
  return filteredPlayers.length > 0 ? filteredPlayers : availablePlayers;
}

function applyLineMode(values: number[], mode: LineMode) {
  if (mode === "raw") {
    return values;
  }

  let runningTotal = 0;
  return values.map((value, index) => {
    runningTotal += value;
    return mode === "cumulative" ? runningTotal : runningTotal / (index + 1);
  });
}

function buildRows(data: Record<string, unknown>, metricKey: string, mode: LineMode) {
  const rows = asArray(data.data);
  const visiblePlayers = filterPlayers(data, buildAvailablePlayers(data));

  if (rows.length === 0 || visiblePlayers.length === 0) {
    return { rows: [], visiblePlayers };
  }

  const valuesByPlayer = new Map<string, number[]>(
    visiblePlayers.map((player) => [
      player.id,
      rows.map((entry) => {
        const snapshot = asRecord(asRecord(entry).snapshot);
        return toNumber(asRecord(snapshot[player.id])[metricKey]) ?? 0;
      }),
    ]),
  );

  const normalizedValuesByPlayer = new Map<string, number[]>(
    visiblePlayers.map((player) => [
      player.id,
      applyLineMode(valuesByPlayer.get(player.id) ?? [], mode),
    ]),
  );

  const normalizedRows = rows.map((entry, index) => {
    const row = asRecord(entry);

    return visiblePlayers.reduce<Record<string, string | number>>(
      (nextRow, player) => ({
        ...nextRow,
        [player.id]: normalizedValuesByPlayer.get(player.id)?.[index] ?? 0,
      }),
      {
        label: toText(row.label ?? row.xLabel ?? row.round, `Game ${index + 1}`),
      },
    );
  });

  const hasRenderableData = normalizedRows.some((row) =>
    visiblePlayers.some((player) => typeof row[player.id] === "number"),
  );

  return {
    rows: hasRenderableData ? normalizedRows : [],
    visiblePlayers,
  };
}

function formatModeLabel(mode: LineMode) {
  switch (mode) {
    case "cumulative":
      return "Cumulative";
    case "average":
      return "Average";
    case "raw":
    default:
      return "Raw";
  }
}

export function LineHistoryPanel({
  payload,
}: {
  payload: {
    data: Record<string, unknown>;
    subtitle?: string;
    title?: string;
  };
}) {
  const metricKey = resolveMetricKey(payload.data);
  const lineMode = normalizeLineMode(payload.data.mode);
  const { rows, visiblePlayers } = buildRows(payload.data, metricKey, lineMode);
  const label = toText(payload.data.metricLabel, formatMetricLabel(metricKey));
  const metricLabel = lineMode === "raw" ? label : `${formatModeLabel(lineMode)} ${label}`;

  if (!rows.length || visiblePlayers.length === 0) {
    return (
      <EmptyStatePanel
        eyebrow="Line History"
        title={payload.title ?? "No renderable line history returned"}
        copy="No games in the selected sample carry this metric yet."
      />
    );
  }

  const dashStyles = [undefined, "6 4", "2 4", "10 4 2 4"];
  const series = visiblePlayers.map((player, index) => ({
    color: player.color,
    id: player.id,
    label: player.name,
    dash: dashStyles[index % dashStyles.length],
    dashed: Boolean(index % dashStyles.length),
  }));

  return (
    <ChartFigure
      data={{
        columns: ["Game", ...series.map((player) => player.label)],
        rows: rows.map((row) => [row.label, ...series.map((player) => row[player.id])]),
      }}
      family="Line History"
      series={series}
      title={`${metricLabel} by game`}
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
                key={player.id}
                dataKey={player.id}
                name={player.label}
                stroke={player.color}
                strokeDasharray={player.dash}
                strokeWidth={3}
                dot={{ r: 3, fill: player.color }}
                type="linear"
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartFigure>
  );
}
