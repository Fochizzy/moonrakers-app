import { flightRowTitle, flightSections, pairFlightRows, type FlightComparison, type FlightReport, type FlightRow, type PairedFlightRow } from "./tableFlightStatistics.ts";

export type FlightCoachInsight = {section: string; title: string; evidence: string; thisGame?:string; guidance: string; status: "Recorded pattern" | "Early observation" | "Deck composition"};
const pct = (n: number | null | undefined) => n == null ? "—" : n.toLocaleString("en-US",{style:"percent",maximumFractionDigits:1});
const signed = (n: number) => (n > 0 ? "+" : "") + n.toFixed(2);

function quantity(n: number, singular: string, plural = singular + "s") {
  return n + " " + (n === 1 ? singular : plural);
}

function compare(pair: PairedFlightRow, render: (row: FlightRow) => string) {
  return "Yours · " + (pair.yours ? render(pair.yours) : "no sample") + ". Global · " + (pair.global ? render(pair.global) : "no sample") + ".";
}

function currentRow(current: FlightReport | null | undefined, id: string, pair: PairedFlightRow) {
  const reference = pair.yours ?? pair.global;
  if (!reference) return undefined;
  return current?.rows.find(r => r.section === id && r.card === reference?.card && r.name === reference.name);
}
function compositionInsight(comparison: FlightComparison, id: string, current?: FlightReport | null): FlightCoachInsight | undefined {
  const section = flightSections.find(s => s.id === id)!;
  const mission = id === "crewActionMissions" || id === "crewDrawMissions";
  const draw = id === "crewDrawWins" || id === "crewDrawMissions";
  const eligible = pairFlightRows(comparison,section).filter(pair => [pair.yours,pair.global].some(row =>
    row && (row.values[1] ?? 0) + (row.values[2] ?? 0) > 0));
  const candidates = draw ? eligible.filter(pair => /1 draw only|2\+ draws only|Variable card draw/i.test(pair.title)) : eligible;
  const score = (pair: PairedFlightRow) => {
    const personal = pair.yours?.values[0], global = pair.global?.values[0];
    const here = currentRow(current,id,pair);
    const observed = here && (here.values[1] ?? 0) + (here.values[2] ?? 0) > 0 ? 2 : 0;
    if (personal != null || global != null) return observed + 4 + Math.max(Math.abs(personal ?? 0),Math.abs(global ?? 0));
    const row = pair.global ?? pair.yours!;
    return observed + (row.values[1] != null && row.values[2] != null ? 1 : 0) + Math.abs((row.values[1] ?? 0) - (row.values[2] ?? 0));
  };
  const pair = candidates.sort((a,b) => score(b)-score(a))[0];
  if (!pair) return;
  const personal = pair.yours?.values[0], global = pair.global?.values[0];
  const r = personal ?? global;
  const subject = pair.title;
  const evidence = compare(pair,row => {
    const r = row.values[0];
    const shares = (mission ? "success " : "wins ") + pct(row.values[1]) + (mission ? ", failure " : ", other finishes ") + pct(row.values[2]);
    return shares + " deck share across " + (mission ? quantity(row.n, "mission") : quantity(row.n, "player finish", "player finishes")) + " in " + quantity(row.values[8] ?? 0, "game") + (r == null ? "" : ", r " + signed(r));
  });
  const here = currentRow(current,id,pair);
  const thisGame = !here ? undefined : mission
    ? "Your parties averaged " + pct(here.values[1]) + " on successes and " + pct(here.values[2]) + " on failures across " + quantity(here.n,"mission") + "."
    : "Your midgame share was " + pct(here.values[1] ?? here.values[2]) + (here.values[1] != null ? " in your win." : " in this loss.");
  let guidance: string;
  if (r == null || Math.abs(r) < 0.1) {
    guidance = mission ? "On your next mission with this party size, check the party’s action supply before launch. Compare the deck share again after a success and a failure." :
      "Compare this card share halfway through your next game. More wins and losses at the same table size will show whether the difference repeats.";
  } else if (personal != null && global != null && personal * global < 0) {
    guidance = "Your results and the global comparison point in different directions. Test a small change in one game and review your next result.";
  } else {
    const direction = r > 0 ? "higher" : "lower";
    guidance = mission ? "Before a comparable mission, try a party with a slightly " + direction + " share and see how the action supply holds up." :
      "Try a slightly " + direction + " midgame share and track the next result. The observed association is a starting point for that experiment.";
  }
  if (draw && (r == null || Math.abs(r)<0.1)) {
    guidance = mission ? "Before launch, compare the party’s draw with its spare actions. Check whether an extra draw source helps the party reach its contract requirements."
      : "Track whether the cards you draw can still be played. Try one small change to your mix of draw and actions and compare the next midpoint.";
  }
  return {section:id,title:(draw ? (mission ? "Mission card draw · " : "Deck card draw · ") : mission ? "Mission planning · " : id === "advancedWins" ? "Advanced card · " : "Crew actions · ") + subject,
    evidence,thisGame,guidance,status:r == null ? "Early observation" : "Recorded pattern"};
}

function marketInsight(comparison: FlightComparison, current?: FlightReport | null): FlightCoachInsight | undefined {
  const pairs = ["crewMarket","partMarket"].flatMap(id => pairFlightRows(comparison,flightSections.find(s => s.id === id)!)
    .filter(p => p.yours && p.yours.n > 0 && p.global && p.global.n > 0)
    .map(pair => ({id,pair})));
  const difference = (pair: PairedFlightRow) => Math.abs((pair.yours?.values[2] ?? 0)-(pair.global?.values[2] ?? 0));
  const first = pairs.sort((a,b) => Number(Boolean(currentRow(current,b.id,b.pair)?.n))-Number(Boolean(currentRow(current,a.id,a.pair)?.n)) || difference(b.pair)-difference(a.pair) || b.pair.yours!.n-a.pair.yours!.n)[0];
  if (!first) return;
  const {pair,id} = first;
  const here = currentRow(current,id,pair);
  return {section:id,thisGame:here ? quantity(here.values[0] ?? 0,"purchase")+" and "+quantity(here.values[1] ?? 0,"trade-out")+" of this card." : undefined,title:"Armory choice · "+pair.title,status:"Early observation",
    evidence:compare(pair,row => quantity(row.values[0] ?? 0,"purchase")+", "+quantity(row.values[1] ?? 0,"trade-out")+" in "+quantity(row.n,"decision")+" ("+pct(row.values[2])+" traded out)"),
    guidance:"Next time this card appears, compare what it adds to your current deck with the value of spending the action to clear it."};
}
function ratingInsight(comparison: FlightComparison, current?: FlightReport | null): FlightCoachInsight | undefined {
  const cards = ["crew","parts"].flatMap(id => pairFlightRows(comparison,flightSections.find(s => s.id === id)!)
    .filter(p => [p.yours,p.global].some(row => row && row.n > 0 && row.values[1] != null)).map(pair => ({id,pair})));
  const weight = (pair: PairedFlightRow) => {
    const r = pair.yours?.values[0] ?? pair.global?.values[0];
    const magnitude = Math.abs(r ?? pair.yours?.values[1] ?? pair.global?.values[1] ?? 0);
    return (r == null ? 0 : 1) + magnitude / (1 + magnitude);
  };
  const top = cards.sort((a,b) => Number(Boolean(currentRow(current,b.id,b.pair)?.values[4]))-Number(Boolean(currentRow(current,a.id,a.pair)?.values[4])) || weight(b.pair)-weight(a.pair))[0];
  if (!top) return;
  const {id,pair} = top, rating = pair.yours?.values[0] ?? pair.global?.values[0];
  const here = currentRow(current,id,pair);
  return {section:id,thisGame:here ? quantity(here.values[4] ?? 0,"flight")+" while owned, "+quantity(here.n,"comparable flight")+"." : undefined,title:(id === "crew" ? "Crew" : "Ship part")+" effectiveness · "+flightRowTitle((pair.yours ?? pair.global)!),
    status:rating == null ? "Early observation" : "Recorded pattern",
    evidence:compare(pair,row => row.n && row.values[1] != null ? signed(row.values[1])+" net prestige per matched flight across "+quantity(row.n,"match","matches")+" in "+quantity(row.values[3] ?? 0,"game") : "no matched flights"),
    guidance:rating == null ? "Compare its next flights with others in the same role, party size and stage before rating this purchase." :
      rating > 0 ? "Consider this card when you expect to fly the roles where it has earned prestige. Weigh the purchase price against those opportunities." :
      "Before buying this card, check whether its ability fits the role you expect to fly and the price you would pay."};
}
function balanceInsight(comparison: FlightComparison, current?: FlightReport | null): FlightCoachInsight | undefined {
  const section = flightSections.find(s => s.id === "drawBalanceWins")!;
  const pairs = pairFlightRows(comparison, section);
  const observed = pairs.find(pair => currentRow(current, section.id, pair)?.n);
  const mostFrequent = (scope: "yours" | "global") => pairs.filter(pair => pair[scope]?.n)
    .sort((a,b) => b[scope]!.n - a[scope]!.n)[0];
  const pair = observed ?? mostFrequent("yours") ?? mostFrequent("global");
  if (!pair) return;
  const here = currentRow(current, section.id, pair);
  const row = here ?? pair.yours ?? pair.global;
  const drawShare = row?.values[3], actionShare = row?.values[4];
  if (drawShare == null || actionShare == null) return;

  let guidance = "On your next mission, notice whether your hand or your actions run out first before changing this mix.";
  if (actionShare > drawShare) {
    guidance = "If your hand runs empty with actions left, try one more draw source. Watch whether it lets you play an additional useful card.";
  } else if (drawShare > actionShare) {
    guidance = "If useful cards stay in hand when your actions run out, try a crew member that returns an action. Check how many of the drawn cards you can play.";
  }

  return {
    section: section.id,
    title: "Balance your draw and actions",
    status: "Deck composition",
    thisGame: here ? "At midgame, " + pct(drawShare) + " of your deck could draw cards and " + pct(actionShare) + " could grant actions." : undefined,
    evidence: compare(pair, sample => pair.title + ", " + pct(sample.values[3]) + " draw sources and " + pct(sample.values[4])
      + " action sources, " + quantity(sample.values[0] ?? 0, "win") + " in " + quantity(sample.n, "player finish", "player finishes")
      + " across " + quantity(sample.values[6] ?? 0, "game")),
    guidance,
  };
}

function stopInsight(comparison: FlightComparison, current?: FlightReport | null): FlightCoachInsight | null {
  const sample=current?.rows.filter(r=>r.section==="turnStops" && r.n>0).sort((a,b)=>b.n-a.n)[0];
  if (!sample) return null;
  const evidence=(report:FlightReport)=>{
    const row=report.rows.find(r=>r.section===sample.section && r.name===sample.name);
    return row ? row.n+" of "+row.values[2]+" measured stops across "+quantity(row.values[5] ?? 0,"game") : "No measured stops";
  };
  const guidance=sample.name.startsWith("Actions left") ? "Watch whether one more draw source would give you a card to play." :
    sample.name.startsWith("Cards playable") ? "Compare an action-refunding crew member with the card you left in hand." :
    sample.name.startsWith("Stopped") ? "Review what your next playable card could have contributed before passing." :
    "Check the opening hand and the first draw or action source you could play.";
  return {section:"turnStops",title:"What stopped your hand",thisGame:sample.name+" on "+sample.n+" of "+sample.values[2]+" measured stops.",
    evidence:"Yours · "+evidence(comparison.yours)+". Global · "+evidence(comparison.global)+".",guidance,status:"Early observation"};
}

export function buildFlightCoachInsights(comparison: FlightComparison, current?: FlightReport | null): FlightCoachInsight[] {
  return [stopInsight(comparison,current),balanceInsight(comparison,current),compositionInsight(comparison,"crewActionWins",current),compositionInsight(comparison,"crewActionMissions",current),
    compositionInsight(comparison,"crewDrawWins",current),compositionInsight(comparison,"crewDrawMissions",current),
    compositionInsight(comparison,"advancedWins",current),ratingInsight(comparison,current),marketInsight(comparison,current)]
    .filter((item): item is FlightCoachInsight => Boolean(item));
}
