import React,{useState} from "react";
import {Pressable,StyleSheet,View} from "react-native";
import {useRouter} from "expo-router";
import Svg,{Circle,Line,Path,Polygon,Text as SvgText} from "react-native-svg";
import {decisionAxes,decisionRadarDrawing,getDecisionRadar,radarDenominator,radarPosition,radarReading,radarRing,
  radarScopeNames,radarScopes,type DecisionAxis} from "@moonrakers/analytics-contract";
import {useLiveAnalyticsQuery} from "@/lib/cloud/analytics/useLiveAnalyticsQuery";
import {getDefaultAnalyticsRpcClient} from "@/lib/cloud/analytics/types";
import {useAuthSession} from "@/store/useStore";
import Text from "@/components/ui/Text";
import SectionCard from "@/components/ui/SectionCard";
import ActionButton from "@/components/ui/ActionButton";
import SegmentedControl from "@/components/ui/SegmentedControl";
import {colors} from "@/theme/colors";

export default function FlightDecisionRadar({initialSize}: {initialSize?:string}) {
  const router=useRouter(), profile=useAuthSession()?.user?.id;
  const [size,setSize]=useState(initialSize && /^[2-5]$/.test(initialSize)?initialSize:"All");
  const [selected,setSelected]=useState<DecisionAxis>("hand");
  const queryKey=["flight-radar",profile ?? "",size].join("/");
  const q=useLiveAnalyticsQuery({enabled:Boolean(profile),queryKey,
    load:async()=>getDecisionRadar(await getDefaultAnalyticsRpcClient(),size==="All"?null:Number(size))});
  const data=q.queryKey===queryKey?q.payload:null;
  const draws={yours:decisionRadarDrawing(data?.yours ?? {}),global:decisionRadarDrawing(data?.global ?? {})};
  const axis=decisionAxes.find(a=>a.id===selected)!;
  return <SectionCard title="Flight decision radar" plainTitle subtitle="Your signed-in seat and Global. Each spoke runs from 0% to 100%. A longer spoke means the outcome occurred more often.">
    <Text>Players at the table</Text>
    <SegmentedControl items={["All","2","3","4","5"].map(key=>({key,label:key}))} value={size} onChange={setSize}/>
    {!profile ? <Text>Sign in to compare your flight decisions.</Text> : q.error ? <><Text>{q.error}</Text><ActionButton title="Retry flight radar" onPress={q.refresh}/></> :
      !data ? <Text>Loading flight radar…</Text> : <>
        <View style={styles.legend}><Text style={{color:colors.accent.signal}}>● Yours</Text><Text style={{color:colors.accent.warning}}>◯ Global · dashed line</Text></View>
        <Svg viewBox="0 0 320 210" width="100%" height={238} accessibilityLabel="Personal and global flight decision percentages">
          {[.25,.5,.75,1].map(r=><Polygon key={r} points={radarRing(r)} stroke={colors.border.strong} fill="none"/>)}
          {decisionAxes.map((a,i)=>{const p=radarPosition(i,1),label=radarPosition(i,1.19);return <React.Fragment key={a.id}>
            <Line x1={160} y1={105} x2={p.x} y2={p.y} stroke={colors.border.strong}/>
            <SvgText x={label.x} y={label.y+3} textAnchor={i===1||i===2?"start":i===4||i===5?"end":"middle"}
              fontSize={10} fill={colors.text.primary}>{a.short}</SvgText></React.Fragment>;})}
          {radarScopes.map(scope=><React.Fragment key={scope}>
            {draws[scope].lines ? <Path d={draws[scope].lines} fill="none" stroke={scope==="yours"?colors.accent.signal:colors.accent.warning}
              strokeWidth={2} strokeDasharray={scope==="global"?"5 3":undefined}/> : null}
            {draws[scope].points.map((p,i)=>p && <Circle key={i} cx={p.x} cy={p.y} r={scope==="global"?5:3}
              fill={scope==="global"?"none":colors.accent.signal} stroke={scope==="yours"?colors.accent.signal:colors.accent.warning} strokeWidth={2}/>)}</React.Fragment>)}
        </Svg>
        <Text variant="caption">Missing measurements leave a gap. Select a spoke for its counts and source report.</Text>
        {decisionAxes.map(a=><Pressable key={a.id} accessibilityRole="button" accessibilityLabel={[a.label,"Yours",radarReading(data.yours[a.id]),"Global",radarReading(data.global[a.id])].join(" ")} accessibilityState={{selected:selected===a.id}}
          style={[styles.axis,selected===a.id && styles.chosen]} onPress={()=>setSelected(a.id)}>
          <Text variant="button">{a.label}</Text><Text variant="caption">Yours {radarReading(data.yours[a.id])} · Global {radarReading(data.global[a.id])}</Text></Pressable>)}
        <View accessibilityLiveRegion="polite" style={styles.detail}><Text variant="sectionTitle">{axis.label}</Text><Text>{axis.meaning}</Text>
          {radarScopes.map(s=><Text key={s}>{radarScopeNames[s]} · {radarDenominator(data[s][axis.id],axis.unit)}</Text>)}
          <ActionButton title="Open supporting report" variant="ghost" onPress={()=>router.push({pathname:"/flight-statistics",params:{stat:axis.stat,...(size==="All"?{}:{size})}})}/>
        </View>
      </>}
  </SectionCard>;
}

const styles=StyleSheet.create({legend:{flexDirection:"row",gap:18,justifyContent:"center",flexWrap:"wrap"},axis:{padding:8,borderRadius:6,borderWidth:1,borderColor:colors.border.subtle},
  chosen:{borderColor:colors.accent.signal},detail:{paddingTop:8,gap:5}});
