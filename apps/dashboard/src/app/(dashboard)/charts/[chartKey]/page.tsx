import Link from "next/link";
import { getDecisionRadar, getRadarGame, strategyTableSize } from "@moonrakers/analytics-contract";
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
    const size = strategyTableSize(readSearchParam(resolvedSearchParams.size));
    const gameId = readSearchParam(resolvedSearchParams.gameId) ?? null;
    const {supabase} = await requireDashboardAccess();
    const client = createAnalyticsRpcClient(supabase);
    const [data,game] = await Promise.all([getDecisionRadar(client,size).catch(()=>null),getRadarGame(client,size,gameId).catch(()=>null)]);
    return <section className="view-stack"><PageHeader title="Radar" eyebrow="Charts"
      actions={<Link className="btn" href="/charts/radar">Player trait radar</Link>}/>
      <FlightDecisionRadar key={[size,game?.selectedId].join("/")} data={data} size={size} game={game} requested={!!gameId}/></section>;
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
    <>{chartKey === "radar" && <Link className="btn" href="/charts/radar?mode=flights">Flight decision radar · This game, Yours and Global</Link>}
    <ChartDetailView
      chartKey={chartKey}
      controls={controls}
      dataset={dataset}
      setup={setup}
    /></>
  );
}
