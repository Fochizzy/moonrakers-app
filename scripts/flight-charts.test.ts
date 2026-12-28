import assert from "node:assert/strict";
import { test } from "node:test";
import { buildFlightChart, flightChartChoices, flightChartNote, visibleFlightChartItems } from "../packages/analytics-contract/src/flightCharts.ts";
import { flightCardArt } from "../packages/analytics-contract/src/flightCardArt.ts";
import { cardAccessLabel, cardDecisionLabel, featuredFlightCards, flightCards, outcomeDots, ratingEvidence, toggleFlightCard } from "../packages/analytics-contract/src/flightCardExplorer.ts";
import { exampleForCard, type CardExample } from "../packages/analytics-contract/src/flightCardExamples.ts";
import { flightSections, type FlightRow } from "../packages/analytics-contract/src/tableFlightStatistics.ts";

function section(id: string) { return flightSections.find(item => item.id === id)!; }

test("the first two pictures cover both types and all reference cards resolve to their own art", () => {
  assert.equal(flightCards.length, 218);
  assert.deepEqual(featuredFlightCards(flightCards).map(c => c.kind), ["Crew","Ship part"]);
  for (const card of flightCards) {
    assert.ok(card.art.endsWith("/" + card.id + ".webp"));
    assert.ok(card.cost && card.ability);
  }
  assert.deepEqual(toggleFlightCard(["a","b"],"b"),["a"]);
  assert.deepEqual(toggleFlightCard(["a","b"],"c"),["a","c"]);
});

test("counts, denominators, provisional ratings and missing outcomes stay visible", () => {
  assert.equal(cardDecisionLabel(row("crewMarket","",[0,1])), "Traded out 1 of 1 time");
  assert.equal(cardAccessLabel(row("crewMarket","",[0,1,1,1,0,0,2,0,0,1,.5])), "0 of 2 players bought (0%) · 1 of 2 traded out (50%)");
  assert.equal(ratingEvidence(row("crew","",[null,.22,null,1],10)), "10 matched flights · 1 of 3 games needed");
  assert.equal(outcomeDots(row("crewDrawWins","",[null,0,.125,0,0,0,0,0,3])).label, "-12.5 percentage points · 3 games");
  assert.equal(outcomeDots(row("crewDrawWins","",[null,null,0])).first,null);
  assert.match(outcomeDots(row("crewDrawWins","",[null,null,0])).label,/Difference unavailable/);
});

test("global and personal market counts stay separate and links match the action and scope", () => {
  const s=section("crewMarket");
  const chart=buildFlightChart(s,[{...row(s.id,"",[1,0]),cohort:"yours"},{...row(s.id,"",[2,1]),cohort:"global"}],flightChartChoices(s)[0]!);
  assert.equal(flightChartNote(s,flightChartChoices(s)[0]!,chart.items),"Yours · 1 bought, 0 traded out. Global · 2 bought, 1 traded out.");
  const played: CardExample = {gameId:"g",event:1,turn:3,card:"w-b-ada-massa",name:"Ada Massa",own:false,action:"Played",mission:null,outcome:null,chartTurn:3};
  const bought: CardExample = {...played,own:true,action:"Bought",event:2};
  assert.equal(exampleForCard([played,bought],played.card,"crewMarket"),bought);
  assert.equal(exampleForCard([played,bought],played.card,"crew"),played);
  assert.equal(exampleForCard([played],played.card,"crew",true),undefined);
});
function row(id: string, name: string, values: (number | null)[], n = 1): FlightRow {
  return { section: id, name, n, values, card: null, cardName: null };
}

test("every measurement can be charted, including the detailed columns", () => {
  for (const report of flightSections) {
    const choices = flightChartChoices(report);
    assert.equal(choices.filter(choice => choice.columns.length === 1).length, report.columns.length);
    for (const choice of choices) for (const i of choice.columns) assert.ok(report.columns[i], report.title);
  }
});

test("market stacks use actual decision counts and a common scale across searches", () => {
  const s = section("crewMarket"), choice = flightChartChoices(s)[0]!;
  const chart = buildFlightChart(s, [row(s.id, "Alpha", [3, 1], 4), row(s.id, "Other", [2, 6], 8)], choice);
  assert.deepEqual(chart.items[0]!.bars.map(b => [b.left, b.width]), [[0, 37.5], [37.5, 12.5]]);
  assert.deepEqual(chart.items[1]!.bars.map(b => [b.left, b.width]), [[0, 25], [25, 75]]);
  const found = visibleFlightChartItems(chart, " ALPh ", "report");
  assert.equal(found[0]!.bars[0]!.width, 37.5);
  assert.match(flightChartNote(s, choice, found)!, /3 bought and 1 traded out.*25%/);
  assert.equal(visibleFlightChartItems(chart, "", "value")[0]!.title, "Other");
});

test("signed and percentage scales keep zero, negatives and missing measurements distinct", () => {
  const s = section("crewActionWins");
  const choices = flightChartChoices(s);
  const data = [row(s.id, "One action", [-.6, 0, null]), row(s.id, "Two actions", [null, .25, .5])];
  const shares = buildFlightChart(s, data, choices[0]!);
  assert.equal(shares.high, "100%");
  assert.deepEqual(shares.items[1]!.bars.map(b => b.width), [25, 50]);
  assert.deepEqual(shares.items[0]!.bars.map(b => b.text), ["0%", "—"]);
  const correlation = buildFlightChart(s, data, choices.find(c => c.id === "0")!);
  assert.equal(correlation.zero, 50);
  assert.deepEqual([correlation.items[0]!.bars[0]!.left, correlation.items[0]!.bars[0]!.width], [20, 30]);
  assert.equal(correlation.items[1]!.bars[0]!.value, null);
});

test("pictures resolve to verified Table assets and unknown cards have no substituted artwork", () => {
  const art = (card: string | null, name = "", section = "crewMarket") => flightCardArt({ section, name, card });
  assert.match(art("w-st-saghari")!, /\/card-art\/full\/crew\/w-st-saghari\.webp$/);
  assert.match(art("p-st-spark-root")!, /\/card-art\/full\/parts\/p-st-spark-root\.webp$/);
  assert.match(art("p-no-the-providence")!, /\/card-art\/full\/sorelia\/p-no-the-providence\.webp$/);
  assert.match(art("p-spark-root")!, /\/parts\/p-st-spark-root\.webp$/);
  assert.match(art(null, "Solo / Reactor +", "missionLinks")!, /\/actions\/reactorPlus\.webp$/);
  assert.equal(art(null, "All crew", "winningLinks"), null);
  assert.equal(art("w-unpublished-card"), null);
});
