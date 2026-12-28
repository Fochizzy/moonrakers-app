import assert from "node:assert/strict";
import test from "node:test";
import {decisionPairs,decisionFinding,decisionFigure,decisionTurnParams,decisionArt} from "../packages/analytics-contract/src/flightDecisions.ts";
import {decisionAxes,decisionRadarDrawing,radarReading,radarDenominator} from "../packages/analytics-contract/src/flightDecisionRadar.ts";
import {flightSections,type FlightRow} from "../packages/analytics-contract/src/tableFlightStatistics.ts";

test("the five reports keep missing personal samples, measured zeros, and paired refill art distinct",()=>{
  const group=flightSections.filter(s=>s.group==="Game review");
  assert.deepEqual(group.map(s=>s.id),["turnStops","missionShortfalls","cardEffects","armoryRefills","upgradeCopies"]);
  const row:FlightRow={section:"armoryRefills",card:"p-b-the-clone-bay",relatedCard:"p-b-flash",cardName:"The Clone Bay",
    name:"Revealed Flash",n:1,values:[0,1,0,0,0,1,1],cohort:"global"};
  const [pair]=decisionPairs([row],"flash"),section=group.find(s=>s.id===row.section)!;
  assert.equal(decisionFigure(pair!.yours,section,0),"No sample");
  assert.equal(decisionFigure(pair!.global,section,0),"0");
  assert.match(decisionFinding(row,section),/1 by another player/);
  assert.ok(decisionArt(row.card)); assert.ok(decisionArt(row.relatedCard));
  assert.deepEqual(decisionTurnParams({gameId:"g",turn:8,card:row.card,note:"A refill",chartTurn:null},"armoryRefills"),
    {gameId:"g",flightTurn:"8",stat:"armoryRefills"});
});

test("radar retains measured zeros, breaks lines at missing samples, and gives equal angular space on one scale",()=>{
  const sample={hand:[0,3,1],actions:[1,4,2],copies:[3,3,3]} as const;
  const result=decisionRadarDrawing({hand:[...sample.hand],actions:[...sample.actions],copies:[...sample.copies]});
  assert.equal(result.points.filter(Boolean).length,3);
  assert.equal(result.lines.split("M").length-1,2);
  assert.deepEqual(result.points[0],{x:160,y:105});
  assert.equal(result.points[2],null);
  assert.equal(radarReading([0,3,1]),"0%");
  assert.equal(radarReading([0,0,0]),"No sample");
  assert.equal(radarReading([3,4,2]),"75%");
  assert.equal(radarDenominator([3,4,2],"draws"),"3 of 4 draws · 2 games");
  assert.equal(new Set(decisionAxes.map(a=>a.stat)).size,5);
});
