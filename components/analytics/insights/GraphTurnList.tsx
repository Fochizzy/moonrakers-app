import React,{useState} from "react";
import {Pressable,StyleSheet,View} from "react-native";
import {useRouter} from "expo-router";
import {getGraphTurns,graphTurnDetail,graphTurnParams,graphTurnSummary,graphTurnTitle} from "@moonrakers/analytics-contract";
import ActionButton from "@/components/ui/ActionButton";
import Text from "@/components/ui/Text";
import {getDefaultAnalyticsRpcClient} from "@/lib/cloud/analytics/types";
import {useLiveAnalyticsQuery} from "@/lib/cloud/analytics/useLiveAnalyticsQuery";
import {useAuthSession} from "@/store/useStore";
import {colors} from "@/theme/colors";

const page=6;
/** The signed-in player's own turns behind one chart value. A selected game stays selected until they widen the list. */
export default function GraphTurnList({graphKey,size,gameId}:{graphKey:string;size:number|null;gameId?:string|null}) {
  const router=useRouter(),profile=useAuthSession()?.user?.id;
  const [wide,setWide]=useState(false),[limit,setLimit]=useState(page);
  const game=gameId && !wide ? gameId : null;
  const key=["graph-turns",profile ?? "",size ?? "all",game ?? "all",graphKey].join("/");
  const query=useLiveAnalyticsQuery({enabled:!!profile,queryKey:key,load:async()=>getGraphTurns(await getDefaultAnalyticsRpcClient(),size,graphKey,game)});
  const items=query.queryKey===key?query.payload:null;
  if(!profile) return <Text variant="caption">Sign in to see your matching turns.</Text>;
  return <View style={styles.list}>
    <Text variant="button" accessibilityRole="header">Your matching turns{gameId ? game ? " · This game" : " · All your games" : ""}</Text>
    {query.error && !items ? <><Text>Your matching turns could not be loaded.</Text><ActionButton title="Retry matching turns" variant="ghost" onPress={query.refresh}/></>
      : <Text variant="caption" accessibilityLiveRegion="polite">{items ? graphTurnSummary(items) : "Loading your matching turns."}</Text>}
    {(items ?? []).slice(0,limit).map((item,i)=><Pressable key={i} accessibilityRole="link" style={({pressed})=>[styles.row,pressed && styles.pressed]}
      accessibilityLabel={"Open Game Coach. "+graphTurnTitle(item)+". "+graphTurnDetail(item)}
      onPress={()=>router.push({pathname:"/game-coach",params:graphTurnParams(item,size)})}>
      <View style={styles.flex}><Text variant="button">{graphTurnTitle(item)}</Text><Text variant="caption">{graphTurnDetail(item)}</Text></View><Text aria-hidden>›</Text></Pressable>)}
    {(items?.length ?? 0)>limit && <ActionButton title="Show more turns" variant="ghost" onPress={()=>setLimit(n=>n+page)}/>}
    {!!gameId && <ActionButton title={wide?"Show only this game":"Show all my games"} variant="ghost" onPress={()=>{setWide(!wide);setLimit(page);}}/>}
  </View>;
}
const styles=StyleSheet.create({list:{gap:6,paddingTop:6},flex:{flex:1,minWidth:0},pressed:{opacity:0.75},
  row:{minHeight:44,flexDirection:"row",alignItems:"center",gap:8,paddingHorizontal:10,paddingVertical:7,borderRadius:8,borderWidth:1,borderColor:colors.border.strong}});
