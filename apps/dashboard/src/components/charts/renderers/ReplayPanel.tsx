import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { getMetricOrFallback } from "../../../../../../utils/metricMap";
import { EmptyStatePanel } from "@/components/ui/EmptyStatePanel";

import { asArray, asRecord, resolveComparisonPlayers, toNumber, toText } from "../chartUtils";
import styles from "../AnalyticsChart.module.css";
import { ChartFigure, chartTooltipStyle, formatChartValue } from "./ChartLabels";

function buildReplayRows(data: Record<string, unknown>) {
  return asArray(data.replay).map((entry, index) => {
    const row = asRecord(entry);

    return {
      label: toText(row.label ?? row.round ?? row.turn ?? row.step, `Step ${index + 1}`),
      value: toNumber(row.value ?? row.metricValue ?? row.total ?? row.delta),
    };
  });
}

export function ReplayPanel({
  payload,
}: {
  payload: { data: Record<string, unknown>; subtitle?: string; title?: string };
}) {
  const rows = buildReplayRows(payload.data).filter((entry) => entry.value !== null);
  if (!rows.length) {
    return (
      <EmptyStatePanel
        eyebrow="Replay Family"
        title="No replay timeline returned"
        copy="This game was saved without round-level detail, so there is no replay to step through."
      />
    );
  }

  const { focus } = resolveComparisonPlayers(payload.data);
  const participant = focus.id ? focus.label : undefined;
  const metricKey = toText(payload.data.metricKey ?? payload.data.activeMetricKey);
  const metricLabel = metricKey ? getMetricOrFallback(metricKey).label : "Recorded result";
  const stepLabel = toText(payload.data.stepLabel, "Replay step");
  const seriesLabel = participant ?? metricLabel;

  return (
    <ChartFigure
      data={{ columns: [stepLabel, metricLabel], rows: rows.map((row) => [row.label, row.value]) }}
      family="Replay Family"
      series={[{ color: focus.color, label: seriesLabel }]}
      title={`${metricLabel} by ${stepLabel.toLowerCase()}${participant ? ` for ${participant}` : ""}`}
      tone="blue"
      xLabel={stepLabel}
      yLabel={metricLabel}
    >
      <div aria-hidden="true" className={styles.plot}>
        <ResponsiveContainer minWidth={0}>
          <LineChart accessibilityLayer={false} data={rows} margin={{ right: 16, top: 12 }}>
            <CartesianGrid stroke="var(--grid)" vertical={false} />
            <XAxis dataKey="label" minTickGap={24} stroke="var(--sub)" />
            <YAxis stroke="var(--sub)" tickFormatter={formatChartValue} width={52} />
            <Tooltip {...chartTooltipStyle} />
            <Line
              dataKey="value"
              name={seriesLabel}
              stroke={focus.color}
              strokeWidth={3}
              dot={{ r: 3, fill: focus.color }}
              type="monotone"
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartFigure>
  );
}
