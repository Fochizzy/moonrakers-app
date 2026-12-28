import test from "node:test";
import assert from "node:assert/strict";
import {cardAssessments} from "../packages/analytics-contract/src/cardAssessments.ts";
import {flightCards} from "../packages/analytics-contract/src/flightCardExplorer.ts";
import {cardTiers,cardTier,collectCardPlay,rankingActivity,filterRankedCards,rankFlightCards,rankingExplanation,rankingStatus,simulationFinding,type CardPlay}
  from "../packages/analytics-contract/src/cardRankings.ts";
import {simulatedCardResults,simulatedPurchaseStages,simulatedGames,simulatedTableSizes} from "../packages/analytics-contract/src/cardSimulation.ts";

const id="w-b-bill-bendo";
const human=(prestige:number,matched:number,games:number):CardPlay=>({prestige,matched,games,bought:null,traded:null,
  uses:null,actions:null,drawn:null,played:null,saved:null,credits:null,measuredTurns:null});

test("all 218 catalog prints have unique strategic explanations, artwork and a rank in their class",()=>{
  const cards=[...rankFlightCards("Crew"),...rankFlightCards("Ship part")];
  assert.equal(cards.length,218);assert.equal(Object.keys(cardAssessments).length,cards.length);
  assert.equal(new Set(cards.map(x=>x.why)).size,cards.length);
  assert.equal(new Set(cards.map(x=>x.timing)).size,cards.length);
  for(const row of cards){
    assert.ok(row.rank>=1 && row.why.length>35 && row.why!==row.card.ability);
    assert.match(row.card.art,new RegExp("/"+row.card.id+"\\.webp$"));
    assert.equal(cardTier(row.score),row.tier);
  }
  assert.deepEqual([90,80,70,60,50,42,41.9].map(cardTier),[...cardTiers]);
});
test("more human evidence can move a card up or down, and filtering preserves its full-list rank",()=>{
  const result=(effect:number,n:number,g:number)=>rankFlightCards("Crew",{[id]:human(effect,n,g)}).find(x=>x.card.id===id)!;
  const early=result(2,2,1),strong=result(2,60,20),poor=result(-2,60,20);
  assert.ok(strong.adjustment>early.adjustment && poor.adjustment<0);
  assert.ok(strong.score>poor.score && strong.rank<poor.rank && strong.tier!==poor.tier);
  assert.equal(rankingStatus(early),"Early play data");assert.equal(rankingStatus(strong),"Matched play");
  assert.match(rankingExplanation(poor),/60 matched flights in 20 games/);
  const all=rankFlightCards("Crew");
  assert.deepEqual(filterRankedCards(all,"All","ada massa"),all.filter(x=>x.card.id==="w-b-ada-massa"));
  for(let i=1;i<all.length;i++) if(all[i-1]!.score===all[i]!.score)assert.equal(all[i]!.rank,all[i-1]!.rank);
});
test("offline bot games have their own denominators and never count as human results",()=>{
  assert.equal(simulatedGames,2000);assert.deepEqual([...simulatedTableSizes],[500,500,500,500]);
  for(const [id,[owners,games,wins,peerWins]] of Object.entries(simulatedCardResults)) {
    assert.ok(flightCards.some(c=>c.id===id));assert.ok(games<=owners && owners>=wins && peerWins>=0 && peerWins<=owners+1e-6);
  }
  const indexed=collectCardPlay({games:0,complete:0,archived:0,verified:0,rows:[]});assert.deepEqual(indexed,{});
  const row=rankFlightCards("Crew",indexed).find(c=>c.simulation)!;
  assert.equal(row.adjustment,0);assert.match(simulationFinding(row),/simulated/);
});

test("timing advice changes stage grades and keeps paid acquisitions distinct from simulated midgame ownership",()=>{
  const early=rankFlightCards("Ship part",{},"Early").find(c=>c.card.id==="p-b-daburu-mk1")!;
  const late=rankFlightCards("Ship part",{},"Late").find(c=>c.card.id===early.card.id)!;
  assert.equal(early.window,"Early game");assert.ok(early.timingChange>0 && late.timingChange<0 && early.score>late.score);
  assert.equal(early.simulation?.holders,simulatedPurchaseStages[early.card.id+"/0"]![0]);
  assert.match(simulationFinding(early),/early-game buyers/);
  const human=collectCardPlay({games:1,complete:1,verified:1,archived:0,rows:[
    {section:"purchase",card:"w-b-ada-massa",cardName:"Ada Massa",name:"Second half",n:2,values:[1,0.5,2,3]}
  ]});
  assert.match(rankingActivity(human["w-b-ada-massa"]).join(" "),/Second half.*1 of 2.*2 flights/);
});
