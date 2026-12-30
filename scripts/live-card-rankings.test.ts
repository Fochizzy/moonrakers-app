import assert from "node:assert/strict";
import test from "node:test";
import {getCardSimulations, parseCardSimulations, simulationSummary, type CardSimulations} from "../packages/analytics-contract/src/liveCardSimulations.ts";
import {rankFlightCards, simulationEvidence} from "../packages/analytics-contract/src/cardRankings.ts";
import {stageLines} from "../packages/analytics-contract/src/strategyCharts.ts";

const crew="w-b-bill-bendo", part="p-b-daburu-mk1";
const snapshot:CardSimulations={
  version:1, games:6000, selfPlay:2000, testing:4000, updated:1_800_000_000_000,
  midgameOwners:{[crew]:[5000,4900,0,3000.5]},
  firstPurchases:{[part+"/0"]:[1200,1200,12,840]},
};

test("fresh cumulative results replace the previous online snapshot and preserve the bundled counts",()=>{
  const original=simulationEvidence(crew)!;
  const rank=(live?:CardSimulations|null)=>rankFlightCards("Crew",{},"Overall",live).find(row=>row.card.id===crew)!;
  const base=rank();
  const live=rank(snapshot);
  assert.deepEqual(live.simulation,{
    holders:original.holders+5000,games:original.games+4900,wins:original.wins,
    ownerRate:original.wins/(original.holders+5000),
    peerRate:(original.peerRate*original.holders+3000.5)/(original.holders+5000),
  });
  assert.ok(live.score<base.score);
  assert.equal(live.adjustment,0);
  assert.deepEqual(rank(snapshot),live);
  assert.deepEqual(rank(null),base);
  assert.equal(rank({...snapshot,midgameOwners:{[crew]:[5400,5300,20,3400]}}).simulation?.games,original.games+5300);
  assert.match(simulationSummary(snapshot),/63,000.*6,000 online.*2,000 self-play.*4,000 AI comparison/);
  assert.match(simulationSummary(null),/57,000.*unavailable/);
});

test("only the correct purchase third changes, with the same grade and bot count in strategy charts",()=>{
  const early=rankFlightCards("Ship part",{},"Early",snapshot).find(row=>row.card.id===part)!;
  const original=stageLines("Ship part").find(row=>row.card.id===part)!;
  const refreshed=stageLines("Ship part",undefined,snapshot).find(row=>row.card.id===part)!;
  const point=refreshed.points[0]!;
  assert.equal(point.bots,original.points[0]!.bots+1200);
  assert.equal(point.buys,null);
  assert.equal(point.score,early.score);
  assert.equal(point.grade,early.tier);
  assert.deepEqual(refreshed.points.slice(1),original.points.slice(1));
  assert.deepEqual(simulationEvidence(part,"Overall",snapshot),simulationEvidence(part));
  assert.deepEqual(simulationEvidence(crew,"Early",snapshot),simulationEvidence(crew,"Early"));
});

test("validate public totals and stage keys, ignoring future prints",()=>{
  const empty={version:1,games:0,selfPlay:0,testing:0,updated:0,midgameOwners:{},firstPurchases:{}};
  assert.deepEqual(parseCardSimulations(empty),empty);
  assert.deepEqual(parseCardSimulations({...snapshot,midgameOwners:{"w-future-card":[1,1,1,0]}}).midgameOwners,{});
  for(const invalid of [
    {version:2},{games:123},{testing:-2},{updated:0},{midgameOwners:null},
    {midgameOwners:{[crew]:[2,3,1,0]}},{midgameOwners:{[crew]:[1,1,2,0]}},
    {firstPurchases:{[part+"/3"]:[2,2,1,1]}},{firstPurchases:{[part+"/1"]:[2,2,1,Infinity]}},
  ]) assert.throws(()=>parseCardSimulations({...snapshot,...invalid}));
});

test("ranking requests are anonymous and fail safely when unavailable",async t=>{
  const request=t.mock.method(globalThis,"fetch",async()=>Response.json(snapshot));
  assert.deepEqual(await getCardSimulations(),snapshot);
  const [url,options]=request.mock.calls[0]!.arguments;
  assert.equal(url,"https://play.moonrakersapp.org/api/card-rankings");
  assert.equal(options!.credentials,"omit");
  assert.equal(options!.referrerPolicy,"no-referrer");
  assert.equal(options!.cache,"no-store");
  assert.ok(options!.signal);
  request.mock.mockImplementation(async()=>new Response(null,{status:503}));
  await assert.rejects(getCardSimulations(),/unavailable/);
});
