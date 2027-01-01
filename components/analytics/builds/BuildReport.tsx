import React from "react";
import {StyleSheet,View} from "react-native";
import {actionCardNames,type BuildGrade} from "@moonrakers/analytics-contract";
import Text from "@/components/ui/Text";
import {colors} from "@/theme/colors";

/** The letter, and how the build compares. */
export function BuildScore({grade,lead}:{grade:BuildGrade;lead:"size"|"finished"}) {
  const main=grade[lead],beats={size:"Beats "+grade.size.percent+"% of builds with as many cards.",finished:"Beats "+grade.finished.percent+"% of finished builds."};
  return <View style={styles.score}>
    <View style={styles.badge}><Text style={styles.letter} accessibilityLabel={"Grade "+main.tier}>{main.tier}</Text><Text variant="caption">{main.score}/100</Text></View>
    <View style={styles.flex}><Text variant="button">{beats[lead]}</Text><Text variant="caption">{beats[lead==="size"?"finished":"size"]}</Text></View>
  </View>;
}
/** Why the build earned its grade, balance problems first. */
export default function BuildReport({grade,lead}:{grade:BuildGrade;lead:"size"|"finished"}) {
  return <View style={styles.stack}>
    <BuildScore grade={grade} lead={lead}/>
    <View style={styles.block}><Text variant="sectionTitle" accessibilityRole="header">Balance</Text>
      {grade.problems.map(p=><View key={p.title} style={styles.problem}><Text variant="button">{p.title}</Text><Text>{p.text}</Text></View>)}
      {!grade.problems.length && <Text>No balance problems found.</Text>}
      {grade.strengths.map(text=><View key={text} style={styles.strength}><Text>{text}</Text></View>)}
    </View>
    {grade.ideas.length>0 && <View style={styles.block}><Text variant="sectionTitle" accessibilityRole="header">What would help</Text>{grade.ideas.map(text=><Text key={text}>{text}</Text>)}</View>}
    {grade.soreila && <View style={styles.block}><Text variant="sectionTitle" accessibilityRole="header">Soreila</Text>{grade.soreila.map(text=><Text key={text}>{text}</Text>)}</View>}
    <View style={styles.block}><Text variant="sectionTitle" accessibilityRole="header">By the numbers</Text>
      {grade.facts.map(f=><View key={f.label} style={styles.fact}><Text style={styles.flex}>{f.label}</Text><Text variant="button">{f.value}</Text><Text variant="caption" style={styles.typical}>typical {f.typical}</Text></View>)}
      <Text variant="caption">Deck: {grade.deck.map(c=>c.count+" "+(actionCardNames[c.card] ?? c.card)).join(", ")}</Text>
    </View>
  </View>;
}
const styles=StyleSheet.create({
  stack:{gap:12},flex:{flex:1,minWidth:0},block:{gap:8},
  score:{flexDirection:"row",alignItems:"center",gap:14},badge:{width:84,paddingVertical:8,alignItems:"center",borderRadius:12,borderWidth:1,borderColor:colors.accent.signal,backgroundColor:colors.accent.signalSoft},
  letter:{fontSize:34,lineHeight:40,fontWeight:"800",color:colors.accent.signal},
  problem:{gap:3,paddingLeft:10,borderLeftWidth:3,borderColor:colors.accent.warning},strength:{paddingLeft:10,borderLeftWidth:3,borderColor:colors.accent.signal},
  fact:{flexDirection:"row",alignItems:"center",gap:10},typical:{width:92,textAlign:"right"},
});
