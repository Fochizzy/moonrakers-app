import {flightCardById, type CardKind, type FlightCard} from "./flightCardExplorer.ts";
import type {CardSimulations} from "./liveCardSimulations.ts";
import {
  gapCell, gapResources, partySizes, shareBands, stageLines, strategyData, strategyScopeData, strategyStages,
  type ContractCount, type CountSample, type Resource, type StagePoint, type StrategyData,
  type StrategyOutcome, type StrategyScopeData,
} from "./strategyCharts.ts";
import {flightSections, type DecisionTurn, type FlightComparison, type FlightReport} from "./tableFlightStatistics.ts";

export type ReviewSample = {thisGame:CountSample; yours?:CountSample; global?:CountSample};
export type ReviewedMix = {cell:string;label:string;sample:ReviewSample};
export type ReviewedPurchase = {
  key:string; card:FlightCard; stage:StagePoint["stage"]; count:number; window:string; timing:string;
  yours:StagePoint; global:StagePoint;
};
export type ReviewedGap = {cell:string; label:string; resource:Resource; party:number; sample:ReviewSample;
  contracts:ContractCount[]; turns:DecisionTurn[]};
type DeckMix = {size:number;actions:number;draws:number};
export type GameStrategyReview = {
  midpoint?:DeckMix; gameMix?:ReviewedMix; missionMixes:ReviewedMix[]; stopAdvice:string|null;
  purchases:ReviewedPurchase[]; marketRecorded:boolean; gaps:ReviewedGap[]; failuresMeasured:number;
  failedWithDeck:number; flownWithDeck:number; failureTurns:DecisionTurn[];
};

function mixReviews(game:StrategyScopeData, history:StrategyData, outcome:StrategyOutcome):ReviewedMix[] {
  return Object.entries(game.engine[outcome]).map(([cell,thisGame])=>{
    const [actions,draws]=cell.split("/").map(Number);
    return {cell,label:shareBands[actions!]+" action crew · "+shareBands[draws!]+" draw crew",
      sample:{thisGame,yours:history.yours.engine[outcome][cell],global:history.global.engine[outcome][cell]}};
  }).sort((a,b)=>b.sample.thisGame.total-a.sample.thisGame.total || a.cell.localeCompare(b.cell));
}

const deckColumns=flightSections.find(section=>section.id==="deckOutcomes")!.columns;
const deckSizeIndex=deckColumns.findIndex(column=>column.label==="Deck size");
const actionCrewIndex=deckColumns.findIndex(column=>column.label==="2+ action crew");
const drawCrewIndex=deckColumns.findIndex(column=>column.label==="2+ draw crew");

function midpointDeck(report:FlightReport):DeckMix|undefined {
  // The selected-seat report has one midpoint. Only that row contains whole-card counts for a single deck.
  const rows=report.rows.filter(r=>r.section==="deckOutcomes" && r.name.startsWith("Midgame / ") && r.n>0);
  if(rows.length!==1 || rows[0]!.n!==1) return;
  const values=rows[0]!.values;
  const size=values[deckSizeIndex],actions=values[actionCrewIndex],draws=values[drawCrewIndex];
  if(size==null || actions==null || draws==null || !Number.isInteger(size) || size<=0) return;
  if(![actions,draws].every(n=>Number.isInteger(n) && n>=0 && n<=size)) return;
  return {size,actions,draws};
}

function handAdvice(report:FlightReport):string|null {
  const stops=report.rows.filter(r=>r.section==="turnStops" && r.n>0);
  const hand=stops.find(r=>r.name==="Actions left, no playable hand card")?.n ?? 0;
  const actions=stops.find(r=>r.name==="Cards playable with one more action")?.n ?? 0;
  if(!hand && !actions) return null;
  if(hand && hand===actions) return "Your turn log shows both limits equally often. Before the next contract, check the opening hand for a draw source and an action to spend on what it finds.";
  if(hand>actions) return "You ran out of playable cards with actions left on "+hand+" measured "+(hand===1?"stop":"stops")+". For a similar deck, try playing a draw source before your last playable card.";
  return "An extra action would have enabled another card on "+actions+" measured "+(actions===1?"stop":"stops")+". Check whether playing an action-returning crew member earlier would keep that card available.";
}

function purchaseReviews(game:StrategyScopeData,history:StrategyData,live?:CardSimulations|null):ReviewedPurchase[] {
  const kinds=new Set<CardKind>();
  for(const id of Object.keys(game.purchases)) {
    const card=flightCardById.get(id);
    if(card) kinds.add(card.kind);
  }
  const purchases:ReviewedPurchase[]=[];
  for(const kind of kinds) {
    const personal=new Map(stageLines(kind,history.yours,live).map(line=>[line.card.id,line]));
    for(const line of stageLines(kind,history.global,live)) {
      const counts=game.purchases[line.card.id];
      if(!counts) continue;
      for(const [i,stage] of strategyStages.entries()) {
        const count=counts[i] ?? 0;
        if(count>0) purchases.push({key:line.card.id+"/"+stage,card:line.card,stage,count,window:line.window,timing:line.timing,
          yours:personal.get(line.card.id)!.points[i]!,global:line.points[i]!});
      }
    }
  }
  return purchases.sort((a,b)=>strategyStages.indexOf(a.stage)-strategyStages.indexOf(b.stage) || a.card.name.localeCompare(b.card.name,"en") || a.key.localeCompare(b.key));
}

const resourceRows:Record<Resource,string>={shield:"Shields",reactor:"Reactors",thruster:"Thrusters",damage:"Damage",crew:"Crew"};
export const gapAdvice:Record<Resource,string>={
  shield:"Before accepting a similar contract, name the player who can cover the last Shield and check that they have an action to play it.",
  reactor:"Ask which crew member or Reactor play will cover the last Reactor requirement before committing the party.",
  thruster:"Agree who can supply the last Thruster. Check the actions available to play it alongside the rest of the contract.",
  damage:"Count the party’s committed damage before launch, including a specific card or ability for the last point.",
  crew:"Check which player can make one more Crew play before the party spends its remaining actions.",
};

function turnKey(turn:DecisionTurn) {return JSON.stringify([turn.gameId,turn.turn,turn.card]);}
function gapReviews(report:FlightReport,game:StrategyScopeData,history:StrategyData) {
  const seen=new Map<string,DecisionTurn>();
  const byLabel=new Map<string,Set<string>>();
  for (const row of report.rows) {
    if(row.section!=="missionShortfalls") continue;
    const ids=byLabel.get(row.name) ?? new Set<string>();
    for(const turn of row.turns ?? []) {const id=turnKey(turn);seen.set(id,turn);ids.add(id);}
    byLabel.set(row.name,ids);
  }
  const failureTurns=[...seen.values()].sort((a,b)=>b.turn-a.turn || (a.card ?? "").localeCompare(b.card ?? ""));
  const gaps:ReviewedGap[]=[];
  for(const party of partySizes) for(const resource of gapResources) {
    const {sample,contracts}=gapCell(game,party,resource.key);
    if(!sample?.hits) continue;
    const prefix=party+"-player party / ";
    const oneUnit=byLabel.get(prefix+"One unit"), sameResource=byLabel.get(prefix+resourceRows[resource.key]);
    const ids=new Set(contracts.map(c=>c.id));
    // Intersect recorded turn identities. The same contract can fail for different reasons on different turns.
    const turns=failureTurns.filter(t=>t.card && ids.has(t.card) && oneUnit?.has(turnKey(t)) && sameResource?.has(turnKey(t)));
    gaps.push({cell:party+"/"+resource.key,label:party+"-player party · One "+resource.label+" short",party,resource:resource.key,
      sample:{thisGame:sample,yours:gapCell(history.yours,party,resource.key).sample,global:gapCell(history.global,party,resource.key).sample},contracts,turns});
  }
  gaps.sort((a,b)=>b.sample.thisGame.hits-a.sample.thisGame.hits || a.party-b.party);
  return {gaps,failureTurns};
}

export function buildGameStrategyReview(comparison:FlightComparison,current:FlightReport|null,live?:CardSimulations|null):GameStrategyReview|null {
  if(!current || current.games!==1) return null;
  const history=strategyData(comparison),game=strategyScopeData(current);
  const gameMix=mixReviews(game,history,"game")[0],missionMixes=mixReviews(game,history,"mission");
  const {gaps,failureTurns}=gapReviews(current,game,history);
  return {midpoint:midpointDeck(current),gameMix,missionMixes,stopAdvice:handAdvice(current),purchases:purchaseReviews(game,history,live),
    marketRecorded:game.stageGames.some(n=>n>0),gaps,failureTurns,failuresMeasured:Object.values(game.gaps).reduce((sum,row)=>sum+row.total,0),
    flownWithDeck:missionMixes.reduce((sum,row)=>sum+row.sample.thisGame.total,0),
    failedWithDeck:missionMixes.reduce((sum,row)=>sum+row.sample.thisGame.total-row.sample.thisGame.hits,0)};
}
