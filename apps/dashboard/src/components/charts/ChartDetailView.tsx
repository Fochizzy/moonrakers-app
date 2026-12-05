import type { ChartDatasetPayload, ChartSetupPayload } from "@moonrakers/analytics-contract";
import Link from "next/link";

import { DashboardPanel } from "@/components/ui/DashboardPanel";
import { EmptyStatePanel } from "@/components/ui/EmptyStatePanel";
import { PageHeader } from "@/components/ui/PageHeader";
import {
  buildChartControls,
  buildRenderableChartDataset,
  chartDatasetHasRenderableData,
} from "@/lib/charts/chartFallback";
import {
  resolveChartPresentationSubtitle,
  resolveChartPresentationTitle,
  stripPlaceholderChartPresentation,
} from "@/lib/charts/presentation";
import { normalizeOptionalSearchParam } from "@/lib/readSearchParam";

import { ChartRenderer } from "./ChartRenderer";
import { asRecord, toText } from "./chartUtils";
import { getDashboardChartEntry } from "./chartCatalog";

function renderSelect({
  ariaLabel,
  defaultValue,
  emptyValueKeys = [],
  name,
  options,
}: {
  ariaLabel: string;
  defaultValue: string | null | undefined;
  emptyValueKeys?: string[];
  name: string;
  options: Array<{ key: string; label: string }>;
}) {
  const normalizedDefaultValue =
    normalizeOptionalSearchParam(defaultValue, {
      emptyValues: emptyValueKeys,
    }) ?? "";

  if (options.length === 0) return null;

  const normalizedOptions = options.map((option) => ({
    ...option,
    value: normalizeOptionalSearchParam(option.key, { emptyValues: emptyValueKeys }) ?? "",
  }));
  const hasCurrentOption = normalizedOptions.some((option) => option.value === normalizedDefaultValue);

  return (
    <label className="field toolbar__grow" key={name}>
      <span className="field__label">{ariaLabel}</span>
      <select
        aria-label={ariaLabel}
        className="select"
        defaultValue={normalizedDefaultValue}
        name={name}
      >
        {!hasCurrentOption && (
          <option value={normalizedDefaultValue}>
            {normalizedDefaultValue ? "Current selection" : `Select ${ariaLabel.toLowerCase()}`}
          </option>
        )}
        {normalizedOptions.map((option) => (
          <option key={option.key} value={option.value}>{option.label}</option>
        ))}
      </select>
    </label>
  );
}

export function ChartDetailView({
  chartKey,
  controls,
  dataset,
  setup,
}: {
  chartKey: string;
  controls?: Partial<ChartSetupPayload["defaults"]>;
  dataset: ChartDatasetPayload;
  setup: ChartSetupPayload;
}) {
  const entry = getDashboardChartEntry(chartKey);
  const activeControls = buildChartControls({ dataset, setup, controls });
  const renderableDataset = buildRenderableChartDataset({
    chartKey,
    dataset,
    controls: activeControls,
  });
  const shouldShowEmptyState =
    !chartDatasetHasRenderableData(renderableDataset) &&
    Boolean(renderableDataset.emptyState);

  const rendered = renderableDataset.data;
  const meta = asRecord(rendered.meta);
  const focusId = rendered.focusPlayerId ?? rendered.playerId ?? meta.focusPlayerId ?? activeControls.focusPlayerId;
  const compareId = activeControls.opponentId ?? rendered.opponentId ?? rendered.comparePlayerId ?? rendered.compareId ?? meta.comparePlayerId ?? activeControls.comparePlayerId;
  const allPlayerOptions = [...setup.focusPlayerOptions, ...setup.comparePlayerOptions, ...setup.opponentOptions];
  const rendererData = {
    ...rendered,
    focusPlayerId: focusId,
    comparePlayerId: compareId,
    ...(activeControls.opponentId ? { opponentId: activeControls.opponentId } : {}),
    primaryLabel: rendered.primaryLabel ?? allPlayerOptions.find((option) => option.key === toText(focusId))?.label,
    comparisonLabel: rendered.comparisonLabel ?? allPlayerOptions.find((option) => option.key === toText(compareId))?.label,
  };
  const hasOptions = [setup.focusPlayerOptions, setup.comparePlayerOptions, setup.metricOptions,
    setup.lineModeOptions, setup.opponentOptions].some((options) => options.length > 0);
  return (
    <section className="view-stack">
      <PageHeader
        actions={
          <Link className="btn" href="/charts">
            Back to charts
          </Link>
        }
        copy={resolveChartPresentationSubtitle(
          renderableDataset.subtitle,
          entry.detailSubtitle,
        )}
        eyebrow="Chart"
        title={resolveChartPresentationTitle(renderableDataset.title, entry.title)}
      />

      {hasOptions && (
        <DashboardPanel padding="normal">
          <h2 className="panel-title" id="chart-options-heading">Chart options</h2>
          <form aria-labelledby="chart-options-heading" className="toolbar">
            {renderSelect({
              ariaLabel: "Focus Player",
              defaultValue: activeControls.focusPlayerId,
              name: "focusPlayerId",
              options: setup.focusPlayerOptions,
            })}
            {renderSelect({
              ariaLabel: "Compare Player",
              defaultValue: activeControls.comparePlayerId,
              name: "comparePlayerId",
              options: setup.comparePlayerOptions,
            })}
            {renderSelect({
              ariaLabel: "Metric",
              defaultValue: activeControls.metricKey,
              name: "metricKey",
              options: setup.metricOptions,
            })}
            {renderSelect({
              ariaLabel: "Line Mode",
              defaultValue: activeControls.lineMode,
              name: "lineMode",
              options: setup.lineModeOptions,
            })}
            {renderSelect({
              ariaLabel: "Opponent",
              defaultValue: activeControls.opponentId,
              emptyValueKeys: ["none"],
              name: "opponentId",
              options: setup.opponentOptions,
            })}

            <button className="btn btn--primary" type="submit">
              Update chart
            </button>
          </form>
        </DashboardPanel>
      )}

      {shouldShowEmptyState ? (
        <EmptyStatePanel
          copy={
            renderableDataset.emptyState?.subtitle ??
            "There are no finished games matching these filters yet."
          }
          eyebrow="Dataset"
          title={renderableDataset.emptyState?.title ?? "No chart data yet"}
        />
      ) : (
        <ChartRenderer
          chartKey={chartKey}
          payload={stripPlaceholderChartPresentation({ ...renderableDataset, data: rendererData })}
        />
      )}
    </section>
  );
}
