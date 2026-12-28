import {getCardRankingEvidence} from "@moonrakers/analytics-contract";
import Link from "next/link";
import {CardRankings} from "@/components/stats/CardRankings";
import {PageHeader} from "@/components/ui/PageHeader";
import {requireDashboardAccess} from "@/lib/auth/serverAccess";
import {createAnalyticsRpcClient} from "@/lib/data/rpcClient";

export default async function CardRankingsPage() {
  const {supabase,userId}=await requireDashboardAccess();
  const evidence=await getCardRankingEvidence(createAnalyticsRpcClient(supabase)).catch(()=>null);
  return <section className="view-stack">
    <PageHeader eyebrow="Armory" title="Card Rankings" copy="Explore the strongest crew and ship parts for your table, and see what earns each card its grade."/>
    <Link className="btn" href="/combos">Combos</Link>
    <CardRankings key={userId} evidence={evidence}/>
  </section>;
}
