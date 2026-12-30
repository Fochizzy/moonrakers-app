import {simulatedCardResults, simulatedGames, simulatedPurchaseStages} from "./cardSimulation.ts";
import type {CardSimulations} from "./liveCardSimulations.ts";
import {cardAssessments,type TimingWindow} from "./cardAssessments.ts";
import {canonicalFlightCardId, cardDecision, cardObservationIndex, flightCards, type CardKind, type FlightCard} from "./flightCardExplorer.ts";
import {getTableFlightComparison, type FlightReport} from "./tableFlightStatistics.ts";
import type {AnalyticsRpcClient} from "./internal.ts";

export const cardTiers = ["S","A","B","C","D","E","F"] as const;
export type CardTier = typeof cardTiers[number];
export const rankingStages=["Overall","Early","Middle","Late"] as const;
export type RankingStage=typeof rankingStages[number];
const stageIndex={Early:0,Middle:1,Late:2} as const;
const windows:Record<TimingWindow,{label:string;changes:[number,number,number]}>={
  early:{label:"Early game",changes:[4,0,-6]},middle:{label:"Midgame",changes:[-3,4,-2]},late:{label:"Late game",changes:[-5,0,4]},
  earlyMiddle:{label:"Early to midgame",changes:[3,2,-4]},middleLate:{label:"Midgame to late game",changes:[-4,2,3]},any:{label:"Any stage",changes:[0,0,0]}
};
export const recruitmentMethod="Early, Middle and Late divide completed turns into thirds. A timing grade combines the card's recommended window (a shift of −6 to +4), comparable simulator buyers from that third, and the overall human matched-flight evidence. First-use figures from human games use the recorded first and second halves.";
type FirstUse={phase:"First half"|"Second half";bought:number;used:number;wait:number|null};
export type RankingScope = "global" | "yours";
export const rankingScopeLabel = {global:"Global",yours:"Yours"};
export const rankingMethod = "Starting grades weigh mission impact, action and draw efficiency, reliability, cost and setup. The simulator adds up to six points in either direction using midgame ownership and the eventual winner. Simulated comparisons need at least 12 games, and their influence fades as human evidence grows. Recorded human play compares net prestige on similar flights at the same table, stage, role and party size. Each point of human prestige difference can shift the score by 12 points, capped at 24 in either direction. The adjustment is weighted by matches/(matches + 12) and games/(games + 3). New results can raise or lower the next grade.";
export const tierGuide = "S 90+ · A 80–89.9 · B 70–79.9 · C 60–69.9 · D 50–59.9 · E 42–49.9 · F below 42. Equal scores share a rank within crew or ship parts.";
export type CardPlay = {matched:number;games:number;prestige:number|null;bought:number|null;traded:number|null;
  uses:number|null;actions:number|null;drawn:number|null;played:number|null;saved:number|null;credits:number|null;measuredTurns:number|null;firstUse?:FirstUse[]};
export type RankingEvidence = {global:Record<string,CardPlay>;yours:Record<string,CardPlay>};
export type MovementPeriod = "all" | "latest";
type RankMovement = {fromRank:number;fromScore:number;places:number;points:number};
export type RankedCard = {card:FlightCard;rank:number;tier:CardTier;score:number;base:number;stage:RankingStage;window:string;timing:string;timingChange:number;adjustment:number;simulationChange:number;simulation?:SimulationEvidence;why:string;install?:string;play?:CardPlay;movement?:RankMovement};

export type SimulationEvidence={holders:number;games:number;wins:number;peerRate:number;ownerRate:number};
export function simulationEvidence(id:string,stage:RankingStage="Overall",live?:CardSimulations|null):SimulationEvidence|undefined {
  const key=stage==="Overall"?id:id+"/"+stageIndex[stage];
  const base=stage==="Overall"?simulatedCardResults[key]:simulatedPurchaseStages[key];
  const latest=stage==="Overall"?live?.midgameOwners[key]:live?.firstPurchases[key];
  // Online totals are cumulative. Always combine them with the original
  // counts, so refreshing the same snapshot cannot count a game twice.
  const total=(i:number)=>(base?.[i] ?? 0)+(latest?.[i] ?? 0);
  const holders=total(0),wins=total(2);
  if(!holders)return;
  return {holders,games:total(1),wins,peerRate:total(3)/holders,ownerRate:wins/holders};
}
export function simulationFinding(row:RankedCard) {
  const sim=row.simulation;
  const group=row.stage==="Overall"?"midgame owners":row.stage==="Middle"?"midgame buyers":row.stage.toLowerCase()+"-game buyers";
  if(!sim)return "No comparable "+group+" for this card in the simulated games.";
  const percent=(v:number)=>decimal(v*100)+"%";
  return "In "+sim.games+" simulated "+(sim.games===1?"game":"games")+", "+sim.wins+" of "+sim.holders+" matched "+group+" won ("+percent(sim.ownerRate)+"). Comparable opponents won "+percent(sim.peerRate)+" on average. Simulator adjustment "+signed(row.simulationChange)+".";
}
export const simulationMethod="The bundled sample contains "+simulatedGames.toLocaleString("en-US")+" seeded games, equally divided among two-, three-, four- and five-player tables. The last 40,000 of those games and an earlier 10,000 used mixed difficulties, varied expansions and victory settings, and sampled legal purchases and destinations. A separate 5,000 played Nomad with prototype-aware bots making ordinary purchases. The original 2,000 used one difficulty per table and a ten-prestige target. Online results add self-play and both games from each paired AI comparison. Simulations cover all table sizes regardless of the recorded play filters. At the start of the middle turn, an owner was compared with opponents from the same game within one prestige who did not own that card. For a stage-specific grade, the first paid purchase is compared with players within one prestige at purchase time who did not yet own it. Purchases after anyone reaches the goal are excluded. Bot purchasing and play influence these results.";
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
  const firstUse=new Map<string,FirstUse[]>();
  for(const row of report.rows) {
    if(row.section!=="purchase" || (row.name!=="First half" && row.name!=="Second half") || !row.n)continue;
    const id=canonicalFlightCardId(row);
    if(id) {
      const list=firstUse.get(id) ?? [];
      list.push({phase:row.name,bought:row.n,used:row.values[0] ?? 0,wait:row.values[2] ?? null});
      firstUse.set(id,list);
    }
  }
  const effects=new Map<string,FlightReport["rows"][number]>();
  for (const row of report.rows) {
    if(row.section!=="cardEffects") continue;
    const id=canonicalFlightCardId(row);
    if(id && (!effects.has(id) || id===row.card)) effects.set(id,row);
  }
  const recorded:Record<string,CardPlay>={};
  for(const id of new Set([...index.keys(),...effects.keys(),...firstUse.keys()])) {
    const obs=index.get(id),rating=obs?.rating,market=cardDecision(obs?.market),effect=effects.get(id)?.values;
    recorded[id]={matched:rating?.n ?? 0,games:rating?.values[3] ?? 0,prestige:rating?.values[1] ?? null,
      bought:market?.bought ?? null,traded:market?.traded ?? null,uses:effect?.[0] ?? null,actions:effect?.[1] ?? null,
      drawn:effect?.[2] ?? null,played:effect?.[3] ?? null,saved:effect?.[5] ?? null,credits:effect?.[6] ?? null,measuredTurns:effect?.[7] ?? null,firstUse:firstUse.get(id)};
  }
  return recorded;
}
export async function getCardRankingEvidence(client:AnalyticsRpcClient,size:number|null=null):Promise<RankingEvidence> {
  const records=await getTableFlightComparison(client,size);
  return {global:collectCardPlay(records.global),yours:collectCardPlay(records.yours)};
}
function rankSnapshot(kind:CardKind,evidence:Record<string,CardPlay>,stage:RankingStage,live?:CardSimulations|null):RankedCard[] {
  const rows=flightCards.filter(card=>card.kind===kind).map(card=>{
    const assessment=cardAssessments[card.id]!,play=evidence[card.id];
    let change=0,weight=0;
    const window=windows[assessment.window];
    const timingChange=stage==="Overall"?0:window.changes[stageIndex[stage]];
    const baseline=Math.max(0,Math.min(100,assessment.score+timingChange));
    const simulation=simulationEvidence(card.id,stage,live);
    if(play?.prestige!=null && play.matched>0 && play.games>0) {
      weight=play.matched/(play.matched+12)*play.games/(play.games+3);
      change=Math.max(-24,Math.min(24,play.prestige*12))*weight;
    }
    const simRaw=simulation && simulation.games>=12 ? Math.max(-1,Math.min(1,(simulation.ownerRate-simulation.peerRate)/0.25))
      *6*simulation.games/(simulation.games+40)*(1-weight) : 0;
    const withSim=decimal(Math.max(0,Math.min(100,baseline+simRaw)));
    const score=decimal(Math.max(0,Math.min(100,baseline+simRaw+change)));
    return {card,score,base:assessment.score,stage,window:window.label,timing:assessment.timing,timingChange:baseline-assessment.score,adjustment:decimal(score-withSim),simulationChange:decimal(withSim-baseline),simulation,why:assessment.reason,install:assessment.install,
      tier:cardTier(score),rank:0,play};
  }).sort((a,b)=>b.score-a.score || a.card.name.localeCompare(b.card.name,"en") || a.card.id.localeCompare(b.card.id));
  rows.forEach((row,i)=>{row.rank=i && rows[i-1]!.score===row.score?rows[i-1]!.rank:i+1;});
  return rows;
}

// Score both complete lists with the same play evidence before filtering.
// Compare ranks by print ID, including changes caused by other cards or ties.
export function rankFlightCards(kind:CardKind,evidence:Record<string,CardPlay>={},stage:RankingStage="Overall",live?:CardSimulations|null,period:MovementPeriod="all"):RankedCard[] {
  const rows=rankSnapshot(kind,evidence,stage,live);
  if(!live?.games || (period==="latest" && !live.previous)) return rows;
  const before=rankSnapshot(kind,evidence,stage,period==="latest" ? live.previous : undefined);
  const byId=new Map(before.map(row=>[row.card.id,row]));
  for(const row of rows) {
    const prior=byId.get(row.card.id)!;
    row.movement={fromRank:prior.rank,fromScore:prior.score,places:prior.rank-row.rank,points:decimal(row.score-prior.score)};
  }
  return rows;
}

export const movementMethod="Arrows show places gained or lost among all crew or all ship parts. Since testing began compares with the original "+simulatedGames.toLocaleString("en-US")+" simulations. Latest batch compares with the start of the most recent five-minute batch. Both use the same game stage and recorded player results. A card can move when other cards change score or break a tie.";

export const rankHistoryMethod="Rank history starts with the original "+simulatedGames.toLocaleString("en-US")+" games. Each dot shows the rank at a saved test result, with better ranks higher up. Dots are evenly spaced in testing order. Recent results are saved every five minutes and older results are sampled less often. Select a dot to see the time and game count. The graph uses the selected stage and holds today’s player data constant throughout.";
export type RankPoint={rank:number;games:number;updated:number};

// One sort per checkpoint for the whole class, before search, tier or pagination.
// The arrow window never changes the timeline. Keep the same evidence and
// tie rules across snapshots so the last dot always matches the displayed rank.
export function rankCardHistory(kind:CardKind,evidence:Record<string,CardPlay>={},stage:RankingStage="Overall",live?:CardSimulations|null) {
  const series:Record<string,RankPoint[]>={};
  if(!live?.games) return series;
  function append(snapshot?:CardSimulations) {
    const games=simulatedGames+(snapshot?.games ?? 0),updated=snapshot?.updated ?? 0;
    for(const {card,rank} of rankSnapshot(kind,evidence,stage,snapshot)) {
      (series[card.id] ??= []).push({rank,games,updated});
    }
  }
  append();
  const midgameOwners={},firstPurchases={};
  for(const patch of live.history ?? []) {
    Object.assign(midgameOwners,patch.midgameOwners);
    Object.assign(firstPurchases,patch.firstPurchases);
    append({...patch,midgameOwners,firstPurchases});
  }
  if(live.previous?.games) append(live.previous);
  append(live);
  return series;
}

const dateFormat=new Intl.DateTimeFormat("en-US",{
  month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:"UTC",
});
export function rankHistoryPlot(series:RankPoint[]) {
  const ranks=series.map(point=>point.rank);
  const best=Math.min(...ranks),worst=Math.max(...ranks);
  const y=(rank:number)=>best===worst ? 41 : 12+59*(rank-best)/(worst-best);
  const axis=best===worst ? [best] : worst-best===1 ? [best,worst] : [best,Math.round((best+worst)/2),worst];
  const ticks=series.length ? axis.map(rank=>({rank,y:y(rank)})) : [];
  const points=series.map((point,i)=>{
    const time=point.updated ? dateFormat.format(point.updated)+" UTC" : "Start";
    const label="#"+point.rank+" · "+time+" · "+point.games.toLocaleString("en-US")+" games";
    return {...point,x:38+268*i/Math.max(1,series.length-1),y:y(point.rank),label};
  });
  return {points,ticks,summary:series.length ? "#"+ranks[0]+" → #"+ranks[ranks.length-1] : "",
    middleLabel:series.length+" checkpoints"};
}

export function movementBadge({movement}:RankedCard) {
  if(!movement) return "";
  const n=movement.places;
  return n>0 ? "↑ "+n : n<0 ? "↓ "+(-n) : "– 0";
}

export function movementDetail({movement,rank,score}:RankedCard) {
  if(!movement) return "";
  const {fromRank,fromScore,places,points}=movement;
  const position=places
    ? (places>0?"Up ":"Down ")+counted(Math.abs(places),"place")+" from #"+fromRank+" to #"+rank
    : "Unchanged at #"+rank;
  return position+". Score "+(points ? fromScore+" to "+score+" ("+signed(points)+")" : "unchanged at "+score)+".";
}

export function movementSummary(rows:RankedCard[],live:CardSimulations|null|undefined,period:MovementPeriod) {
  if(live===undefined) return "Checking rank changes…";
  if(live===null) return "Rank changes unavailable while live results are offline.";
  if(!live.games) return "Waiting for the first testing results.";
  if(period==="latest" && !live.previous) return "Waiting for the next batch to compare ranks.";
  const games=live.games-(period==="latest" ? live.previous!.games : 0);
  let up=0,down=0;
  for(const row of rows) {
    const places=row.movement?.places ?? 0;
    if(places>0) up++;
    if(places<0) down++;
  }
  return games.toLocaleString("en-US")+(games===1?" new game":" new games")+" · "+up+" up · "+down+" down · "+(rows.length-up-down)+" unchanged";
}
export function rankingStatus(row:RankedCard) {
  if(row.play?.prestige==null || !row.play.matched || !row.play.games) return row.simulation && row.simulation.games>=12?"Ability + simulator":"Ability estimate";
  return row.play.matched>=8 && row.play.games>=3 ? "Matched play" : "Early play data";
}
export function rankingExplanation(row:RankedCard) {
  const play=row.play;
  const start="Starting score "+row.base+(row.stage==="Overall"?"":" · timing "+signed(row.timingChange))+" · simulator "+signed(row.simulationChange);
  if(!play || play.prestige==null || !play.matched || !play.games) return start+". There is no matched human-play adjustment yet.";
  return start+" · human play adjustment "+signed(row.adjustment)+". Net prestige differed by "+signed(play.prestige)+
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
  for(const timing of play.firstUse ?? []) {
    result.push(timing.phase+" purchases reached a recorded play or activation "+timing.used+" of "+timing.bought+" times."+
      (timing.wait==null?"":" Median wait among those used was "+counted(timing.wait,"flight")+"."));
  }
  return result;
}
export function filterRankedCards(rows:RankedCard[],tier:string,search:string,movedOnly=false) {
  const query=search.trim().toLowerCase();
  return rows.filter(row=>(!movedOnly || !!row.movement?.places) &&
    (tier==="All" || row.tier===tier) && (!query || row.card.name.toLowerCase().includes(query)));
}
