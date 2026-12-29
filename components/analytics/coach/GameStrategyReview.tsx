import React,{useState} from "react";
import {StyleSheet,View} from "react-native";
import {useRouter} from "expo-router";
import {
  decisionTurnParams,graphParams,engineRules,gapAdvice,sampleDetail,strategyOutcomes,
  type DecisionTurn,type GameStrategyReview as Review,type ReviewedGap,type ReviewedPurchase,type ReviewSample,
  type StagePoint,type StrategyOutcome,
} from "@moonrakers/analytics-contract";
import {DecisionPicture} from "@/components/analytics/DecisionReport";
import {FlightPicker} from "@/components/analytics/FlightReportChart";
import ActionButton from "@/components/ui/ActionButton";
import SectionCard from "@/components/ui/SectionCard";
import SegmentedControl from "@/components/ui/SegmentedControl";
import Text from "@/components/ui/Text";
import {colors} from "@/theme/colors";

const reviewViews=[{key:"mix",label:"Deck mix"},{key:"buys",label:"Purchases"},{key:"gaps",label:"Failed missions"}] as const;
type ReviewView=typeof reviewViews[number]["key"];
type ChartTarget={chart:"engine";cell:string;outcome:StrategyOutcome}|{chart:"stages";card:string;stage:StagePoint["stage"]}|{chart:"shortfalls";cell:string};
type OpenChart=(target:ChartTarget)=>void;
const percent=(count:number,total:number)=>(count/total).toLocaleString("en-US",{style:"percent",maximumFractionDigits:1});
const counted=(n:number,one:string,many=one+"s")=>n+" "+(n===1?one:many);

function Evidence({sample,unit}:{sample:ReviewSample;unit:string}) {
  return <View style={styles.evidence}><Text><Text variant="button">This game</Text> · {sampleDetail(sample.thisGame,unit)}</Text>
    <Text><Text variant="button">Yours</Text> · {sampleDetail(sample.yours,unit)}</Text>
    <Text><Text variant="button">Global</Text> · {sampleDetail(sample.global,unit)}</Text>
    {sample.global?.games===1 && <Text variant="caption">This comparison comes from a single game.</Text>}</View>;
}

function MixReview({review,open}:{review:Review;open:OpenChart}) {
  const [outcome,setOutcome]=useState<StrategyOutcome>(review.gameMix?"game":"mission");
  const [choice,setChoice]=useState<string|null>(null);
  const mix=outcome==="game"?review.gameMix:review.missionMixes.find(m=>m.cell===choice) ?? review.missionMixes[0];
  const deck=review.midpoint;
  return <><SegmentedControl items={strategyOutcomes} value={outcome} onChange={setOutcome}/>
    {!mix ? <Text>{outcome==="game"?"No midpoint deck was recorded for your seat in this game.":"No pre-launch party decks were recorded for missions you joined in this game."}</Text> : <>
      <Text variant="sectionTitle">{outcome==="game"?"Your midpoint deck":"Your mission parties"}</Text>
      {outcome==="game" && deck && <Text>Your {deck.size}-card deck contained {counted(deck.actions,"crew card")} in the 2+ action group ({percent(deck.actions,deck.size)}) and {counted(deck.draws,"crew card")} in the 2+ draw group ({percent(deck.draws,deck.size)}).</Text>}
      {outcome==="mission" && <Text variant="caption">Each attempt uses the combined party deck just before launch. The largest sample is shown first.</Text>}
      {outcome==="mission" && review.missionMixes.length>1 ? <FlightPicker label="Recorded party mix" value={mix.cell} options={review.missionMixes.map(m=>({
        id:m.cell,label:m.label+" · "+counted(m.sample.thisGame.total,"attempt"),
      }))} onChoose={setChoice}/> : <Text variant="button">{mix.label}</Text>}
      <Text variant="caption">{engineRules}</Text>
      <Evidence sample={mix.sample} unit={outcome==="game"?"player finishes":"mission attempts"}/>
      <Text>{outcome==="game" ? review.stopAdvice ?? "On your next contract, check whether the opening hand has both a way to draw and an action left to play what you find." :
        "Before the next launch, ask who can draw into the missing requirements and who has the actions to play those cards."}</Text>
      <ActionButton title="Open this deck mix" variant="ghost" onPress={()=>open({chart:"engine",cell:mix.cell,outcome})}/>
    </>}</>;
}

function gradeLine(point:StagePoint) {
  return point.grade+" · "+point.score+"/100 · "+(point.buys==null?"No purchase sample":counted(point.buys,"paid buy"));
}
function PurchaseReview({review,open}:{review:Review;open:OpenChart}) {
  const [choice,setChoice]=useState<string|null>(null);
  const p:ReviewedPurchase|undefined=review.purchases.find(item=>item.key===choice) ?? review.purchases[0];
  if(!p) return <Text>{review.marketRecorded?"No paid crew or ship-part purchases were recorded for your seat in this game.":
    "This game has no recorded purchase stages for your seat."}</Text>;
  return <>
    {review.purchases.length>1 && <FlightPicker label="Purchase to review" value={p.key} onChoose={setChoice}
      options={review.purchases.map(item=>({id:item.key,label:item.stage+" · "+item.card.name+" × "+item.count}))}/>}
    <View style={styles.row}><DecisionPicture id={p.card.id} label={p.card.name+" card art"}/>
      <View style={styles.flex}><Text variant="sectionTitle">{p.card.name}</Text>
        <Text>You {p.card.kind==="Crew"?"recruited":"bought"} {counted(p.count,"copy","copies")} in the {p.stage.toLowerCase()} third.</Text>
        <Text variant="button">{p.card.kind==="Crew"?"Best to recruit":"Best to install"} · {p.window}</Text></View></View>
    <Text>{p.timing}</Text>
    <View style={styles.evidence}><Text variant="button">{p.stage} grade and paid purchases</Text>
      <Text>Yours · {gradeLine(p.yours)}</Text><Text>Global · {gradeLine(p.global)}</Text>
      <Text variant="caption">Grades weigh ability, matched human play and stage-specific simulation results. The simulation had {counted(p.global.bots,"matched bot buyer")} for this card in this third.</Text></View>
    <ActionButton title="Compare this card across stages" variant="ghost" onPress={()=>open({chart:"stages",card:p.card.id,stage:p.stage})}/>
  </>;
}

function RecordedTurn({turn}:{turn:DecisionTurn}) {
  const router=useRouter();
  return <View style={styles.row}><DecisionPicture id={turn.card} label="Failed contract"/>
    <View style={styles.flex}><Text>Turn {turn.turn} · {turn.note}</Text>
      <ActionButton title={"Review turn "+turn.turn} variant="ghost" onPress={()=>router.push({pathname:"/game-coach",params:decisionTurnParams(turn,"missionShortfalls")})}/></View></View>;
}

function GapReview({review,open}:{review:Review;open:OpenChart}) {
  const [choice,setChoice]=useState<string|null>(null);
  if(!review.failuresMeasured) return <Text>{review.failedWithDeck ?
    "You joined "+counted(review.failedWithDeck,"failed mission")+" with a recorded party deck. This game has no recorded final requirement gaps." :
    review.flownWithDeck ? (review.flownWithDeck===1?"The mission with a recorded party deck succeeded.":"All "+review.flownWithDeck+" missions with recorded party decks succeeded.")+" There are no measured final gaps." :
    "No failed missions with a measured final gap were recorded for your seat in this game."}</Text>;
  const selected=choice ?? review.gaps[0]?.cell ?? "all";
  const gap:ReviewedGap|undefined=review.gaps.find(g=>g.cell===selected);
  const turns=gap?gap.turns:review.failureTurns;
  return <>
    <Text>{counted(review.failuresMeasured,"failed mission")} with a recorded final gap in this game.</Text>
    {review.gaps.length>0 && <FlightPicker label="Requirement gap" value={selected} onChoose={setChoice}
      options={[...review.gaps.map(g=>({id:g.cell,label:g.label})),{id:"all",label:"All recorded gaps"}]}/>}
    {gap && <><Text variant="sectionTitle">{gap.label}</Text><Text>{gapAdvice[gap.resource]}</Text>
      <Text variant="caption">Each rate uses all measured failures at this party size.</Text><Evidence sample={gap.sample} unit="measured failures"/>
      {gap.contracts.map(c=><View style={styles.row} key={c.id}><DecisionPicture id={c.id} label={c.name}/>
        <Text style={styles.flex}>{c.name} · {counted(c.count,"failure")}</Text></View>)}
      <ActionButton title="Compare this requirement gap" variant="ghost" onPress={()=>open({chart:"shortfalls",cell:gap.cell})}/></>}
    {turns.length>0 && <><Text variant="button">Recorded turns</Text>
      {turns.map(t=><RecordedTurn key={t.gameId+"/"+t.turn+"/"+t.card} turn={t}/>)}</>}
  </>;
}

export default function GameStrategyReview({review,size,gameId,sectorSummary}:{review:Review|null;size:number|null;gameId?:string;sectorSummary?:string}) {
  const router=useRouter(),[view,setView]=useState<ReviewView>("mix");
  const open:OpenChart=target=>router.push({pathname:"/strategy-charts",params:graphParams({...target,scope:"yours",size,gameId})});
  return <SectionCard title="Strategy review" plainTitle subtitle={sectorSummary}>
    {!review ? <Text>This game has no saved Table strategy report for your seat.</Text> : <>
      <Text variant="caption">{size?size+"-player tables":"All table sizes"} · Yours and Global include this game wherever it qualifies.</Text>
      <SegmentedControl items={reviewViews} value={view} onChange={setView}/>
      {view==="mix"?<MixReview review={review} open={open}/>:view==="buys"?<PurchaseReview review={review} open={open}/>:<GapReview review={review} open={open}/>}
      <ActionButton title="See what my contracts earn" variant="ghost" onPress={()=>router.push({pathname:"/strategy-charts",params:graphParams({chart:"returns",scope:"yours",size,gameId})})}/>
      {gameId && <ActionButton title="Open this game on the radar" variant="ghost" onPress={()=>router.push({
        pathname:"/charts/[chartKey]",params:{chartKey:"radar",mode:"flights",gameId,...(size?{size:String(size)}:{})},
      })}/>}
    </>}
  </SectionCard>;
}

const styles=StyleSheet.create({
  evidence:{gap:4,paddingVertical:7,paddingLeft:10,borderLeftWidth:2,borderColor:colors.accent.signal},
  row:{flexDirection:"row",alignItems:"center",gap:10},flex:{flex:1,minWidth:0,gap:3},
});
