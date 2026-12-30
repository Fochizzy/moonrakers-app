import assert from "node:assert/strict";
import test from "node:test";
import {getCardSimulations, parseCardSimulations, simulationSummary, type CardSimulations} from "../packages/analytics-contract/src/liveCardSimulations.ts";
import {filterRankedCards, movementBadge, movementDetail, movementSummary, rankFlightCards, rankingStages, simulationEvidence} from "../packages/analytics-contract/src/cardRankings.ts";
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

test("movement compares full tied ranks by print, holding the play data and stage constant",()=>{
  const previous:CardSimulations={
    ...snapshot,games:2000,selfPlay:1000,testing:1000,updated:snapshot.updated-300_000,
    midgameOwners:{[crew]:[200,200,0,114]},firstPurchases:{[part+"/0"]:[200,200,9,80]},
  };
  const live=parseCardSimulations({...snapshot,previous});
  assert.deepEqual(live.previous,previous);
  const human={[crew]:{matched:10,games:5,prestige:.7,bought:null,traded:null,uses:null,actions:null,
    drawn:null,played:null,saved:null,credits:null,measuredTurns:null}};
  for(const kind of ["Crew","Ship part"] as const) for(const stage of rankingStages) {
    const current=rankFlightCards(kind,human,stage,live);
    for(const period of ["all","latest"] as const) {
      const rows=rankFlightCards(kind,human,stage,live,period);
      const base=rankFlightCards(kind,human,stage,period==="latest" ? previous : undefined);
      const before=new Map(base.map(row=>[row.card.id,row]));
      assert.deepEqual(rows.map(r=>[r.card.id,r.score,r.rank]),current.map(r=>[r.card.id,r.score,r.rank]));
      for(const row of rows) {
        const prior=before.get(row.card.id)!;
        assert.equal(row.movement?.fromRank,prior.rank);
        assert.equal(row.movement?.fromScore,prior.score);
        assert.equal(row.movement?.places,prior.rank-row.rank);
        assert.equal(row.movement?.points,Number((row.score-prior.score).toFixed(1)));
        assert.ok(movementDetail(row).includes("#"+row.rank));
      }
      assert.deepEqual(filterRankedCards(rows,"All","",true),rows.filter(r=>r.rank!==before.get(r.card.id)!.rank));
      assert.ok(movementSummary(rows,live,period).startsWith(period==="all"?"6,000 new games":"4,000 new games"));
    }
  }
});

test("rank movement includes unchanged scores passed by another card and survives filtering",()=>{
  const rows=rankFlightCards("Crew",{},"Overall",snapshot);
  const [bill]=filterRankedCards(rows,"All","Bill Bendo",true);
  assert.equal(bill!.rank,27);
  assert.equal(movementBadge(bill!),"↓ 19");
  assert.match(movementDetail(bill!),/Down 19 places from #8 to #27/);
  const passed=rows.find(r=>r.movement!.places>0 && !r.movement!.points)!;
  assert.equal(movementBadge(passed),"↑ 1");
  assert.match(movementDetail(passed),/Up 1 place from .*Score unchanged/);
  assert.ok(rows.some(r=>movementBadge(r)==="– 0"));
  assert.deepEqual(rankFlightCards("Crew",{},"Overall",snapshot),rows);
});

test("missing or invalid history never invents a flat rank or erases current results",()=>{
  for(const previous of [undefined,null,snapshot,{...snapshot,previous:snapshot},
    {...snapshot,games:5999,selfPlay:1999,updated:snapshot.updated-1,midgameOwners:{[crew]:[5001,4901,0,3001]}}]) {
    const live=parseCardSimulations({...snapshot,previous});
    assert.deepEqual(live,snapshot);
    const latest=rankFlightCards("Crew",{},"Overall",live,"latest");
    assert.ok(latest.every(row=>!row.movement && movementBadge(row)===""));
    assert.match(movementSummary(latest,live,"latest"),/Waiting/);
    assert.ok(rankFlightCards("Crew",{},"Overall",live,"all").every(row=>row.movement));
  }
  for(const live of [undefined,null]) {
    const rows=rankFlightCards("Ship part",{},"Late",live);
    assert.ok(rows.every(row=>!row.movement));
    assert.doesNotMatch(movementSummary(rows,live,"all"),/unchanged/);
  }
});
