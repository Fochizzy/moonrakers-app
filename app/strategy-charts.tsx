import React,{useCallback,useEffect,useMemo,useState} from "react";
import {AppState,Linking,Pressable,StyleSheet,TextInput,View} from "react-native";
import Svg,{Circle,Line,Polyline,Text as SvgText} from "react-native-svg";
import {useFocusEffect,useLocalSearchParams,useRouter} from "expo-router";
import {
  gameCountCaption,gameCountScale,heatmapCell,missionHeatMeasures,engineCaption,engineRules,flightCardArtForId,flightCardById,gapCaption,getStrategyCharts,
  sampleDetail,simulationSummary,type CardSimulations,stageCaption,stageCoordinates,stageLines,strategyMatrix,strategyOutcomes,strategyScopes,
  missionHeatMeasure,type MissionHeatMeasure,strategyView,strategyViews,strategyTableSize,strategyOutcome,strategyStage,type StagePoint,type CardKind,type StageLine,type StrategyData,type StrategyOutcome,type StrategyScope,type StrategyView,
  contractRole,graphKeys,graphParams,partySize,type AssociationOutcome,type ContractRole,
} from "@moonrakers/analytics-contract";
import { desktopLayout } from "@/components/web/desktopLayout";
import ReportLayout from "@/components/analytics/ReportLayout";
import ArmoryTrades from "@/components/analytics/insights/ArmoryTrades";
import AssociationChart from "@/components/analytics/insights/AssociationChart";
import ContractReturns from "@/components/analytics/insights/ContractReturns";
import GraphTurnList from "@/components/analytics/insights/GraphTurnList";
import {FlightPicker} from "@/components/analytics/FlightReportChart";
import ActionButton from "@/components/ui/ActionButton";
import {CardPicture} from "@/components/ui/CardArtwork";
import PageShell from "@/components/ui/PageShell";
import SectionCard from "@/components/ui/SectionCard";
import SegmentedControl from "@/components/ui/SegmentedControl";
import Text from "@/components/ui/Text";
import {getDefaultAnalyticsRpcClient} from "@/lib/cloud/analytics/types";
import {useCardSimulations} from "@/lib/cloud/analytics/useCardSimulations";
import {useLiveAnalyticsQuery} from "@/lib/cloud/analytics/useLiveAnalyticsQuery";
import {useAuthSession} from "@/store/useStore";
import {colors,palette} from "@/theme/colors";

function StageFigure({line,highlight}:{line:StageLine;highlight?:StagePoint["stage"]}) {
  const points=stageCoordinates(line.points);
  return <SectionCard>
    <View style={styles.cardHead}><Pressable style={styles.art} accessibilityRole="link" accessibilityLabel={"Enlarge "+line.card.name+" art"}
      onPress={()=>{void Linking.openURL(line.card.art);}}><CardPicture uri={line.card.art} label={line.card.name} style={styles.art}/></Pressable>
      <View style={styles.info}><Text variant="sectionTitle" accessibilityRole="header">{line.card.name}</Text>
        <Text variant="button">{line.card.kind==="Crew"?"Recruit":"Install"} · {line.window}</Text><Text variant="caption">{line.timing}</Text></View></View>
    <View {...desktopLayout("plot")} style={styles.plotBox}><View style={{aspectRatio:300/88}}>
      <Svg width="100%" height="100%" viewBox="0 0 300 88" accessible={false}>
        {[11,45,79].map((y,i)=><React.Fragment key={y}><Line x1={21} x2={292} y1={y} y2={y} stroke={colors.text.muted} strokeDasharray="2 4" opacity={0.45}/>
          <SvgText x={1} y={y+3} fontSize={8} fill={colors.text.muted}>{[100,50,0][i]}</SvgText></React.Fragment>)}
        <Polyline fill="none" stroke={colors.accent.signal} strokeWidth={2.5} points={points.map(p=>p.x+","+p.y).join(" ")}/>
        {points.map(p=><Circle key={p.x} cx={p.x} cy={p.y} r={4} fill={colors.accent.signal}/>)}
      </Svg></View>
      <View style={styles.row}>{line.points.map(p=><View key={p.stage} style={[styles.point,highlight===p.stage && styles.reviewedPoint]}><Text variant="caption">{p.stage}</Text>
        <Text variant="button">{p.grade} · {p.score}</Text><Text style={styles.small}>{p.buys==null?"No buy sample":p.buys+" paid "+(p.buys===1?"buy":"buys")}</Text>
        <Text style={styles.small}>{p.bots} bot {p.bots===1?"buyer":"buyers"}</Text>
        {highlight===p.stage && <Text style={styles.small}>Reviewed purchase</Text>}</View>)}</View></View>
  </SectionCard>;
}

function Timing({data,cardId,stage,live}:{live:CardSimulations|null|undefined;data:StrategyData[StrategyScope]|undefined;cardId?:string;stage?:StagePoint["stage"]}) {
  const initial=flightCardById.get(cardId ?? "");
  const [kind,setKind]=useState<CardKind>(initial?.kind ?? "Crew"),[search,setSearch]=useState(initial?.name ?? ""),[limit,setLimit]=useState(4);
  const lines=useMemo(()=>stageLines(kind,data,live),[kind,data,live]);
  const filtered=lines.filter(line=>line.card.name.toLowerCase().includes(search.trim().toLowerCase()));
  return <><Text variant="sectionTitle" accessibilityRole="header">Card value by game stage</Text><Text variant="caption">{stageCaption}</Text>
    <Text variant="caption">{simulationSummary(live)}</Text>
    <SegmentedControl<CardKind> items={[{key:"Crew",label:"Crew"},{key:"Ship part",label:"Ship parts"}]} value={kind} onChange={k=>{setKind(k);setSearch("");setLimit(4);}}/>
    <TextInput accessibilityLabel="Find a card" placeholder="Find a card" placeholderTextColor={colors.text.muted} style={styles.search} value={search}
      onChangeText={s=>{setSearch(s);setLimit(4);}}/>
    {filtered.slice(0,limit).map(line=><StageFigure key={line.card.id} line={line} highlight={line.card.id===cardId?stage:undefined}/>)}
    {!filtered.length && <Text>No cards match that search.</Text>}
    {filtered.length>limit && <ActionButton title="Show more cards" variant="ghost" onPress={()=>setLimit(n=>n+4)}/>}</>;
}

function MatrixFigure({view,data,scope,initialOutcome,initialCell,initialMeasure,size,gameId}:{size:number|null;gameId?:string;view:"engine"|"shortfalls";data:StrategyData|undefined;
  scope:StrategyScope;initialOutcome:StrategyOutcome;initialCell?:string;initialMeasure:MissionHeatMeasure}) {
  const [outcome,setOutcome]=useState<StrategyOutcome>(initialOutcome),[selected,setSelected]=useState<string|null>(initialCell ?? null);
  const [measure,setMeasure]=useState<MissionHeatMeasure>(initialMeasure);
  const onMissions=view==="engine" && outcome==="mission";
  const display=onMissions ? (measure==="games"?"games":"missionRate") : "rate";
  const matrix=strategyMatrix(view,data,scope,outcome,selected);
  const engine=view==="engine";
  return <><Text variant="sectionTitle" accessibilityRole="header">{engine?"Actions versus card draw":"Mission shortfalls by party size"}</Text>
    {engine && <SegmentedControl items={strategyOutcomes} value={outcome} onChange={v=>{setOutcome(v);setSelected(null);}}/>}
    {onMissions && <SegmentedControl items={missionHeatMeasures} value={measure} onChange={setMeasure}/>}
    <Text variant="caption">{engine?engineCaption[outcome]:gapCaption}</Text>
    <View style={styles.matrix}><Text variant="button" style={styles.center}>{engine?"Share of deck with 2+ action crew →":"Players on the mission →"}</Text>
      <View style={styles.row}><Text style={styles.stub}>{engine?"2+ draw crew":"One short"}</Text>
        {matrix.columns.map(c=><Text key={c} style={styles.column}>{c}</Text>)}</View>
      {matrix.rows.map(row=><View key={row.label} style={styles.row}><Text style={styles.stub}>{row.label}</Text>
        {row.cells.map(cell=>{
          const shown=heatmapCell(cell.sample,matrix.unit,display,!!data);
          return <Pressable key={cell.key} accessibilityRole="button" accessibilityState={{selected:matrix.selection===cell.key}}
            accessibilityLabel={cell.label+", "+shown.description} onPress={()=>setSelected(cell.key)}
            style={[styles.cell,{backgroundColor:shown.color},!cell.sample && styles.empty,matrix.selection===cell.key && styles.selected]}>
            <Text style={[styles.cellText,cell.sample && {color:palette.white}]}>{shown.value}</Text>
            {!!shown.caption && <Text style={styles.cellCount}>{shown.caption}</Text>}</Pressable>;
        })}</View>)}
      {display==="games" ? <><Text variant="caption">{gameCountCaption}</Text><View style={styles.countLegend}>
        {gameCountScale.map(b=><View key={b.min} style={styles.swatchLabel}><View style={[styles.swatch,{backgroundColor:b.color}]}/><Text variant="caption">{b.label}</Text></View>)}</View></> :
        <Text variant="caption">– No sample · Select a cell for counts{engine?"":" and contracts"}.</Text>}</View>
    <SectionCard><Text variant="sectionTitle" accessibilityLiveRegion="polite">{matrix.heading}</Text>
      {strategyScopes.map(s=><Text key={s.key}>{s.label} · {sampleDetail(matrix.detail[s.key],matrix.unit)}</Text>)}
      {!engine && <><Text variant="button">Contracts · {scope==="yours"?"Yours":"Global"}</Text>
        {matrix.contracts.map(contract=>{
          const art=flightCardArtForId(contract.id);
          return <View key={contract.id} style={styles.cardHead}>
            {art && <Pressable accessibilityRole="link" accessibilityLabel={"Enlarge "+contract.name+" contract"} style={{width:36}}
              onPress={()=>{void Linking.openURL(art);}}><CardPicture uri={art} label={contract.name} style={{width:36}}/></Pressable>}
            <Text style={styles.info}>{contract.name} · {contract.count} {contract.count===1?"failure":"failures"}</Text></View>;
        })}
        {!matrix.contracts.length && <Text>{matrix.detail[scope]?"No contracts ended with this exact gap.":"No measured failures at this party size."}</Text>}</>}
      <GraphTurnList key={view+outcome+matrix.selection} graphKey={engine?graphKeys.engine(outcome,matrix.selection):graphKeys.gap(matrix.selection)} size={size} gameId={gameId}/>
    </SectionCard>
    {engine && <Text variant="caption">{engineRules}</Text>}</>;
}

type ChartParams={chart?:string;card?:string;scope?:string;stage?:string;outcome?:string;cell?:string;size?:string;measure?:string;gameId?:string;party?:string;role?:string;sort?:string};
export default function StrategyChartsScreen() {
  const params=useLocalSearchParams<ChartParams>();
  return <StrategyChartsView key={[params.chart,params.card,params.scope,params.stage,params.outcome,params.cell,params.size,params.measure,params.gameId,params.party,params.role,params.sort].join("/")} params={params}/>;
}
function StrategyChartsView({params}:{params:ChartParams}) {
  const router=useRouter();
  const [size,setSize]=useState<number|null>(()=>strategyTableSize(params.size));
  const profile=useAuthSession()?.user?.id,[focused,setFocused]=useState(false);
  useFocusEffect(useCallback(()=>{setFocused(true);return ()=>setFocused(false);},[]));
  const [view,setView]=useState<StrategyView>(()=>strategyView(params.chart));
  const [scope,setScope]=useState<StrategyScope>(params.scope==="yours"?"yours":"global");
  const [party,setParty]=useState<number|null>(()=>partySize(params.party)),[role,setRole]=useState<ContractRole>(()=>contractRole(params.role)),[sort,setSort]=useState<AssociationOutcome>(params.sort==="mission"?"mission":"game");
  const key=["strategy-charts",profile ?? "",size ?? "all"].join("/");
  const query=useLiveAnalyticsQuery({enabled:!!profile && focused,queryKey:key,load:async()=>getStrategyCharts(await getDefaultAnalyticsRpcClient(),size)});
  const refresh=query.refresh;
  const {live,refresh:refreshSimulations}=useCardSimulations(view==="stages");
  useEffect(()=>{
    if(!profile || !focused)return;
    const timer=setInterval(()=>{if(AppState.currentState==="active")refresh();},90_000);
    const sub=AppState.addEventListener("change",s=>{if(s==="active")refresh();});
    return ()=>{clearInterval(timer);sub.remove();};
  },[profile,focused,refresh]);
  const data=query.queryKey===key?query.payload ?? undefined:undefined;
  return <PageShell preset="analytics" density="compact"><Text variant="pageTitle" accessibilityRole="header">Strategy charts</Text>
    <ReportLayout controls={<>
      <FlightPicker label="Chart" value={view} onChoose={v=>setView(strategyView(v))} options={strategyViews.map(v=>({id:v.key,label:v.label}))}/><SegmentedControl items={strategyScopes} value={scope} onChange={setScope}/>
      <FlightPicker label="Players at the table" value={String(size ?? "all")} onChoose={v=>setSize(strategyTableSize(v))}
        options={[{id:"all",label:"All table sizes"},...[2,3,4,5].map(n=>({id:String(n),label:n+"-player tables"}))]}/>
    </>}>
      {!profile ? <Text variant="caption">Sign in to include recorded play.</Text>:query.error ? <View><Text>Recorded play is unavailable.</Text>
        <ActionButton title="Retry play data" variant="ghost" onPress={()=>{refresh();void refreshSimulations();}}/></View>:!data && <Text variant="caption">Loading recorded play.</Text>}
      {view==="stages"?<Timing live={live} data={data?.[scope]} cardId={params.card} stage={strategyStage(params.stage)}/>
        :view==="associations"?<AssociationChart report={data?.reports[scope]} party={party} onParty={setParty} sort={sort} onSort={setSort}/>
        :view==="armory"?<ArmoryTrades key={scope} report={data?.reports[scope]} initialCard={params.card}/>
        :view==="returns"?<ContractReturns key={role+scope} data={data?.reports} scope={scope} role={role} onRole={setRole} initialCard={params.card} size={size} gameId={params.gameId}/>
        :<MatrixFigure size={size} gameId={params.gameId} key={view} view={view} data={data} scope={scope}
        initialOutcome={view===strategyView(params.chart)?strategyOutcome(params.outcome):"game"} initialCell={view===strategyView(params.chart)?params.cell:undefined} initialMeasure={missionHeatMeasure(params.measure)}/>}
    </ReportLayout>
    <View style={styles.links}><ActionButton title="Game Coach" variant="ghost" onPress={()=>router.push({pathname:"/game-coach",params:graphParams({view:"strategy",size,gameId:params.gameId})})}/>
      <ActionButton title="Card Rankings" variant="ghost" onPress={()=>router.push({pathname:"/card-rankings",params:graphParams({size,scope})})}/>
      <ActionButton title="Combos" variant="ghost" onPress={()=>router.push({pathname:"/combos",params:graphParams({view:"steps",size,scope})})}/>
      <ActionButton title="Flight statistics" variant="ghost" onPress={()=>router.push({pathname:"/flight-statistics",params:graphParams({size})})}/></View></PageShell>;
}

const styles=StyleSheet.create({
  cardHead:{flexDirection:"row",gap:10,alignItems:"flex-start"},art:{width:64},info:{flex:1,minWidth:0,gap:3},
  plotBox:{width:"100%",alignSelf:"center",maxWidth:540},point:{flex:1,alignItems:"center"},row:{flexDirection:"row",alignItems:"center",gap:2},
  search:{borderColor:colors.border.subtle,borderWidth:1,borderRadius:6,color:colors.text.primary,minHeight:44,paddingHorizontal:10},
  matrix:{gap:4},center:{textAlign:"center"},stub:{width:"17%",fontSize:12},column:{flex:1,textAlign:"center",fontSize:12},small:{fontSize:11,textAlign:"center"},
  cell:{flex:1,minHeight:44,justifyContent:"center",borderRadius:4,borderWidth:2,borderColor:"transparent"},cellText:{textAlign:"center",fontSize:12,fontWeight:"700"},
  cellCount:{fontSize:10,textAlign:"center",color:palette.white},countLegend:{flexDirection:"row",flexWrap:"wrap",gap:12},
  swatchLabel:{flexDirection:"row",alignItems:"center",gap:4},swatch:{width:12,height:12,borderRadius:2},
  empty:{borderWidth:1,borderStyle:"dashed",borderColor:colors.border.subtle},selected:{borderWidth:2,borderColor:colors.accent.signal,borderStyle:"solid"},
  reviewedPoint:{borderTopWidth:2,borderTopColor:colors.accent.signal},
  links:{flexDirection:"row",flexWrap:"wrap",gap:8},
});
