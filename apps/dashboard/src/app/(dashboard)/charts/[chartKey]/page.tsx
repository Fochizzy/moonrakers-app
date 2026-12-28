import Link from "next/link";
import { getDecisionRadar } from "@moonrakers/analytics-contract";
import { FlightDecisionRadar } from "@/components/charts/renderers/FlightDecisionRadar";
import { PageHeader } from "@/components/ui/PageHeader";
import { requireDashboardAccess } from "@/lib/auth/serverAccess";
import { createAnalyticsRpcClient } from "@/lib/data/rpcClient";
import { notFound } from "next/navigation";

import { ChartDetailView } from "@/components/charts/ChartDetailView";
import {
  isKnownDashboardChartKey,
  normalizeDashboardChartKey,
} from "@/components/charts/chartCatalog";
import { loadChartScreen } from "@/lib/data/loadChartScreen";
import { readSearchParam } from "@/lib/readSearchParam";

export default async function ChartDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ chartKey: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolvedParams = await params;
  const resolvedSearchParams = (await searchParams) ?? {};

  if (!isKnownDashboardChartKey(resolvedParams.chartKey)) {
    notFound();
  }

  const chartKey = normalizeDashboardChartKey(resolvedParams.chartKey);
  if (chartKey === "radar" && readSearchParam(resolvedSearchParams.mode) === "flights") {
    const requested = readSearchParam(resolvedSearchParams.size);
    const size = requested && /^[2-5]$/.test(requested) ? Number(requested) : null;
    const {supabase} = await requireDashboardAccess();
    const data = await getDecisionRadar(createAnalyticsRpcClient(supabase),size).catch(()=>null);
    return <section className="view-stack"><PageHeader title="Radar" eyebrow="Charts"
      actions={<Link className="btn" href="/charts/radar">Player trait radar</Link>}/>
      <FlightDecisionRadar data={data} size={size}/></section>;
  }
  const focusPlayerId = readSearchParam(resolvedSearchParams.focusPlayerId);
  const comparePlayerId = readSearchParam(resolvedSearchParams.comparePlayerId);
  const metricKey = readSearchParam(resolvedSearchParams.metricKey);
  const lineMode = readSearchParam(resolvedSearchParams.lineMode);
  const opponentId = readSearchParam(resolvedSearchParams.opponentId);
  const { dataset, setup, controls } = await loadChartScreen({
    chartKey,
    focusPlayerId,
    comparePlayerId,
    metricKey,
    lineMode,
    opponentId,
    selectedGameId: readSearchParam(resolvedSearchParams.game),
  });

  return (
    <>{chartKey === "radar" && <Link className="btn" href="/charts/radar?mode=flights">Flight decision radar · Yours vs Global</Link>}
    <ChartDetailView
      chartKey={chartKey}
      controls={controls}
      dataset={dataset}
      setup={setup}
    /></>
  );
}
