import { getTableFlightComparison, getTableFlightStatistics } from "@moonrakers/analytics-contract";
import { FlightStatisticsView } from "@/components/stats/FlightStatisticsView";
import { requireDashboardAccess } from "@/lib/auth/serverAccess";
import { createAnalyticsRpcClient } from "@/lib/data/rpcClient";
import { readSearchParam } from "@/lib/readSearchParam";

export default async function FlightStatisticsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { supabase } = await requireDashboardAccess();
  const query = await searchParams;
  const requested = readSearchParam(query.size);
  const size = requested && /^[2-5]$/.test(requested) ? Number(requested) : null;
  const client = createAnalyticsRpcClient(supabase);
  const tables = readSearchParam(query.view) === "tables";
  const report = tables ? await getTableFlightStatistics(client, size) : null;
  const comparison = tables ? null : await getTableFlightComparison(client, size);
  return <FlightStatisticsView report={report} comparison={comparison} size={size} initialSection={readSearchParam(query.stat)} />;
}
