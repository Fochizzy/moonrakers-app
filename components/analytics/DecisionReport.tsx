import React, {useMemo,useState} from "react";
import {Image, Linking, Pressable, StyleSheet, TextInput, View} from "react-native";
import {useRouter} from "expo-router";
import {
  decisionAbility, decisionArt, decisionFigure, decisionFinding, decisionPairs, decisionSample, decisionTurnParams,
  flightCardThumbnail, type FlightRow, type FlightSection,
} from "@moonrakers/analytics-contract";
import ActionButton from "@/components/ui/ActionButton";
import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import {colors} from "@/theme/colors";
import {FlightPicker} from "./FlightReportChart";

export function DecisionPicture({id,label}: {id?:string|null;label:string}) {
  const art=decisionArt(id);
  return art ? <Pressable accessibilityRole="link" accessibilityLabel={"View "+label} onPress={()=>{void Linking.openURL(art);}}>
    <Image source={{uri:flightCardThumbnail(art)}} accessibilityLabel={label} resizeMode="contain" style={styles.picture}/>
  </Pressable> : null;
}

export default function DecisionReport({section,rows,comparing}: {section:FlightSection;rows:FlightRow[];comparing:boolean}) {
  const router=useRouter();
  const [metric,setMetric]=useState(0);
  const [query,setQuery]=useState("");
  const [limit,setLimit]=useState(6);
  const [opened,setOpened]=useState<string|null>(null);
  const pairs=useMemo(()=>decisionPairs(rows,query),[rows,query]);
  const groups=comparing ? ["yours","global"] as const : ["tables"] as const;
  const labels={yours:"Yours",global:"Global",tables:"Your tables"};
  const maximum=section.columns[metric]!.format==="percent" ? 1 :
    pairs.reduce((high,pair)=>Math.max(high,...groups.map(g=>pair[g]?.values[metric] ?? 0)),1);
  return <SectionCard title={section.title} plainTitle>
    <FlightPicker label="Measure" value={String(metric)} onChoose={id=>setMetric(Number(id))}
      options={section.columns.map((c,i)=>({id:String(i),label:c.label}))}/>
    {(rows.length>6 || query!=="") && <TextInput style={styles.search} accessibilityLabel="Find a breakdown"
      placeholder="Find a breakdown" placeholderTextColor={colors.text.muted} value={query} onChangeText={v=>{setQuery(v);setLimit(6);}}/>}
    {pairs.slice(0,limit).map(pair=>{
      const turns=(pair.yours ?? pair.tables)?.turns ?? [];
      const primary=pair.row.card ?? turns[0]?.card;
      const ability=decisionAbility(pair.row), open=opened===pair.key;
      return <View key={pair.key} style={styles.item}>
        <View style={styles.head}>
          <DecisionPicture id={primary} label={pair.row.cardName || (pair.row.card ? pair.title : "Contract from a recorded turn")}/>
          {pair.row.relatedCard && <><Text>→</Text><DecisionPicture id={pair.row.relatedCard} label={pair.row.name}/></>}
          <Text variant="button" style={styles.flex}>{pair.title}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityState={{expanded:open}} accessibilityLabel={"Figures and turns for "+pair.title}
          onPress={()=>setOpened(open ? null : pair.key)}>
          <View style={styles.scopes}>{groups.map(g=>{
            const row=pair[g],value=row?.values[metric];
            return <View key={g} style={styles.scope}><Text variant="caption">{labels[g]}</Text>
              <Text variant="sectionTitle">{decisionFigure(row,section,metric)}</Text>
              {value!=null && <View style={styles.track}><View style={{height:6,width:(String(100*value/maximum)+"%") as `${number}%`,
                backgroundColor:g==="global"?colors.accent.warning:colors.accent.signal}}/></View>}
              <Text variant="caption">{row ? decisionSample(row,section) : "No observations"}</Text>
            </View>;
          })}</View><Text variant="caption">{open?"Hide figures and turns":"Figures and recorded turns"}</Text>
        </Pressable>
        {section.id!=="turnStops" && section.id!=="missionShortfalls" && groups.map(g=>pair[g]?.n ? <Text key={g} variant="caption">
          {labels[g]} · {decisionFinding(pair[g]!,section)}</Text> : null)}
        {open && <View style={styles.detail}>
          {ability && <Text>{ability}</Text>}
          {section.columns.map((c,i)=><View key={c.label}><Text variant="button">{c.label}</Text>
            <Text variant="caption">{groups.map(g=>labels[g]+" "+decisionFigure(pair[g],section,i)).join(" · ")}</Text></View>)}
          {turns.map((turn,i)=><View key={turn.gameId+"/"+turn.turn+"/"+i} style={styles.head}>
            {turn.card!==primary && <DecisionPicture id={turn.card} label="Card from this turn"/>}
            <View style={styles.flex}><Text>Turn {turn.turn} · {turn.note}</Text>
              <ActionButton title="View this turn" variant="ghost" onPress={()=>router.push({pathname:"/game-coach",params:decisionTurnParams(turn,section.id)})}/>
            </View></View>)}
        </View>}
      </View>;
    })}
    {!pairs.length && <Text>No matching breakdowns.</Text>}
    {pairs.length>limit && <ActionButton title="Show more breakdowns" variant="ghost" onPress={()=>setLimit(limit+6)} />}
  </SectionCard>;
}

const styles=StyleSheet.create({
  item:{paddingVertical:10,borderTopWidth:1,borderColor:colors.border.subtle,gap:8},
  head:{flexDirection:"row",alignItems:"center",gap:8},flex:{flex:1,minWidth:0},
  picture:{width:62,height:78},scopes:{flexDirection:"row",gap:12},scope:{flex:1,minWidth:0,gap:3},
  track:{height:6,backgroundColor:colors.surface.elevated,overflow:"hidden",borderRadius:3},
  detail:{gap:9,padding:9,backgroundColor:colors.surface.overlay,borderRadius:6},
  search:{borderWidth:1,borderColor:colors.border.strong,borderRadius:6,color:colors.text.primary,padding:8},
});
