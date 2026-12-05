import { BarChart, CartesianGrid, ResponsiveContainer, Text, Tooltip, XAxis, YAxis } from "recharts";
import type { ReactNode } from "react";

import styles from "../AnalyticsChart.module.css";
import { chartTooltipStyle, formatChartValue } from "./ChartLabels";

export function CategoricalBarPlot({
  children,
  rows,
}: {
  children: ReactNode;
  rows: Array<{ label: string }>;
}) {
  return (
    <div aria-hidden="true" className={styles.barPlot} style={{ height: `${Math.max(12, rows.length * 3.15 + 2.5)}rem` }}>
      <ResponsiveContainer minWidth={0}>
        <BarChart accessibilityLayer={false} data={rows} layout="vertical" margin={{ right: 12, top: 8 }}>
          <CartesianGrid horizontal={false} stroke="var(--grid)" />
          <XAxis minTickGap={18} stroke="var(--sub)" tickFormatter={formatChartValue} type="number" />
          <YAxis
            dataKey="label"
            interval={0}
            stroke="var(--sub)"
            tick={({ x, y, payload }) => (
              <Text fill="var(--sub)" fontSize="var(--t-xs)" maxLines={2} textAnchor="end" verticalAnchor="middle" width={99} x={x} y={y}>
                {String(payload.value)}
              </Text>
            )}
            type="category"
            width={108}
          />
          <Tooltip {...chartTooltipStyle} />
          {children}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
