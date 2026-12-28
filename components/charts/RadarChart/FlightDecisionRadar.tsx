import React,{useState} from "react";
import {Pressable,StyleSheet,Switch,View} from "react-native";
import {useRouter} from "expo-router";
import Svg,{Circle,Line,Path,Polygon,Text as SvgText} from "react-native-svg";
import {decisionAxes,decisionRadarDrawing,getDecisionRadar,getRadarGame,radarDenominator,radarGameLabel,radarLayers,
  radarDiamond,radarOverlayNotice,radarPosition,radarReading,radarRing,graphKeys,graphParams,strategyTableSize,type DecisionAxis} from "@moonrakers/analytics-contract";
import {useLiveAnalyticsQuery} from "@/lib/cloud/analytics/useLiveAnalyticsQuery";
import {getDefaultAnalyticsRpcClient} from "@/lib/cloud/analytics/types";
import {useAuthSession} from "@/store/useStore";
import GraphTurnList from "@/components/analytics/insights/GraphTurnList";
import {FlightPicker} from "@/components/analytics/FlightReportChart";
import Text from "@/components/ui/Text";
import SectionCard from "@/components/ui/SectionCard";
import ActionButton from "@/components/ui/ActionButton";
import SegmentedControl from "@/components/ui/SegmentedControl";
import {colors,palette} from "@/theme/colors";

const ink={yours:colors.accent.signal,global:colors.accent.warning,game:palette.violet[200]};
const dash={yours:undefined,global:"5 3",game:"2 4"};
const symbols={yours:"●",global:"◯",game:"◇"};

export default function FlightDecisionRadar({initialSize,initialGame}:{initialSize?:string;initialGame?:string}) {
  const router=useRouter(),profile=useAuthSession()?.user?.id;
  const [size,setSize]=useState<number|null>(()=>strategyTableSize(initialSize));
  const [requested,setRequested]=useState<string|null>(initialGame ?? null),[visible,setVisible]=useState(true);
  const [selected,setSelected]=useState<DecisionAxis>("hand");
  const key=["flight-radar",profile,size ?? "all"].join("/");
  const history=useLiveAnalyticsQuery({enabled:!!profile,queryKey:key,
    load:async()=>getDecisionRadar(await getDefaultAnalyticsRpcClient(),size)});
  const gameKey=[key,"game",requested ?? "latest"].join("/");
  const current=useLiveAnalyticsQuery({enabled:!!profile,queryKey:gameKey,
    load:async()=>getRadarGame(await getDefaultAnalyticsRpcClient(),size,requested)});
  const data=history.queryKey===key?history.payload:null,game=current.queryKey===gameKey?current.payload:null;
  const layers=data?radarLayers(data,game,visible):[];
  const notice=radarOverlayNotice(game,!!requested);
  const axis=decisionAxes.find(a=>a.id===selected)!;
  return <SectionCard title="Flight decision radar" plainTitle subtitle="Each spoke shows how often an outcome occurred, from 0% to 100%. Yours and Global include the selected game wherever it qualifies.">
    <Text>Players at the table</Text>
    <SegmentedControl items={["All","2","3","4","5"].map(key=>({key,label:key}))} value={String(size ?? "All")}
      onChange={v=>{const next=strategyTableSize(v);if(next!==size){setSize(next);setRequested(null);}}}/>
    {!profile ? <Text>Sign in to compare your flight decisions.</Text> : !data ? <>
      <Text>{history.error ?? "Loading flight radar."}</Text>{history.error && <ActionButton title="Retry flight radar" onPress={history.refresh}/>}
    </> : <>
      {game?.games.length ? <FlightPicker label="Game to overlay" value={game.selectedId ?? ""} onChoose={v=>{setRequested(v||null);setVisible(true);}}
        options={[...(!game.selectedId?[{id:"",label:"Choose a recorded game"}]:[]),...game.games.map(g=>({id:g.id,label:radarGameLabel(g)}))]}/> : null}
      {game?.selectedId && <View style={styles.toggle}><Switch accessibilityLabel="Show this game" value={visible} onValueChange={setVisible}/><Text>Show this game</Text></View>}
      {notice && <Text variant="caption">{notice}</Text>}
      {!game && <Text variant="caption">{current.error ? "The game overlay could not be loaded." : "Loading the game overlay."}</Text>}
      {current.error && <ActionButton title="Retry game overlay" variant="ghost" onPress={current.refresh}/>}
      <View style={styles.legend}>{layers.map(l=><Text key={l.key} style={{color:ink[l.key]}}>{symbols[l.key]} {l.label}</Text>)}</View>
      <Svg viewBox="0 0 320 210" width="100%" height={238} accessibilityLabel={layers.map(l=>l.label).join(", ")+" flight decision percentages"}>
        {[.25,.5,.75,1].map(r=><Polygon key={r} points={radarRing(r)} stroke={colors.border.strong} fill="none"/>)}
        {decisionAxes.map((a,i)=>{const p=radarPosition(i,1),label=radarPosition(i,1.19);return <React.Fragment key={a.id}>
          <Line x1={160} y1={105} x2={p.x} y2={p.y} stroke={colors.border.strong}/>
          <SvgText x={label.x} y={label.y+3} textAnchor={i===1||i===2?"start":i===4||i===5?"end":"middle"} fontSize={10} fill={colors.text.primary}>{a.short}</SvgText>
        </React.Fragment>;})}
        {layers.map(layer=>{const drawing=decisionRadarDrawing(layer.samples);return <React.Fragment key={layer.key}>
          {drawing.lines.length>0 && <Path d={drawing.lines} fill="none" stroke={ink[layer.key]} strokeWidth={2} strokeDasharray={dash[layer.key]}/>}
          {drawing.points.map((p,i)=>p && (layer.key==="game" ?
            <Polygon key={i} points={radarDiamond(p)} fill="none" stroke={ink.game} strokeWidth={2}/> :
            <Circle key={i} cx={p.x} cy={p.y} r={layer.key==="global"?5:3} fill={layer.key==="global"?"none":ink.yours} stroke={ink[layer.key]} strokeWidth={2}/>))}
        </React.Fragment>;})}
      </Svg>
      <Text variant="caption">A point at the center is a measured zero. An unmeasured spoke has no point. Select a spoke for its counts.</Text>
      {decisionAxes.map(a=>{const readings=layers.map(l=>l.label+" "+radarReading(l.samples[a.id]));return <Pressable key={a.id}
        accessibilityRole="button" accessibilityLabel={[a.label,...readings].join(" ")} accessibilityState={{selected:selected===a.id}}
        style={[styles.axis,selected===a.id && styles.chosen]} onPress={()=>setSelected(a.id)}>
        <Text variant="button">{a.label}</Text><Text variant="caption">{readings.join(" · ")}</Text></Pressable>;})}
      <View accessibilityLiveRegion="polite" style={styles.detail}><Text variant="sectionTitle">{axis.label}</Text><Text>{axis.meaning}</Text>
        {layers.map(l=><Text key={l.key}>{l.label} · {radarDenominator(l.samples[axis.id],axis.unit)}</Text>)}
        <GraphTurnList key={axis.id+(requested ?? "")} graphKey={graphKeys.radar(axis.id)} size={size} gameId={requested}/>
        <ActionButton title="Open supporting report" variant="ghost" onPress={()=>router.push({pathname:"/flight-statistics",params:graphParams({stat:axis.stat,size})})}/>
        {game?.selectedId && <ActionButton title="Review this game" variant="ghost" onPress={()=>router.push({pathname:"/game-coach",params:graphParams({gameId:game.selectedId,view:"strategy",size})})}/>}
      </View>
    </>}
  </SectionCard>;
}

const styles=StyleSheet.create({legend:{flexDirection:"row",gap:14,justifyContent:"center",flexWrap:"wrap"},toggle:{flexDirection:"row",alignItems:"center",gap:8},
  axis:{padding:8,borderRadius:6,borderWidth:1,borderColor:colors.border.subtle},chosen:{borderColor:colors.accent.signal},detail:{paddingTop:8,gap:5}});
