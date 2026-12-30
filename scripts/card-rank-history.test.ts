import assert from "node:assert/strict";
import test from "node:test";
import {rankCardHistory, rankFlightCards, rankHistoryPlot, rankingStages} from "../packages/analytics-contract/src/cardRankings.ts";
import {getCardSimulations, parseCardSimulations, type CardSimulations} from "../packages/analytics-contract/src/liveCardSimulations.ts";

const crew="w-b-bill-bendo", part="p-b-cloaking-device";
const first:CardSimulations={
  version:1,games:1200,selfPlay:600,testing:600,updated:Date.UTC(2026,11,30,8,45),
  midgameOwners:{[crew]:[1000,1000,0,850]},
  firstPurchases:{[part+"/0"]:[600,600,600,0]},
};
const second:CardSimulations={
  ...first,games:2400,selfPlay:1200,testing:1200,updated:first.updated+3_600_000,
  firstPurchases:{[part+"/0"]:[1200,1200,1200,0]},
};
const previous:CardSimulations={
  ...second,games:4800,selfPlay:2400,testing:2400,updated:second.updated+7_200_000,
  midgameOwners:{[crew]:[3000,3000,2000,850]},
};
const latest:CardSimulations={
  ...previous,games:4816,selfPlay:2408,testing:2408,updated:previous.updated+300_000,
  midgameOwners:{[crew]:[3016,3016,2000,866]},
};
const data={...latest,previous,history:[first,{...second,midgameOwners:{}}]};

test("each saved point ranks the entire card class, with the selected stage, tied scores and constant player results",()=>{
  const live=parseCardSimulations(data);
  assert.deepEqual(live,data);
  const human={[crew]:{matched:6,games:3,prestige:.25,bought:null,traded:null,uses:null,
    actions:null,drawn:null,played:null,saved:null,credits:null,measuredTurns:null}};
  for(const kind of ["Crew","Ship part"] as const) for(const stage of rankingStages) {
    const timeline=rankCardHistory(kind,human,stage,live);
    assert.equal(Object.keys(timeline).length,kind==="Crew"?89:129);
    for(const [index,full] of [undefined,first,second,previous,latest].entries()) {
      const expected=rankFlightCards(kind,human,stage,full);
      for(const {card,rank} of expected) {
        const series=timeline[card.id]!;
        assert.equal(series.length,5);
        assert.deepEqual(series[index],{rank,games:57000+(full?.games ?? 0),updated:full?.updated ?? 0});
      }
    }
  }
  assert.deepEqual(live,data,"rebuilding unmodified counters must not mutate patches");
});

test("the history plot puts better ranks higher, labels the baseline separately and keeps flat ranks level",()=>{
  const history=rankCardHistory("Crew",{},"Overall",parseCardSimulations(data))[crew]!;
  const {points,ticks,summary}=rankHistoryPlot(history);
  assert.equal(summary,"#"+history[0]!.rank+" → #"+history.at(-1)!.rank);
  assert.equal(points[0]!.label,"#8 · Start · 57,000 games");
  assert.match(points[1]!.label,/Dec 30, 08:45 UTC · 58,200 games/);
  assert.ok(points[0]!.y<points[1]!.y);
  assert.equal(points[1]!.y,points[2]!.y);
  assert.ok(points.every((p,i)=>!i || p.x>points[i-1]!.x));
  assert.ok(ticks.every(t=>Number.isInteger(t.rank)));
  const flat=rankHistoryPlot(history.map(p=>({...p,rank:1})));
  assert.deepEqual(flat.ticks,[{rank:1,y:41}]);
  assert.ok(flat.points.every(p=>p.y===41));
});

test("an unavailable archive retains real movement and does not manufacture intermediate dates",()=>{
  for(const history of [[first,first],[second,first],[first,previous],[{...first,updated:0}],
    [{...first,history:[]}],[{...first,previous:first}],Array(65).fill(first),
    [first,{...second,midgameOwners:{[crew]:[950,950,0,850]}}],
    [{...first,midgameOwners:{[crew]:[1000,1000,0,900]}}]]) {
    const parsed=parseCardSimulations({...data,history});
    assert.deepEqual(parsed,{...latest,previous});
    assert.deepEqual(rankCardHistory("Crew",{},"Overall",parsed)[crew]!.map(p=>p.games),[57000,61800,61816]);
  }
  assert.deepEqual(rankCardHistory("Crew",{},"Overall",null),{});
  const empty:CardSimulations={version:1,updated:0,games:0,selfPlay:0,testing:0,midgameOwners:{},firstPurchases:{}};
  assert.deepEqual(rankCardHistory("Crew",{},"Overall",empty),{});
  const start=rankCardHistory("Crew",{},"Overall",{...first,previous:empty});
  assert.deepEqual(start[crew]!.map(p=>p.games),[57000,58200]);
});

test("history is opt-in and sends no player information",async t=>{
  const request=t.mock.method(globalThis,"fetch",async()=>Response.json(data));
  const live=await getCardSimulations(true);
  const [url,options]=request.mock.calls[0]!.arguments;
  assert.equal(url,"https://play.moonrakersapp.org/api/card-rankings?history=1");
  assert.equal(options?.credentials,"omit");
  assert.equal(options?.referrerPolicy,"no-referrer");
  assert.deepEqual(live,data);
});
