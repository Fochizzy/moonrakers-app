import {getCardRankingEvidence, getCardSimulations, getFlightPayoff, strategyTableSize} from "@moonrakers/analytics-contract";
import Link from "next/link";
import {CardRankings} from "@/components/stats/CardRankings";
import {PageHeader} from "@/components/ui/PageHeader";
import {requireDashboardAccess} from "@/lib/auth/serverAccess";
import {createAnalyticsRpcClient} from "@/lib/data/rpcClient";
import {readSearchParam} from "@/lib/readSearchParam";

export default async function CardRankingsPage({searchParams}:{
  searchParams:Promise<Record<string,string|string[]|undefined>>;
}) {
  const {supabase,userId}=await requireDashboardAccess();
  const query=await searchParams,client=createAnalyticsRpcClient(supabase);
  const size=strategyTableSize(readSearchParam(query.size)),scope=readSearchParam(query.scope)==="yours"?"yours":"global";
  const [evidence,payoff,live]=await Promise.all([
    getCardRankingEvidence(client,size).catch(()=>null),
    getFlightPayoff(client,size).catch(()=>null),
    getCardSimulations(true).catch(()=>null),
  ]);
  return <section className="view-stack">
    <PageHeader eyebrow="Armory" title="Card Rankings" copy="Explore the strongest crew and ship parts for your table, and see what earns each card its grade."/>
    <Link className="btn" href="/combos">Combos</Link>
    <CardRankings key={userId+scope} evidence={evidence} live={live} payoff={payoff} size={size} initialScope={scope}/>
  </section>;
}
