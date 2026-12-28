import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  flightCoverage, flightGroups, flightRows, flightRowTitle, flightSections, flightValue,
  getTableFlightStatistics, type FlightGroup,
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

export default function FlightStatisticsScreen() {
  const profile = useAuthSession()?.user?.id;
  const [size, setSize] = useState("All");
  const [group, setGroup] = useState<FlightGroup>("Flights");
  const [sectionId, setSectionId] = useState("net");
  const sections = flightSections.filter(item => item.group === group);
  const section = sections.find(item => item.id === sectionId) ?? sections[0]!;
  const key = "flight-statistics/" + (profile ?? "") + "/" + size;
  const query = useLiveAnalyticsQuery({
    enabled: Boolean(profile), queryKey: key,
    load: async () => getTableFlightStatistics(await getDefaultAnalyticsRpcClient(), size === "All" ? null : Number(size)),
  });
  const report = query.queryKey === key ? query.payload : null;
  const rows = report ? flightRows(report, section) : [];
  return (
    <PageShell preset="quiet" density="compact">
      <HeroCard title="Flight statistics" subtitle="Your most recent 100 saved human Table games." size="compact" />
      <SectionCard title="Players at the table" plainTitle>
        <SegmentedControl items={sizes} value={size} onChange={setSize} />
        {report ? <Text variant="caption">{flightCoverage(report)}</Text> : null}
      </SectionCard>
      <SegmentedControl items={groups} value={group} onChange={setGroup} />
      <View style={styles.choices}>
        {sections.map(item => <ActionButton key={item.id} title={item.title}
          variant={section.id === item.id ? "primary" : "ghost"} onPress={() => setSectionId(item.id)} />)}
      </View>
      <Text>{section.description}</Text>
      {query.error ? <SectionCard><Text>{query.error}</Text><ActionButton title="Retry" variant="ghost" onPress={query.refresh} /></SectionCard> : null}
      {report ? <OnlineLines key={section.id + size} title={section.title}
        empty={report.games ? section.id === "objectives" && !report.verified ? "Draft details need a verified Table seat." : "No eligible observations for this statistic yet." : "No saved online games match this table size."}
        lines={rows.map((row,index) => ({
          key: [row.card ?? "",row.name,index].join("/"), title: flightRowTitle(row),
          value: flightValue(row,section.columns[0]!,0),
          detail: [section.columns[0]!.label + " " + flightValue(row,section.columns[0]!,0),
            ...section.columns.slice(1).map((column,i) => column.label + " " + flightValue(row,column,i+1)),
            section.sample + " " + row.n].join(" · "),
        }))} /> : !query.error ? <Text>{profile ? "Loading flight statistics…" : "Sign in to see your flight statistics."}</Text> : null}
    </PageShell>
  );
}
const styles = StyleSheet.create({ choices: { flexDirection: "row", flexWrap: "wrap", gap: 6 } });

