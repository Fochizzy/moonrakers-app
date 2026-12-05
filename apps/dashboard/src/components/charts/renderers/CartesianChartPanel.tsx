import { Bar, CartesianGrid, Line, LineChart, Rectangle, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from "recharts";

import { EmptyStatePanel } from "@/components/ui/EmptyStatePanel";
import { asArray, asRecord, extractNumericKeys, resolveChartPlayer, resolveComparisonPlayers, toNumber, toText } from "../chartUtils";
import styles from "../AnalyticsChart.module.css";
import { CategoricalBarPlot } from "./CategoricalBarPlot";
import { ChartFigure, chartTooltipStyle, formatChartValue, formatMetricLabel } from "./ChartLabels";

function buildRows(data: Record<string, unknown>) {
  return asArray(data.data).map((entry, index) => ({
    ...entry,
    label: toText(entry.label ?? entry.gameLabel ?? entry.playerName ?? entry.name ?? entry.round, `Row ${index + 1}`),
  }));
}

function resolveScatterMetricKeys(chartKey: string, numericKeys: string[]) {
  if (chartKey === "efficiency_failure_scatter") {
    const xMetric = numericKeys.find((key) => key === "failures") ?? numericKeys[1] ?? numericKeys[0];
    const yMetric = numericKeys.find((key) => key === "efficiency") ?? numericKeys.find((key) => key !== xMetric) ?? numericKeys[0];
    return { xMetric, yMetric };
  }

  return { xMetric: numericKeys[0], yMetric: numericKeys[1] ?? numericKeys[0] };
}

export function CartesianChartPanel({
  chartKey,
  payload,
}: {
  chartKey: string;
  payload: { data: Record<string, unknown>; subtitle?: string; title?: string };
}) {
  const rows = buildRows(payload.data);
  const numericKeys = extractNumericKeys(rows).filter(
    (key) => !["label", "round", "playerId", "id", "gameId", "createdAt"].includes(key),
  );
  const primaryMetric = numericKeys[0];
  if (!rows.length || !primaryMetric) {
    return (
      <EmptyStatePanel
        eyebrow="Chart Family"
        title={payload.title ?? "No renderable chart rows returned"}
        copy="No finished games match these filters yet, so there is nothing to plot."
      />
    );
  }

  const normalizedRows = rows.map((row) => ({
    ...row,
    ...Object.fromEntries(numericKeys.map((key) => [key, toNumber((row as Record<string, unknown>)[key]) ?? 0])),
  }));
  const isLine = chartKey.includes("line") || chartKey.includes("bump") || chartKey.includes("prestige");
  const isScatter = chartKey.includes("scatter") && numericKeys.length > 1;
  const isBar = !isLine && !isScatter;
  const primaryLabel = formatMetricLabel(primaryMetric);
  const { xMetric, yMetric } = resolveScatterMetricKeys(chartKey, numericKeys);
  const scatterXLabel = formatMetricLabel(xMetric);
  const scatterYLabel = formatMetricLabel(yMetric);
  const xLabel = isScatter ? scatterXLabel : isBar ? primaryLabel : "Game";
  const yLabel = isScatter ? scatterYLabel : isBar ? "Player" : primaryLabel;
  const { focus } = resolveComparisonPlayers(payload.data);
  const lineLabel = focus.id ? focus.label : primaryLabel;
  const playerFor = (row: Record<string, unknown>) => resolveChartPlayer(payload.data, row.playerId, row.label, "Player");
  const series = isLine ? [{ color: focus.color, label: lineLabel }] :
    [...new Map(normalizedRows.map((row) => {
      const player = playerFor(row);
      return [player.id, player] as const;
    })).values()];
  const title = isScatter ? `${scatterYLabel} versus ${scatterXLabel} by player` :
    isBar ? `${primaryLabel} by player` : `${primaryLabel} by game${focus.id ? ` for ${focus.label}` : ""}`;

  return (
    <ChartFigure
      data={{
        columns: isScatter ? ["Player", scatterXLabel, scatterYLabel] : [isBar ? "Player" : "Game", primaryLabel],
        rows: normalizedRows.map((row) => {
          const values = row as Record<string, unknown>;
          return isScatter
            ? [row.label, toNumber(values[xMetric]), toNumber(values[yMetric])]
            : [row.label, toNumber(values[primaryMetric])];
        }),
      }}
      family="Cartesian Family"
      series={series}
      title={title}
      xLabel={xLabel}
      yLabel={yLabel}
    >
      {isBar ? (
        <CategoricalBarPlot rows={normalizedRows}>
          <Bar
            dataKey={primaryMetric}
            fill="var(--blue)"
            isAnimationActive={false}
            name={primaryLabel}
            shape={({ payload: row, x, y, width, height }) => (
              <Rectangle fill={playerFor(asRecord(row)).color} height={height} radius={3} width={width} x={x} y={y} />
            )}
          />
        </CategoricalBarPlot>
      ) : (
        <div aria-hidden="true" className={styles.plot}>
          <ResponsiveContainer minWidth={0}>
            {isScatter ? (
              <ScatterChart accessibilityLayer={false} margin={{ right: 18, top: 16 }}>
                <CartesianGrid stroke="var(--grid)" />
                <XAxis dataKey={xMetric} domain={["auto", "auto"]} name={scatterXLabel} stroke="var(--sub)" tickFormatter={formatChartValue} type="number" />
                <YAxis dataKey={yMetric} domain={["auto", "auto"]} name={scatterYLabel} stroke="var(--sub)" tickFormatter={formatChartValue} type="number" width={52} />
                <Tooltip {...chartTooltipStyle} cursor={{ strokeDasharray: "3 3" }} labelFormatter={(_, items) => toText(asRecord(items[0]?.payload).label)} />
                <Scatter
                  data={normalizedRows}
                  fill="var(--accent)"
                  isAnimationActive={false}
                  name={scatterYLabel}
                  shape={({ cx, cy, payload: row }) => (
                    <circle cx={cx} cy={cy} fill={playerFor(asRecord(row)).color} r={5} />
                  )}
                />
              </ScatterChart>
            ) : (
              <LineChart accessibilityLayer={false} data={normalizedRows} margin={{ right: 16, top: 12 }}>
                <CartesianGrid stroke="var(--grid)" vertical={false} />
                <XAxis dataKey="label" minTickGap={24} stroke="var(--sub)" />
                <YAxis stroke="var(--sub)" tickFormatter={formatChartValue} width={52} />
                <Tooltip {...chartTooltipStyle} />
                <Line dataKey={primaryMetric} dot={{ r: 3, fill: focus.color }} isAnimationActive={false} name={lineLabel} stroke={focus.color} strokeWidth={3} type="monotone" />
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
    </ChartFigure>
  );
}
