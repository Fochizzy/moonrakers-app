import React from "react";
import {StyleSheet,View} from "react-native";
import Svg,{Circle,Line,Polyline,Text as SvgText} from "react-native-svg";
import {
  cardPayoff,counted,distinctGames,drawText,formatShare,formatSigned,payoffPointText,payoffPosition,sampleEvidence,sampleRate,type PayoffData,type StrategyScope,
} from "@moonrakers/analytics-contract";
import Text from "@/components/ui/Text";
import {colors} from "@/theme/colors";
import {useTheme} from "@/theme";

/** How soon a purchase paid off, for each third of the game. */
export default function PayoffChart({data,scope,cardId}:{data:PayoffData;scope:StrategyScope;cardId:string}) {
  const {fonts}=useTheme();
  const payoff=cardPayoff(data,scope,cardId);
  if(!payoff) return <Text variant="caption">No recorded human purchases yet for this selection.</Text>;
  return <View style={styles.root}><Text variant="button">{payoff.passive?"Flights while installed":"First benefit after buying"}</Text>
    {payoff.passive ? payoff.stages.filter(s=>s.bought).map(s=><View key={s.stage} style={styles.stage}><Text variant="button">{s.stage} · {counted(s.bought,"purchases")} · {distinctGames(s.games)}</Text>
      <Text>{s.flights?sampleRate(s.flights)+" success · "+sampleEvidence(s.flights,"flights"):"No later flights"}</Text>
      {s.matched ? <Text variant="caption">On {counted(s.matched.total,"comparable flights")}, {sampleRate(s.matched)} succeeded with it and {formatShare(s.baseline)} without. Net prestige differed by {formatSigned(s.prestige)}.</Text>
        : !!s.flights && <Text variant="caption">No comparable flights without this part.</Text>}</View>)
      : payoff.stages.filter(s=>s.bought).map(s=>{
        const at=s.points.flatMap(p=>p.sample?[{...p,...payoffPosition(p.flight,p.sample.hits/p.sample.total)}]:[]);
        const draws=drawText(s.draws,s.bought);
        return <View key={s.stage} style={styles.stage}><Text variant="button">{s.stage} · {counted(s.bought,"purchases")} · {distinctGames(s.games)}</Text>
          <View style={styles.plot}><Svg width="100%" height="100%" viewBox="0 0 300 100" accessible={false}>
            {[0,0.5,1].map(r=><React.Fragment key={r}><Line x1={34} x2={290} y1={payoffPosition(1,r).y} y2={payoffPosition(1,r).y} stroke={colors.border.emphasis} strokeWidth={1}/>
              <SvgText fontFamily={fonts.family.sans} x={28} y={payoffPosition(1,r).y+4} textAnchor="end" fontSize={10} fill={colors.text.secondary}>{100*r+"%"}</SvgText></React.Fragment>)}
            <Polyline points={at.map(p=>p.x+","+p.y).join(" ")} fill="none" stroke={colors.accent.signal} strokeWidth={2}/>
            {at.map(p=><Circle key={p.flight} cx={p.x} cy={p.y} r={4.5} fill={colors.accent.signal}/>)}</Svg></View>
          <View style={styles.points}>{s.points.map(p=><View key={p.flight} style={styles.point}><Text variant="caption">Flight {p.flight}</Text><Text style={styles.small}>{payoffPointText(p)}</Text></View>)}</View>
          <Text variant="caption">{s.unused} unused at game end{s.removed?" · "+s.removed+" removed before use":""}</Text>
          {draws && <Text variant="caption">{draws}</Text>}</View>;
      })}</View>;
}
const styles=StyleSheet.create({root:{gap:8},stage:{gap:3,padding:8,borderRadius:8,backgroundColor:colors.surface.overlay},plot:{width:"100%",maxWidth:420,aspectRatio:3},
  points:{flexDirection:"row",maxWidth:420},point:{flex:1,alignItems:"center"},small:{fontSize:12,textAlign:"center"}});
