import { getCardExamples, getTableFlightComparison, getTableFlightStatistics } from "@moonrakers/analytics-contract";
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
  const [report, comparison, examples] = await Promise.all([
    tables ? getTableFlightStatistics(client, size) : null,
    tables ? null : getTableFlightComparison(client, size),
    getCardExamples(client, size, tables).catch(() => null),
  ]);
  return <FlightStatisticsView report={report} comparison={comparison} examples={examples} size={size} initialSection={readSearchParam(query.stat)} />;
}
