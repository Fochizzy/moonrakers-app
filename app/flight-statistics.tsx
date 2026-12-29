import React, { useMemo, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useWindowDimensions, View } from "react-native";
import {
  decisionEmpty, soreliaBenchmark, comparisonChartRows, comparisonMethod, flightCoverage, flightDescription, flightGroups, flightRows, flightScopeLabels,
  flightScopes, flightSections, flightValue, getTableFlightComparison, getTableFlightStatistics, pairFlightRows,
  getCardExamples, type CardExample, type FlightComparison, type FlightReport, type FlightRow,
} from "@moonrakers/analytics-contract";
import ReportLayout from "@/components/analytics/ReportLayout";
import DecisionReport from "@/components/analytics/DecisionReport";
import FlightReportChart, { FlightPicker } from "@/components/analytics/FlightReportChart";
import FlightCardGallery from "@/components/analytics/FlightCardGallery";
import OnlineLines from "@/components/online-data/OnlineLines";
import ActionButton from "@/components/ui/ActionButton";
import PageShell from "@/components/ui/PageShell";
import SectionCard from "@/components/ui/SectionCard";
import SegmentedControl from "@/components/ui/SegmentedControl";
import Text from "@/components/ui/Text";
import { getDefaultAnalyticsRpcClient } from "@/lib/cloud/analytics/types";
import { useLiveAnalyticsQuery } from "@/lib/cloud/analytics/useLiveAnalyticsQuery";
import { useAuthSession } from "@/store/useStore";

const sizes = ["All", "2", "3", "4", "5"].map(key => ({key, label:key}));
const views = [{key:"compare",label:"Yours vs Global"},{key:"tables",label:"Your tables"}];
type Data = {comparison?: FlightComparison; report?: FlightReport; examples: CardExample[] | null};

export default function FlightStatisticsScreen() {
  const router = useRouter();
  const profile = useAuthSession()?.user?.id;
  const params = useLocalSearchParams<{stat?:string; size?:string; view?:string}>();
  const initial = flightSections.find(s => s.id === params.stat);
  const [size, setSize] = useState(sizes.some(s => s.key === params.size) ? String(params.size) : "All");
  const [view, setView] = useState(params.view === "tables" ? "tables" : "compare");
  const [sectionId, setSectionId] = useState(initial?.id ?? "crewMarket");
  const [showFilters, setShowFilters] = useState(false);
  const compact = useWindowDimensions().width <= 1100;
  const controls = !compact || showFilters;
  const [showMethod, setShowMethod] = useState(false);
  const [showFigures, setShowFigures] = useState(false);
  const section = flightSections.find(item => item.id === sectionId)!;
  const benchmark = soreliaBenchmark(section.id, size);
  const key = ["flight-statistics",profile ?? "",size,view].join("/");
  const query = useLiveAnalyticsQuery<Data>({
    enabled: Boolean(profile), queryKey: key,
    load: async () => {
      const client = await getDefaultAnalyticsRpcClient();
      const count = size === "All" ? null : Number(size);
      const [result, examples] = await Promise.all([
        view === "tables" ? getTableFlightStatistics(client,count).then(report => ({report})) :
          getTableFlightComparison(client,count).then(comparison => ({comparison})),
        getCardExamples(client,count,view === "tables").catch(() => null),
      ]);
      return {...result, examples};
    },
  });
  const data = query.queryKey === key ? query.payload : null;
  const comparison = data?.comparison;
  const report = data?.report;
  const soreliaPending = benchmark && data && !(report ?? comparison?.global)?.soreliaAvailable;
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
    <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}>
      <Text variant="pageTitle" accessibilityRole="header">Flight statistics</Text>
      <ActionButton title="Strategy charts" variant="ghost" onPress={()=>router.push("/strategy-charts?chart=engine")}/>
      <ActionButton title="Card Rankings" variant="ghost" onPress={()=>router.push("/card-rankings")}/>
    </View>
    <ReportLayout controls={<>
      <View style={{flexDirection:"row",alignItems:"flex-start",gap:6}}>
        <View style={{flex:1,minWidth:0}}><FlightPicker label="Statistic" value={section.id}
          options={flightGroups.flatMap(group => flightSections.filter(item => item.group === group).map(item => ({id:item.id,label:item.title})))}
          onChoose={setSectionId} /></View>
        {compact && <ActionButton title={showFilters ? "Hide filters" : "Filters"} variant="ghost" onPress={() => setShowFilters(!showFilters)} />}
      </View>
      {controls && <SectionCard title="Compare results" plainTitle>
        <SegmentedControl items={views} value={view} onChange={setView} />
        <Text>Players at the table</Text><SegmentedControl items={sizes} value={size} onChange={setSize} />
        {comparison && flightScopes.map(scope => <Text key={scope} variant="caption">{flightScopeLabels[scope]} · {flightCoverage(comparison[scope])}</Text>)}
        {report && <Text variant="caption">{flightCoverage(report)}</Text>}
      {view === "compare" && <Text variant="caption">{comparisonMethod(section)}</Text>}
      <ActionButton title={showMethod ? "Hide calculation" : "How this statistic is calculated"} variant="ghost" onPress={() => setShowMethod(!showMethod)} />
      {showMethod && <Text variant="caption">{flightDescription(section, Boolean(comparison))}</Text>}
      </SectionCard>}
    </>}>
      {benchmark && <SectionCard title={benchmark.title} plainTitle><Text>{benchmark.description}</Text></SectionCard>}
      {benchmark && <Text variant="caption">Recorded Table games</Text>}
      {section.group === "Cards" && <FlightCardGallery comparison={comparison} report={report} examples={data?.examples} size={size} comparing={view === "compare"} />}
      {query.error && <SectionCard><Text>{query.error}</Text><ActionButton title="Retry" variant="ghost" onPress={query.refresh} /></SectionCard>}
      {data && section.group === "Game review" && chartRows.length > 0 && <DecisionReport key={key+section.id} section={section} rows={chartRows} comparing={Boolean(comparison)} />}
      {data && section.group !== "Game review" && chartRows.length > 0 && <FlightReportChart key={key + section.id} section={section} rows={chartRows} controls={controls} examples={data.examples} />}
      {comparison && section.group !== "Game review" && chartRows.length > 0 && <ActionButton title={showFigures ? "Hide exact comparisons" : "Compare exact figures"}
        variant="ghost" onPress={() => setShowFigures(!showFigures)} />}
      {comparison && section.group !== "Game review" && showFigures && chartRows.length > 0 && <OnlineLines key={key+section.id} title="Yours vs Global" lines={lines} empty="No comparable observations." />}
      {data && !chartRows.length && <SectionCard title={section.title} plainTitle><Text>{soreliaPending ? "Recorded Soreila statistics will appear here when the database update is active." : (report?.games ?? comparison?.global.games) === 0
        ? "No saved online games match this table size." : section.group === "Game review" ? decisionEmpty(section.id) : section.id === "objectives" ? "No eligible verified draft observations for this view." : "No eligible observations for this statistic yet."}</Text></SectionCard>}
      {section.group === "Game review" && <ActionButton title="Flight decision radar" variant="ghost" onPress={()=>router.push({
        pathname:"/charts/[chartKey]",params:{chartKey:"radar",mode:"flights",...(size==="All"?{}:{size})}})} />}
      {!data && !query.error && <Text>{profile ? "Loading flight statistics…" : "Sign in to see your flight statistics."}</Text>}
    </ReportLayout>
  </PageShell>;
}
