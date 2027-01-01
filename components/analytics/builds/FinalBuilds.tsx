import React,{useMemo,useState} from "react";
import {Pressable,StyleSheet,View} from "react-native";
import {buildMethod,buildScaleText,flightCardById,getFinalBuilds,rateFinalBuilds,type FinalBuilds as Data} from "@moonrakers/analytics-contract";
import BuildReport from "@/components/analytics/builds/BuildReport";
import CardHoverPreview from "@/components/analytics/CardHoverPreview";
import ActionButton from "@/components/ui/ActionButton";
import {CardPicture} from "@/components/ui/CardArtwork";
import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import {getDefaultAnalyticsRpcClient} from "@/lib/cloud/analytics/types";
import {useLiveAnalyticsQuery} from "@/lib/cloud/analytics/useLiveAnalyticsQuery";
import {useAuthSession} from "@/store/useStore";
import {colors} from "@/theme/colors";

// Games kept only on this device have no recorded cards to look up.
const savedId=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Rates every player's build at the end of a saved game. */
export default function FinalBuilds({gameId}:{gameId?:string}) {
  const profile=useAuthSession()?.user?.id,key=["final-builds",profile ?? "",gameId ?? ""].join("/"),saved=savedId.test(gameId ?? "");
  const query=useLiveAnalyticsQuery({enabled:!!profile && saved,queryKey:key,load:async()=>getFinalBuilds(await getDefaultAnalyticsRpcClient(),gameId!)});
  const ready=query.queryKey===key,data=ready?query.payload:null;
  if(!profile || !gameId) return null;
  if(data) return <FinalBuildsView key={data.gameId} data={data}/>;
  return <SectionCard title="Build ratings" plainTitle>{ready && query.error ? <><Text>The build ratings could not be loaded.</Text><ActionButton title="Retry build ratings" variant="ghost" onPress={query.refresh}/></>
    : <Text>{!saved || ready && query.lastSuccessAt!=null ? "This game did not record each player's cards. Builds are rated for games finished on Moonrakers Table." : "Loading the build ratings."}</Text>}</SectionCard>;
}
export function FinalBuildsView({data}:{data:Data}) {
  const rated=useMemo(()=>rateFinalBuilds(data),[data]);
  const [seat,setSeat]=useState(data.you ?? rated[0]!.seat),[method,setMethod]=useState(false);
  const selected=rated.find(r=>r.seat===seat) ?? rated[0]!;
  return <SectionCard title="Build ratings" plainTitle>
    <Text variant="caption">Each player's crew, ship and deck when the game ended, compared with other finished builds.</Text>
    <View style={styles.players}>{rated.map(r=><Pressable key={r.seat} accessibilityRole="button" accessibilityState={{selected:r===selected}} onPress={()=>setSeat(r.seat)} style={[styles.player,r===selected && styles.selected]}>
      <Text style={styles.letter}>{r.grade.finished.tier}</Text><View style={styles.flex}><Text variant="button">{r.name}{r.you?" (you)":""}</Text><Text variant="caption">{r.grade.finished.score}/100{r.won?" · Winner":""}</Text></View></Pressable>)}</View>
    <View style={styles.cards}>{[...selected.build.parts,...selected.build.crew].map((id,i)=>{const card=flightCardById.get(id);return <View key={id+i} style={styles.card}>
      {card ? <CardHoverPreview art={card.art}><CardPicture uri={card.art} label={card.name} style={styles.image}/></CardHoverPreview> : <CardPicture uri={null} label={id}/>}<Text variant="caption" style={styles.center}>{card?.name ?? id}</Text></View>;})}
      {!selected.build.parts.length && !selected.build.crew.length && <Text>No crew or ship parts at the end.</Text>}</View>
    <BuildReport grade={selected.grade} lead="finished"/>
    <Pressable accessibilityRole="button" accessibilityState={{expanded:method}} onPress={()=>setMethod(!method)}><Text variant="button">How builds are rated</Text></Pressable>
    {method && <><Text variant="caption">{buildMethod}</Text><Text variant="caption">{buildScaleText}</Text></>}
  </SectionCard>;
}
const styles=StyleSheet.create({
  players:{flexDirection:"row",flexWrap:"wrap",gap:8},player:{flexDirection:"row",alignItems:"center",gap:10,minWidth:150,flexGrow:1,padding:10,borderRadius:10,borderWidth:1,borderColor:colors.border.subtle,backgroundColor:colors.surface.card},
  selected:{borderColor:colors.accent.signal},letter:{fontSize:24,lineHeight:30,fontWeight:"800",color:colors.accent.signal},flex:{flex:1,minWidth:0},
  cards:{flexDirection:"row",flexWrap:"wrap",gap:8},card:{width:92,gap:4,alignItems:"center"},image:{width:92,height:112},center:{textAlign:"center"},
});
