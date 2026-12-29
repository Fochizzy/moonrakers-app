import { buildFlightCoachInsights } from "../packages/analytics-contract/src/flightCoach.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { visitedSectorNames } from "../packages/analytics-contract/src/sectorNames.ts";
import {
  comparisonChartRows, flightCoverage, flightRowTitle, getTableFlightComparison, pairFlightRows, flightRows, flightSections, flightValue, getTableFlightStatistics, type FlightReport, type FlightRow,
} from "../packages/analytics-contract/src/tableFlightStatistics.ts";

const sample = (section: string, name: string, n: number, values: (number | null)[]): FlightRow =>
  ({ section, name, n, values, card: null, cardName: null });
const report = (rows: FlightRow[]): FlightReport => ({ games: 3, complete: 3, archived: 0, verified: 0, rows });

test("Prestige Chief labels recorded sectors in board order and recognizes old Table names", () => {
  const row = (place: string, visits = 1) => sample("sectors", place, visits, []);
  const names = ["Komek", "Henko", "Ventus", "Magnomi", "Soreila"];
  const ids = ["komek", "henko", "ventus", "magnomi", "sorelia"].map(place => row(place));
  const old = ["Kionk", "Venka", "Ventus", "Magnus", "Survella"].map(place => row(place));
  assert.deepEqual(ids.map(flightRowTitle), names);
  assert.deepEqual(old.map(flightRowTitle), names);
  assert.deepEqual(visitedSectorNames([...old].reverse().concat(ids, row("base"), row("Soreila"))), names);
  assert.deepEqual(visitedSectorNames([row("Henko"), row("Soreila", 0), row("base"), sample("parts", "Magnus", 2, [])]), ["Henko"]);
  assert.equal(flightRowTitle(row("base")), "Base");
  assert.equal(flightRowTitle(sample("events", "travel:sorelia", 1, [])), "Travel to Soreila");
  assert.equal(flightRowTitle(sample("parts", "Magnus", 2, [])), "Magnus");
});

test("Every table has distinct column labels and displays its game coverage", () => {
  for (const s of flightSections) assert.equal(new Set(s.columns.map(c => c.label)).size, s.columns.length, s.title);
  assert.equal(flightCoverage({games:2, complete:1, archived:1, verified:0, rows:[]}), "2 saved games · 1 complete detailed record · 1 archived replay");
});

test("Armory trade-outs sort by actual swaps and distinguish zero from missing rates", () => {
  const section = flightSections.find(s => s.id === "crewMarket")!;
  const bought = sample(section.id, "Often bought", 30, [30, 0, 0]);
  const traded = sample(section.id, "Mostly swapped", 6, [2, 4, 4/6]);
  const free = sample(section.id, "Free take", 0, [0, 0, null]);
  assert.deepEqual(flightRows(report([bought, free, traded]), section), [traded, bought, free]);
  assert.equal(flightValue(traded, section.columns[2]!, 2), "66.7%");
  assert.equal(flightValue(bought, section.columns[2]!, 2), "0%");
  assert.equal(flightValue(free, section.columns[2]!, 2), "—");
});

test("Published, provisional, and unobserved card ratings remain distinct", () => {
  const section = flightSections.find(s => s.id === "parts")!;
  const published = sample("parts", "Observed", 9, [0]);
  const provisional = sample("parts", "Limited", 4, [null]);
  const unseen = sample("parts", "Unseen", 0, [null]);
  assert.deepEqual(flightRows(report([unseen, provisional, published]), section), [published, provisional, unseen]);
  assert.deepEqual([published, provisional, unseen].map(r => flightValue(r, section.columns[0]!, 0)), ["0", "Provisional", "Unrated"]);
});

test("A database error is surfaced by the shared report", async () => {
  await assert.rejects(getTableFlightStatistics({rpc: async () => ({data:null,error:{message:"Unable to load"}})}, 3), /Unable to load/);
});

test("Crew action comparisons distinguish missing outcomes from small and constant samples", () => {
  const section = flightSections.find(s => s.id === "crewActionMissions")!;
  const result = (r: number | null, comparisons: number, wins: number, losses: number, varying: number) =>
    sample(section.id, "Solo / 1 action only", wins + losses, [r,.1,.08,1,.5,.4,8,7,6,comparisons,wins,losses,varying]);
  const cases = [
    [result(null,0,10,0,1),"No failures observed"], [result(null,0,0,7,1),"No successes observed"],
    [result(null,0,3,4,0),"No share variation"], [result(null,0,3,4,2),"No within-game comparison"],
    [result(null,4,6,7,4),"Provisional"], [result(-.42,5,6,7,5),"-0.42"],
  ] as const;
  for (const [row, expected] of cases) assert.equal(flightValue(row,section.columns[0]!,0),expected);
  assert.equal(flightValue(cases[5][0],section.columns[1]!,1),"10%");
});

test("Advanced cards rank by absolute published association, including negative correlations", () => {
  const section = flightSections.find(s => s.id === "advancedWins")!;
  const inverse = sample(section.id, "Inverse", 32, [-0.8]);
  const positive = sample(section.id, "Positive", 40, [0.6]);
  const limited = sample(section.id, "Limited", 44, [null, 0, 0, 0, 0, 0, 0, 0, 2, 2]);
  const constant = sample(section.id, "Unused", 10, [null, 0, 0, 0, null, 0, 0, 10, 3, 0]);
  assert.deepEqual(flightRows(report([positive, limited, constant, inverse]), section), [inverse, positive, limited, constant]);
  assert.deepEqual([inverse, positive, limited, constant].map(r => flightValue(r, section.columns[0]!, 0)), ["-0.8", "+0.6", "Provisional", "No variation"]);
});

test("Pairs signed-in and global rows by identity and preserves zero and missing samples", async () => {
  const yours=sample("crewActionWins","1 action only",1,[null,0.15,null]);
  const everyone=sample("crewActionWins","1 action only",5,[null,0.1,0.07]);
  const other=sample("crewActionWins","2+ actions only",4,[null,0,0.1]);
  const payload={yours:report([yours]),global:report([everyone,other])};
  const rpc={rpc:async <T>(name:string,args:Record<string,unknown>) => {
    assert.equal(name,"get_table_flight_comparison");assert.deepEqual(args,{p_size:3});
    return {data:payload as T,error:null};
  }};
  const data=await getTableFlightComparison(rpc,3);
  const pairs=pairFlightRows(data,flightSections.find(s=>s.id==="crewActionWins")!);
  assert.equal(pairs.length,2);assert.equal(pairs[0]?.yours?.n,1);
  assert.equal(pairs[1]?.yours,undefined);assert.equal(pairs[1]?.global?.values[1],0);
  const chart = comparisonChartRows(data,flightSections.find(s=>s.id==="crewActionWins")!);
  assert.deepEqual(chart.map(flightRowTitle),["1 action only · Yours","1 action only · Global","2+ actions only · Global"]);
});
test("Game Coach distinguishes conflicting patterns from sparse observations and links each source", () => {
  const mine=sample("crewActionWins","1 action only",12,[-0.6,0.02,0.11,1,0,0,8,4,12]);
  const pool=sample("crewActionWins","1 action only",100,[0.4,0.13,0.05,1,0,0,62,38,30]);
  const sparse=sample("crewActionMissions","Solo / 2+ actions only",3,[null,0.04,null,1,1,null,3,0,1]);
  const items=buildFlightCoachInsights({yours:report([mine,sparse]),global:report([pool,sparse])});
  assert.equal(items.length,2);assert.match(items[0]!.guidance,/different directions/);
  assert.match(items[0]!.evidence,/12 player finishes/);assert.match(items[0]!.evidence,/100 player finishes/);
  assert.equal(items[1]!.status,"Early observation");assert.match(items[1]!.evidence,/3 missions in 1 games?/);
  assert.deepEqual(buildFlightCoachInsights({yours:report([]),global:report([])}),[]);
});

test("Draw coaching uses the selected game, separates +2 draw from +1, and retains missing failures", () => {
  const single=sample("crewDrawWins","1 draw only",10,[null,0.1,0.1,1,0.4,0.4,8,2,5]);
  const double=sample("crewDrawWins","2+ draws only",10,[null,0.2,0.17,2,0.4,0.3,8,2,5]);
  const here=sample("crewDrawWins","2+ draws only",1,[null,0.25,null,2,1,null,1,0,1]);
  const items=buildFlightCoachInsights({yours:report([single,double]),global:report([single,double])},report([here]));
  assert.equal(items.length,1);assert.match(items[0]!.title,/2\+ draws only/);
  assert.match(items[0]!.thisGame ?? "",/25% in your win/);assert.match(items[0]!.guidance,/still be played/);
  const mission=sample("crewDrawMissions","Solo / 1 draw only",5,[null,0.1,null,1,1,null,5,0,1,0,5,0,1]);
  assert.equal(flightValue(mission,flightSections.find(s=>s.id==="crewDrawMissions")!.columns[0]!,0),"No failures observed");
});

test("The coach uses the selected game's draw/action balance even when the most common global balance differs", () => {
  const actionHeavy=sample("drawBalanceWins","More action sources",1,[0,1,0,.23,.385,0,1]);
  const drawHeavy=sample("drawBalanceWins","More draw sources",20,[7,13,.35,.5,.2,.1,9]);
  const current=report([actionHeavy]);
  const comparison={yours:report([actionHeavy]),global:report([drawHeavy,actionHeavy])};
  const [item]=buildFlightCoachInsights(comparison,current);
  assert.equal(item?.section,"drawBalanceWins");
  assert.match(item!.thisGame!,/23% of your deck could draw cards and 38.5% could grant actions/);
  assert.match(item!.evidence,/0 wins in 1 player finish across 1 game/);
  assert.match(item!.guidance,/hand runs empty/);
  const [other]=buildFlightCoachInsights({yours:report([]),global:report([drawHeavy])});
  assert.equal(other!.thisGame,undefined);
  assert.match(other!.guidance,/actions run out/);
});
