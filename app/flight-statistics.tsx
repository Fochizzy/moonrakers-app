import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import {
  comparisonMethod, flightCoverage, flightDescription, flightGroups, flightRows, flightRowTitle, flightScopeLabels,
  flightScopes, flightSections, flightValue, getTableFlightComparison, getTableFlightStatistics, pairFlightRows,
  type FlightComparison, type FlightGroup, type FlightReport, type FlightRow,
} from "@moonrakers/analytics-contract";
import OnlineLines from "@/components/online-data/OnlineLines";
import ActionButton from "@/components/ui/ActionButton";
import HeroCard from "@/components/ui/HeroCard";
import PageShell from "@/components/ui/PageShell";
import SectionCard from "@/components/ui/SectionCard";
import SegmentedControl from "@/components/ui/SegmentedControl";
import Text from "@/components/ui/Text";
import { getDefaultAnalyticsRpcClient } from "@/lib/cloud/analytics/types";
import { useLiveAnalyticsQuery } from "@/lib/cloud/analytics/useLiveAnalyticsQuery";
import { useAuthSession } from "@/store/useStore";

const sizes = ["All", "2", "3", "4", "5"].map(key => ({key, label:key}));
const groups = flightGroups.map(key => ({key, label:key}));
const views = [{key:"compare",label:"Yours vs Global"},{key:"tables",label:"Your tables"}];
type Data = {comparison?: FlightComparison; report?: FlightReport};

export default function FlightStatisticsScreen() {
  const profile = useAuthSession()?.user?.id;
  const params = useLocalSearchParams<{stat?:string; size?:string; view?:string}>();
  const initial = flightSections.find(s => s.id === params.stat);
  const [size, setSize] = useState(sizes.some(s => s.key === params.size) ? String(params.size) : "All");
  const [view, setView] = useState(params.view === "tables" ? "tables" : "compare");
  const [group, setGroup] = useState<FlightGroup>(initial?.group ?? "Flights");
  const [sectionId, setSectionId] = useState(initial?.id ?? "net");
  const sections = flightSections.filter(item => item.group === group);
  const section = sections.find(item => item.id === sectionId) ?? sections[0]!;
  const key = ["flight-statistics",profile ?? "",size,view].join("/");
  const query = useLiveAnalyticsQuery<Data>({
    enabled: Boolean(profile), queryKey: key,
    load: async () => {
      const client = await getDefaultAnalyticsRpcClient();
      const count = size === "All" ? null : Number(size);
      return view === "tables" ? {report:await getTableFlightStatistics(client,count)} : {comparison:await getTableFlightComparison(client,count)};
    },
  });
  const data = query.queryKey === key ? query.payload : null;
  const comparison = data?.comparison;
  const report = data?.report;
  function value(row: FlightRow | undefined, index: number) {
    return row ? flightValue(row,section.columns[index]!,index) : "—";
  }
  const lines = comparison ? pairFlightRows(comparison,section).map(pair => ({
    key:pair.key, title:pair.title, value:"",
    detail:section.columns.map((c,i) => c.label + " · Yours " + value(pair.yours,i) + " · Global " + value(pair.global,i))
      .concat(section.sample + " · Yours " + (pair.yours?.n ?? "no sample") + " · Global " + (pair.global?.n ?? "no sample")).join("\n"),
  })) : report ? flightRows(report,section).map((row,i) => ({
    key:[row.card,row.name,i].join("/"), title:flightRowTitle(row), value:value(row,0),
    detail:section.columns.map((c,index) => c.label+" "+value(row,index)).concat(section.sample+" "+row.n).join(" · "),
  })) : [];
  return <PageShell preset="quiet" density="compact">
    <HeroCard title="Flight statistics" subtitle={view === "compare" ? "Your results alongside all recorded Table games." : "Your most recent 100 saved human Table games."} size="compact" />
    <SectionCard title="Compare results" plainTitle>
      <SegmentedControl items={views} value={view} onChange={setView} />
      <Text>Players at the table</Text><SegmentedControl items={sizes} value={size} onChange={setSize} />
      {comparison && flightScopes.map(scope => <Text key={scope} variant="caption">{flightScopeLabels[scope]} · {flightCoverage(comparison[scope])}</Text>)}
      {report && <Text variant="caption">{flightCoverage(report)}</Text>}
    </SectionCard>
    <SegmentedControl items={groups} value={group} onChange={setGroup} />
    <View style={styles.choices}>{sections.map(item => <ActionButton key={item.id} title={item.title}
      variant={section.id === item.id ? "primary" : "ghost"} onPress={() => setSectionId(item.id)} />)}</View>
    <Text>{flightDescription(section,view === "compare")}</Text>
    {view === "compare" && <Text variant="caption">{comparisonMethod(section)}</Text>}
    {query.error && <SectionCard><Text>{query.error}</Text><ActionButton title="Retry" variant="ghost" onPress={query.refresh} /></SectionCard>}
    {data ? <OnlineLines key={key+section.id} title={section.title} lines={lines} empty={(report?.games ?? comparison?.global.games) === 0
      ? "No saved online games match this table size." : "No eligible observations for this statistic yet."} />
      : !query.error && <Text>{profile ? "Loading flight statistics…" : "Sign in to see your flight statistics."}</Text>}
  </PageShell>;
}
const styles = StyleSheet.create({choices:{flexDirection:"row",flexWrap:"wrap",gap:6}});
