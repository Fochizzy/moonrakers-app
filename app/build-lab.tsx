import React,{useMemo,useState} from "react";
import {Pressable,StyleSheet,TextInput,View} from "react-native";
import {useLocalSearchParams,useRouter} from "expo-router";
import {actionCardNames,buildDeck,buildMethod,buildParts,buildScaleText,changeableCards,choiceCards,flightCardById,flightCards,gradeBuild,readBuild,shipLimit,writeBuild,cardGrade,cardTier,type Build,type CardKind} from "@moonrakers/analytics-contract";
import BuildReport from "@/components/analytics/builds/BuildReport";
import CardHoverPreview from "@/components/analytics/CardHoverPreview";
import {FlightPicker} from "@/components/analytics/FlightReportChart";
import ActionButton from "@/components/ui/ActionButton";
import {CardPicture} from "@/components/ui/CardArtwork";
import PageShell from "@/components/ui/PageShell";
import SectionCard from "@/components/ui/SectionCard";
import SegmentedControl from "@/components/ui/SegmentedControl";
import Text from "@/components/ui/Text";
import {goBackOrReplace} from "@/lib/navigation/backNavigation";
import {colors} from "@/theme/colors";
import {APP_ROUTES} from "@/utils/appRoutes";

const choices=choiceCards.map(id=>({id,label:actionCardNames[id]!}));
/** Put any crew, ship parts and deck changes together and see them graded. */
export default function BuildLabScreen() {
  const router=useRouter(),params=useLocalSearchParams<{build?:string;nomad?:string}>();
  const [build,setBuild]=useState<Build>(()=>readBuild(params.build)),[nomad,setNomad]=useState(params.nomad==="1");
  const [kind,setKind]=useState<CardKind>("Ship part"),[search,setSearch]=useState(""),[limit,setLimit]=useState(12),[deckOpen,setDeckOpen]=useState(false),[method,setMethod]=useState(false);
  const update=(next:Build,soreila=nomad)=>{setBuild(next);router.setParams({build:writeBuild(next),nomad:soreila?"1":"0"});};
  const grade=useMemo(()=>gradeBuild(build,nomad),[build,nomad]),deck=buildDeck(build),held=[...build.parts,...build.crew],full=build.parts.length>=shipLimit;
  const list=flightCards.filter(card=>card.kind===kind && !held.includes(card.id) && (card.name+" "+card.ability).toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>cardGrade(b.id)-cardGrade(a.id));
  const add=(id:string)=>{
    const next=id.startsWith("w-") ? {...build,crew:[...build.crew,id]} : {...build,parts:[...build.parts,id]};
    if(id.startsWith("p-no-") && !nomad) {setNomad(true);update(next,true);} else update(next);
  };
  const remove=(id:string)=>{const picks={...build.picks};delete picks[id];update({...build,crew:build.crew.filter(x=>x!==id),parts:build.parts.filter(x=>x!==id),picks});};
  const change=(card:string,n:number)=>{const changes={...build.changes,[card]:(build.changes?.[card] ?? 0)+n};if(!changes[card]) delete changes[card];update({...build,changes});};
  return <PageShell preset="analytics" density="compact">
    <ActionButton title="Back" variant="ghost" onPress={()=>goBackOrReplace(router,APP_ROUTES.combos)}/>
    <Text variant="title" accessibilityRole="header">Build a combination</Text>
    <Text variant="caption">Choose crew and up to {shipLimit} ship parts. Each part also adds cards to your deck, and the grade counts them.</Text>
    <Pressable accessibilityRole="checkbox" accessibilityState={{checked:nomad}} onPress={()=>{setNomad(!nomad);update(build,!nomad);}} style={styles.toggle}>
      <View style={[styles.box,nomad && styles.checked]}>{nomad && <Text style={styles.check}>✓</Text>}</View><Text variant="button">Playing with Nomad (Soreila)</Text></Pressable>
    <SectionCard title="Your build" plainTitle>
      {!held.length && <Text>Pick a card below to start.</Text>}
      <View style={styles.grid}>{held.map(id=>{const card=flightCardById.get(id)!,adds=buildParts[id]?.adds ?? [];return <View key={id} style={styles.card}>
        <CardHoverPreview art={card.art}><CardPicture uri={card.art} label={card.name} style={styles.image}/></CardHoverPreview>
        <Text variant="button" style={styles.center}>{card.name}</Text>
        {adds.length>0 && <Text variant="caption" style={styles.center}>Adds {adds.map(k=>k==="any"?"a card you choose":actionCardNames[k]).join(", ")}</Text>}
        <ActionButton title="Remove" accessibilityLabel={"Remove "+card.name} variant="ghost" onPress={()=>remove(id)}/></View>;})}</View>
      {build.parts.filter(id=>buildParts[id]?.adds.includes("any")).map(id=><FlightPicker key={id} label={flightCardById.get(id)!.name+" adds"} value={build.picks?.[id] ?? "reactor"} options={choices} onChoose={v=>update({...build,picks:{...build.picks,[id]:v}})}/>)}
      <Pressable accessibilityRole="button" accessibilityState={{expanded:deckOpen}} onPress={()=>setDeckOpen(!deckOpen)}><Text variant="button">Change the action cards in your deck</Text></Pressable>
      {deckOpen && <><Text variant="caption">Add upgraded cards you bought, take away a Miss you trashed, or swap cards for Dark Matter.</Text>
        <View style={styles.grid}>{changeableCards.map(card=><View key={card} style={styles.step}><Text style={styles.flex}>{actionCardNames[card]}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={"Remove one "+actionCardNames[card]} disabled={!deck[card]} onPress={()=>change(card,-1)} style={[styles.button,!deck[card] && styles.off]}><Text variant="button">−</Text></Pressable>
          <Text variant="button" style={styles.count}>{deck[card] ?? 0}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={"Add one "+actionCardNames[card]} onPress={()=>change(card,1)} style={styles.button}><Text variant="button">+</Text></Pressable></View>)}</View></>}
      {(held.length>0 || Object.keys(build.changes ?? {}).length>0) && <ActionButton title="Clear build" variant="ghost" onPress={()=>update({crew:[],parts:[]})}/>}
    </SectionCard>
    {(held.length>0 || Object.keys(build.changes ?? {}).length>0) && <SectionCard title="Grade" plainTitle><View accessibilityLiveRegion="polite"><BuildReport grade={grade} lead="size"/></View>
      <Pressable accessibilityRole="button" accessibilityState={{expanded:method}} onPress={()=>setMethod(!method)}><Text variant="button">How builds are graded</Text></Pressable>
      {method && <><Text variant="caption">{buildMethod}</Text><Text variant="caption">{buildScaleText}</Text></>}</SectionCard>}
    <SectionCard title="Add cards" plainTitle>
      <SegmentedControl<CardKind> items={[{key:"Ship part",label:"Ship parts"},{key:"Crew",label:"Crew"}]} value={kind} onChange={v=>{setKind(v);setLimit(12);}}/>
      <TextInput style={styles.search} accessibilityLabel="Find a card or ability" placeholder="Find a card or ability, such as Miss" placeholderTextColor={colors.text.muted} value={search} onChangeText={v=>{setSearch(v);setLimit(12);}}/>
      {kind==="Ship part" && full && <Text>Your ship is full. Remove a part to add another.</Text>}
      <View style={styles.grid}>{list.slice(0,limit).map(card=><View key={card.id} style={styles.card}>
        <CardHoverPreview art={card.art}><CardPicture uri={card.art} label={card.name} style={styles.image}/></CardHoverPreview>
        <Text variant="button" style={styles.center}>{card.name}</Text><Text variant="caption" style={styles.center}>{cardTier(cardGrade(card.id))} tier · {card.cost}</Text>
        <Text variant="caption" style={styles.center}>{card.ability}</Text>
        <ActionButton title="Add" accessibilityLabel={"Add "+card.name} variant="secondary" disabled={kind==="Ship part" && full} onPress={()=>add(card.id)}/></View>)}</View>
      {!list.length && <Text>No cards match this search.</Text>}
      {list.length>limit && <ActionButton title="Show more cards" variant="ghost" onPress={()=>setLimit(limit+12)}/>}
    </SectionCard>
  </PageShell>;
}
const styles=StyleSheet.create({
  grid:{flexDirection:"row",flexWrap:"wrap",gap:12},card:{width:128,flexGrow:1,maxWidth:220,gap:5,alignItems:"center",padding:8,borderRadius:10,backgroundColor:colors.surface.tile},image:{width:112,height:150},center:{textAlign:"center"},
  toggle:{minHeight:44,flexDirection:"row",alignItems:"center",gap:8},box:{width:20,height:20,borderRadius:4,borderWidth:1,borderColor:colors.text.muted,alignItems:"center",justifyContent:"center"},
  checked:{backgroundColor:colors.accent.signal,borderColor:colors.accent.signal},check:{color:colors.text.onAccent,fontSize:14,lineHeight:17,fontWeight:"800"},
  step:{flexDirection:"row",alignItems:"center",width:230,flexGrow:1,maxWidth:300},flex:{flex:1,minWidth:0},button:{width:44,height:44,alignItems:"center",justifyContent:"center"},off:{opacity:0.3},count:{width:24,textAlign:"center"},
  search:{minHeight:44,borderRadius:8,borderWidth:1,borderColor:colors.border.strong,paddingHorizontal:12,color:colors.text.primary,backgroundColor:colors.surface.card},
});
