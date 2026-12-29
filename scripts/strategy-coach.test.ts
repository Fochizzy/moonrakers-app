import assert from "node:assert/strict";
import {simulatedPurchaseStages} from "../packages/analytics-contract/src/cardSimulation.ts";
import test from "node:test";
import {buildGameStrategyReview} from "../packages/analytics-contract/src/strategyCoach.ts";
import {getStrategyCharts,strategyStage,strategyOutcome,strategyTableSize} from "../packages/analytics-contract/src/strategyCharts.ts";
import type {AnalyticsRpcClient} from "../packages/analytics-contract/src/internal.ts";
import type {DecisionTurn,FlightReport,FlightRow} from "../packages/analytics-contract/src/tableFlightStatistics.ts";

function row(section:string,name:string,n:number,values:(number|null)[],card:string|null=null,cardName:string|null=null):FlightRow {
  return {section,name,n,values,card,cardName};
}
function report(rows:FlightRow[],games=1):FlightReport { return {games,complete:games,archived:0,verified:0,rows}; }
const empty=report([],0);
const engine=(section:"Game"|"Mission",actions:number,draws:number,wins:number,total:number,games:number)=>
  row("strategyEngine"+section,actions+"/"+draws,total,[actions,draws,wins,games]);

test("the selected seat's midpoint and its pre-launch parties are compared against matching cells",()=>{
  // The report alternates copy counts and whole-deck shares. Keep both in this fixture.
  const deck=Array<number|null>(23).fill(null);
  deck[0]=20;deck[13]=6;deck[14]=0.30;deck[15]=1;deck[16]=0.05;
  deck[19]=2;deck[20]=0.10;deck[21]=3;deck[22]=0.15;
  const game=report([row("deckOutcomes","Midgame / Other finishers",1,deck),engine("Game",1,2,0,1,1),engine("Mission",2,3,2,3,1),
    engine("Mission",0,0,0,1,1),row("turnStops","Actions left, no playable hand card",2,[0.5,2,4])]);
  const yours=report([engine("Mission",2,3,4,5,2),engine("Game",1,2,1,3,3)],3);
  const global=report([engine("Game",0,0,60,120,45),engine("Game",1,2,1,5,3),engine("Mission",2,3,0,24,8)],45);
  const review=buildGameStrategyReview({global,yours},game)!;
  assert.deepEqual(review.midpoint,{size:20,actions:1,draws:3});
  const fractional=[...deck];fractional[15]=0.30;
  assert.equal(buildGameStrategyReview({global,yours},report([row("deckOutcomes","Midgame / Winners",1,fractional)]))!.midpoint,undefined);
  assert.equal(review.gameMix!.cell,"1/2");assert.equal(review.gameMix!.sample.thisGame.hits,0);
  assert.equal(review.gameMix!.sample.global!.total,5);assert.equal(review.missionMixes[0]!.cell,"2/3");
  assert.equal(review.missionMixes[0]!.sample.global!.hits,0);assert.equal(review.missionMixes[1]!.sample.global,undefined);
  assert.deepEqual([review.flownWithDeck,review.failedWithDeck],[4,2]);
  assert.match(review.stopAdvice!,/2 measured stops/);
});

test("paid purchases retain their actual stage, human cohort counts, and independent bot sample",()=>{
  const id="p-b-daburu-mk1";const coverage=(s:number,n=1)=>row("strategyStageCoverage",String(s),n,[s]);
  const paid=(s:number,n:number,card=id)=>row("strategyPaid",String(s),n,[s],card);
  const game=report([coverage(0),coverage(1),paid(0,1),paid(1,2,"w-b-ada-massa"),row("armoryRefills","Traded out",1,[],"w-b-zek-zarag")]);
  const yours=report([coverage(0),paid(0,1)]),global=report([coverage(0,9),paid(0,4),coverage(1,9)],9);
  const review=buildGameStrategyReview({global,yours},game)!;
  assert.deepEqual(review.purchases.map(p=>[p.card.id,p.stage,p.count]),[[id,"Early",1],["w-b-ada-massa","Middle",2]]);
  const p=review.purchases[0]!;assert.equal(p.yours.buys,1);assert.equal(p.global.buys,4);
  assert.equal(p.global.bots,simulatedPurchaseStages["p-b-daburu-mk1/0"]![0]);assert.equal(p.global.grade,"S");assert.match(p.timing,/./);
  assert.equal(review.purchases[1]!.yours.buys,null);assert.equal(review.purchases[1]!.global.buys,0);
});

test("a contract's other failures never acquire an exact one-resource turn link",()=>{
  const turn=(n:number,note:string):DecisionTurn=>({gameId:"game",turn:n,chartTurn:n===3?2:null,card:"c-b-test",note});
  const damage=turn(3,"One damage short"),shield=turn(7,"One shield short"),mixed=turn(9,"1 shield short, 1 damage short");
  const turns=(name:string,examples:DecisionTurn[])=>({...row("missionShortfalls","2-player party / "+name,examples.length,[]),turns:examples});
  const selected=report([row("strategyShortContract","shield",1,[2],"c-b-test","Test contract"),row("strategyShortParty","2",4,[2,1]),
    turns("Shields",[mixed,shield]),turns("One unit",[shield,damage]),turns("Damage",[damage,mixed])]);
  const review=buildGameStrategyReview({global:report([row("strategyShortParty","2",7,[2,2])]),yours:empty},selected)!;
  const gap=review.gaps[0]!;assert.equal(gap.cell,"2/shield");assert.equal(gap.contracts[0]!.name,"Test contract");
  assert.deepEqual(gap.turns,[shield]);assert.deepEqual(gap.sample.thisGame,{hits:1,total:4,games:1});
  assert.equal(gap.sample.global!.hits,0);assert.equal(gap.sample.yours,undefined);
  assert.deepEqual(review.failureTurns.map(t=>t.turn),[9,7,3]);assert.equal(review.failuresMeasured,4);
  const older=buildGameStrategyReview({global:empty,yours:empty},report(selected.rows.slice(0,2)))!;
  assert.deepEqual(older.gaps[0]!.turns,[]);assert.equal(older.gaps[0]!.contracts[0]!.count,1);
});

test("missing game or recorder data never becomes advice about that person's play",()=>{
  const history={global:report([engine("Game",2,3,9,10,6)]),yours:empty};
  assert.equal(buildGameStrategyReview(history,null),null);
  assert.equal(buildGameStrategyReview(history,report([],3)),null);
  const review=buildGameStrategyReview(history,report([]))!;
  assert.equal(review.gameMix,undefined);assert.equal(review.marketRecorded,false);assert.equal(review.failuresMeasured,0);
  assert.deepEqual(review.purchases,[]);assert.deepEqual(review.gaps,[]);
});

test("coaching chart links pass the table size through to the shared RPC and reject invalid filters",async()=>{
  const observed:unknown[]=[];
  const client:AnalyticsRpcClient={async rpc<T>(name:string,args:Record<string,unknown>){observed.push([name,args]);return {data:{global:empty,yours:empty} as T,error:null};}};
  await getStrategyCharts(client,3);await getStrategyCharts(client);
  assert.deepEqual(observed,[["get_table_flight_comparison",{p_size:3}],["get_table_flight_comparison",{p_size:null}]]);
  assert.deepEqual([2,"5",6,"3x",["3"],null].map(strategyTableSize),[2,5,null,null,null,null]);
  assert.equal(strategyOutcome("mission"),"mission");assert.equal(strategyOutcome("wrong"),"game");
  assert.equal(strategyStage("Middle"),"Middle");assert.equal(strategyStage("Finish"),undefined);
});
