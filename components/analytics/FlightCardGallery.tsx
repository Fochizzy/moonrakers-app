import React, { useMemo, useState } from "react";
import { Image, Linking, Pressable, StyleSheet, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import {
  cardDecision, cardDecisionLabel, cardExampleParams, cardObservationIndex, comparisonFields, comparisonValues,
  coverCards, exampleForCard, featuredFlightCards, flightCardById, flightCards, flightCardThumbnail,
  galleryCards, toggleFlightCard, type CardExample, type CardKind, type FlightCard, type FlightComparison, type FlightReport,
} from "@moonrakers/analytics-contract";
import { desktopLayout } from "@/components/web/desktopLayout";
import ActionButton from "@/components/ui/ActionButton";
import { CardArtworkDialog } from "@/components/ui/CardArtwork";
import Text from "@/components/ui/Text";
import { colors } from "@/theme/colors";

export function FlightCardLinks({publicGuide = false}: {publicGuide?: boolean}) {
  const router = useRouter();
  return <View style={{gap:6}}><View style={s.homeLinks}>{coverCards.map(card => <Pressable key={card.id} style={s.homeLink} accessibilityRole="link"
    onPress={() => publicGuide ? void Linking.openURL("https://www.moonrakersapp.org/card-guide?kind="+(card.kind === "Crew" ? "crew" : "parts")) :
      router.push({pathname:"/flight-statistics",params:{stat:card.kind === "Crew" ? "crewMarket" : "partMarket"}})}>
    <Image accessibilityIgnoresInvertColors source={{uri:flightCardThumbnail(card.art)}} resizeMode="contain" style={s.homeImage} />
    <Text variant="button" style={s.fit}>{card.kind === "Crew" ? "Crew cards" : "Ship parts"}</Text></Pressable>)}</View><View style={s.actions}>
    <ActionButton title="Card Rankings" variant="ghost" onPress={()=>router.push("/card-rankings")}/>
    <ActionButton title="Combos" variant="ghost" onPress={()=>router.push("/combos")}/>
  </View></View>;
}
export function CoachExampleLink({ example, unavailable }: {example?: CardExample; unavailable?: boolean}) {
  const router = useRouter();
  return example ? <Pressable accessibilityRole="link" style={s.link}
    onPress={() => router.push({pathname:"/game-coach", params:cardExampleParams(example)})}>
    <Text style={s.linkText}>See an example · Turn {example.turn} · {example.action}</Text></Pressable> :
    <Text variant="caption">{unavailable ? "Recorded examples unavailable" : "No matching turn in your games"}</Text>;
}

type Props = { comparison?: FlightComparison; report?: FlightReport; examples?: CardExample[] | null; size: string; comparing: boolean };
export default function FlightCardGallery({ comparison, report, examples, size, comparing }: Props) {
  const [scope, setScope] = useState<"global" | "yours">("global");
  const [browse, setBrowse] = useState(false);
  const [kind, setKind] = useState<CardKind | "All">("All");
  const [search, setSearch] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [limit, setLimit] = useState(8);
  const [reading, setReading] = useState<FlightCard | null>(null);
  const selected = ids.map(id => flightCardById.get(id)!);
  const index = useMemo(() => cardObservationIndex(comparison?.[scope] ?? report), [comparison, scope, report]);
  const cards = useMemo(() => galleryCards(index, browse ? kind : "All", browse ? search : ""), [browse,index,kind,search]);
  const shown = browse ? cards.slice(0,limit) : featuredFlightCards(cards);
  const label = comparing ? (scope === "global" ? "Global" : "Yours") : "Your tables";
  function select(id: string) {
    if (ids.length && !ids.includes(id)) setBrowse(false);
    setIds(previous => toggleFlightCard(previous,id));
  }
  return <View style={s.panel}>
    <View style={s.heading}><Text variant="sectionTitle">Compare cards</Text><Text variant="caption">{label} · {size === "All" ? "All table sizes" : size+" players"}</Text></View>
    {shown.some(card => cardDecision(index.get(card.id)?.market)?.share != null) && <View style={s.key}>
      <View style={[s.swatch,{backgroundColor:colors.accent.signal}]} /><Text variant="caption">Bought</Text>
      <View style={[s.swatch,{backgroundColor:colors.accent.warning}]} /><Text variant="caption">Traded out</Text></View>}
    {browse && <><TextInput accessibilityLabel="Find a card" placeholder="Find a card" value={search} autoCapitalize="none"
      onChangeText={value => {setSearch(value); setLimit(8);}} style={s.search} placeholderTextColor={colors.text.muted} />
      <View style={s.actions}>{(["All","Crew","Ship part"] as const).map(value => <Pressable key={value} accessibilityRole="radio"
        accessibilityState={{checked:kind === value}} style={[s.chip,kind === value && s.selected]} onPress={() => {setKind(value);setLimit(8);}}>
        <Text variant="caption">{value}</Text></Pressable>)}</View></>}
    <View {...desktopLayout("gallery")} style={s.grid}>{shown.map(card => {
      const market = index.get(card.id)?.market, decision = cardDecision(market);
      return <View key={card.id} style={[s.tile, ids.includes(card.id) && s.selected]}>
        <Pressable style={s.tileChoice} accessibilityRole="button"
        accessibilityLabel={card.name+", "+card.kind+", compare card. "+cardDecisionLabel(market)} accessibilityState={{selected:ids.includes(card.id)}}
        onPress={() => select(card.id)}>
        <Image accessible={false} source={{uri:flightCardThumbnail(card.art)}} resizeMode="contain" style={s.art} />
        <Text style={s.kind}>{card.kind}{ids.includes(card.id) ? " · Selected" : ""}</Text><Text variant="button">{card.name}</Text>
        {decision?.share != null && <View style={s.bar}><View style={[s.bought,{width:((1-decision.share)*100+"%") as `${number}%`}]} /></View>}
        <Text variant="caption">{!report && !comparison ? card.cost : cardDecisionLabel(market)}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={"Read " + card.name}
          style={s.readButton} onPress={() => setReading(card)}><Text style={s.linkText}>Read card</Text></Pressable>
      </View>;
    })}</View>
    {!shown.length && <Text>No cards match that search.</Text>}
    <View style={s.actions}><ActionButton title={browse ? "Close gallery" : "Browse all "+flightCards.length+" cards"} variant="ghost" onPress={() => setBrowse(!browse)} />
      {browse && cards.length > limit && <ActionButton title="Show more cards" variant="ghost" onPress={() => setLimit(limit+16)} />}
      {comparing && <Pressable accessibilityRole="button" accessibilityLabel={"Compare using "+(scope === "global" ? "your results" : "Global")}
        style={s.chip} onPress={() => setScope(scope === "global" ? "yours" : "global")}><Text variant="caption">{scope === "global" ? "Use yours" : "Use global"}</Text></Pressable>}</View>
    {!selected.length ? <Text variant="caption">Select two pictures to compare their abilities and results.</Text> : <>
      <View style={s.heading}><Text variant="sectionTitle">{selected.length === 2 ? "Side-by-side comparison" : "Choose a second card"}</Text>
        <ActionButton title="Clear" variant="ghost" onPress={() => setIds([])} /></View>
      <View style={s.compareRow}>{selected.map(card => <Pressable key={card.id} accessibilityRole="button" accessibilityLabel={"View full picture of "+card.name}
        style={s.cell} onPress={() => setReading(card)}>
        <Image source={{uri:flightCardThumbnail(card.art)}} resizeMode="contain" style={s.art} /><Text variant="button">{card.name}</Text></Pressable>)}</View>
      {comparisonFields.map((field,i) => <View key={field} style={s.field}><Text variant="caption">{field}</Text>
        <View style={s.compareRow}>{selected.map(card => <Text style={s.cell} accessibilityLabel={card.name+", "+field+", "+comparisonValues(card,index.get(card.id))[i]}
          key={card.id}>{comparisonValues(card,index.get(card.id))[i]}</Text>)}</View></View>)}
      <View style={s.field}><Text variant="caption">Game Coach</Text><View style={s.compareRow}>{selected.map(card => <View key={card.id} style={s.cell}>
        <CoachExampleLink unavailable={examples === null} example={exampleForCard(examples ?? [],card.id,"catalog",comparing && scope === "yours")} /></View>)}</View></View>
    </>}
    {reading && <CardArtworkDialog title={reading.name} uri={reading.art} description={reading.ability} onClose={() => setReading(null)}>
      <Text variant="caption">{reading.kind} · {reading.cost}</Text>
    </CardArtworkDialog>}
  </View>;
}
const s = StyleSheet.create({
  tileChoice: { gap: 4 },
  readButton: { minHeight: 44, justifyContent: "center" },
  panel:{borderWidth:1,borderColor:colors.border.strong,borderRadius:12,padding:10,backgroundColor:colors.surface.card,gap:8},
  heading:{flexDirection:"row",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:6},
  grid:{flexDirection:"row",flexWrap:"wrap",justifyContent:"space-between",rowGap:8},
  tile:{width:"49%",padding:7,gap:3,borderWidth:1,borderRadius:8,borderColor:colors.border.strong,backgroundColor:colors.background.deep},
  selected:{borderColor:colors.accent.signal,backgroundColor:colors.surface.overlay},
  art:{width:"100%",height:91},kind:{fontSize:11,fontWeight:"700",color:colors.accent.signal},
  key:{flexDirection:"row",alignItems:"center",gap:5},swatch:{width:10,height:7,borderRadius:2},
  bar:{height:5,borderRadius:3,overflow:"hidden",backgroundColor:colors.accent.warning},bought:{height:5,backgroundColor:colors.accent.signal},
  actions:{flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:7},
  chip:{paddingHorizontal:10,minHeight:44,justifyContent:"center",borderWidth:1,borderRadius:7,borderColor:colors.border.strong},
  search:{minHeight:44,color:colors.text.primary,borderWidth:1,borderColor:colors.border.strong,paddingHorizontal:8,borderRadius:6},
  compareRow:{flexDirection:"row",alignItems:"flex-start",gap:8},cell:{flex:1,minWidth:0},
  field:{borderTopWidth:1,borderColor:colors.border.strong,paddingTop:6,gap:3},
  homeLinks:{flexDirection:"row",gap:8},homeLink:{flex:1,minWidth:0,flexDirection:"row",alignItems:"center",gap:6,borderWidth:1,
    borderRadius:8,borderColor:colors.border.strong,padding:4,backgroundColor:colors.surface.card},
  homeImage:{width:40,height:48},fit:{flexShrink:1},
  link:{minHeight:44,justifyContent:"center"},linkText:{color:colors.accent.signal,fontWeight:"600",textDecorationLine:"underline"},
});
