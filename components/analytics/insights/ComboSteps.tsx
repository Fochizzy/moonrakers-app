import React,{useState} from "react";
import {Platform,StyleSheet,useWindowDimensions,View} from "react-native";
import {
  comboBases,comboChange,comboCounts,comboGroups,comboMatching,comboMethod,comboStages,distinctGames,counted,getComboSteps,sampleEvidence,sampleRate,strategyScopes,strategyTableSize,
  type ComboBasis,type ComboCard,type ComboCount,type ComboMeasure,type StrategyScope,
} from "@moonrakers/analytics-contract";
import {FlightPicker} from "@/components/analytics/FlightReportChart";
import ActionButton from "@/components/ui/ActionButton";
import {CardPicture} from "@/components/ui/CardArtwork";
import SectionCard from "@/components/ui/SectionCard";
import SegmentedControl from "@/components/ui/SegmentedControl";
import Text from "@/components/ui/Text";
import {WIDE_SCREEN_MIN_WIDTH} from "@/components/web/WebAppFrame";
import {getDefaultAnalyticsRpcClient} from "@/lib/cloud/analytics/types";
import {useLiveAnalyticsQuery} from "@/lib/cloud/analytics/useLiveAnalyticsQuery";
import {useAuthSession} from "@/store/useStore";
import {colors} from "@/theme/colors";

function Cards({cards}:{cards:ComboCard[]}) {
  return <View style={styles.cards}>{cards.map(card=><View key={card.id} style={styles.card}>{card.art ? <CardPicture uri={card.art} label={card.name} style={styles.art}/> : <View style={styles.art}/>}
    <Text style={styles.name}>{card.name}</Text>{card.installed && <Text style={styles.tag}>Installed</Text>}</View>)}</View>;
}
function Measure({title,unit,measure}:{title:string;unit:string;measure:ComboMeasure}) {
  return <View style={styles.measure}><Text variant="button">{title}</Text>
    {([["With",measure.with],["Without",measure.without]] as const).map(([label,sample],i)=><View key={label}><View style={styles.line}><Text style={styles.label}>{label}</Text>
      <View style={styles.track}>{!!sample && <View style={[styles.fill,i===1 && styles.without,{width:(100*sample.hits/sample.total+"%") as `${number}%`}]}/>}</View><Text style={styles.rate}>{sampleRate(sample)}</Text></View>
      <Text variant="caption">{sampleEvidence(sample,unit)}</Text></View>)}
    <Text variant="caption">{comboChange(measure)}</Text></View>;
}
export default function ComboSteps({initialSize,initialScope,initialStage,initialBasis,initialCount}:{initialSize:number|null;initialScope:StrategyScope;initialStage:number;initialBasis:ComboBasis;initialCount:ComboCount}) {
  const profile=useAuthSession()?.user?.id;
  const {width}=useWindowDimensions();
  const wide=Platform.OS==="web" && width>=WIDE_SCREEN_MIN_WIDTH;
  const [size,setSize]=useState(initialSize),[scope,setScope]=useState(initialScope),[stage,setStage]=useState(String(initialStage)),[basis,setBasis]=useState(initialBasis),[count,setCount]=useState(initialCount),[limit,setLimit]=useState(4);
  const key=["combo-steps",profile ?? "",size ?? "all",stage].join("/");
  const query=useLiveAnalyticsQuery({enabled:!!profile,queryKey:key,load:async()=>getComboSteps(await getDefaultAnalyticsRpcClient(),size,Number(stage))});
  const data=query.queryKey===key?query.payload ?? undefined:undefined,groups=comboGroups(data,scope,basis,count);
  return <><Text variant="sectionTitle" accessibilityRole="header">What the next card adds</Text>
    <View style={[styles.body, wide && styles.wideBody]}>
      <View style={[styles.column, wide && styles.filters]}>
        <SegmentedControl items={comboCounts} value={count} onChange={v=>{setCount(v);setLimit(4);}}/>
        <SegmentedControl items={comboBases} value={basis} onChange={setBasis}/>
        <SegmentedControl items={strategyScopes} value={scope} onChange={setScope}/>
        <Text variant="caption">Game stage</Text>
        <SegmentedControl items={comboStages} value={stage as "0"|"1"|"2"} onChange={setStage}/>
        <FlightPicker label="Players at the table" value={String(size ?? "all")} onChoose={v=>setSize(strategyTableSize(v))} options={[{id:"all",label:"All table sizes"},...[2,3,4,5].map(n=>({id:String(n),label:n+"-player tables"}))]}/>
      </View>
      <View style={[styles.column, wide && styles.results]}>
        <Text variant="caption">{comboMethod[basis]} {comboMatching}</Text>
        {!profile ? <Text>Sign in to compare recorded combinations.</Text> : !data ? query.error ? <><Text>Combo comparisons could not be loaded.</Text><ActionButton title="Retry combos" variant="ghost" onPress={query.refresh}/></> : <Text>Loading combo comparisons.</Text>
          : !groups.length && <Text>No {count}-card combination has been used on one mission in this part of the game yet.</Text>}
        {groups.slice(0,limit).map(group=><SectionCard key={group.key}><Cards cards={group.cards}/><Text variant="caption">Used together on {counted(group.flights,"missions")} · {distinctGames(group.games)}</Text>
          {group.steps.map(step=><View key={step.key} style={styles.step}><Text variant="button">{step.base.map(c=>c.name).join(" + ")} → add {step.added.name}</Text>
            <View style={styles.measures}><Measure title="Mission success" unit="missions" measure={step.mission}/><Measure title="Game wins" unit="player finishes" measure={step.game}/></View></View>)}</SectionCard>)}
        {groups.length>limit && <ActionButton title="Show more combinations" variant="ghost" onPress={()=>setLimit(n=>n+4)}/>}
      </View>
    </View>
  </>;
}
const styles=StyleSheet.create({
  body:{gap:12},wideBody:{flexDirection:"row",alignItems:"flex-start",gap:24},
  column:{minWidth:0,gap:12},filters:{width:300},results:{flex:1},
  cards:{flexDirection:"row",flexWrap:"wrap",gap:8},card:{width:72,alignItems:"center",gap:2},art:{width:66,height:82},name:{fontSize:11,lineHeight:14,textAlign:"center"},
  tag:{fontSize:10,lineHeight:14,paddingHorizontal:5,borderWidth:1,borderRadius:4,borderColor:colors.border.emphasis},step:{gap:6,borderTopWidth:1,borderColor:colors.border.strong,paddingTop:8},
  measures:{flexDirection:"row",flexWrap:"wrap",gap:8},measure:{flexGrow:1,flexBasis:260,gap:3,padding:8,borderRadius:8,backgroundColor:colors.surface.overlay},line:{flexDirection:"row",alignItems:"center",gap:8},
  label:{width:54,fontSize:12},rate:{width:52,textAlign:"right",fontSize:13,fontWeight:"700"},track:{flex:1,height:10,borderRadius:3,backgroundColor:colors.surface.elevated,overflow:"hidden"},
  fill:{height:"100%",backgroundColor:colors.accent.signal,borderRadius:3},without:{backgroundColor:"transparent",borderWidth:2,borderColor:colors.accent.warning}});
