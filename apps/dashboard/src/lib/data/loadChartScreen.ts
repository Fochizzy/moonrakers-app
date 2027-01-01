import {
  type ChartDatasetPayload,
  type ChartSetupPayload,
  getChartDataset,
  getChartSetup,
  getEloScreen,
} from "@moonrakers/analytics-contract";
import { z } from "zod";

import {
  getSupportedMetricKeysForChart,
  normalizeMetricForChart,
} from "../../../../../utils/charts";
import { getMetricOrFallback } from "../../../../../utils/metricMap";
import { buildChartControls, chartDatasetHasSourceHistory, mergeChartDatasetSourceHistory } from "../charts/chartFallback";
import { requireDashboardAccess } from "../auth/serverAccess";
import { normalizeOptionalSearchParam } from "../readSearchParam";
import { loadChartFallbackHistory } from "./loadChartFallbackHistory";
import { loadLatestReplayGameIdWithClient } from "./loadGameArchive";
import { reconcileViewerRollup } from "./reconcileViewerRollup";
import { createAnalyticsRpcClient } from "./rpcClient";

type LoadChartScreenInput = {
  chartKey: string;
  comparePlayerId?: string | null;
  focusPlayerId?: string | null;
  lineMode?: string | null;
  metricKey?: string | null;
  opponentId?: string | null;
  scopedPlayerIds?: string[] | null;
  selectedGameId?: string | null;
};

const replayGameIdSchema = z.guid();

function asRecord(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter(
        (entry): entry is Record<string, unknown> =>
          Boolean(entry) && typeof entry === "object",
      )
    : [];
}

function toOptionalString(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") {
    return null;
  }

  const normalized = String(value).trim();
  return normalized.length > 0 ? normalized : null;
}

function playerOptionsFromRows(players: Record<string, unknown>[]) {
  const seen = new Set<string>();

  return players
    .map((player) => {
      const key = toOptionalString(player.id);
      if (!key || seen.has(key)) {
        return null;
      }

      seen.add(key);

      return {
        key,
        label:
          toOptionalString(player.name) ??
          toOptionalString(player.displayName) ??
          toOptionalString(player.playerName) ??
          key,
      };
    })
    .filter((option): option is { key: string; label: string } => option !== null);
}

function mergeOptions(
  existing: ChartSetupPayload["focusPlayerOptions"],
  fallback: ChartSetupPayload["focusPlayerOptions"],
) {
  const seen = new Set<string>();
  const merged: ChartSetupPayload["focusPlayerOptions"] = [];

  [...existing, ...fallback].forEach((option) => {
    const key = toOptionalString(option.key);
    if (!key || seen.has(key)) {
      return;
    }

    seen.add(key);
    merged.push({
      key,
      label: toOptionalString(option.label) ?? key,
    });
  });

  return merged;
}

const COMPARE_PLAYER_CHART_KEYS = new Set([
  "compare",
  "radar",
  "head_to_head",
  "rivalry_graph",
  "sparkline",
]);

const SCOPED_PLAYER_CHART_KEYS = new Set([
  "consistency_band",
  "elo",
  "stacked_bar_chart",
  "line_chart",
  "prestige_over_time",
  "bump_chart",
  "bar_chart",
  "heatmap",
  "efficiency_failure_scatter",
  "multi_line_chart",
  "replay_chart",
]);

function buildMetricOptions(chartKey: string) {
  return getSupportedMetricKeysForChart(chartKey).map((metricKey) => ({
    key: metricKey,
    label: getMetricOrFallback(metricKey).label,
  }));
}

function canonicalizeChartKey(chartKey: string) {
  const normalized = String(chartKey ?? "").trim().toLowerCase();

  switch (normalized) {
    case "bar":
      return "bar_chart";
    case "line":
      return "line_chart";
    case "multi-line-chart":
    case "multi-line":
      return "multi_line_chart";
    case "relationship-graph":
    case "assist_network_overview":
      return "relationship_graph";
    case "efficiency-failure-scatter":
      return "efficiency_failure_scatter";
    default:
      return normalized;
  }
}

function resolveChartControlCapabilities(chartKey: string) {
  const canonicalChartKey = canonicalizeChartKey(chartKey);
  const isRelationshipGraph = canonicalChartKey === "relationship_graph";

  return {
    isRelationshipGraph,
    supportsCompare: COMPARE_PLAYER_CHART_KEYS.has(canonicalChartKey),
    supportsMetric: buildMetricOptions(canonicalChartKey).length > 0,
    supportsScopedPlayers:
      SCOPED_PLAYER_CHART_KEYS.has(canonicalChartKey) && !isRelationshipGraph,
    supportsOpponent: canonicalChartKey === "elo",
  };
}

function normalizeSetupForChart(
  chartKey: string,
  setup: ChartSetupPayload,
  capabilities: ReturnType<typeof resolveChartControlCapabilities>,
): ChartSetupPayload {
  const metricOptions = capabilities.supportsMetric && setup.metricOptions.length === 0
    ? buildMetricOptions(chartKey)
    : setup.metricOptions;
  const normalizedDefaultMetricKey = capabilities.supportsMetric
    ? normalizeMetricForChart(chartKey, setup.defaults.metricKey) ??
      metricOptions[0]?.key ??
      null
    : null;

  return {
    ...setup,
    comparePlayerOptions: capabilities.supportsCompare
      ? setup.comparePlayerOptions
      : [],
    metricOptions,
    scopePlayerOptions: capabilities.supportsScopedPlayers
      ? setup.scopePlayerOptions
      : [],
    opponentOptions: capabilities.supportsOpponent
      ? setup.opponentOptions
      : [],
    defaults: {
      ...setup.defaults,
      comparePlayerId: capabilities.supportsCompare
        ? setup.defaults.comparePlayerId ?? null
        : null,
      metricKey: normalizedDefaultMetricKey,
      opponentId: capabilities.supportsOpponent
        ? setup.defaults.opponentId ?? null
        : null,
      scopedPlayerIds: capabilities.supportsScopedPlayers
        ? setup.defaults.scopedPlayerIds ?? []
        : [],
    },
  };
}

function hydrateSetupOptionsFromDataset({
  chartKey,
  controls,
  dataset,
  setup,
}: {
  chartKey: string;
  controls: ChartSetupPayload["defaults"];
  dataset: ChartDatasetPayload;
  setup: ChartSetupPayload;
}) {
  const capabilities = resolveChartControlCapabilities(chartKey);
  const data = asRecord(dataset.data);
  const sourcePlayers = asArray(data.sourcePlayers);
  const playerOptions = playerOptionsFromRows(
    sourcePlayers.length > 0 ? sourcePlayers : asArray(data.players),
  );
  if (playerOptions.length === 0) {
    return setup;
  }

  const focusPlayerId = controls.focusPlayerId;
  const comparisonOptions = playerOptions.filter(
    (option) => option.key !== focusPlayerId,
  );
  const noneOption = { key: "none", label: "None" };
  const opponentOptions = mergeOptions(
    setup.opponentOptions.length > 0 ? setup.opponentOptions : [noneOption],
    comparisonOptions,
  );

  return {
    ...setup,
    focusPlayerOptions: mergeOptions(setup.focusPlayerOptions, playerOptions),
    comparePlayerOptions: capabilities.supportsCompare
      ? mergeOptions(setup.comparePlayerOptions, comparisonOptions)
      : [],
    scopePlayerOptions: capabilities.supportsScopedPlayers
      ? mergeOptions(setup.scopePlayerOptions, playerOptions)
      : [],
    opponentOptions: capabilities.supportsOpponent ? opponentOptions : [],
  };
}

/**
 * Everyone with at least one finished game. The chart setup offers every
 * account, including people who signed up and never played. Null when the
 * list cannot be read: better to offer everyone than nobody.
 */
async function loadPlayedIds(
  client: Parameters<typeof getEloScreen>[0],
  userId: string,
) {
  try {
    const { leaderboardRows } = await getEloScreen(client, {
      profileId: userId,
      focusPlayerId: null,
      opponentId: null,
      sortKey: null,
    });
    return leaderboardRows.length > 0
      ? new Set(leaderboardRows.map((row) => String(row.playerId)))
      : null;
  } catch (error) {
    console.warn("loadChartScreen played-player lookup failed", error);
    return null;
  }
}

/** The player in focus stays listed even without games, so the page can say so. */
function withPlayedPlayers(
  setup: ChartSetupPayload,
  playedIds: Set<string> | null,
  focusPlayerId: string | null,
): ChartSetupPayload {
  if (!playedIds) {
    return setup;
  }

  const comparePlayerOptions = setup.comparePlayerOptions.filter((option) =>
    playedIds.has(option.key),
  );
  const rivals = comparePlayerOptions.filter((option) => option.key !== focusPlayerId);

  return {
    ...setup,
    focusPlayerOptions: setup.focusPlayerOptions.filter(
      (option) => playedIds.has(option.key) || option.key === focusPlayerId,
    ),
    comparePlayerOptions,
    defaults: {
      ...setup.defaults,
      comparePlayerId:
        rivals.find((option) => option.key === setup.defaults.comparePlayerId)?.key ??
        rivals[0]?.key ??
        null,
    },
  };
}

async function loadReplayGameId(
  supabase: Parameters<typeof loadLatestReplayGameIdWithClient>[0],
  userId: string,
  selectedGameId: string | null | undefined,
) {
  const requestedGameId = replayGameIdSchema.safeParse(
    normalizeOptionalSearchParam(selectedGameId),
  );
  if (requestedGameId.success) {
    return requestedGameId.data.toLowerCase();
  }

  try {
    return await loadLatestReplayGameIdWithClient(supabase, userId);
  } catch (error) {
    console.warn("loadChartScreen replay game lookup failed", error);
    return null;
  }
}

export async function loadChartScreen(input: LoadChartScreenInput) {
  const { supabase, userId } = await requireDashboardAccess();
  const client = createAnalyticsRpcClient(supabase);
  const normalizedFocusPlayerId = normalizeOptionalSearchParam(input.focusPlayerId, {
    emptyValues: ["none"],
  });
  reconcileViewerRollup(supabase, userId, normalizedFocusPlayerId);
  const normalizedComparePlayerId = normalizeOptionalSearchParam(input.comparePlayerId, {
    emptyValues: ["none"],
  });
  const normalizedOpponentId = normalizeOptionalSearchParam(input.opponentId, {
    emptyValues: ["none"],
  });
  const isReplayChart = canonicalizeChartKey(input.chartKey) === "replay_chart";
  const capabilities = resolveChartControlCapabilities(input.chartKey);
  const [setup, selectedGameId, playedIds] = await Promise.all([
    getChartSetup(client, {
      chartKey: input.chartKey,
      profileId: userId,
    }),
    isReplayChart
      ? loadReplayGameId(supabase, userId, input.selectedGameId)
      : null,
    capabilities.supportsCompare ? loadPlayedIds(client, userId) : null,
  ]);
  const requestedFocusId = normalizedFocusPlayerId ?? setup.defaults.focusPlayerId ?? null;
  const chartSetup = withPlayedPlayers(
    normalizeSetupForChart(input.chartKey, setup, capabilities),
    playedIds,
    requestedFocusId,
  );
  const nameIfUnplayed = (playerId: string | null) =>
    playedIds && playerId && !playedIds.has(playerId)
      ? [...setup.focusPlayerOptions, ...setup.comparePlayerOptions].find(
          (option) => option.key === playerId,
        )?.label ?? "That player"
      : null;
  const unplayed = {
    focus: nameIfUnplayed(requestedFocusId),
    rival: nameIfUnplayed(normalizedComparePlayerId),
  };
  const explicitScopedPlayerIds = (input.scopedPlayerIds ?? [])
    .map((playerId) =>
      normalizeOptionalSearchParam(playerId, { emptyValues: ["none"] }),
    )
    .filter((playerId): playerId is string => Boolean(playerId));
  const resolvedControls = buildChartControls({
    dataset: {
      chartKey: input.chartKey,
      generatedAt: new Date().toISOString(),
      data: {},
    },
    setup: chartSetup,
    controls: {
      focusPlayerId: normalizedFocusPlayerId,
      comparePlayerId: capabilities.supportsCompare && !unplayed.rival
        ? normalizedComparePlayerId
        : null,
      scopedPlayerIds: capabilities.supportsScopedPlayers
        ? explicitScopedPlayerIds
        : [],
      metricKey: isReplayChart
        ? normalizeMetricForChart(input.chartKey, input.metricKey) ?? "totalPrestige"
        : input.metricKey ?? null,
      lineMode: input.lineMode ?? null,
      eloTab: chartSetup.defaults.eloTab,
      opponentId: capabilities.supportsOpponent
        ? normalizedOpponentId
        : null,
    },
  });
  const controls = {
    ...resolvedControls,
    selectedGameId,
    // The web route should only narrow charts when the URL explicitly asked for a scope.
    scopedPlayerIds: capabilities.supportsScopedPlayers
      ? explicitScopedPlayerIds
      : [],
  };
  let dataset = await getChartDataset(client, {
    chartKey: input.chartKey,
    profileId: userId,
    focusPlayerId: controls.focusPlayerId,
    comparePlayerId: controls.comparePlayerId,
    scopedPlayerIds: controls.scopedPlayerIds,
    selectedGameId: controls.selectedGameId,
    metricKey: controls.metricKey,
    lineMode: controls.lineMode,
    graphMode: null,
    opponentId: controls.opponentId,
  });

  const data = asRecord(dataset.data);
  const hasReplayTurns =
    isReplayChart &&
    asArray(data.replay).some(
      (row) => Object.keys(asRecord(row.snapshot)).length > 0,
    );
  const replayRoster = hasReplayTurns ? playerOptionsFromRows(asArray(data.players)) : [];
  const firstReplayPlayer = replayRoster[0];

  if (!firstReplayPlayer && !chartDatasetHasSourceHistory(dataset)) {
    try {
      const history = await loadChartFallbackHistory({
        supabase,
        userId,
        focusPlayerId: controls.focusPlayerId,
        comparePlayerId: controls.comparePlayerId,
        opponentId: controls.opponentId,
        scopedPlayerIds: controls.scopedPlayerIds,
      });
      dataset = mergeChartDatasetSourceHistory(dataset, history);
    } catch (error) {
      console.warn("loadChartScreen fallback history failed", error);
      // Keep the RPC payload if the raw history fallback is unavailable.
    }
  }

  const hydratedSetup = withPlayedPlayers(
    hydrateSetupOptionsFromDataset({
      chartKey: input.chartKey,
      controls,
      dataset,
      setup: chartSetup,
    }),
    playedIds,
    controls.focusPlayerId,
  );

  if (!firstReplayPlayer) {
    return { setup: hydratedSetup, dataset, controls, unplayed };
  }

  const focusPlayerId =
    replayRoster.find((player) => player.key === controls.focusPlayerId)?.key ??
    replayRoster.find((player) => player.key === userId)?.key ??
    firstReplayPlayer.key;
  return {
    setup: {
      ...hydratedSetup,
      defaults: { ...hydratedSetup.defaults, focusPlayerId },
      focusPlayerOptions: replayRoster,
    },
    dataset,
    controls: { ...controls, focusPlayerId },
    unplayed,
  };
}
