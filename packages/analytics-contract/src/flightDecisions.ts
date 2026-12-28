import { flightCardArt } from "./flightCardArt.ts";
import { canonicalFlightCardId, flightCardById } from "./flightCardExplorer.ts";
import { flightRowTitle, flightValue, type DecisionTurn, type FlightRow, type FlightSection } from "./tableFlightStatistics.ts";

export type DecisionPair = { key: string; title: string; row: FlightRow; yours?: FlightRow; global?: FlightRow; tables?: FlightRow };

export function decisionPairs(rows: FlightRow[], search = "") {
  const pairs = new Map<string, DecisionPair>();
  for (const row of rows) {
    const key = JSON.stringify([row.card,row.relatedCard,row.name]);
    let pair = pairs.get(key);
    if (!pair) {
      pair = {key,title:flightRowTitle({...row,cohort:undefined}),row};
      pairs.set(key,pair);
    }
    pair[row.cohort ?? "tables"] = row;
  }
  const matches = [...pairs.values()].filter(p => p.title.toLowerCase().includes(search.trim().toLowerCase()));
  return matches.sort((a,b) => {
    if (a.row.section === "upgradeCopies") return a.title.localeCompare(b.title,undefined,{numeric:true});
    const count = (p: DecisionPair) => (p.global ?? p.tables ?? p.yours)?.n ?? 0;
    return count(b)-count(a) || a.title.localeCompare(b.title);
  });
}

export function decisionArt(id: string | null | undefined) {
  return id ? flightCardArt({card:id,name:"",section:""}) : null;
}
export function decisionAbility(row: FlightRow) {
  const id = canonicalFlightCardId(row);
  return id ? flightCardById.get(id)?.ability : undefined;
}
export function decisionTurnParams(turn: DecisionTurn, section: string) {
  return {gameId:turn.gameId,flightTurn:String(turn.turn),stat:section,
    ...(turn.chartTurn ? {chartStep:String(turn.chartTurn)} : {})};
}
export function decisionSample(row: FlightRow, section: FlightSection) {
  const v=row.values, games=v[v.length-1] ?? 0;
  const total=v[2] ?? 0;
  const unit=section.id==="turnStops" ? (total===1?"stop":"stops") : (total===1?"failure":"failures");
  const singular:Record<string,string>={cardEffects:"card turn",armoryRefills:"trade-out",upgradeCopies:"player finish"};
  const sample=section.id==="turnStops" || section.id==="missionShortfalls"
    ? row.n+" of "+total+" "+unit : row.n+" "+(row.n===1 ? singular[section.id] ?? section.sample.toLowerCase() : section.sample.toLowerCase());
  return sample+" · "+games+(games===1?" game":" games");
}
export function decisionFinding(row: FlightRow, section: FlightSection) {
  const v=row.values;
  if (section.id==="upgradeCopies") {
    if (!row.n) return "No recorded deck in this group";
    return v[3]+" wins in "+v[4]+" finishes · "+v[5]+" of "+v[6]+" later player-flights succeeded";
  }
  if (section.id==="cardEffects") {
    const facts=[["actions granted",1],["cards drawn",2],["drawn cards played",3],["actions saved",5],["credits earned",6]] as const;
    const observed=facts.filter(([,i])=> (v[i] ?? 0)>0).map(([label,i])=>v[i]+" "+label);
    if (observed.length) return observed.join(" · ");
    return (v[0] ?? 0)+(v[0]===1?" ability use":" ability uses")+(v[1]==null?" · Detailed effects unrecorded":"");
  }
  if (section.id==="armoryRefills") {
    if (!row.relatedCard) return row.name;
    return v[0]+" claimed by trader · "+v[1]+" by another player · "+v[2]+" left at game end"+
      ((v[3] ?? 0)+(v[4] ?? 0)>0?" · "+((v[3] ?? 0)+(v[4] ?? 0))+" removed unclaimed":"");
  }
  return decisionSample(row,section);
}
export function decisionFigure(row: FlightRow | undefined, section: FlightSection, column: number) {
  if (!row || row.values[column] == null) return "No sample";
  return flightValue(row,section.columns[column]!,column);
}
export function decisionEmpty(id: string) {
  if (id==="turnStops") return "Turn-stop measurements start with games played on the updated online table. A player must stop while the contract is still unfinished.";
  if (id==="missionShortfalls") return "No measured failed missions for this selection. Final requirement gaps are saved by the updated online table.";
  if (id==="cardEffects") return "No recorded crew or ship-part effects in this selection. New games also measure actual draws, actions and drawn cards played.";
  if (id==="armoryRefills") return "No recorded Armory trade-outs in this selection.";
  return "No eligible midgame decks with this upgrade available.";
}
