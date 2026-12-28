import {simulatedCardResults, simulatedGames} from "./cardSimulation.ts";
import {cardAssessments} from "./cardAssessments.ts";
import {canonicalFlightCardId, cardDecision, cardObservationIndex, flightCards, type CardKind, type FlightCard} from "./flightCardExplorer.ts";
import {getTableFlightComparison, type FlightReport} from "./tableFlightStatistics.ts";
import type {AnalyticsRpcClient} from "./internal.ts";

export const cardTiers = ["S","A","B","C","D","E","F"] as const;
export type CardTier = typeof cardTiers[number];
export type RankingScope = "global" | "yours";
export const rankingScopeLabel = {global:"Global",yours:"Yours"};
export const rankingMethod = "Starting grades weigh mission impact, action and draw efficiency, reliability, cost and setup. The simulator adds up to six points in either direction using midgame ownership and the eventual winner. Simulated comparisons need at least 12 games, and their influence fades as human evidence grows. Recorded human play compares net prestige on similar flights at the same table, stage, role and party size. Each point of human prestige difference can shift the score by 12 points, capped at 24 in either direction. The adjustment is weighted by matches/(matches + 12) and games/(games + 3). New results can raise or lower the next grade.";
export const tierGuide = "S 90+ · A 80–89.9 · B 70–79.9 · C 60–69.9 · D 50–59.9 · E 42–49.9 · F below 42. Equal scores share a rank within crew or ship parts.";
export type CardPlay = {matched:number;games:number;prestige:number|null;bought:number|null;traded:number|null;
  uses:number|null;actions:number|null;drawn:number|null;played:number|null;saved:number|null;credits:number|null;measuredTurns:number|null};
export type RankingEvidence = {global:Record<string,CardPlay>;yours:Record<string,CardPlay>};
export type RankedCard = {card:FlightCard;rank:number;tier:CardTier;score:number;base:number;adjustment:number;simulationChange:number;simulation?:SimulationEvidence;why:string;install?:string;play?:CardPlay};

export type SimulationEvidence={holders:number;games:number;wins:number;peerRate:number;ownerRate:number};
export function simulationEvidence(id:string):SimulationEvidence|undefined {
  const values=simulatedCardResults[id];
  if(!values || values[0]<=0)return;
  return {holders:values[0],games:values[1],wins:values[2],peerRate:values[3]/values[0],ownerRate:values[2]/values[0]};
}
export function simulationFinding(row:RankedCard) {
  const sim=row.simulation;
  if(!sim)return "No comparable midgame owners for this card in the "+simulatedGames.toLocaleString("en-US")+" simulated games.";
  const percent=(v:number)=>decimal(v*100)+"%";
  return "In "+sim.games+" simulated "+(sim.games===1?"game":"games")+", "+sim.wins+" of "+sim.holders+" matched midgame owners won ("+percent(sim.ownerRate)+"). Comparable opponents won "+percent(sim.peerRate)+" on average. Simulator adjustment "+signed(row.simulationChange)+".";
}
export const simulationMethod="The Table bots played "+simulatedGames.toLocaleString("en-US")+" seeded games, equally divided among two-, three-, four- and five-player tables. Each table used one bot difficulty, a ten-prestige target and a rotating mix of expansions. At the start of the middle turn, an owner was compared with opponents from the same game within one prestige who did not own that card. Bot purchasing and play influence these results.";
const decimal = (n:number) => Math.round(n*10)/10;
function signed(n:number) { return (n>0?"+":"")+n.toLocaleString("en-US",{maximumFractionDigits:2}); }
function counted(n:number,one:string,many=one+"s") { return n+" "+(n===1?one:many); }
export function cardTier(score:number):CardTier {
  if(score>=90) return "S";
  if(score>=80) return "A";
  if(score>=70) return "B";
  if(score>=60) return "C";
  if(score>=50) return "D";
  return score>=42?"E":"F";
}

export function collectCardPlay(report:FlightReport):Record<string,CardPlay> {
  const index=cardObservationIndex(report);
  const effects=new Map<string,FlightReport["rows"][number]>();
  for (const row of report.rows) {
    if(row.section!=="cardEffects") continue;
    const id=canonicalFlightCardId(row);
    if(id && (!effects.has(id) || id===row.card)) effects.set(id,row);
  }
  const recorded:Record<string,CardPlay>={};
  for(const id of new Set([...index.keys(),...effects.keys()])) {
    const obs=index.get(id),rating=obs?.rating,market=cardDecision(obs?.market),effect=effects.get(id)?.values;
    recorded[id]={matched:rating?.n ?? 0,games:rating?.values[3] ?? 0,prestige:rating?.values[1] ?? null,
      bought:market?.bought ?? null,traded:market?.traded ?? null,uses:effect?.[0] ?? null,actions:effect?.[1] ?? null,
      drawn:effect?.[2] ?? null,played:effect?.[3] ?? null,saved:effect?.[5] ?? null,credits:effect?.[6] ?? null,measuredTurns:effect?.[7] ?? null};
  }
  return recorded;
}
export async function getCardRankingEvidence(client:AnalyticsRpcClient):Promise<RankingEvidence> {
  const records=await getTableFlightComparison(client,null);
  return {global:collectCardPlay(records.global),yours:collectCardPlay(records.yours)};
}
export function rankFlightCards(kind:CardKind,evidence:Record<string,CardPlay>={}):RankedCard[] {
  const rows=flightCards.filter(card=>card.kind===kind).map(card=>{
    const assessment=cardAssessments[card.id]!,play=evidence[card.id];
    let change=0,weight=0;
    const simulation=simulationEvidence(card.id);
    if(play?.prestige!=null && play.matched>0 && play.games>0) {
      weight=play.matched/(play.matched+12)*play.games/(play.games+3);
      change=Math.max(-24,Math.min(24,play.prestige*12))*weight;
    }
    const simRaw=simulation && simulation.games>=12 ? Math.max(-1,Math.min(1,(simulation.ownerRate-simulation.peerRate)/0.25))
      *6*simulation.games/(simulation.games+40)*(1-weight) : 0;
    const withSim=decimal(Math.max(0,Math.min(100,assessment.score+simRaw)));
    const score=decimal(Math.max(0,Math.min(100,assessment.score+simRaw+change)));
    return {card,score,base:assessment.score,adjustment:decimal(score-withSim),simulationChange:decimal(withSim-assessment.score),simulation,why:assessment.reason,install:assessment.install,
      tier:cardTier(score),rank:0,play};
  }).sort((a,b)=>b.score-a.score || a.card.name.localeCompare(b.card.name,"en") || a.card.id.localeCompare(b.card.id));
  rows.forEach((row,i)=>{row.rank=i && rows[i-1]!.score===row.score?rows[i-1]!.rank:i+1;});
  return rows;
}
export function rankingStatus(row:RankedCard) {
  if(row.play?.prestige==null || !row.play.matched || !row.play.games) return row.simulation && row.simulation.games>=12?"Ability + simulator":"Ability estimate";
  return row.play.matched>=8 && row.play.games>=3 ? "Matched play" : "Early play data";
}
export function rankingExplanation(row:RankedCard) {
  const play=row.play;
  if(!play || play.prestige==null || !play.matched || !play.games) return "The starting score is "+row.base+". There is no matched human-play adjustment yet.";
  return "Starting score "+row.base+" · simulator "+signed(row.simulationChange)+" · human play adjustment "+signed(row.adjustment)+". Net prestige differed by "+signed(play.prestige)+
    " per comparable flight across "+counted(play.matched,"matched flight")+" in "+counted(play.games,"game")+".";
}
export function rankingActivity(play?:CardPlay):string[] {
  if(!play) return [];
  const result:string[]=[];
  if(play.bought!=null && play.traded!=null && play.bought+play.traded>0) result.push("In the Armory, "+play.bought+" bought, "+play.traded+" traded out.");
  if((play.uses ?? 0)>0 || (play.measuredTurns ?? 0)>0 || (play.credits ?? 0)>0) {
    const facts:string[]=[];
    if(play.uses!=null) facts.push(counted(play.uses,"ability use"));
    if((play.actions ?? 0)>0) facts.push(play.actions+" actions granted");
    if((play.drawn ?? 0)>0) facts.push((play.played ?? 0)+" of "+play.drawn+" drawn cards played");
    if((play.saved ?? 0)>0) facts.push(play.saved+" actions saved");
    if((play.credits ?? 0)>0) facts.push(play.credits+" credits earned");
    if(facts.length) result.push("Recorded benefits include "+facts.join(", ")+".");
  }
  return result;
}
export function filterRankedCards(rows:RankedCard[],tier:string,search:string) {
  const query=search.trim().toLowerCase();
  return rows.filter(row=>(tier==="All" || row.tier===tier) && (!query || row.card.name.toLowerCase().includes(query)));
}
