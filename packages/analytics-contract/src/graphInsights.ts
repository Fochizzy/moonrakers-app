import {canonicalFlightCardId, flightCardById, type CardKind} from "./flightCardExplorer.ts";
import {flightCardArtForId} from "./flightCardArt.ts";
import {type FlightComparison, type FlightReport, type FlightRow} from "./tableFlightStatistics.ts";
import {sampleRate, strategyTableSize, type CountSample, type StrategyScope} from "./strategyCharts.ts";
import type {AnalyticsRpcClient} from "./internal.ts";

// Models behind the association, Armory, payoff, combo and contract-return charts.
// Both apps draw these results, so a figure cannot differ between them.

type Params = Record<string,string|number|null|undefined>;
/** Keep the filters that are set. Every chart link goes through here. */
export function graphParams(params:Params):Record<string,string> {
  return Object.fromEntries(Object.entries(params).flatMap(([key,value])=>value==null || value==="" ? [] : [[key,String(value)]]));
}
function plural(n:number,unit:string) { return n===1 ? unit.replace(/(?<=sh|ch)es$|s$/,"") : unit; }
export function counted(n:number,unit:string) { return n.toLocaleString("en-US")+" "+plural(n,unit); }
export function distinctGames(n:number) { return counted(n,"distinct games"); }
export function sampleEvidence(sample:CountSample|undefined,unit="attempts") {
  return sample?.total ? sample.hits+" of "+counted(sample.total,unit)+" · "+distinctGames(sample.games) : "No observations";
}
function percent(value:number|null|undefined) {
  return value==null ? "—" : (100*value).toLocaleString("en-US",{maximumFractionDigits:1})+"%";
}
function signed(value:number|null|undefined,digits=2) {
  if(value==null) return "—";
  const text=Math.abs(value).toLocaleString("en-US",{maximumFractionDigits:digits});
  return (text==="0"?"":value>0?"+":"−")+text;
}
export const formatShare=percent, formatSigned=signed;

/* ---------- Game wins and mission success ---------- */
export type AssociationOutcome = "game"|"mission";
export const associationSorts = [{key:"game",label:"Game wins"},{key:"mission",label:"Mission success"}] as const;
export const associationCaption = "Each dot shows how closely a card’s share of the deck tracked the result. Right of zero, a larger share went with more success. Left of zero, with less. Association does not show that the card caused the result.";
export const associationMethod = "Game wins use each player’s deck at the midpoint. Mission success uses the whole party’s deck just before launch and compares only parties of the selected size. A dot needs at least 5 distinct games in which the share varied. It also needs 5 successes, 5 failures and, for advanced cards and game wins, 5 decks with and 5 without the card.";
export type AssociationReading = {
  r:number|null; games:number; varying:number; sample:number; better:number|null; worse:number|null;
  withRate:number|null; withoutRate:number|null; withCount:number; withoutCount:number;
};
export type AssociationRow = {key:string;label:string;group:"Advanced card"|"Crew actions"|"Crew card draw";art:string|null;game?:AssociationReading;mission?:AssociationReading};

const associationNames:[string,string,AssociationRow["group"],string|null][] = [
  ["Reactor +","Reactor +","Advanced card","reactorPlus"],["Reactor ×","Reactor ×","Advanced card","reactorX"],
  ["Thruster +","Thruster +","Advanced card","thrusterPlus"],["Thruster ×","Thruster ×","Advanced card","thrusterX"],
  ["Shield +","Shield +","Advanced card","shieldPlus"],["Shield ×","Shield ×","Advanced card","shieldX"],["Damage +","Damage +","Advanced card","damagePlus"],
  ["Crew with no action grant","Crew granting 0 actions","Crew actions",null],["1 action only","Crew granting 1 action","Crew actions",null],
  ["2+ actions only","Crew granting 2+ actions","Crew actions",null],["Variable action return","Crew granting variable actions","Crew actions",null],
  ["Crew without card draw","Crew drawing 0 cards","Crew card draw",null],["1 draw only","Crew drawing 1 card","Crew card draw",null],
  ["2+ draws only","Crew drawing 2+ cards","Crew card draw",null],["Variable card draw","Crew drawing variable cards","Crew card draw",null],
];
export function partyLabel(party:number) { return party===1 ? "Solo" : party+"-player party"; }
/** Party sizes 1–5 only. Anything else means "use the size with the most evidence". */
export function partySize(value:unknown):number|null {
  return /^[1-5]$/.test(String(value)) ? Number(value) : null;
}
/** The party size with the most missions, or solo before any mission is recorded. */
export function defaultParty(report?:FlightReport) {
  let best=1,most=0;
  for(const row of report?.rows ?? []) {
    if(row.section!=="missionLinks") continue;
    const party=row.name.startsWith("Solo /") ? 1 : Number(/^(\d)-player party/.exec(row.name)?.[1]);
    if(party && row.n>most) {best=party;most=row.n;}
  }
  return best;
}
function associationReading(row?:FlightRow):AssociationReading|undefined {
  if(!row?.n) return undefined;
  const [r,better,worse,,withRate,withoutRate,withCount,withoutCount,games,varying]=row.values;
  return {r:r ?? null,better:better ?? null,worse:worse ?? null,withRate:withRate ?? null,withoutRate:withoutRate ?? null,
    withCount:withCount ?? 0,withoutCount:withoutCount ?? 0,games:games ?? 0,varying:varying ?? 0,sample:row.n};
}
export function associationRows(report:FlightReport|undefined,party:number,sort:AssociationOutcome):AssociationRow[] {
  const rows=report?.rows ?? [];
  // The yield reports apply the stricter wins-and-losses rule, so they win over the general lists.
  const find=(sections:string[],name:string)=>{
    for(const section of sections) {
      const match=rows.find(row=>row.section===section && row.name===name);
      if(match) return match;
    }
    return undefined;
  };
  const prefix=party===1?"Solo":party+"-player party";
  const list=associationNames.map(([name,label,group,art])=>({key:name,label,group,art:art ? flightCardArtForId(art) : null,
    game:associationReading(find(["advancedWins","crewActionWins","crewDrawWins","winningLinks"],name)),
    mission:associationReading(find(["crewActionMissions","crewDrawMissions","missionLinks"],prefix+" / "+name))}));
  const value=(row:AssociationRow)=>row[sort]?.r ?? null;
  // Rows without a published value stay in the list, after every measured one.
  return list.map((row,index)=>({row,index})).sort((a,b)=>{
    const x=value(a.row),y=value(b.row);
    if(x===null || y===null) return x===y ? a.index-b.index : x===null ? 1 : -1;
    return y-x || a.index-b.index;
  }).map(entry=>entry.row);
}
/** Place −1…+1 on a 0–100 track. Both scopes and both outcomes share it. */
export function associationPosition(r:number) { return 50+50*Math.max(-1,Math.min(1,r)); }
export function associationText(reading?:AssociationReading) {
  if(!reading) return "No observations";
  return reading.r===null ? "Not enough evidence" : signed(reading.r);
}
export function associationEvidence(reading:AssociationReading|undefined,outcome:AssociationOutcome) {
  if(!reading) return "No observations";
  return counted(reading.sample,outcome==="game"?"player finishes":"missions")+" · "+distinctGames(reading.games)+
    (reading.varying<reading.games ? " · share varied in "+reading.varying : "");
}
export function associationDetails(row:AssociationRow,party:number) {
  return ([["game","Game wins","Winners","Other finishers"],["mission","Missions · "+partyLabel(party),"Successful missions","Failed missions"]] as const).map(([key,title,better,worse])=>({
    key,title,value:associationText(row[key]),evidence:associationEvidence(row[key],key),
    shares:[{label:better,value:percent(row[key]?.better)},{label:worse,value:percent(row[key]?.worse)}],
  }));
}

/* ---------- Armory ---------- */
export const armoryCaption = "Bought and traded out are shares of those two choices. Open a card to see what replaced it and who claimed the replacement.";
export const armoryMethod = "A trade-out clears a face-up card from the Armory. Cards taken without paying are counted separately. Cards passed between players and parts replaced on a ship appear under Owned cards.";
export type ArmoryRefill = {id:string|null;name:string;art:string|null;trades:number;trader:number;other:number;unclaimed:number;tradedAgain:number;left:number;wait:number|null;games:number};
export type ArmoryRow = {id:string;name:string;art:string|null;bought:number;traded:number;total:number;boughtRate:number|null;armoryAction:number;reputationAction:number;
  free:number;games:number|null;refills:ArmoryRefill[]};
function cardLabel(id:string|null|undefined,fallback?:string|null) {
  return (id && flightCardById.get(id)?.name) || fallback || id || "Replacement not identified";
}
export function armoryRows(report:FlightReport|undefined,kind:CardKind):ArmoryRow[] {
  const refills=new Map<string,ArmoryRefill[]>();
  for(const row of report?.rows ?? []) {
    if(row.section!=="armoryRefills" || !row.card || !row.n) continue;
    const related=row.relatedCard ?? null,[trader,other,unclaimed,again,left,wait,games]=row.values;
    const list=refills.get(row.card) ?? [];
    list.push({id:related,name:cardLabel(related),art:related ? flightCardArtForId(related) : null,trades:row.n,trader:trader ?? 0,other:other ?? 0,
      unclaimed:unclaimed ?? 0,tradedAgain:again ?? 0,left:left ?? 0,wait:wait ?? null,games:games ?? 0});
    refills.set(row.card,list);
  }
  return (report?.rows ?? []).flatMap(row=>{
    if(row.section!==(kind==="Crew"?"crewMarket":"partMarket") || !row.card) return [];
    const [bought,traded,,armoryAction,reputationAction,free,,,,,,games]=row.values;
    const total=(bought ?? 0)+(traded ?? 0),id=canonicalFlightCardId(row) ?? row.card;
    if(!total && !free) return [];
    return [{id:row.card,name:cardLabel(id,row.cardName),art:flightCardArtForId(id),bought:bought ?? 0,traded:traded ?? 0,total,boughtRate:total?(bought ?? 0)/total:null,
      armoryAction:armoryAction ?? 0,reputationAction:reputationAction ?? 0,free:free ?? 0,games:games ?? null,
      refills:(refills.get(row.card) ?? []).sort((a,b)=>Number(a.id===null)-Number(b.id===null) || b.trades-a.trades || a.name.localeCompare(b.name,"en"))}];
  }).sort((a,b)=>b.total-a.total || b.free-a.free || a.name.localeCompare(b.name,"en"));
}
export function armorySummary(row:ArmoryRow) {
  return (row.total ? "Bought "+row.bought+" · Traded out "+row.traded : "Never bought or traded out")+(row.free ? " · Taken free "+row.free : "")+
    (row.games===null ? "" : " · "+distinctGames(row.games));
}
export function refillOutcomes(refill:ArmoryRefill) {
  if(refill.id===null) return [];
  return [{key:"trader",label:"Claimed by the trader",count:refill.trader},{key:"other",label:"Claimed by another player",count:refill.other},
    {key:"again",label:"Traded out again",count:refill.tradedAgain},{key:"unclaimed",label:"Unclaimed at game end",count:refill.unclaimed},
    {key:"left",label:"Left the row another way",count:refill.left}].filter(item=>item.count>0 || item.key!=="left");
}
export type OwnedCardRow = {id:string;name:string;art:string|null;facts:{label:string;count:number}[]};
export function ownedCardRows(report:FlightReport|undefined,kind:CardKind):OwnedCardRow[] {
  return (report?.rows ?? []).flatMap(row=>{
    if(row.section!=="cardMoves" || row.name!==kind || !row.card) return [];
    const [bought,received,sent,replaced,removed,free]=row.values,id=canonicalFlightCardId(row) ?? row.card;
    const facts=[{label:"Bought",count:bought ?? 0},{label:"Received from a player",count:received ?? 0},{label:"Given to a player",count:sent ?? 0},
      ...(kind==="Ship part" ? [{label:"Replaced on ship",count:replaced ?? 0}] : []),{label:"Otherwise removed",count:removed ?? 0},{label:"Gained free",count:free ?? 0}];
    return facts.some(f=>f.count) ? [{id:row.card,name:cardLabel(id,row.cardName),art:flightCardArtForId(id),facts}] : [];
  }).sort((a,b)=>b.facts.reduce((n,f)=>n+f.count,0)-a.facts.reduce((n,f)=>n+f.count,0) || a.name.localeCompare(b.name,"en"));
}

/* ---------- Contract returns ---------- */
export const contractRoles = [{key:"Solo leader",label:"Solo leader"},{key:"Allied leader",label:"Allied leader"},{key:"Helper",label:"Helper"}] as const;
export type ContractRole = typeof contractRoles[number]["key"];
export function contractRole(value:unknown):ContractRole { return contractRoles.find(role=>role.key===value)?.key ?? "Solo leader"; }
export const contractCaption = "Each point is a contract. Farther right means it succeeded more often. Higher means more prestige per attempt after hazard losses, counting failed attempts.";
export type ContractPoint = {id:string;name:string;art:string|null;sample:CountSample|undefined;attempts:number;rate:number;net:number;paid:number|null;lost:number|null;credits:number|null};
export function contractPoints(report:FlightReport|undefined,role:ContractRole):ContractPoint[] {
  return (report?.rows ?? []).flatMap(row=>{
    const [net,credits,rate,hits,games,paid,lost]=row.values;
    if(row.section!=="net" || row.name!==role || !row.card || !row.n || net==null || rate==null) return [];
    return [{id:row.card,name:row.cardName || row.card,art:flightCardArtForId(row.card),attempts:row.n,rate,net,
      sample:hits==null || games==null ? undefined : {hits,total:row.n,games},paid:paid ?? null,lost:lost ?? null,credits:credits ?? null}];
  }).sort((a,b)=>b.attempts-a.attempts || b.net-a.net || a.name.localeCompare(b.name,"en"));
}
/** One prestige range for every role and both scopes, so switching never moves the scale. */
export function contractRange(data?:FlightComparison) {
  const values=data ? contractRoles.flatMap(role=>[...contractPoints(data.yours,role.key),...contractPoints(data.global,role.key)].map(p=>p.net)) : [];
  return {low:Math.min(0,Math.floor(Math.min(0,...values))),high:Math.max(2,Math.ceil(Math.max(0,...values)))};
}
export const contractPlot = {width:340,height:236,left:34,right:12,top:12,bottom:30} as const;
export function contractPosition(point:{rate:number;net:number},range:{low:number;high:number}) {
  const p=contractPlot;
  return {x:p.left+(p.width-p.left-p.right)*point.rate,y:p.top+(p.height-p.top-p.bottom)*(range.high-point.net)/(range.high-range.low)};
}
export type ContractCluster = {x:number;y:number;points:ContractPoint[]};
/** Contracts that would overlap share one mark, labeled with how many it holds. */
export function contractClusters(points:ContractPoint[],range:{low:number;high:number},reach=20):ContractCluster[] {
  const clusters:ContractCluster[]=[];
  for(const point of points) {
    const at=contractPosition(point,range);
    const near=clusters.find(c=>Math.hypot(c.x-at.x,c.y-at.y)<reach);
    if(near) near.points.push(point); else clusters.push({...at,points:[point]});
  }
  return clusters;
}
export function contractRate(point:ContractPoint) { return point.sample ? sampleRate(point.sample) : percent(point.rate); }
export function contractCalculation(point:ContractPoint) {
  const each=(n:number)=>n.toLocaleString("en-US",{maximumFractionDigits:2});
  return point.paid===null || point.lost===null ? "Average "+signed(point.net)+" prestige per attempt after hazard losses" :
    each(point.paid)+" prestige earned per attempt − "+each(point.lost)+" lost to hazards = "+signed(point.net)+" net";
}

/* ---------- Payoff ---------- */
type PayoffRow = {scope:StrategyScope;card:string;stage:number;passive:boolean;values:(number|null)[]};
export type PayoffData = {games:number;measured:number;rows:PayoffRow[]};
export async function getFlightPayoff(client:AnalyticsRpcClient,size:number|null):Promise<PayoffData> {
  const {data,error}=await client.rpc<PayoffData>("get_flight_payoff",{p_size:size});
  if(error || !data || !Array.isArray(data.rows)) throw new Error(error?.message || "Purchase results could not be loaded.");
  return data;
}
export const payoffStages = ["Early","Middle","Late"] as const;
export const payoffCaption = "Share of purchases with a first measured benefit by the buyer’s 1st, 2nd and 3rd later flight. A purchase counts toward a point only if its buyer kept the card for that many flights.";
export const payoffMethod = "A benefit is a recorded play, activation, action grant, draw or part earning on a mission the owner flew. A same-turn use counts as the first flight. Passive parts have no single moment of use, so they show flight results while installed instead.";
export type PayoffStage = {
  stage:typeof payoffStages[number];bought:number;games:number;
  points:{flight:number;sample:CountSample|undefined;followed:number}[]; unused:number; removed:number; draws:{drawn:number;played:number}|null;
};
export type PassiveStage = {stage:typeof payoffStages[number];bought:number;games:number;flights:CountSample|undefined;matched:CountSample|undefined;baseline:number|null;prestige:number|null};
export type CardPayoff = {passive:false;stages:PayoffStage[]}|{passive:true;stages:PassiveStage[]};
export function cardPayoff(data:PayoffData|undefined,scope:StrategyScope,cardId:string):CardPayoff|undefined {
  const matches=(data?.rows ?? []).filter(row=>row.scope===scope && (canonicalFlightCardId({section:row.card.startsWith("p-")?"parts":"crew",card:row.card,name:""}) ?? row.card)===cardId);
  if(!matches.length) return undefined;
  // A renamed card can have different text, so prefer the current printing over an alias.
  const id=matches.some(row=>row.card===cardId) ? cardId : matches[0]!.card;
  const rows=matches.filter(row=>row.card===id),values=(stage:number)=>rows.find(row=>row.stage===stage)?.values;
  if(rows[0]!.passive) return {passive:true,stages:payoffStages.map((stage,i)=>{
    const [bought,games,flights,hits,matched,matchedHits,baseline,prestige,matchedGames]=values(i) ?? [];
    return {stage,bought:bought ?? 0,games:games ?? 0,flights:flights ? {hits:hits ?? 0,total:flights,games:games ?? 0} : undefined,
      matched:matched ? {hits:matchedHits ?? 0,total:matched,games:matchedGames ?? 0} : undefined,baseline:baseline ?? null,prestige:prestige ?? null};
  })};
  return {passive:false,stages:payoffStages.map((stage,i)=>{
    const v=values(i) ?? [],drawn=v[10],played=v[11],bought=v[0] ?? 0,games=v[1] ?? 0;
    return {stage,bought,games,unused:v[8] ?? 0,removed:v[9] ?? 0,draws:drawn==null || played==null ? null : {drawn,played},
      points:[1,2,3].map(flight=>{
        const followed=v[flight*2] ?? 0;
        return {flight,followed,sample:followed ? {hits:v[flight*2+1] ?? 0,total:followed,games} : undefined};
      })};
  })};
}
export function payoffPointText(point:PayoffStage["points"][number]) {
  return point.sample ? sampleRate(point.sample)+" · "+point.sample.hits+" of "+point.followed : "No follow-up";
}
export function payoffPosition(flight:number,rate:number) { return {x:46+(flight-1)*110,y:12+76*(1-rate)}; }
export function drawText(draws:PayoffStage["draws"],bought:number) {
  if(!bought) return null;
  return draws===null ? "Cards drawn were not recorded in these games." : draws.drawn ? "Drew "+counted(draws.drawn,"cards")+", "+draws.played+" played on that mission." : null;
}

/* ---------- Combo steps ---------- */
export const comboCounts = [{key:"2",label:"2 cards"},{key:"3",label:"3 cards"},{key:"4",label:"4 cards"}] as const;
export type ComboCount = typeof comboCounts[number]["key"];
export const comboBases = [{key:"active",label:"Used together"},{key:"owned",label:"Owned together"}] as const;
export type ComboBasis = typeof comboBases[number]["key"];
export const comboStages = [{key:"0",label:"Early"},{key:"1",label:"Middle"},{key:"2",label:"Late"}] as const;
export function comboCount(value:unknown):ComboCount { return comboCounts.find(c=>c.key===value)?.key ?? "2"; }
export function comboBasis(value:unknown):ComboBasis { return value==="owned" ? "owned" : "active"; }
export function comboStage(value:unknown):number { return value==="0" || value==="2" ? Number(value) : 1; }
export const comboMethod:Record<ComboBasis,string> = {
  active:"Used together means the player played or triggered every card on the same mission. Passive parts count while installed. The comparison group used the smaller set on a mission without the added card.",
  owned:"Owned together means the player had every card before the mission, whether or not they used it. The comparison group owned the smaller set without the added card.",
};
export const comboMatching = "Both groups come from the same third of the game and the same table sizes. Game win rate counts each player once per game.";
type ComboRow = {scope:StrategyScope;cards:string[];added:string;basis:ComboBasis;size:number;values:number[]};
export type ComboData = {games:number;stage:number;combos:{cards:string[];games:number;flights:number;ownGames:number;ownFlights:number}[];passive:string[];rows:ComboRow[]};
export async function getComboSteps(client:AnalyticsRpcClient,size:number|null,stage:number):Promise<ComboData> {
  const {data,error}=await client.rpc<ComboData>("get_flight_combo_steps",{p_size:size,p_stage:stage});
  if(error || !data || !Array.isArray(data.combos) || !Array.isArray(data.rows)) throw new Error(error?.message || "Combo comparisons could not be loaded.");
  return data;
}
export type ComboCard = {id:string;name:string;art:string|null;installed:boolean};
export type ComboMeasure = {with:CountSample|undefined;without:CountSample|undefined;baseline:number|null;difference:number|null};
export type ComboStep = {key:string;base:ComboCard[];added:ComboCard;game:ComboMeasure;mission:ComboMeasure};
export type ComboGroup = {key:string;cards:ComboCard[];games:number;flights:number;steps:ComboStep[]};
function comboMeasure(rows:ComboRow[],at:number):ComboMeasure {
  const sum=(index:number,from=rows)=>from.reduce((n,row)=>n+(row.values[at+index] ?? 0),0);
  const sample=(index:number):CountSample|undefined=>sum(index+1) ? {hits:sum(index),total:sum(index+1),games:sum(index+2)} : undefined;
  // Table sizes hold different games, so their game counts add up. Only sizes with both groups are compared.
  const shared=rows.filter(row=>(row.values[at+1] ?? 0)>0 && (row.values[at+4] ?? 0)>0),weight=sum(1,shared);
  const baseline=weight ? shared.reduce((n,row)=>n+row.values[at+1]!*row.values[at+3]!/row.values[at+4]!,0)/weight : null;
  return {with:sample(0),without:sample(3),baseline,difference:baseline===null ? null : sum(0,shared)/weight-baseline};
}
export function comboGroups(data:ComboData|undefined,scope:StrategyScope,basis:ComboBasis,count:ComboCount):ComboGroup[] {
  if(!data) return [];
  const passive=new Set(data.passive);
  const card=(id:string):ComboCard=>{
    const known=canonicalFlightCardId({section:id.startsWith("p-")?"parts":"crew",card:id,name:""}) ?? id;
    return {id,name:advancedNames[id] ?? cardLabel(known,id),art:flightCardArtForId(known),installed:passive.has(id)};
  };
  const index=new Map<string,ComboRow[]>();
  for(const row of data.rows) {
    if(row.scope!==scope || row.basis!==basis) continue;
    const key=row.cards.join("+")+">"+row.added;
    index.set(key,[...(index.get(key) ?? []),row]);
  }
  return data.combos.filter(c=>c.cards.length===Number(count) && (scope==="global" || c.ownFlights>0)).map(combo=>({
    key:combo.cards.join("+"),cards:combo.cards.map(card),games:scope==="yours"?combo.ownGames:combo.games,flights:scope==="yours"?combo.ownFlights:combo.flights,
    steps:combo.cards.map(added=>{
      const rows=index.get(combo.cards.join("+")+">"+added) ?? [];
      return {key:added,base:combo.cards.filter(id=>id!==added).map(card),added:card(added),mission:comboMeasure(rows,0),game:comboMeasure(rows,6)};
    }),
  })).sort((a,b)=>b.games-a.games || b.flights-a.flights || a.key.localeCompare(b.key));
}
const advancedNames:Record<string,string> = {reactorPlus:"Reactor +",reactorX:"Reactor ×",thrusterPlus:"Thruster +",thrusterX:"Thruster ×",shieldPlus:"Shield +",shieldX:"Shield ×",damagePlus:"Damage +"};
export function comboChange(measure:ComboMeasure) {
  if(measure.difference===null) return !measure.with ? "No plays of the full set" : "No comparable group at the same table size";
  return signed(100*measure.difference,1)+" points against a matched "+percent(measure.baseline);
}

/* ---------- Your matching turns ---------- */
export type GraphTurn = {gameId:string;playedAt:string;size:number;turn:number|null;card:string|null;name:string|null;outcome:string|null;note:string|null;
  paid:number|null;lost:number|null;chartTurn:number|null};
export const graphKeys = {
  radar:(axis:string)=>"radar/"+axis,
  engine:(outcome:AssociationOutcome,cell:string)=>"engine/"+outcome+"/"+cell,
  gap:(cell:string)=>"gap/"+cell,
  contract:(card:string,role:ContractRole)=>"contract/"+card+"/"+role,
};
export async function getGraphTurns(client:AnalyticsRpcClient,size:number|null,key:string,gameId:string|null=null):Promise<GraphTurn[]> {
  const {data,error}=await client.rpc<GraphTurn[]>("get_my_graph_turns",{p_size:size,p_key:key,p_game:gameId});
  if(error || !Array.isArray(data)) throw new Error(error?.message || "Your matching turns could not be loaded.");
  return data;
}
export function graphTurnTitle(item:GraphTurn) {
  const card=item.card ? flightCardArtForId(item.card) && flightCardById.get(item.card)?.name || item.name || advancedNames[item.card] : null;
  return [item.turn===null ? null : "Turn "+item.turn,card].filter(Boolean).join(" · ") || "Midpoint deck";
}
export function graphTurnDetail(item:GraphTurn) {
  const date=new Date(item.playedAt),when=Number.isFinite(date.getTime()) ? date.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"}) : null;
  const onMission=item.turn!==null,result=item.outcome==="success" ? (onMission?"Succeeded":"Won the game") : item.outcome==="fail" ? (onMission?"Failed":"Did not win") : null;
  const prestige=item.paid===null ? null : item.lost===null ? item.paid+" prestige earned" : item.paid+" earned − "+item.lost+" lost to hazards";
  return [when,item.size+" players",result,item.note,prestige].filter(Boolean).join(" · ");
}
/** Open Game Coach on the matching game and turn, keeping the chart's table size. */
export function graphTurnParams(item:GraphTurn,size:number|null) {
  return graphParams({view:"strategy",gameId:item.gameId,size:strategyTableSize(size),flightTurn:item.turn,chartStep:item.chartTurn});
}
export function graphTurnSummary(items:GraphTurn[]) {
  if(!items.length) return "None of your recorded games match.";
  const missions=items.every(item=>item.turn!==null && item.outcome!==null),games=new Set(items.map(item=>item.gameId)).size;
  if(!missions) return counted(items.length,"matches")+" · "+distinctGames(games);
  const sample={hits:items.filter(item=>item.outcome==="success").length,total:items.length,games};
  return sampleRate(sample)+" · "+sampleEvidence(sample);
}

