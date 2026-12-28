import { getGameOutcomeComparison } from "@moonrakers/analytics-contract";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAnalyticsRpcClient } from "@/lib/data/rpcClient";
import { StatsView } from "@/components/stats/StatsView";
import { loadStatsScreen } from "@/lib/data/loadStatsScreen";
import { readSearchParam } from "@/lib/readSearchParam";

export default async function StatsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolvedSearchParams = (await searchParams) ?? {};
  const [payload, outcomeComparison] = await Promise.all([
    loadStatsScreen({focusPlayerId:readSearchParam(resolvedSearchParams.focusPlayerId)}),
    createServerSupabaseClient().then(client => getGameOutcomeComparison(createAnalyticsRpcClient(client))).catch(() => null),
  ]);

  return <StatsView payload={payload} outcomeComparison={outcomeComparison} />;
}
