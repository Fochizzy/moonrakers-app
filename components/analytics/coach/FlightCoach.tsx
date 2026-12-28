import React, { useMemo } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { decisionTurnParams, buildFlightCoachInsights, getMyGameFlightSummary, getTableFlightComparison } from "@moonrakers/analytics-contract";
import { DecisionPicture } from "@/components/analytics/DecisionReport";
import ActionButton from "@/components/ui/ActionButton";
import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import { useAuthSession } from "@/store/useStore";
import { getDefaultAnalyticsRpcClient } from "@/lib/cloud/analytics/types";
import { useLiveAnalyticsQuery } from "@/lib/cloud/analytics/useLiveAnalyticsQuery";

export default function FlightCoach({size,gameId}:{size?:number;gameId?:string}) {
  const profile=useAuthSession()?.user?.id;
  const router=useRouter();
  const tableSize=size && size>=2 && size<=5 ? size : null;
  const key="coach-flight-comparison/"+(profile ?? "")+"/"+(tableSize ?? "all")+"/"+(gameId ?? "");
  const query=useLiveAnalyticsQuery({enabled:Boolean(profile),queryKey:key,
    load:async () => {
      const client=await getDefaultAnalyticsRpcClient();
      const [comparison,current]=await Promise.all([getTableFlightComparison(client,tableSize),gameId ? getMyGameFlightSummary(client,gameId) : Promise.resolve(null)]);
      return {comparison,current};
    }});
  const data=query.queryKey === key ? query.payload : null;
  const insights=useMemo(() => data ? buildFlightCoachInsights(data.comparison,data.current) : [],[data]);
  const failureTurns = useMemo(() => {
    const rows = data?.current?.rows.filter(row=>row.section==="missionShortfalls") ?? [];
    const distinct = new Map(rows.flatMap(row=>(row.turns ?? []).map(turn=>[turn.gameId+"/"+turn.turn,turn] as const)));
    return [...distinct.values()].sort((a,b)=>b.turn-a.turn).slice(0,3);
  },[data]);
  if (!profile) return null;
  function open(stat:string) {
    router.push({pathname:"/flight-statistics",params:{stat,...(tableSize ? {size:String(tableSize)} : {})}});
  }
  return <SectionCard title="Your Table coaching" plainTitle
    subtitle={tableSize ? "Your history and global results at "+tableSize+"-player tables." : "Your history and global results across all table sizes."}>
    {data && <Text variant="caption">Detailed games · Yours {data.comparison.yours.complete} · Global {data.comparison.global.complete}</Text>}
    {failureTurns.map(turn=><View key={turn.turn} style={{flexDirection:"row",alignItems:"center",gap:9}}>
      <DecisionPicture id={turn.card} label="Failed contract"/><View style={{flex:1}}>
        <Text variant="button">Turn {turn.turn} · {turn.note}</Text>
        <ActionButton title="View this turn" variant="ghost" onPress={()=>router.push({pathname:"/game-coach",params:decisionTurnParams(turn,"missionShortfalls")})}/>
      </View></View>)}
    {insights.map(item => <View key={item.section} style={{gap:6,marginVertical:8}}>
      <Text>{item.title}</Text>{item.thisGame && <Text>This game · {item.thisGame}</Text>}<Text variant="caption">{item.status} · {item.evidence}</Text><Text>{item.guidance}</Text>
      <ActionButton title="See supporting statistics" accessibilityLabel={"See supporting statistics for "+item.title} variant="ghost" onPress={() => open(item.section)} />
    </View>)}
    {data && !insights.length && <Text>No qualifying decks, missions, or card decisions have been recorded at this table size yet.</Text>}
    {!data && <Text>{query.error ?? "Loading Table coaching…"}</Text>}
    {query.error && <ActionButton title="Retry Table coaching" variant="ghost" onPress={query.refresh} />}
  </SectionCard>;
}
