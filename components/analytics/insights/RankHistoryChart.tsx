import React, {memo, useMemo, useRef, useState} from "react";
import {Platform, Pressable, StyleSheet, View} from "react-native";
import Svg, {Circle, Line, Polygon, Polyline, Text as SvgText} from "react-native-svg";
import {rankHistoryPlot, type RankPoint} from "@moonrakers/analytics-contract";
import Text from "@/components/ui/Text";
import {useTheme} from "@/theme";
import {colors} from "@/theme/colors";

function RankHistoryChart({name,series}:{name:string;series:RankPoint[]}) {
  const {fonts}=useTheme();
  const {points,ticks,summary,middleLabel}=useMemo(()=>rankHistoryPlot(series),[series]);
  const [pinned,setPinned]=useState<number|null>(null);
  const width=useRef(0);
  const last=points.length-1;
  const found=pinned===null ? -1 : points.findIndex(p=>p.games===pinned);
  const index=found<0 ? last : found;
  const selected=points[index];
  if(!selected || last<1) return null;
  // Follow the newest result unless the reader has selected a saved one.
  function choose(i:number) {
    if(!Number.isFinite(i)) return;
    setPinned(i>=last ? null : points[Math.max(0,i)]!.games);
  }
  const webProps=Platform.OS==="web" ? {
    "aria-valuemin":1,"aria-valuemax":points.length,"aria-valuenow":index+1,"aria-valuetext":selected.label,
    onKeyDown(event:React.KeyboardEvent) {
      const keys:Record<string,number>={Home:0,End:last,ArrowLeft:index-1,ArrowDown:index-1,ArrowRight:index+1,ArrowUp:index+1};
      if(!Object.hasOwn(keys,event.key)) return;
      event.preventDefault();
      choose(keys[event.key]!);
    },
  } : {};
  const line=points.map(p=>p.x+","+p.y).join(" ");
  const label={fontFamily:fonts.family.sans,fontSize:12,fill:colors.text.secondary};
  return <View style={styles.root}>
    <View style={styles.header}>
      <Text style={styles.title}>Rank history</Text>
      <Text style={styles.summary}>{summary}</Text>
    </View>
    <Pressable {...webProps} style={styles.plot} onLayout={event=>{width.current=event.nativeEvent.layout.width;}}
      accessibilityRole="adjustable" accessibilityLabel={"Rank history for "+name}
      accessibilityValue={{min:1,max:points.length,now:index+1,text:selected.label}}
      accessibilityActions={[{name:"decrement"},{name:"increment"}]}
      onAccessibilityAction={event=>choose(index+(event.nativeEvent.actionName==="increment"?1:-1))}
      onPress={event=>{
        // Web Pressable sends a DOM click, while native uses local coordinates.
        const touch=event.nativeEvent as typeof event.nativeEvent & {offsetX?:number};
        const x=touch.offsetX ?? touch.locationX;
        if(width.current) choose(Math.round((x*320/width.current-38)*last/268));
      }}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" viewBox="0 0 320 98" accessible={false}>
          {ticks.map(t=><React.Fragment key={t.rank}>
            <Line x1={38} x2={306} y1={t.y} y2={t.y} stroke={colors.border.emphasis} strokeDasharray="3 4"/>
            <SvgText {...label} x={30} y={t.y+4} textAnchor="end">{"#"+t.rank}</SvgText>
          </React.Fragment>)}
          <Polygon points={"38,77 "+line+" 306,77"} fill={colors.accent.signalSoft}/>
          <Polyline points={line} stroke={colors.accent.signal} fill="none" strokeWidth={2.25} strokeLinejoin="round"/>
          <Line x1={selected.x} x2={selected.x} y1={6} y2={77} stroke={colors.accent.primary} strokeDasharray="2 3"/>
          {points.map(p=><Circle key={p.games} cx={p.x} cy={p.y} r={points.length>30?1.8:3}
            fill={colors.accent.signal} stroke={colors.surface.card} strokeWidth={1}/>)}
          <Circle cx={selected.x} cy={selected.y} r={5} fill={colors.accent.signal} stroke={colors.text.primary} strokeWidth={2}/>
          <SvgText {...label} x={38} y={93}>Start</SvgText>
          <SvgText {...label} x={172} y={93} textAnchor="middle">{middleLabel}</SvgText>
          <SvgText {...label} x={306} y={93} textAnchor="end">Latest</SvgText>
        </Svg>
      </View>
    </Pressable>
    <View style={styles.readout}>
      <Pressable accessibilityRole="button" accessibilityLabel={"Earlier result for "+name} disabled={index===0}
        style={[styles.step,index===0 && styles.disabled]} onPress={()=>choose(index-1)}>
        <Text style={styles.arrow}>‹</Text>
      </Pressable>
      <Text accessibilityLiveRegion="polite" style={styles.detail}>{selected.label.replace(/ games$/,"\u00a0games")}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={"Later result for "+name} disabled={index===last}
        style={[styles.step,index===last && styles.disabled]} onPress={()=>choose(index+1)}>
        <Text style={styles.arrow}>›</Text>
      </Pressable>
    </View>
  </View>;
}

export default memo(RankHistoryChart);

const styles=StyleSheet.create({
  root:{backgroundColor:colors.surface.overlay,borderRadius:8,padding:10,gap:5},
  header:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:4},
  title:{fontSize:14,lineHeight:20,fontWeight:"700"},
  summary:{fontSize:14,lineHeight:20,fontWeight:"700",fontVariant:["tabular-nums"],color:colors.accent.signal},
  plot:{width:"100%",aspectRatio:320/98},
  readout:{flexDirection:"row",alignItems:"center",gap:6},
  detail:{flex:1,textAlign:"center",fontSize:12,lineHeight:17,fontVariant:["tabular-nums"]},
  step:{alignItems:"center",justifyContent:"center",width:40,height:40,borderRadius:8,backgroundColor:colors.surface.tile},
  disabled:{opacity:0.4},
  arrow:{fontSize:25,lineHeight:28,color:colors.accent.signal},
});
