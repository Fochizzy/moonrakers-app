import React,{useCallback,useEffect,useMemo,useState} from "react";
import {AppState,Image,Linking,Pressable,StyleSheet,TextInput,View} from "react-native";
import {useFocusEffect,useLocalSearchParams,useRouter} from "expo-router";
import {cardTiers,filterRankedCards,flightCardThumbnail,getCardRankingEvidence,rankFlightCards,rankingActivity,rankingExplanation,
  rankCardHistory,rankHistoryMethod,movementBadge,movementDetail,movementMethod,movementSummary,type MovementPeriod,
  rankingMethod,rankingScopeLabel,rankingStatus,rankingStages,recruitmentMethod,type RankingStage,simulationFinding,simulationMethod,simulationSummary,tierGuide,type CardKind,type RankingScope,
  getFlightPayoff,graphParams,payoffCaption,payoffMethod,strategyTableSize,compareCards,pickCard,pickLabel,flightCardById} from "@moonrakers/analytics-contract";
import PageShell from "@/components/ui/PageShell";
import SectionCard from "@/components/ui/SectionCard";
import ActionButton from "@/components/ui/ActionButton";
import SegmentedControl from "@/components/ui/SegmentedControl";
import Text from "@/components/ui/Text";
import CardComparison from "@/components/analytics/CardComparison";
import CardHoverPreview from "@/components/analytics/CardHoverPreview";
import RankHistoryChart from "@/components/analytics/insights/RankHistoryChart";
import PayoffChart from "@/components/analytics/insights/PayoffChart";
import {FlightPicker} from "@/components/analytics/FlightReportChart";
import {useAuthSession} from "@/store/useStore";
import {useCardSimulations} from "@/lib/cloud/analytics/useCardSimulations";
import {useLiveAnalyticsQuery} from "@/lib/cloud/analytics/useLiveAnalyticsQuery";
import {getDefaultAnalyticsRpcClient} from "@/lib/cloud/analytics/types";
import {colors,palette} from "@/theme/colors";

export default function CardRankingsScreen() {
  const router=useRouter(),params=useLocalSearchParams<{size?:string;scope?:string}>();
  const profile=useAuthSession()?.user?.id;
  const [focused,setFocused]=useState(false);
  useFocusEffect(useCallback(()=>{setFocused(true);return ()=>setFocused(false);},[]));
  const [kind,setKind]=useState<CardKind>("Crew"),[scope,setScope]=useState<RankingScope>(params.scope==="yours"?"yours":"global");
  const [size,setSize]=useState<number|null>(()=>strategyTableSize(params.size));
  const [stage,setStage]=useState<RankingStage>("Overall");
  const [period,setPeriod]=useState<MovementPeriod>("all"),[movedOnly,setMovedOnly]=useState(false);
  const [tier,setTier]=useState("All"),[search,setSearch]=useState(""),[limit,setLimit]=useState(10);
  const [expanded,setExpanded]=useState<string|null>(null),[method,setMethod]=useState(false);
  const [picked,setPicked]=useState<string[]>([]);
  const key="card-rankings/"+(profile ?? "")+"/"+(size ?? "all");
  const query=useLiveAnalyticsQuery({enabled:!!profile && focused,queryKey:key,load:async()=>getCardRankingEvidence(await getDefaultAnalyticsRpcClient(),size)});
  const payoffKey=key+"/payoff",payoff=useLiveAnalyticsQuery({enabled:!!profile && focused,queryKey:payoffKey,load:async()=>getFlightPayoff(await getDefaultAnalyticsRpcClient(),size)});
  const payoffData=payoff.queryKey===payoffKey?payoff.payload:null;
  const refresh=query.refresh;
  const {live,refresh:refreshSimulations}=useCardSimulations(true,true);
  useEffect(()=>{
    if(!focused || !profile)return;
    const tick=()=>{if(AppState.currentState==="active")refresh();};
    const timer=setInterval(tick,90_000);
    const sub=AppState.addEventListener("change",state=>{if(state==="active")refresh();});
    return ()=>{clearInterval(timer);sub.remove();};
  },[focused,profile,refresh]);
  const evidence=query.queryKey===key?query.payload:null;
  const ranked=useMemo(()=>rankFlightCards(kind,evidence?.[scope],stage,live,period),[kind,evidence,scope,stage,live,period]);
  const histories=useMemo(()=>rankCardHistory(kind,evidence?.[scope],stage,live),[kind,evidence,scope,stage,live]);
  const canCompare=!!ranked[0]?.movement;
  const onlyChanges=canCompare && movedOnly;
  const filtered=useMemo(()=>filterRankedCards(ranked,tier,search,onlyChanges),[ranked,tier,search,onlyChanges]);
  const comparison=useMemo(()=>picked.length===2?compareCards([picked[0]!,picked[1]!],evidence,stage,live,payoffData):null,[picked,evidence,stage,live,payoffData]);
  const waiting=picked.length===1?flightCardById.get(picked[0]!):undefined;
  return <PageShell preset="analytics" density="compact">
    <View nativeID="card-rankings-header" style={styles.stack}>
      <Text variant="title" accessibilityRole="header">Card Rankings</Text>
      <ActionButton title="Combos" variant="ghost" onPress={()=>router.push({pathname:"/combos",params:graphParams({view:"steps",size,scope})})}/>
      <ActionButton title="Compare grades across stages" variant="ghost" onPress={()=>router.push({pathname:"/strategy-charts",params:graphParams({chart:"stages",scope,size})})}/>
    </View>
    <View nativeID="card-rankings-controls" style={styles.stack}>
      <SegmentedControl<CardKind> items={[{key:"Crew",label:"Crew"},{key:"Ship part",label:"Ship parts"}]} value={kind} onChange={v=>{setKind(v);setLimit(10);setExpanded(null);}}/>
      <SegmentedControl<RankingScope> items={[{key:"global",label:"Global"},{key:"yours",label:"Yours"}]} value={scope} onChange={v=>{setScope(v);setLimit(10);}}/>
      <FlightPicker label="Players at the table" value={String(size ?? "all")} onChoose={v=>setSize(strategyTableSize(v))}
        options={[{id:"all",label:"All table sizes"},...[2,3,4,5].map(n=>({id:String(n),label:n+"-player tables"}))]}/>
      <View style={styles.filters}><TextInput style={styles.search} accessibilityLabel="Find a card" placeholder="Find a card" placeholderTextColor={colors.text.muted}
        value={search} onChangeText={v=>{setSearch(v);setLimit(10);}}/>
        <View style={styles.picker}><FlightPicker label="Game stage" value={stage} onChoose={v=>{setStage(v as RankingStage);setLimit(10);}}
          options={rankingStages.map(s=>({id:s,label:s}))}/></View>
        <View style={styles.picker}><FlightPicker label="Tier" value={tier} onChoose={v=>{setTier(v);setLimit(10);}}
          options={["All",...cardTiers].map(t=>({id:t,label:t==="All"?"All tiers":t+" tier"}))}/></View></View>
    </View>
    <Pressable accessibilityRole="button" accessibilityState={{expanded:method}} onPress={()=>setMethod(!method)}><Text variant="button">How grades change</Text></Pressable>
    {method && <SectionCard><Text>{rankingMethod}</Text><Text variant="caption">{tierGuide}</Text><Text variant="caption">{movementMethod}</Text><Text variant="caption">{rankHistoryMethod}</Text><Text variant="caption">{simulationMethod}</Text><Text variant="caption">{recruitmentMethod}</Text><Text variant="caption">{payoffMethod}</Text>
      <Text variant="caption">Global includes all eligible seats, including yours. Yours uses your own seat. New results refresh when you return and every 90 seconds while open.</Text>
      <ActionButton title={profile?"Refresh play data":"Refresh simulations"} variant="ghost" onPress={()=>{void refreshSimulations();if(profile){refresh();payoff.refresh();}}}/></SectionCard>}
    {!profile ? <Text variant="caption">Sign in to include your recorded play.</Text> : query.error ? <View><Text>Live play data is unavailable.</Text>
      <ActionButton title="Retry play data" variant="ghost" onPress={()=>{refresh();void refreshSimulations();}}/></View> : !evidence && <Text variant="caption">Loading recorded play…</Text>}
    <Text variant="caption">{filtered.length} of {ranked.length} {kind==="Crew"?"crew":"ship parts"} · {rankingScopeLabel[scope]}</Text>
    <Text variant="caption">{simulationSummary(live)}</Text>
    <Text variant="caption">{payoffCaption}</Text>
    <View style={styles.movementPanel}>
      <View style={styles.movementHeader}>
        <Text variant="sectionTitle" accessibilityRole="header">Rank movement</Text>
        <Pressable accessibilityRole="checkbox" accessibilityLabel="Moved only" accessibilityState={{checked:onlyChanges,disabled:!canCompare}}
          disabled={!canCompare} onPress={()=>{setMovedOnly(!movedOnly);setLimit(10);}}
          style={[styles.toggle,!canCompare && styles.disabled]}>
          <View style={[styles.box,onlyChanges && styles.checked]}>{onlyChanges && <Text style={styles.checkmark}>✓</Text>}</View>
          <Text variant="button">Moved only</Text>
        </Pressable>
      </View>
      <SegmentedControl<MovementPeriod> items={[{key:"all",label:"Since testing began"},{key:"latest",label:"Latest batch"}]}
        value={period} onChange={v=>{setPeriod(v);setLimit(10);}}/>
      <Text variant="caption" accessibilityLiveRegion="polite" style={styles.summary}>{movementSummary(ranked,live,period)}</Text>
    </View>
    <View style={styles.picking} accessibilityLiveRegion="polite">
      <Text variant="button">{waiting?waiting.name+" is chosen. Press Compare on a second card.":"Press Compare on two cards to see them side by side."}</Text>
      {waiting && <ActionButton title="Cancel" variant="ghost" onPress={()=>setPicked([])}/>}
    </View>
    {comparison && <CardComparison comparison={comparison} filters={(size?size+"-player tables":"All table sizes")+" · "+(stage==="Overall"?"Whole game":stage+" game")}
      yoursNote={!profile?"Sign in to compare these cards in your own games.":evidence?null:query.error?"Your recorded play could not be loaded.":"Loading your recorded play…"}
      onClose={()=>setPicked([])} onChange={id=>setPicked(pickCard(picked,id))}/>}
    {filtered.length > 0 && <View nativeID="card-rankings-list" style={styles.stack}>
      {filtered.slice(0,limit).map(row=><View key={row.card.id} style={styles.card}>
        <View style={styles.main}><CardHoverPreview art={row.card.art}><Pressable style={styles.art} accessibilityRole="link" accessibilityLabel={"Enlarge "+row.card.name+" card art"} onPress={()=>{void Linking.openURL(row.card.art);}}>
          <Image source={{uri:flightCardThumbnail(row.card.art)}} accessibilityLabel={row.card.name} resizeMode="contain" style={styles.image}/></Pressable></CardHoverPreview>
          <View style={styles.content}><View style={styles.rankLine}>
            <View style={styles.rankGroup}>
              <Text variant="button">#{row.rank}</Text>
              {row.movement && <Text accessibilityLabel={movementDetail(row)} variant="button"
                style={[styles.badge,row.movement.places>0 ? styles.gained : row.movement.places<0 ? styles.lost : styles.flat]}>{movementBadge(row)}</Text>}
            </View>
            <Text variant="button" style={{color:row.tier==="S"?colors.accent.warning:row.tier==="E"||row.tier==="F"?colors.text.muted:colors.accent.signal}}>{row.tier} tier</Text>
            <Text variant="caption">{row.score}/100</Text>
          </View>
            <Text variant="sectionTitle" accessibilityRole="header">{row.card.name}</Text><Text>{row.why}</Text>
            <Text variant="button">{kind==="Crew"?"Best to recruit":"Best to install"} · {row.window}</Text><Text>{row.timing}</Text>
            <Text variant="caption">{rankingStatus(row)} · {row.card.cost}</Text></View></View>
        <ActionButton title={pickLabel(picked,row.card.id)} accessibilityLabel={pickLabel(picked,row.card.id)+", "+row.card.name}
          variant={picked.includes(row.card.id)?"secondary":"ghost"} onPress={()=>setPicked(pickCard(picked,row.card.id))}/>
        {histories[row.card.id] && <RankHistoryChart name={row.card.name} series={histories[row.card.id]!}/>}
        {payoffData ? <PayoffChart data={payoffData} scope={scope} cardId={row.card.id}/> : !!profile && <Text variant="caption">{payoff.error?"Purchase results could not be loaded.":"Loading purchase results."}</Text>}
        <Pressable accessibilityRole="button" accessibilityLabel={"Grade and play evidence for "+row.card.name} accessibilityState={{expanded:expanded===row.card.id}}
          onPress={()=>setExpanded(expanded===row.card.id?null:row.card.id)}><Text variant="button">Grade and play evidence</Text></Pressable>
        {expanded===row.card.id && <View style={styles.content}><ActionButton title={"Stage chart for "+row.card.name} variant="ghost"
          onPress={()=>router.push({pathname:"/strategy-charts",params:graphParams({card:row.card.id,scope,size})})}/>
          {row.movement && <Text>{movementDetail(row)}</Text>}
          <Text>{rankingExplanation(row)}</Text><Text>{simulationFinding(row)}</Text>
          {rankingActivity(row.play).map(line=><Text variant="caption" key={line}>{line}</Text>)}
          {row.install && <Text variant="caption">Installing adds {row.install}.</Text>}
          <Text variant="caption" accessibilityLabel={"Card text: "+row.card.ability}>{row.card.ability}</Text></View>}
      </View>)}
    </View>}
    {!filtered.length && <Text>{onlyChanges?"No cards changed rank with these filters.":"No cards match this search and tier."}</Text>}
    {filtered.length>limit && <ActionButton title="Show more cards" variant="ghost" onPress={()=>setLimit(n=>n+10)}/>}
  </PageShell>;
}
const styles=StyleSheet.create({
  picking:{flexDirection:"row",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:8},
  movementPanel:{borderRadius:10,backgroundColor:colors.surface.card,paddingHorizontal:12,paddingBottom:10},
  movementHeader:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap"},
  toggle:{minHeight:44,alignItems:"center",flexDirection:"row",gap:7},disabled:{opacity:0.5},
  box:{width:17,height:17,borderRadius:4,borderWidth:1,borderColor:colors.text.muted,justifyContent:"center",alignItems:"center"},
  checked:{backgroundColor:colors.accent.signal,borderColor:colors.accent.signal},
  checkmark:{color:colors.text.onAccent,fontSize:13,lineHeight:15,fontWeight:"800"},
  summary:{marginTop:10,textAlign:"center",fontVariant:["tabular-nums"]},
  rankLine:{flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:8},
  rankGroup:{flexDirection:"row",alignItems:"center",gap:5},
  badge:{borderRadius:5,overflow:"hidden",paddingHorizontal:5,paddingVertical:1,fontSize:13,lineHeight:17,fontVariant:["tabular-nums"]},
  gained:{color:colors.accent.signal,backgroundColor:colors.accent.signalSoft},
  lost:{color:palette.red[300],backgroundColor:colors.accent.errorSoft},
  flat:{color:colors.text.muted,backgroundColor:colors.surface.tile},
  stack:{gap:12},filters:{flexDirection:"row",gap:8,alignItems:"center",flexWrap:"wrap"},search:{flexGrow:1,minWidth:135,color:colors.text.primary,
  minHeight:42,borderWidth:1,borderColor:colors.border.subtle,borderRadius:6,paddingHorizontal:10},picker:{minWidth:105},card:{padding:10,borderRadius:10,
  borderWidth:1,borderColor:colors.border.subtle,gap:9},main:{flexDirection:"row",alignItems:"flex-start",gap:10},art:{width:92},image:{width:92,height:132},content:{flex:1,gap:4,minWidth:0}});
