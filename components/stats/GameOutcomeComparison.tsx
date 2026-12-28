import React from "react";
import { useRouter } from "expo-router";
import { flightScopeLabels, flightScopes, getGameOutcomeComparison, outcomeRate } from "@moonrakers/analytics-contract";
import ActionButton from "@/components/ui/ActionButton";
import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import { getDefaultAnalyticsRpcClient } from "@/lib/cloud/analytics/types";
import { useLiveAnalyticsQuery } from "@/lib/cloud/analytics/useLiveAnalyticsQuery";
import { useAuthSession } from "@/store/useStore";

export default function GameOutcomeComparison() {
  const router=useRouter();
  const profile=useAuthSession()?.user?.id;
  const key="game-outcome-comparison/"+(profile ?? "");
  const query=useLiveAnalyticsQuery({enabled:Boolean(profile),queryKey:key,
    load:async () => getGameOutcomeComparison(await getDefaultAnalyticsRpcClient())});
  const data=query.queryKey === key ? query.payload : null;
  if (!profile) return null;
  return <SectionCard title="Your results vs global" plainTitle subtitle="Finished games with a recorded winner. Each player at a table contributes one finish.">
    {data ? flightScopes.map(scope => {const row=data[scope];return <Text key={scope}>
      {flightScopeLabels[scope]} · {row.games} games · {row.wins} wins in {row.finishes} player finishes · {outcomeRate(row)} win rate
    </Text>;}) : <Text>{query.error ?? "Loading game outcomes…"}</Text>}
    {query.error && <ActionButton title="Retry" variant="ghost" onPress={query.refresh} />}
    <ActionButton title="Compare mission, deck and card statistics" variant="secondary" onPress={() => router.push("/flight-statistics")} />
  </SectionCard>;
}
