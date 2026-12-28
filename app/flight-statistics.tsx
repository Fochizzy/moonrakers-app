import React, { useMemo, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import {
  comparisonChartRows, comparisonMethod, flightCoverage, flightDescription, flightGroups, flightRows, flightScopeLabels,
  flightScopes, flightSections, flightValue, getTableFlightComparison, getTableFlightStatistics, pairFlightRows,
  type FlightComparison, type FlightGroup, type FlightReport, type FlightRow,
} from "@moonrakers/analytics-contract";
import FlightReportChart, { FlightPicker } from "@/components/analytics/FlightReportChart";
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
  const [showMethod, setShowMethod] = useState(false);
  const [showFigures, setShowFigures] = useState(false);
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
  const chartRows = useMemo(() => comparison ? comparisonChartRows(comparison, section) : report ? flightRows(report, section) : [],
    [comparison, report, section]);
  function value(row: FlightRow | undefined, index: number) {
    return row ? flightValue(row,section.columns[index]!,index) : "—";
  }
  const lines = comparison && showFigures ? pairFlightRows(comparison, section).map(pair => ({
    key: pair.key, title: pair.title, value: "",
    detail: section.columns.map((column, index) => column.label + " · Yours " + value(pair.yours,index) + " · Global " + value(pair.global,index))
      .concat(section.sample + " · Yours " + (pair.yours?.n ?? "no sample") + " · Global " + (pair.global?.n ?? "no sample")).join("\n"),
  })) : [];
  return <PageShell preset="quiet" density="compact">
    <HeroCard title="Flight statistics" subtitle={view === "compare" ? "Your results alongside all recorded Table games." : "Your most recent 100 saved human Table games."} size="compact" />
    <SectionCard title="Compare results" plainTitle>
      <SegmentedControl items={views} value={view} onChange={setView} />
      <Text>Players at the table</Text><SegmentedControl items={sizes} value={size} onChange={setSize} />
      {comparison && flightScopes.map(scope => <Text key={scope} variant="caption">{flightScopeLabels[scope]} · {flightCoverage(comparison[scope])}</Text>)}
      {report && <Text variant="caption">{flightCoverage(report)}</Text>}
    </SectionCard>
    <SegmentedControl items={groups} value={group} onChange={next => {
      setGroup(next); setSectionId(flightSections.find(item => item.group === next)!.id);
    }} />
    <FlightPicker key={group} label="Statistic" value={section.id}
      options={sections.map(item => ({id:item.id,label:item.title}))} onChoose={setSectionId} />
    {view === "compare" && <Text variant="caption">{comparisonMethod(section)}</Text>}
    <ActionButton title={showMethod ? "Hide calculation" : "How this statistic is calculated"} variant="ghost" onPress={() => setShowMethod(!showMethod)} />
    {showMethod && <Text variant="caption">{flightDescription(section, Boolean(comparison))}</Text>}
    {query.error && <SectionCard><Text>{query.error}</Text><ActionButton title="Retry" variant="ghost" onPress={query.refresh} /></SectionCard>}
    {data && chartRows.length > 0 && <FlightReportChart key={key + section.id} section={section} rows={chartRows} />}
    {comparison && chartRows.length > 0 && <ActionButton title={showFigures ? "Hide exact comparisons" : "Compare exact figures"}
      variant="ghost" onPress={() => setShowFigures(!showFigures)} />}
    {comparison && showFigures && chartRows.length > 0 && <OnlineLines key={key+section.id} title="Yours vs Global" lines={lines} empty="No comparable observations." />}
    {data && !chartRows.length && <SectionCard title={section.title} plainTitle><Text>{(report?.games ?? comparison?.global.games) === 0
      ? "No saved online games match this table size." : section.id === "objectives" ? "No eligible verified draft observations for this view." : "No eligible observations for this statistic yet."}</Text></SectionCard>}
    {!data && !query.error && <Text>{profile ? "Loading flight statistics…" : "Sign in to see your flight statistics."}</Text>}
  </PageShell>;
}
