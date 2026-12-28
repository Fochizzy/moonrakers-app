import React,{useMemo,useState} from "react";
import {Pressable,StyleSheet,View} from "react-native";
import {
  associationCaption,associationDetails,associationEvidence,associationMethod,associationPosition,associationRows,associationSorts,associationText,defaultParty,partyLabel,partySizes,
  type AssociationOutcome,type FlightReport,
} from "@moonrakers/analytics-contract";
import {FlightPicker} from "@/components/analytics/FlightReportChart";
import {CardPicture} from "@/components/ui/CardArtwork";
import SegmentedControl from "@/components/ui/SegmentedControl";
import Text from "@/components/ui/Text";
import {colors} from "@/theme/colors";

const at=(r:number)=>(associationPosition(r)+"%") as `${number}%`;
export default function AssociationChart({report,party,onParty,sort,onSort}:{
  report?:FlightReport;party:number|null;onParty:(party:number)=>void;sort:AssociationOutcome;onSort:(sort:AssociationOutcome)=>void;
}) {
  const [open,setOpen]=useState<string|null>(null);
  const size=party ?? defaultParty(report);
  const rows=useMemo(()=>associationRows(report,size,sort),[report,size,sort]);
  return <><Text variant="sectionTitle" accessibilityRole="header">Cards tied to wins and mission success</Text><Text variant="caption">{associationCaption}</Text>
    <Text variant="caption">Sort by</Text><SegmentedControl items={associationSorts} value={sort} onChange={onSort}/>
    <FlightPicker label="Players on the mission" value={String(size)} onChoose={v=>onParty(Number(v))} options={partySizes.map(n=>({id:String(n),label:partyLabel(n)}))}/>
    <View style={styles.legend}><View style={styles.key}><View style={[styles.dot,styles.inline]}/><Text variant="caption">Game wins</Text></View>
      <View style={styles.key}><View style={[styles.ring,styles.inline]}/><Text variant="caption">Mission success · {partyLabel(size)}</Text></View></View>
    <View style={styles.axis}><Text variant="caption">−1</Text><Text variant="caption">0</Text><Text variant="caption">+1</Text></View>
    {rows.map(row=>{
      const expanded=open===row.key;
      return <View key={row.key} style={styles.row}><Pressable accessibilityRole="button" accessibilityState={{expanded}} onPress={()=>setOpen(expanded?null:row.key)} style={styles.head}
        accessibilityLabel={row.label+". Game wins "+associationText(row.game)+", "+associationEvidence(row.game,"game")+". Mission success "+associationText(row.mission)+", "+associationEvidence(row.mission,"mission")}>
        {row.art ? <CardPicture uri={row.art} label={row.label} style={styles.art}/> : <View style={[styles.art,styles.group]}><Text style={styles.small}>{row.group==="Crew actions"?"Actions":"Draw"}</Text></View>}
        <View style={styles.flex}><View style={styles.title}><Text variant="button" style={styles.flex}>{row.label}</Text><Text aria-hidden variant="caption">{expanded?"−":"+"}</Text></View>
          <View style={styles.track}><View style={styles.line}/><View style={styles.zero}/>
            {row.game?.r!=null && <View style={[styles.dot,{left:at(row.game.r)}]}/>}{row.mission?.r!=null && <View style={[styles.ring,{left:at(row.mission.r)}]}/>}</View>
          <Text variant="caption">● Wins {associationText(row.game)} · {row.game?.games ?? 0} {row.game?.games===1?"game":"games"}</Text>
          <Text variant="caption">◯ Missions {associationText(row.mission)} · {row.mission?.games ?? 0} {row.mission?.games===1?"game":"games"}</Text></View></Pressable>
        {expanded && <View style={styles.details}>{associationDetails(row,size).map(d=><View key={d.key} style={styles.detail}><Text variant="button">{d.title} · {d.value}</Text>
          {d.shares.map(s=><Text key={s.label}>{s.label} · {s.value} of deck</Text>)}<Text variant="caption">{d.evidence}</Text></View>)}</View>}</View>;
    })}
    <Text variant="caption">{associationMethod}</Text></>;
}
const styles=StyleSheet.create({
  flex:{flex:1,minWidth:0},legend:{flexDirection:"row",flexWrap:"wrap",gap:14},key:{flexDirection:"row",alignItems:"center",gap:6},
  axis:{flexDirection:"row",justifyContent:"space-between",marginLeft:54,marginRight:4},row:{borderTopWidth:1,borderColor:colors.border.strong,paddingVertical:6,gap:6},
  head:{flexDirection:"row",gap:10,alignItems:"center",minHeight:44},art:{width:44,height:56},small:{fontSize:10,lineHeight:13,textAlign:"center"},
  group:{height:44,borderRadius:6,borderWidth:1,borderColor:colors.border.emphasis,alignItems:"center",justifyContent:"center"},title:{flexDirection:"row"},
  track:{height:20,marginHorizontal:8,justifyContent:"center"},line:{height:2,backgroundColor:colors.border.emphasis},zero:{position:"absolute",left:"50%",top:2,bottom:2,width:1,backgroundColor:colors.text.secondary},
  dot:{position:"absolute",top:6,marginLeft:-4,width:8,height:8,borderRadius:4,backgroundColor:colors.accent.signal},
  ring:{position:"absolute",top:3,marginLeft:-7,width:14,height:14,borderRadius:7,borderWidth:2,borderColor:colors.accent.warning},inline:{position:"relative",top:0,marginLeft:0},
  details:{flexDirection:"row",flexWrap:"wrap",gap:8},detail:{flexGrow:1,flexBasis:150,padding:8,borderRadius:8,backgroundColor:colors.surface.overlay,gap:2},
});
