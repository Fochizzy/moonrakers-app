import type { ReactNode } from "react";

import { DashboardPanel } from "@/components/ui/DashboardPanel";
import { TableScroll } from "@/components/ui/TableScroll";

import styles from "../AnalyticsChart.module.css";

type SeriesLabel = {
  color?: string;
  dashed?: boolean;
  label: string;
};

type ChartData = {
  columns: string[];
  rows: Array<Array<number | string | null | undefined>>;
};

export function formatChartValue(value: unknown) {
  return typeof value === "number" && Number.isFinite(value)
    ? value.toLocaleString(undefined, { maximumFractionDigits: 3 })
    : "";
}

export function formatMetricLabel(value: string) {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export const chartTooltipStyle = {
  contentStyle: {
    borderRadius: "var(--r-md)",
    border: "1px solid var(--border-strong)",
    background: "var(--surface)",
    color: "var(--text-strong)",
  },
  itemStyle: { color: "var(--text-strong)" },
  labelStyle: { color: "var(--text-strong)" },
};

function ChartDataView({ title, data }: { title: string; data: ChartData }) {
  return (
    <details className={styles.details}>
      <summary>Chart data</summary>
      <TableScroll label={`${title} data table`}>
        <table aria-label={title} className="data-table data-table--compact">
          <thead>
            <tr>
              {data.columns.map((label, index) => (
                <th className={index === 0 ? "col-text" : undefined} key={index} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.rows.map(([label, ...values], rowIndex) => (
              <tr key={rowIndex}>
                <th className="col-text" scope="row">{label ?? "No data"}</th>
                {values.map((value, index) => (
                  <td key={index}>
                    {typeof value === "number" ? formatChartValue(value) : (value ?? "No data")}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
    </details>
  );
}

export function ChartFigure({
  children,
  data,
  description,
  family,
  series = [],
  title,
  tone = "success",
  xLabel,
  yLabel,
}: {
  children: ReactNode;
  data: ChartData;
  description?: string;
  family: string;
  series?: SeriesLabel[];
  title: string;
  tone?: "blue" | "success";
  xLabel?: string;
  yLabel?: string;
}) {
  return (
    <DashboardPanel tone={tone}>
      <figure aria-label={title} className={styles.figure}>
        <figcaption className={styles.labels}>
          <p className={styles.title}>{title}</p>
          <div className={styles.axes}>
            <span className="eyebrow">{family}</span>
            {xLabel && <span>X: {xLabel}</span>}
            {yLabel && <span>Y: {yLabel}</span>}
            {description && <span>{description}</span>}
          </div>
          {series.length > 0 && (
            <ul aria-label="Chart series" className={styles.legend} role="list">
              {series.map((entry, index) => (
                <li className={styles.legendItem} key={index}>
                  <span
                    aria-hidden="true"
                    className={styles.swatch}
                    style={{
                      borderTopStyle: entry.dashed ? "dashed" : "solid",
                      color: entry.color ?? "var(--blue)",
                    }}
                  />
                  {entry.label}
                </li>
              ))}
            </ul>
          )}
        </figcaption>
        <ChartDataView data={data} title={title} />
        {children}
      </figure>
    </DashboardPanel>
  );
}
