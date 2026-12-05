import { Bar } from "recharts";

import { getMetricOrFallback } from "../../../../../../utils/metricMap";
import { EmptyStatePanel } from "@/components/ui/EmptyStatePanel";

import { asArray, asRecord, resolveComparisonPlayers, toNumber, toText } from "../chartUtils";
import { CategoricalBarPlot } from "./CategoricalBarPlot";
import { ChartFigure, formatMetricLabel } from "./ChartLabels";

function buildRows(data: Record<string, unknown>) {
  const directRows = asArray(data.rows).map((entry, index) => {
    const row = asRecord(entry);
    return {
      label: toText(row.label ?? row.metricLabel ?? row.title, `Metric ${index + 1}`),
      focus: toNumber(row.focusValue ?? row.focus ?? row.playerValue),
      compare: toNumber(row.compareValue ?? row.compare ?? row.rivalValue),
    };
  });

  if (directRows.length > 0) {
    return directRows;
  }

  const primary = asRecord(data.primary);
  const comparison = asRecord(data.comparison);
  const keys = Array.from(new Set([...Object.keys(primary), ...Object.keys(comparison)]));

  return keys
    .map((key) => ({
      label: formatMetricLabel(key),
      focus: toNumber(primary[key]),
      compare: toNumber(comparison[key]),
    }))
    .filter((entry) => entry.focus !== null || entry.compare !== null);
}

export function ComparisonChartPanel({
  payload,
}: {
  payload: { data: Record<string, unknown>; subtitle?: string; title?: string };
}) {
  const rows = buildRows(payload.data);
  if (!rows.length) {
    return (
      <EmptyStatePanel
        eyebrow="Comparison Family"
        title="No comparison rows returned"
        copy="These players have no finished games in common yet."
      />
    );
  }

  const { focus, compare } = resolveComparisonPlayers(payload.data);
  const hasCompare = rows.some((row) => row.compare !== null);
  const metricKey = toText(payload.data.activeMetricKey ?? payload.data.metricKey ?? payload.data.statKey);
  const gameRows = asArray(payload.data.rows).some((row) => row.gameId) ||
    rows.every((row) => /^(game\s|#\d|g\d)/i.test(row.label));
  const category = gameRows ? "Shared game" : "Metric";
  const metricLabel = gameRows && metricKey ? getMetricOrFallback(metricKey).label : "Recorded value";
  const title = hasCompare
    ? `${focus.label} vs ${compare.label}${gameRows ? ` by ${metricLabel.toLowerCase()}` : " by metric"}`
    : `${focus.label} by ${gameRows ? "game" : "metric"}`;
  const series = hasCompare ? [focus, compare] : [focus];

  return (
    <ChartFigure
      data={{
        columns: [category, ...series.map((player) => player.label)],
        rows: rows.map((row) => hasCompare ? [row.label, row.focus, row.compare] : [row.label, row.focus]),
      }}
      family="Comparison Family"
      series={series}
      title={title}
      tone="blue"
      xLabel={metricLabel}
      yLabel={category}
    >
      <CategoricalBarPlot rows={rows}>
        <Bar dataKey="focus" fill={focus.color} isAnimationActive={false} name={focus.label} radius={3} />
        {hasCompare && <Bar dataKey="compare" fill={compare.color} isAnimationActive={false} name={compare.label} radius={3} />}
      </CategoricalBarPlot>
    </ChartFigure>
  );
}
