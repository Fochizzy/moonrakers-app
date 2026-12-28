import React,{useState} from "react";
import {Pressable,StyleSheet,View} from "react-native";
import Svg,{Circle,Line,Text as SvgText} from "react-native-svg";
import {
  contractCalculation,contractCaption,contractClusters,contractPlot,contractPoints,contractPosition,contractRange,contractRate,contractRoles,formatSigned,graphKeys,sampleEvidence,
  type ContractPoint,type ContractRole,type FlightComparison,type StrategyScope,
} from "@moonrakers/analytics-contract";
import GraphTurnList from "./GraphTurnList";
import ActionButton from "@/components/ui/ActionButton";
import {CardPicture} from "@/components/ui/CardArtwork";
import SectionCard from "@/components/ui/SectionCard";
import SegmentedControl from "@/components/ui/SegmentedControl";
import Text from "@/components/ui/Text";
import {colors} from "@/theme/colors";
import {useTheme} from "@/theme";

const pct=(n:number,total:number)=>(100*n/total+"%") as `${number}%`;
const evidence=(point:ContractPoint)=>point.sample?sampleEvidence(point.sample):point.attempts+" attempts";
export default function ContractReturns({data,scope,role,onRole,initialCard,size,gameId}:{
  data?:FlightComparison;scope:StrategyScope;role:ContractRole;onRole:(role:ContractRole)=>void;initialCard?:string;size:number|null;gameId?:string|null;
}) {
  const {fonts}=useTheme();
  const [picked,setPicked]=useState<string|null>(initialCard ?? null),[limit,setLimit]=useState(8);
  const points=contractPoints(data?.[scope],role),range=contractRange(data),p=contractPlot,clusters=contractClusters(points,range,30);
  const selected=points.find(point=>point.id===picked) ?? points[0],bottom=p.height-p.bottom;
  const ticks=[range.low,0,range.high].filter((n,i,all)=>all.indexOf(n)===i);
  return <><Text variant="sectionTitle" accessibilityRole="header">Mission success and net prestige</Text><Text variant="caption">{contractCaption}</Text>
    <SegmentedControl items={contractRoles} value={role} onChange={onRole}/>
    {!points.length ? <Text>{data?"No contracts have been flown in this role for this selection.":"Loading contract results."}</Text> : <>
      <Text variant="caption">↑ Net prestige per attempt</Text>
      <View style={styles.plot}><Svg width="100%" height="100%" viewBox={"0 0 "+p.width+" "+p.height} accessible={false}>
        {ticks.map(n=>{const y=contractPosition({rate:0,net:n},range).y;return <React.Fragment key={n}><Line x1={p.left} x2={p.width-p.right} y1={y} y2={y} stroke={n===0?colors.text.secondary:colors.border.emphasis} strokeWidth={1}/>
          <SvgText fontFamily={fonts.family.sans} x={p.left-6} y={y+4} textAnchor="end" fontSize={11} fill={colors.text.secondary}>{formatSigned(n)}</SvgText></React.Fragment>;})}
        {[0,0.5,1].map(rate=><SvgText fontFamily={fonts.family.sans} key={rate} x={contractPosition({rate,net:0},range).x} y={bottom+18} textAnchor={rate===1?"end":rate===0?"start":"middle"} fontSize={11} fill={colors.text.secondary}>{100*rate+"%"}</SvgText>)}
        {clusters.map(c=>{const active=c.points.some(point=>point.id===selected?.id),many=c.points.length>1;return <React.Fragment key={c.points[0]!.id}>
          <Circle cx={c.x} cy={c.y} r={many?11:7} fill={active?colors.accent.signal:colors.surface.card} stroke={colors.accent.signal} strokeWidth={2}/>
          {many && <SvgText fontFamily={fonts.family.sans} x={c.x} y={c.y+4} textAnchor="middle" fontSize={11} fontWeight="700" fill={active?colors.text.onAccent:colors.text.primary}>{c.points.length}</SvgText>}</React.Fragment>;})}
      </Svg>{clusters.map(c=>{
        const at=c.points.findIndex(point=>point.id===selected?.id),next=c.points[(at+1)%c.points.length]!;
        return <Pressable key={c.points[0]!.id} accessibilityRole="button" accessibilityState={{selected:at>=0}} style={[styles.hit,{left:pct(c.x,p.width),top:pct(c.y,p.height)}]} onPress={()=>setPicked(next.id)}
          accessibilityLabel={c.points.length>1?c.points.length+" contracts near here. Select "+next.name:next.name+", "+contractRate(next)+", "+formatSigned(next.net)+" net prestige"}/>;
      })}</View>
      <Text variant="caption" style={styles.center}>Success rate →</Text>
      {clusters.some(c=>c.points.length>1) && <Text variant="caption">A number marks contracts with nearly the same result. Tap it again for the next one.</Text>}
      {selected && <SectionCard><View style={styles.head}>{selected.art && <CardPicture uri={selected.art} label={selected.name} style={styles.art}/>}
        <View style={styles.flex}><Text variant="sectionTitle" accessibilityLiveRegion="polite">{selected.name}</Text><Text variant="button">{contractRate(selected)} success · {formatSigned(selected.net)} net prestige</Text>
          <Text>{evidence(selected)}</Text><Text variant="caption">{contractCalculation(selected)}</Text></View></View>
        <GraphTurnList key={selected.id+role} graphKey={graphKeys.contract(selected.id,role)} size={size} gameId={gameId}/></SectionCard>}
      <Text variant="button">All contracts</Text>
      {points.slice(0,limit).map(point=><Pressable key={point.id} accessibilityRole="button" accessibilityState={{selected:point.id===selected?.id}} onPress={()=>setPicked(point.id)}
        style={[styles.row,point.id===selected?.id && styles.chosen]}><Text variant="button">{point.name}</Text>
        <Text variant="caption">{contractRate(point)} · {evidence(point)} · {formatSigned(point.net)} net</Text></Pressable>)}
      {points.length>limit && <ActionButton title="Show more contracts" variant="ghost" onPress={()=>setLimit(n=>n+8)}/>}</>}</>;
}
const styles=StyleSheet.create({flex:{flex:1,minWidth:0,gap:3},center:{textAlign:"center"},plot:{width:"100%",maxWidth:620,alignSelf:"center",aspectRatio:contractPlot.width/contractPlot.height},
  hit:{position:"absolute",width:36,height:36,marginLeft:-18,marginTop:-18,borderRadius:18},head:{flexDirection:"row",gap:10},art:{width:64,height:80},
  row:{minHeight:44,padding:8,borderRadius:8,borderWidth:1,borderColor:colors.border.strong},chosen:{borderColor:colors.accent.signal}});
