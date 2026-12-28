import React,{useMemo,useState} from "react";
import {Pressable,StyleSheet,TextInput,View} from "react-native";
import {armoryCaption,armoryMethod,armoryRows,armorySummary,distinctGames,formatShare,ownedCardRows,refillOutcomes,type CardKind,type FlightReport} from "@moonrakers/analytics-contract";
import ActionButton from "@/components/ui/ActionButton";
import {CardPicture} from "@/components/ui/CardArtwork";
import SegmentedControl from "@/components/ui/SegmentedControl";
import Text from "@/components/ui/Text";
import {colors} from "@/theme/colors";

const page=8;
export default function ArmoryTrades({report,initialCard}:{report?:FlightReport;initialCard?:string}) {
  const [kind,setKind]=useState<CardKind>(initialCard?.startsWith("p-")?"Ship part":"Crew"),[view,setView]=useState<"row"|"owned">("row");
  const [search,setSearch]=useState(""),[limit,setLimit]=useState(page),[open,setOpen]=useState<string|null>(initialCard ?? null);
  const market=useMemo(()=>armoryRows(report,kind),[report,kind]),owned=useMemo(()=>ownedCardRows(report,kind),[report,kind]);
  const match=(row:{name:string})=>row.name.toLowerCase().includes(search.trim().toLowerCase());
  const rows=market.filter(match),cards=owned.filter(match),count=view==="row"?rows.length:cards.length;
  function follow(id:string) {
    const next=market.find(row=>row.id===id);
    if(next) {setSearch(next.name);setOpen(id);} else {setKind(id.startsWith("p-")?"Ship part":"Crew");setSearch("");setOpen(id);setLimit(200);}
  }
  return <><Text variant="sectionTitle" accessibilityRole="header">Bought or traded out of the Armory</Text><Text variant="caption">{armoryCaption}</Text>
    <SegmentedControl<CardKind> items={[{key:"Crew",label:"Crew"},{key:"Ship part",label:"Ship parts"}]} value={kind} onChange={v=>{setKind(v);setSearch("");setLimit(page);}}/>
    <SegmentedControl items={[{key:"row",label:"Armory row"},{key:"owned",label:"Owned cards"}] as const} value={view} onChange={v=>{setView(v);setLimit(page);}}/>
    <TextInput accessibilityLabel="Find a card" placeholder="Find a card" placeholderTextColor={colors.text.muted} style={styles.search} value={search} onChangeText={v=>{setSearch(v);setLimit(page);}}/>
    {view==="row" && <View style={styles.legend}><View style={[styles.swatch,styles.bought]}/><Text variant="caption">Bought</Text><View style={[styles.swatch,styles.traded]}/><Text variant="caption">Traded out</Text></View>}
    {view==="row" ? rows.slice(0,limit).map(row=>{
      const expanded=open===row.id;
      return <View key={row.id} style={styles.row}><Pressable accessibilityRole="button" accessibilityState={{expanded}} accessibilityLabel={row.name+". "+armorySummary(row)} style={styles.head}
        onPress={()=>setOpen(expanded?null:row.id)}>{row.art && <CardPicture uri={row.art} label={row.name} style={styles.art}/>}
        <View style={styles.flex}><View style={styles.line}><Text variant="button" style={styles.flex}>{row.name}</Text><Text aria-hidden variant="caption">{expanded?"−":"+"}</Text></View>
          {row.boughtRate!==null && <><View style={styles.bar}>{row.bought>0 && <View style={[styles.bought,{flex:row.bought}]}/>}{row.traded>0 && <View style={[styles.traded,{flex:row.traded}]}/>}</View>
            <View style={styles.line}><Text variant="caption" style={styles.flex}>{formatShare(row.boughtRate)} bought</Text><Text variant="caption">{formatShare(1-row.boughtRate)} traded out</Text></View></>}
          <Text variant="caption">{armorySummary(row)}</Text></View></Pressable>
        {expanded && <View style={styles.detail}><Text variant="button">What replaced it</Text>
          {!!row.traded && <Text variant="caption">Traded out by an Armory action {row.armoryAction} times and by a Reputation action {row.reputationAction} times.</Text>}
          {!row.refills.length && <Text>{row.traded?"No replacement has been identified for these trade-outs.":"This card has not been traded out."}</Text>}
          {row.refills.map(refill=><View key={refill.id ?? "unknown"} style={styles.refill}><View style={styles.head}>{refill.art && <CardPicture uri={refill.art} label={refill.name} style={styles.smallArt}/>}
            <View style={styles.flex}><Text variant="button">{refill.name}</Text><Text variant="caption">{refill.trades} {refill.trades===1?"trade-out":"trade-outs"} · {distinctGames(refill.games)}</Text>
              {refillOutcomes(refill).map(o=><Text key={o.key}>{o.count} · {o.label}</Text>)}
              {refill.wait!==null && <Text variant="caption">Median {refill.wait} {refill.wait===1?"turn":"turns"} on display</Text>}</View></View>
            {!!refill.id && <ActionButton title={"Follow "+refill.name} variant="ghost" onPress={()=>follow(refill.id!)}/>}</View>)}</View>}</View>;
    }) : cards.slice(0,limit).map(row=><View key={row.id} style={[styles.row,styles.head]}>{row.art && <CardPicture uri={row.art} label={row.name} style={styles.art}/>}
      <View style={styles.flex}><Text variant="button">{row.name}</Text>{row.facts.map(f=><Text key={f.label} variant="caption">{f.count} · {f.label}</Text>)}</View></View>)}
    {!count && <Text>{search?"No cards match that search.":"No Armory choices have been recorded for this selection."}</Text>}
    {count>limit && <ActionButton title="Show more cards" variant="ghost" onPress={()=>setLimit(n=>n+page)}/>}
    <Text variant="caption">{armoryMethod}</Text></>;
}
const styles=StyleSheet.create({
  flex:{flex:1,minWidth:0},search:{borderColor:colors.border.strong,borderWidth:1,borderRadius:6,color:colors.text.primary,minHeight:44,paddingHorizontal:10},
  legend:{flexDirection:"row",alignItems:"center",gap:6},swatch:{width:12,height:12,borderRadius:2},bought:{backgroundColor:colors.accent.signal},
  traded:{borderWidth:2,borderColor:colors.accent.warning},row:{borderTopWidth:1,borderColor:colors.border.strong,paddingVertical:8,gap:8},
  head:{flexDirection:"row",gap:10,alignItems:"flex-start",minHeight:44},art:{width:54,height:68},smallArt:{width:40,height:50},line:{flexDirection:"row",gap:8},
  bar:{flexDirection:"row",height:12,gap:2,borderRadius:3,overflow:"hidden",marginVertical:4},detail:{padding:10,borderRadius:8,gap:8,backgroundColor:colors.surface.overlay},refill:{gap:4},
});
