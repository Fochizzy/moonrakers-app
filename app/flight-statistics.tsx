import React, { useMemo, useState } from "react";
import {
  flightCoverage, flightGroups, flightRows, flightSections, getTableFlightStatistics, type FlightGroup,
} from "@moonrakers/analytics-contract";
import FlightReportChart, { FlightPicker } from "@/components/analytics/FlightReportChart";
import ActionButton from "@/components/ui/ActionButton";
import HeroCard from "@/components/ui/HeroCard";
import PageShell from "@/components/ui/PageShell";
import SectionCard from "@/components/ui/SectionCard";
import SegmentedControl from "@/components/ui/SegmentedControl";
import Text from "@/components/ui/Text";
import { getDefaultAnalyticsRpcClient } from "@/lib/cloud/analytics/types";
import { useLiveAnalyticsQuery } from "@/lib/cloud/analytics/useLiveAnalyticsQuery";
import { useAuthSession } from "@/store/useStore";

const sizes = ["All", "2", "3", "4", "5"].map(key => ({ key, label: key }));
const groups = flightGroups.map(key => ({ key, label: key }));

export default function FlightStatisticsScreen() {
  const profile = useAuthSession()?.user?.id;
  const [size, setSize] = useState("All");
  const [group, setGroup] = useState<FlightGroup>("Flights");
  const [sectionId, setSectionId] = useState("net");
  const [showMethod, setShowMethod] = useState(false);
  const sections = flightSections.filter(item => item.group === group);
  const section = sections.find(item => item.id === sectionId) ?? sections[0]!;
  const key = "flight-statistics/" + (profile ?? "") + "/" + size;
  const query = useLiveAnalyticsQuery({
    enabled: Boolean(profile), queryKey: key,
    load: async () => getTableFlightStatistics(await getDefaultAnalyticsRpcClient(), size === "All" ? null : Number(size)),
  });
  const report = query.queryKey === key ? query.payload : null;
  const rows = useMemo(() => report ? flightRows(report, section) : [], [report, section]);
  return <PageShell preset="quiet" density="compact">
    <HeroCard title="Flight statistics" subtitle="Explore your most recent 100 saved human Table games." size="compact" />
    <SectionCard title="Players at the table" plainTitle>
      <SegmentedControl items={sizes} value={size} onChange={setSize} />
      {report && <Text variant="caption">{flightCoverage(report)}</Text>}
    </SectionCard>
    <SegmentedControl items={groups} value={group} onChange={next => {
      setGroup(next);
      setSectionId(flightSections.find(item => item.group === next)!.id);
    }} />
    <FlightPicker key={group} label="Statistic" value={section.id}
      options={sections.map(item => ({ id: item.id, label: item.title }))} onChoose={setSectionId} />
    <ActionButton title={showMethod ? "Hide calculation" : "How this statistic is calculated"} variant="ghost" onPress={() => setShowMethod(!showMethod)} />
    {showMethod && <Text variant="caption">{section.description}</Text>}
    {query.error && <SectionCard><Text>{query.error}</Text><ActionButton title="Retry" variant="ghost" onPress={query.refresh} /></SectionCard>}
    {report && rows.length > 0 && <FlightReportChart key={section.id + size} section={section} rows={rows} />}
    {report && !rows.length && <SectionCard title={section.title} plainTitle><Text>{!report.games ? "No saved online games match this table size." :
      section.id === "objectives" && !report.verified ? "Draft details need a verified Table seat." : "No eligible observations for this statistic yet."}</Text></SectionCard>}
    {!report && !query.error && <Text>{profile ? "Loading flight statistics." : "Sign in to see your flight statistics."}</Text>}
  </PageShell>;
}
