import test from "node:test";
import assert from "node:assert/strict";
import {compareCards,pickCard,pickLabel} from "../packages/analytics-contract/src/cardComparison.ts";
import {rankFlightCards,type CardPlay} from "../packages/analytics-contract/src/cardRankings.ts";

const a="w-b-bill-bendo",b="w-b-ada-massa",part="p-b-daburu-mk1";
const play=(prestige:number,matched:number,games:number):CardPlay=>({prestige,matched,games,bought:3,traded:1,
  uses:null,actions:null,drawn:null,played:null,saved:null,credits:null,measuredTurns:null});
const find=(result:ReturnType<typeof compareCards>,scope:number,label:string)=>result!.scopes[scope]!.rows.find(r=>r.label===label);

test("global and your own results stay apart, and match the ranking list",()=>{
  const evidence={global:{[a]:play(1,40,10),[b]:play(-1,40,10)},yours:{[a]:play(-2,10,4),[b]:play(2,10,4)}};
  const result=compareCards([a,b],evidence)!;
  assert.deepEqual(result.scopes.map(s=>s.label),["Global","Yours"]);
  assert.deepEqual(find(result,0,"Net prestige per flight"),{label:"Net prestige per flight",values:["+1","−1"],better:0});
  assert.deepEqual(find(result,1,"Net prestige per flight")!.better,1);
  for(const [i,scope] of (["global","yours"] as const).entries()) for(const [side,id] of [a,b].entries()) {
    const row=rankFlightCards("Crew",evidence[scope]).find(r=>r.card.id===id)!;
    assert.equal(find(result,i,"Grade")!.values[side],row.tier+" · "+row.score+"/100");
    assert.ok(find(result,i,"Rank")!.values[side]!.startsWith("#"+row.rank+" of "));
  }
});
test("thin play is shown but never marked as stronger, and missing play says so",()=>{
  const result=compareCards([a,b],{global:{[a]:play(3,2,1),[b]:play(-3,40,10)},yours:{}})!;
  assert.equal(find(result,0,"Net prestige per flight")!.better,null);
  assert.equal(result.scopes[1]!.recorded,false);assert.equal(find(result,1,"Net prestige per flight"),undefined);
  assert.equal(find(compareCards([a,b],{global:{[a]:play(1,20,5)},yours:{}}),0,"Net prestige per flight")!.values[1],"No data");
});
test("a crew card and a ship part compare by grade, but their ranks are in separate lists",()=>{
  const result=compareCards([a,part],null)!;
  assert.match(find(result,0,"Rank")!.values.join("|"),/crew\|#\d+ of \d+ ship parts/);assert.equal(find(result,0,"Rank")!.better,null);
  assert.equal(compareCards([a,a],null),null);assert.equal(compareCards([a,"nope"],null),null);
});
test("choosing cards",()=>{
  assert.deepEqual(pickCard([],a),[a]);assert.deepEqual(pickCard([a],b),[a,b]);assert.deepEqual(pickCard([a,b],a),[b]);
  assert.equal(pickLabel([],a),"Compare");assert.equal(pickLabel([a],b),"Compare with Bill Bendo");assert.equal(pickLabel([a],a),"✓ Chosen to compare");
});
