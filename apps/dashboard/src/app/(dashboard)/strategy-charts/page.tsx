import {getStrategyCharts, strategyView} from "@moonrakers/analytics-contract";
import {StrategyCharts} from "@/components/stats/StrategyCharts";
import {PageHeader} from "@/components/ui/PageHeader";
import {requireDashboardAccess} from "@/lib/auth/serverAccess";
import {createAnalyticsRpcClient} from "@/lib/data/rpcClient";
import {readSearchParam} from "@/lib/readSearchParam";

export default async function StrategyChartsPage({searchParams}:{
  searchParams:Promise<Record<string,string|string[]|undefined>>;
}) {
  const {supabase,userId}=await requireDashboardAccess();
  const query=await searchParams;
  const chart=strategyView(readSearchParam(query.chart)),card=readSearchParam(query.card) ?? "";
  const scope=readSearchParam(query.scope)==="yours"?"yours":"global";
  const data=await getStrategyCharts(createAnalyticsRpcClient(supabase)).catch(()=>null);
  return <section className="view-stack">
    <PageHeader eyebrow="Flight statistics" title="Strategy charts"/>
    <StrategyCharts key={[userId,chart,card,scope].join("/")} initialView={chart} initialCard={card} initialScope={scope} data={data}/>
  </section>;
}
