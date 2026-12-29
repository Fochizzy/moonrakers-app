import assert from "node:assert/strict";
import {simulatedPurchaseStages} from "../packages/analytics-contract/src/cardSimulation.ts";
import test from "node:test";
import {heatmapCell,stageLines,strategyData,strategyMatrix,sampleRate} from "../packages/analytics-contract/src/strategyCharts.ts";
import type {FlightReport,FlightRow} from "../packages/analytics-contract/src/tableFlightStatistics.ts";

function row(section:string,name:string,n:number,values:number[],card:string|null=null,cardName:string|null=null):FlightRow {
  return {section,name,n,values,card,cardName};
}
function report(rows:FlightRow[]):FlightReport {return {games:3,complete:3,archived:0,verified:0,rows};}
const empty=report([]);
test("grade points keep human purchases, missing coverage and matched bot buyers separate",()=>{
  const global=report([row("strategyPaid","0",2,[0],"p-b-daburu-mk1"),
    row("strategyStageCoverage","0",1,[0]),row("strategyStageCoverage","1",1,[1])]);
  const data=strategyData({global,yours:empty}), line=stageLines("Ship part",data.global).find(x=>x.card.id==="p-b-daburu-mk1")!;
  assert.deepEqual(line.points.map(p=>p.buys),[2,0,null]);
  assert.deepEqual(line.points.map(p=>p.stage),["Early","Middle","Late"]);
  assert.equal(line.points[0]?.bots,simulatedPurchaseStages["p-b-daburu-mk1/0"]![0]);
  assert.ok(line.points.every(p=>p.score>=0 && p.score<=100 && p.grade));
  assert.ok(stageLines("Ship part",data.yours).every(l=>l.points.every(p=>p.buys===null)));
});
test("the matrix keeps game and mission outcomes and both scopes distinct",()=>{
  const data=strategyData({global:report([row("strategyEngineGame","1/2",4,[1,2,1,3]),row("strategyEngineMission","1/2",6,[1,2,0,2])]),
    yours:report([row("strategyEngineMission","1/2",2,[1,2,0,1])])});
  const game=strategyMatrix("engine",data,"global","game",null),mission=strategyMatrix("engine",data,"yours","mission","1/2");
  assert.equal(game.selection,"1/2");assert.equal(sampleRate(game.detail.global),"25%");assert.equal(game.detail.yours,undefined);
  assert.equal(mission.detail.yours?.total,2);assert.equal(sampleRate(mission.detail.global),"0%");
  assert.equal(mission.rows[0]?.label,">20%");assert.equal(mission.rows[1]?.cells[1]?.key,"1/2");
});
test("mission heat colors count distinct games separately from attempts and missing data",()=>{
  const one={hits:7,total:7,games:1}, eight={hits:8,total:8,games:8};
  assert.equal(heatmapCell(one,"mission attempts","missionRate",true).caption,"1 game");
  assert.equal(heatmapCell(one,"mission attempts","games",true).value,"1");
  assert.notEqual(heatmapCell(one,"mission attempts","games",true).color,heatmapCell(eight,"mission attempts","games",true).color);
  assert.equal(heatmapCell({hits:0,total:2,games:2},"mission attempts","missionRate",true).value,"0%");
  assert.equal(heatmapCell(undefined,"mission attempts","games",true).value,"0");
  assert.equal(heatmapCell(undefined,"mission attempts","games",false).value,"–");
});
test("exact gaps drill down to contracts with measured zero and missing denominators",()=>{
  const data=strategyData({yours:empty,global:report([
    row("strategyShortContract","shield",2,[2],"c-b-one","First contract"),
    row("strategyShortContract","shield",1,[2],"c-b-two","Second contract"),row("strategyShortParty","2",12,[2,4])])});
  const gap=strategyMatrix("shortfalls",data,"global","game",null);
  assert.equal(gap.selection,"2/shield");assert.equal(sampleRate(gap.detail.global),"25%");
  assert.deepEqual(gap.contracts.map(x=>x.count),[2,1]);
  assert.equal(sampleRate(strategyMatrix("shortfalls",data,"global","game","2/crew").detail.global),"0%");
  assert.equal(sampleRate(strategyMatrix("shortfalls",data,"global","game","1/crew").detail.global),"—");
  assert.deepEqual(strategyMatrix("shortfalls",data,"yours","game","2/shield").contracts,[]);
});
