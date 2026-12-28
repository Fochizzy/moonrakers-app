import React,{useEffect,useMemo,useRef,useState} from "react";
import {Pressable,ScrollView,StyleSheet,View} from "react-native";
import {useRouter} from "expo-router";
import {
  bandText,defaultTimelineMission,eventMarks,getDeckTimeline,graphParams,missionLabel,shareText,timelineBands,timelineCaption,timelineCharts,timelineLateEvents,timelineMissions,timelineScale,
  type DeckTimeline as TimelineData,type TimelineChart,type TimelineMission,
} from "@moonrakers/analytics-contract";
import {FlightPicker} from "@/components/analytics/FlightReportChart";
import ActionButton from "@/components/ui/ActionButton";
import {CardPicture} from "@/components/ui/CardArtwork";
import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import {getDefaultAnalyticsRpcClient} from "@/lib/cloud/analytics/types";
import {useLiveAnalyticsQuery} from "@/lib/cloud/analytics/useLiveAnalyticsQuery";
import {useAuthSession} from "@/store/useStore";
import {colors} from "@/theme/colors";

// Games kept only on this device have no Table recording to look up.
const savedId=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const plotHeight=112,columnWidth=52;
export default function DeckTimeline({gameId,turn}:{gameId?:string;turn?:number}) {
  const profile=useAuthSession()?.user?.id,key=["deck-timeline",profile ?? "",gameId ?? ""].join("/");
  const query=useLiveAnalyticsQuery({enabled:!!profile && savedId.test(gameId ?? ""),queryKey:key,load:async()=>getDeckTimeline(await getDefaultAnalyticsRpcClient(),gameId!)});
  if(!profile || !gameId) return null;
  const ready=query.queryKey===key,data=ready?query.payload:null;
  if(data?.missions.length) return <TimelineFigure key={data.gameId+"/"+turn} data={data} turn={turn}/>;
  return <SectionCard title="Deck timeline" plainTitle>{ready && query.error ? <><Text>The deck timeline could not be loaded.</Text><ActionButton title="Retry timeline" variant="ghost" onPress={query.refresh}/></>
    : <Text>{!savedId.test(gameId) || ready && query.lastSuccessAt!=null ? "This game has no recorded decks. Timelines appear for games finished on Moonrakers Table." : "Loading the deck timeline."}</Text>}</SectionCard>;
}
function Column({mission,chart,top}:{mission:TimelineMission;chart:TimelineChart;top:number}) {
  return <View style={styles.column}>{mission.deck===null ? <Text style={styles.small}>–</Text> :
    [...mission[chart]].reverse().filter(b=>b.count>0).map(b=><View key={b.key} style={[styles.band,{height:Math.max(3,plotHeight*b.share/top-2),backgroundColor:b.color}]}/>)}</View>;
}
export function TimelineFigure({data,turn}:{data:TimelineData;turn?:number}) {
  const router=useRouter(),scroller=useRef<ScrollView>(null);
  const [seat,setSeat]=useState(data.you ?? data.seats[0]?.seat ?? 0);
  const missions=useMemo(()=>timelineMissions(data,seat),[data,seat]);
  const [picked,setPicked]=useState<string|null>(()=>defaultTimelineMission(missions,turn));
  const selected=missions.find(m=>m.key===picked) ?? missions[0]!,index=missions.indexOf(selected),top=timelineScale(data),late=timelineLateEvents(data,seat);
  useEffect(()=>{scroller.current?.scrollTo({x:Math.max(0,index*columnWidth-columnWidth*2),animated:false});
    // Only the opening position is set here. Later selections are already in view.
  },[]);
  return <SectionCard title="Deck timeline" plainTitle><Text variant="caption">{timelineCaption}</Text>
    <FlightPicker label="Player" value={String(seat)} onChoose={v=>setSeat(Number(v))} options={data.seats.map(s=>({id:String(s.seat),label:s.name+(s.seat===data.you?" (you)":"")+(s.won?" · Winner":"")}))}/>
    {data.ai && <Text variant="caption">Computer players took turns in this game, so it does not count toward the Yours and Global charts.</Text>}
    <View style={styles.legend}>{timelineBands.map(b=><View key={b.key} style={styles.key}><View style={[styles.swatch,{backgroundColor:b.color}]}/><Text variant="caption">{b.label}</Text></View>)}</View>
    <View style={styles.body}><View style={styles.axes}>{timelineCharts.map((c,i)=><View key={c.key} style={[styles.axis,i===1 && styles.second]}><Text style={styles.small}>{shareText(top)}</Text><Text style={styles.small}>0%</Text></View>)}</View>
      <View style={styles.flex}><ScrollView ref={scroller} horizontal accessibilityLabel="Missions in order">
        <View style={styles.columns}>{missions.map(m=><Pressable key={m.key} accessibilityRole="button" accessibilityState={{selected:m===selected}} accessibilityLabel={missionLabel(m)} onPress={()=>setPicked(m.key)}
          style={[styles.mission,!m.aboard && styles.away,m===selected && styles.selected]}>
          <Text style={styles.heading}> </Text><Column mission={m} chart="actions" top={top}/><Text style={styles.heading}> </Text><Column mission={m} chart="draws" top={top}/>
          <Text style={styles.outcome}>{m.won?"✓":"✕"}</Text><Text style={styles.small}>T{m.turn}</Text><Text style={styles.small} numberOfLines={1}>{m.events.length?m.events.length>3?m.events.length+" new":m.events.map(e=>e.mark).join(" "):" "}</Text></Pressable>)}</View>
      </ScrollView>{timelineCharts.map((c,i)=><Text key={c.key} style={[styles.chartTitle,i===1 && styles.secondTitle]} pointerEvents="none">{c.title}</Text>)}</View></View>
    <Text variant="caption">✓ Success · ✕ Failure · {eventMarks.map(e=>e.mark+" "+e.label).join(" · ")}. Marks show changes since the previous mission. Dimmed missions flew without this player.</Text>
    <View style={styles.detail} accessibilityLiveRegion="polite"><View style={styles.row}>{selected.art && <CardPicture uri={selected.art} label={selected.name} style={styles.art}/>}
      <View style={styles.flex}><Text variant="sectionTitle">Turn {selected.turn} · {selected.name}</Text><Text variant="button">{selected.won?"✓ Succeeded":"✕ Failed"} · {selected.role}</Text>
        <Text>Why this player stopped · {selected.stop}</Text><Text>Party’s final shortfall · {selected.shortfall}</Text>{selected.note && <Text variant="button">{selected.note}</Text>}</View></View>
      {selected.deck===null ? <Text>No deck was recorded before this mission.</Text> : <><Text variant="caption">{selected.deck}-card deck before the mission</Text>
        <View style={styles.tables}>{timelineCharts.map(c=><View key={c.key} style={styles.table}><Text variant="button">{c.title}</Text>{selected[c.key].map(b=><Text key={b.key} variant="caption">{bandText(b,c.unit)}</Text>)}</View>)}</View>
        {selected.other>0 && <Text variant="caption">{selected.other} crew {selected.other===1?"card is":"cards are"} not classified yet.</Text>}</>}
      {selected.events.length>0 && <><Text variant="button">Changed before this mission</Text>{selected.events.map(e=><Text key={e.key} variant="caption">{e.mark} · {e.text}</Text>)}</>}
      {selected===missions.at(-1) && late.length>0 && <><Text variant="button">Changed after the last mission</Text>{late.map(e=><Text key={e.key} variant="caption">{e.mark} · {e.text}</Text>)}</>}
      <ActionButton title="See what my contracts earn" variant="ghost" onPress={()=>router.push({pathname:"/strategy-charts",params:graphParams({chart:"returns",scope:"yours",size:data.size,gameId:data.gameId,
        role:selected.aboard?selected.role.replace(" · Contest",""):null})})}/></View></SectionCard>;
}
const styles=StyleSheet.create({
  flex:{flex:1,minWidth:0},legend:{flexDirection:"row",flexWrap:"wrap",gap:12},key:{flexDirection:"row",alignItems:"center",gap:5},swatch:{width:12,height:12,borderRadius:2},
  body:{flexDirection:"row"},axes:{width:42},axis:{marginTop:22,height:plotHeight,justifyContent:"space-between",paddingRight:4},second:{marginTop:22},
  columns:{flexDirection:"row"},mission:{width:columnWidth,paddingHorizontal:5,alignItems:"center",borderRadius:6,borderWidth:2,borderColor:"transparent"},away:{opacity:0.45},selected:{borderColor:colors.accent.signal,opacity:1},
  column:{height:plotHeight,width:"100%",justifyContent:"flex-end",gap:2,borderBottomWidth:1,borderColor:colors.border.emphasis},band:{width:"100%",borderRadius:2},
  heading:{height:20,fontSize:12},chartTitle:{position:"absolute",top:2,left:6,fontSize:12,fontWeight:"700"},secondTitle:{top:plotHeight+22},
  small:{fontSize:11,lineHeight:15,textAlign:"center"},outcome:{fontSize:15,lineHeight:20,fontWeight:"700"},detail:{gap:8,padding:10,borderRadius:8,backgroundColor:colors.surface.overlay},row:{flexDirection:"row",gap:10},
  art:{width:60,height:75},tables:{flexDirection:"row",flexWrap:"wrap",gap:10},table:{flexGrow:1,flexBasis:150,gap:2},
});
