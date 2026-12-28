import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import test from "node:test";
import {
  armoryRows,armorySummary,associationDetails,associationPosition,associationRows,associationText,cardPayoff,comboChange,comboGroups,contractCalculation,contractClusters,
  contractPoints,contractPosition,contractRange,contractRate,defaultParty,distinctGames,getGraphTurns,graphKeys,graphParams,graphTurnDetail,graphTurnParams,graphTurnSummary,ownedCardRows,
  partySize,payoffPointText,refillOutcomes,sampleEvidence,type ComboData,type GraphTurn,type PayoffData,
} from "../packages/analytics-contract/src/graphInsights.ts";
import {bandText,defaultTimelineMission,timelineLateEvents,timelineMissions,timelineScale,type DeckTimeline} from "../packages/analytics-contract/src/deckTimeline.ts";
import {sampleRate,strategyView} from "../packages/analytics-contract/src/strategyCharts.ts";
import type {FlightReport,FlightRow} from "../packages/analytics-contract/src/tableFlightStatistics.ts";

type Values=FlightRow["values"];
function row(section:string,name:string,n:number,values:Values,card:string|null=null,relatedCard:string|null=null):FlightRow {
  return {section,name,n,values,card,cardName:null,relatedCard};
}
function report(rows:FlightRow[]):FlightReport { return {games:1,complete:1,archived:0,verified:0,rows}; }

test("six of seven missions in one game reads 85.7%, 6 of 7 attempts and 1 distinct game",()=>{
  const sixOfSeven=report([row("net","Solo leader",7,[11/7,6/7,6/7,6,1,12/7,1/7],"c-graph")]);
  const [point]=contractPoints(sixOfSeven,"Solo leader");
  assert.ok(point);
  assert.equal(contractRate(point),"85.7%");
  assert.equal(sampleEvidence(point.sample),"6 of 7 attempts · 1 distinct game");
  assert.equal(contractCalculation(point),"1.71 prestige earned per attempt − 0.14 lost to hazards = +1.57 net");
  assert.deepEqual(contractPoints(sixOfSeven,"Helper"),[]);
  const turns:GraphTurn[]=Array.from({length:7},(_,i)=>({gameId:"g1",playedAt:"2026-12-28T00:00:00Z",size:3,turn:i+1,card:"c-graph",name:"Graph",outcome:i?"success":"fail",note:null,paid:2,lost:0,chartTurn:null}));
  assert.equal(graphTurnSummary(turns),"85.7% · 6 of 7 attempts · 1 distinct game");
});
test("contract points share one scale across roles and scopes, and overlaps stay reachable",()=>{
  const a=report([row("net","Solo leader",4,[1,1,0.5,2,2,1,0],"c-a"),row("net","Solo leader",2,[1.02,1,0.51,1,2,1,0],"c-b"),row("net","Helper",3,[-2.4,0,0,0,3,0,2.4],"c-c")]);
  const b=report([row("net","Solo leader",1,[3.2,0,1,1,1,3.2,0],"c-d")]);
  const range=contractRange({yours:a,global:b});
  assert.deepEqual(range,{low:-3,high:4});
  const points=contractPoints(a,"Solo leader");
  assert.equal(contractClusters(points,range)[0]?.points.length,2);
  assert.ok(contractPosition({rate:1,net:0},range).x>contractPosition({rate:0,net:0},range).x);
  assert.ok(contractPosition({rate:0,net:2},range).y<contractPosition({rate:0,net:0},range).y);
  const failed=contractPoints(a,"Helper")[0]!;
  assert.equal(contractRate(failed),"0%"); // measured zero, not missing
  // An older report without counts still plots, and says nothing it does not know.
  const old=contractPoints(report([row("net","Helper",3,[1,0,0.5],"c-e")]),"Helper")[0]!;
  assert.equal(old.sample,undefined);assert.equal(sampleEvidence(old.sample),"No observations");
});
test("associations keep missing evidence apart from zero and match party size",()=>{
  const data=report([
    row("advancedWins","Reactor +",14,[0.4,0.12,0.02,1,1,0,7,7,7,7]),row("advancedWins","Shield +",14,[null,0,0,0,null,0.5,0,14,7,0]),
    row("crewActionWins","2+ actions only",14,[-0.6,0.05,0.1,1,0,1,6,8,7,6,7,7,6]),
    row("missionLinks","Solo / Reactor +",20,[0,0.1,0.1,1,0.5,0.5,10,10,6,6]),row("missionLinks","3-player party / Reactor +",40,[-0.3,0.1,0.2,1,0.5,0.5,20,20,9,9]),
    row("missionLinks","Solo / 2+ actions only",20,[0.9,0,0,0,0,0,0,0,6,6]),row("crewActionMissions","Solo / 2+ actions only",20,[null,0.1,0.1,1,0.5,0.5,10,10,6,3,3,17,3]),
  ]);
  assert.equal(defaultParty(data),3);assert.equal(defaultParty(undefined),1);
  assert.equal(partySize("6"),null);assert.equal(partySize("2"),2);
  const solo=associationRows(data,1,"game"),reactor=solo.find(r=>r.key==="Reactor +")!;
  assert.equal(solo[0]?.key,"Reactor +");assert.equal(solo[1]?.key,"2+ actions only");
  assert.equal(associationText(reactor.mission),"0");
  assert.equal(associationText(solo.find(r=>r.key==="Shield +")!.game),"Not enough evidence");
  assert.equal(associationText(solo.find(r=>r.key==="Damage +")!.game),"No observations");
  // The stricter crew report wins over the general list.
  assert.equal(solo.find(r=>r.key==="2+ actions only")!.mission?.r,null);
  assert.equal(associationRows(data,3,"mission").find(r=>r.key==="Reactor +")!.mission?.r,-0.3);
  assert.equal(associationRows(data,2,"mission").find(r=>r.key==="Reactor +")!.mission,undefined);
  assert.deepEqual([associationPosition(-1),associationPosition(0),associationPosition(2)],[0,50,100]);
  const detail=associationDetails(reactor,1);
  assert.deepEqual(detail[0]?.shares,[{label:"Winners",value:"12%"},{label:"Other finishers",value:"2%"}]);
  assert.equal(detail[1]?.evidence,"20 missions · 6 distinct games");
  assert.equal(solo.filter(r=>r.key.startsWith("Variable")).length,2);
});
test("Armory rows follow the replacement and leave transfers to owned cards",()=>{
  const data=report([
    row("crewMarket","",4,[1,3,0.75,2,1,2,3,1,0.33,2,0.66,2],"w-b-ada-massa"),row("crewMarket","",0,[0,0,null,0,0,1,1,0,0,0,0,1],"w-ov-io-mk8"),
    row("partMarket","",2,[2,0,0,0,0,0,2,2,1,0,0,1],"p-b-daburu-mk1"),
    row("armoryRefills","x",2,[1,0,0,1,0,1,2],"w-b-ada-massa","w-b-sella-pelleon"),row("armoryRefills","Replacement unknown",1,[0,0,0,0,0,null,1],"w-b-ada-massa"),
    row("cardMoves","Ship part",2,[2,0,1,1,0,0],"p-b-daburu-mk1"),row("cardMoves","Crew",1,[1,1,0,0,0,0],"w-b-ada-massa"),
  ]);
  const [ada,free]=armoryRows(data,"Crew");
  assert.equal(ada?.boughtRate,0.25);assert.equal(armorySummary(ada!),"Bought 1 · Traded out 3 · Taken free 2 · 2 distinct games");
  assert.equal(free?.boughtRate,null);assert.equal(armorySummary(free!),"Never bought or traded out · Taken free 1 · 1 distinct game");
  assert.equal(ada?.refills[0]?.id,"w-b-sella-pelleon");
  assert.deepEqual(refillOutcomes(ada!.refills[0]!).map(o=>o.count),[1,0,1,0]);
  assert.equal(ada?.refills[1]?.name,"Replacement not identified");assert.deepEqual(refillOutcomes(ada!.refills[1]!),[]);
  assert.equal(armoryRows(data,"Ship part").length,1);
  assert.ok(ownedCardRows(data,"Ship part")[0]?.facts.some(f=>f.label==="Replaced on ship" && f.count===1));
  assert.ok(ownedCardRows(data,"Crew")[0]?.facts.every(f=>f.label!=="Replaced on ship"));
});
test("payoff points drop purchases without follow-up and separate zero from unrecorded draws",()=>{
  const data:PayoffData={games:2,measured:1,rows:[
    {scope:"global",card:"w-b-sella-pelleon",stage:0,passive:false,values:[4,2,4,0,2,1,1,1,1,1,3,0]},
    {scope:"global",card:"w-b-sella-pelleon",stage:2,passive:false,values:[1,1,0,0,0,0,0,0,1,0,null,null]},
    {scope:"global",card:"p-b-daburu-mk1",stage:1,passive:true,values:[1,1,7,6,3,3,0.5,0.4,1]}]};
  const crew=cardPayoff(data,"global","w-b-sella-pelleon");
  assert.ok(crew && !crew.passive);
  assert.deepEqual(crew.stages[0]?.points.map(payoffPointText),["0% · 0 of 4","50% · 1 of 2","100% · 1 of 1"]);
  assert.deepEqual(crew.stages[2]?.points.map(payoffPointText),["No follow-up","No follow-up","No follow-up"]);
  assert.deepEqual(crew.stages[0]?.draws,{drawn:3,played:0});assert.equal(crew.stages[2]?.draws,null);
  assert.equal(crew.stages[1]?.bought,0);assert.equal(crew.stages[2]?.unused,1);
  const part=cardPayoff(data,"global","p-b-daburu-mk1");
  assert.ok(part?.passive);assert.equal(sampleRate(part.stages[1]?.flights),"85.7%");assert.equal(part.stages[1]?.baseline,0.5);
  assert.equal(cardPayoff(data,"yours","w-b-sella-pelleon"),undefined);
});
test("combo comparisons only match table sizes that have both groups",()=>{
  const pair=["w-b-ada-massa","p-b-daburu-mk1"];
  const step=(size:number,values:number[],scope:"global"|"yours"="global")=>({scope,cards:pair,added:pair[1]!,basis:"active" as const,size,values});
  const data:ComboData={games:5,stage:1,passive:["p-b-daburu-mk1"],combos:[{cards:pair,games:3,flights:6,ownGames:0,ownFlights:0}],rows:[
    step(3,[3,4,2,1,2,1,1,2,2,1,4,2]),step(4,[2,2,1,0,0,0,0,0,0,0,0,0])]};
  const [group]=comboGroups(data,"global","active","2"),step1=group!.steps.find(s=>s.added.id===pair[1])!;
  assert.deepEqual(step1.mission.with,{hits:5,total:6,games:3});
  assert.equal(step1.mission.baseline,0.5);assert.equal(step1.mission.difference,0.25); // 4-player tables have no baseline
  assert.equal(comboChange(step1.mission),"+25 points against a matched 50%");
  assert.equal(step1.added.installed,true);assert.equal(step1.base[0]?.installed,false);
  assert.equal(comboChange(group!.steps.find(s=>s.added.id===pair[0])!.game),"No plays of the full set");
  assert.deepEqual(comboGroups(data,"yours","active","2"),[]);assert.deepEqual(comboGroups(data,"global","active","3"),[]);
});
test("links keep the filters that apply",async()=>{
  assert.deepEqual(graphParams({chart:"returns",size:3,scope:"yours",party:null,gameId:""}),{chart:"returns",size:"3",scope:"yours"});
  assert.equal(strategyView("returns"),"returns");assert.equal(strategyView("nope"),"stages");
  const item:GraphTurn={gameId:"g",playedAt:"2026-12-28T10:00:00Z",size:3,turn:13,card:null,name:null,outcome:"fail",note:"One shield short",paid:null,lost:null,chartTurn:12};
  assert.deepEqual(graphTurnParams(item,3),{view:"strategy",gameId:"g",size:"3",flightTurn:"13",chartStep:"12"});
  assert.deepEqual(graphTurnParams({...item,turn:null,chartTurn:null},null),{view:"strategy",gameId:"g"});
  assert.equal(graphTurnDetail(item),"Dec 28, 2026 · 3 players · Failed · One shield short");
  assert.equal(graphKeys.contract("c-x","Allied leader"),"contract/c-x/Allied leader");
  const calls:unknown[]=[];
  const client={rpc:async(name:string,args:unknown)=>{calls.push([name,args]);return {data:[],error:null};}};
  await getGraphTurns(client as never,2,graphKeys.engine("mission","1/2"),"game");
  assert.deepEqual(calls,[["get_my_graph_turns",{p_size:2,p_key:"engine/mission/1/2",p_game:"game"}]]);
  assert.equal(distinctGames(1),"1 distinct game");
});

const timeline:DeckTimeline={gameId:"g",size:2,through:9,ai:false,measured:true,you:0,seats:[{seat:0,name:"A",won:true},{seat:1,name:"B",won:false}],
  missions:[
    {turn:1,card:"c-one",name:"One",outcome:"fail",leader:0,contest:false,crew:[0],chartTurn:1,decks:[[0,10,1,1,0,0,2,0,0,0,0],[1,10,0,0,0,0,0,0,0,0,0]],stops:[{seat:0,reason:"actions",left:0,playable:2}],short:[["shield",1]]},
    {turn:4,card:"c-two",name:"Two",outcome:"success",leader:1,contest:false,crew:[1,0],chartTurn:4,decks:[[0,12,1,1,1,3,2,0,1,3,0]],stops:[{seat:0,reason:"actions",left:0,playable:0}],short:null},
  ],changes:[{turn:1,seat:0,card:"w-b-ada-massa",name:null,kind:"bought"},{turn:2,seat:0,card:"p-b-daburu-mk1",name:null,kind:"bought"},{turn:2,seat:1,card:"w-x",name:"X",kind:"bought"},{turn:4,seat:0,card:"w-y",name:"Y",kind:"gained"}]};
test("the timeline shows the deck before the mission, its changes and why the player stopped",()=>{
  const [first,second]=timelineMissions(timeline,0);
  assert.equal(first?.events.length,0);assert.deepEqual(second?.events.map(e=>e.mark),["B","I"]);
  assert.deepEqual(timelineLateEvents(timeline,0).map(e=>e.mark),["G"]);
  assert.equal(first?.stop,"Ran out of actions, with 2 playable cards still in hand.");assert.equal(first?.shortfall,"Short 1 Shield.");
  assert.equal(second?.stop,"Ran out of actions.");assert.equal(second?.shortfall,"None. The party met every requirement.");
  assert.equal(second?.note,"This player ran out of actions, and a teammate still completed the mission.");assert.equal(first?.note,null);
  assert.equal(second?.role,"Helper");
  assert.equal(bandText(second!.actions[3]!,"action"),"Variable actions · 3 cards · 25% of deck");
  assert.equal(bandText(first!.actions[1]!,"action"),"1 action · 1 card · 10% of deck");
  assert.equal(timelineScale(timeline),0.5);
  const other=timelineMissions(timeline,1);
  assert.equal(other[0]?.stop,"Not on this mission.");assert.equal(other[1]?.deck,null);assert.equal(other[1]?.stop,"No early stop was recorded for this player.");
  assert.equal(timelineMissions({...timeline,measured:false},0)[0]?.stop,"Stopping reasons were not recorded for this game.");
  assert.equal(defaultTimelineMission([first!,second!],1),first!.key);assert.equal(defaultTimelineMission([]),null);
});

test("the graph migration uses the same crew bands and activated parts as the shared reports",()=>{
  const dir=new URL("../supabase/migrations/",import.meta.url);
  const read=(suffix:string)=>readFileSync(new URL(readdirSync(dir).find(f=>f.endsWith(suffix))!,dir),"utf8").replace(/\r/g,"");
  const squash=(text:string|undefined)=>text?.replace(/\s+/g,"");
  const bands=(sql:string,name:string)=>new RegExp(name+"\\([^)]*\\) as[^]*?from \\(values\\n([^]*?)\\n  \\) g\\(timing,band,ids\\)").exec(sql)?.[1];
  const strategy=read("_moonrakers_strategy_charts.sql"),graph=read("_moonrakers_graph_improvements.sql"),flights=read("_moonrakers_personal_global_statistics.sql");
  for(const [theirs,ours] of [["crew_classes","grants"],["draw_classes","draws"]] as const) {
    const expected=squash(bands(strategy,theirs));
    assert.ok(expected && expected.length>100);assert.equal(squash(bands(graph,ours)),expected);
  }
  const parts=squash(/o\.card=any\((array\[[^]*?\])\)/.exec(flights)?.[1]);
  assert.ok(parts && parts.length>50);assert.equal(squash(/as \$parts\$\s*select ([^]*?);/.exec(graph)?.[1]),parts);
});
