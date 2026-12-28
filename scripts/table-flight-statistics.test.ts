import assert from "node:assert/strict";
import { test } from "node:test";
import {
  flightCoverage, flightRows, flightSections, flightValue, getTableFlightStatistics, type FlightReport, type FlightRow,
} from "../packages/analytics-contract/src/tableFlightStatistics.ts";

const sample = (section: string, name: string, n: number, values: (number | null)[]): FlightRow =>
  ({ section, name, n, values, card: null, cardName: null });
const report = (rows: FlightRow[]): FlightReport => ({ games: 3, complete: 3, archived: 0, verified: 0, rows });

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
