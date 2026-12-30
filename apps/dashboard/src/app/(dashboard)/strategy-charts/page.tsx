import {contractRole, getCardSimulations, getStrategyCharts, partySize, missionHeatMeasure, strategyOutcome, strategyStage, strategyTableSize, strategyView} from "@moonrakers/analytics-contract";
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
  const size=strategyTableSize(readSearchParam(query.size));
  const measure=missionHeatMeasure(readSearchParam(query.measure));
  const outcome=strategyOutcome(readSearchParam(query.outcome)),stage=strategyStage(readSearchParam(query.stage)),cell=readSearchParam(query.cell);
  const gameId=readSearchParam(query.gameId),party=partySize(readSearchParam(query.party)),role=contractRole(readSearchParam(query.role));
  const sort=readSearchParam(query.sort)==="mission"?"mission":"game";
  const [data,live]=await Promise.all([
    getStrategyCharts(createAnalyticsRpcClient(supabase),size).catch(()=>null),
    getCardSimulations().catch(()=>null),
  ]);
  return <section className="view-stack">
    <PageHeader eyebrow="Flight statistics" title="Strategy charts"/>
    <StrategyCharts key={[userId,chart,card,scope,stage,outcome,cell,measure,gameId,party,role,sort].join("/")} gameId={gameId} initialParty={party} initialRole={role} initialSort={sort} initialView={chart} initialCard={card} initialScope={scope} initialOutcome={outcome} initialCell={cell} initialStage={stage} initialMeasure={measure} size={size} data={data} live={live}/>
  </section>;
}
