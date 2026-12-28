import { flightCardArt } from "./flightCardArt.ts";
import { flightCardReference } from "./flightCardReference.ts";
import { flightSections, flightValue, type FlightReport, type FlightRow } from "./tableFlightStatistics.ts";

export type CardKind = "Crew" | "Ship part";
export type FlightCard = { id: string; name: string; kind: CardKind; art: string; cost: string; ability: string };
export type CardObservations = { market?: FlightRow; rating?: FlightRow };
export type CardIndex = Map<string, CardObservations>;

export const flightCards: FlightCard[] = Object.entries(flightCardReference).map(([id, card]) => ({
  id, name: card.name, kind: id.startsWith("w-") ? "Crew" as const : "Ship part" as const,
  art: flightCardArt({ card: id, section: "", name: "" })!,
  cost: card.prototype ? "Prototype reward" : card.cost + (card.cost === 1 ? " credit" : " credits"),
  ability: card.ability,
})).sort((a, b) => a.name.localeCompare(b.name, "en"));
export const flightCardById = new Map(flightCards.map(card => [card.id, card]));
export const coverCards = ["w-b-ada-massa", "p-b-the-clone-bay"].map(id => flightCardById.get(id)!);

export function canonicalFlightCardId(row: Pick<FlightRow, "section" | "card" | "name">): string | undefined {
  if (!row.card) return undefined;
  if (flightCardById.has(row.card)) return row.card;
  const art = flightCardArt(row);
  return art ? art.slice(art.lastIndexOf("/") + 1, -5) : undefined;
}

export function cardObservationIndex(report?: FlightReport | null): CardIndex {
  const index: CardIndex = new Map();
  for (const row of report?.rows ?? []) {
    const market = row.section === "crewMarket" || row.section === "partMarket";
    if (!market && row.section !== "crew" && row.section !== "parts") continue;
    const id = canonicalFlightCardId(row);
    if (!id) continue;
    const entry = index.get(id) ?? {};
    // Keep a single observed variant intact. A historical alias can have a different effect.
    const field = market ? "market" : "rating";
    if (!entry[field] || row.card === id) entry[field] = row;
    index.set(id, entry);
  }
  return index;
}

export function galleryCards(index: CardIndex, kind: CardKind | "All", query: string) {
  const search = query.trim().toLowerCase();
  function evidence(id: string) {
    const match = index.get(id);
    return (match?.market?.n ?? 0) + (match?.rating?.n ?? 0);
  }
  return flightCards.filter(card => (kind === "All" || card.kind === kind) && card.name.toLowerCase().includes(search))
    .sort((a,b) => evidence(b.id) - evidence(a.id));
}

export function featuredFlightCards(sorted: FlightCard[]) {
  return (["Crew", "Ship part"] as const).flatMap((kind, i) => sorted.find(card => card.kind === kind) ?? coverCards[i]!);
}

export function toggleFlightCard(selection: string[], id: string): string[] {
  if (selection.includes(id)) return selection.filter(entry => entry !== id);
  return selection.length === 2 ? [selection[0]!, id] : [...selection, id];
}

function quantity(n: number, unit: string) { return n.toLocaleString("en-US") + " " + unit + (n === 1 ? "" : "s"); }
export function cardDecision(row?: FlightRow) {
  const bought = row?.values[0], traded = row?.values[1];
  if (bought == null || traded == null) return null;
  return { bought, traded, total: bought + traded, share: bought + traded ? traded / (bought + traded) : null };
}
export function cardDecisionLabel(row?: FlightRow) {
  const decision = cardDecision(row);
  if (!decision) return "No recorded decisions";
  if (!decision.total) return "0 recorded decisions";
  return "Traded out " + decision.traded + " of " + quantity(decision.total, "time");
}
export function cardAccessLabel(row?: FlightRow) {
  const people = row?.values[6], buyers = row?.values[7], traders = row?.values[9];
  if (people == null || buyers == null || traders == null) return "Player access unavailable";
  if (people === 0) return "No recorded players with access";
  const percent = (count: number) => (count / people).toLocaleString("en-US", { style: "percent", maximumFractionDigits: 1 });
  return buyers + " of " + people + " players bought (" + percent(buyers) + ") · " +
    traders + " of " + people + " traded out (" + percent(traders) + ")";
}
export function ratingEvidence(row?: FlightRow) {
  if (!row) return "No matched-flight record";
  const games = row.values[3];
  if (games == null) return quantity(row.n, "matched flight") + " · game count unavailable";
  return quantity(row.n, "matched flight") + " · " + (games < 3 ? games + " of 3 games needed" : quantity(games, "game")) +
    (row.n < 8 ? " · " + (8 - row.n) + " more matched to reach 8" : "");
}
export function cardEffectiveness(row?: FlightRow) {
  if (!row) return "No rating";
  const section = flightSections.find(s => s.id === row.section);
  return section ? flightValue(row, section.columns[0]!, 0) : "No rating";
}
export function flightRowEvidence(row: FlightRow) {
  if (row.section === "crewMarket" || row.section === "partMarket") return cardDecisionLabel(row) + " · " + cardAccessLabel(row);
  if (row.section === "crew" || row.section === "parts") return ratingEvidence(row);
  return null;
}

export const comparisonFields = ["Cost", "Ability", "Bought", "Traded out", "Players with access", "Effectiveness", "Observed prestige difference per flight", "Rating evidence"] as const;
export function comparisonValues(card: FlightCard, observations?: CardObservations): string[] {
  const market = observations?.market;
  const observed = observations?.rating?.values[1];
  const rate = cardDecision(market);
  const percent = rate?.share == null ? "" : " (" + rate.share.toLocaleString("en-US", {style:"percent", maximumFractionDigits:1}) + ")";
  return [card.cost, card.ability, market?.values[0]?.toLocaleString("en-US") ?? "No sample",
    rate ? cardDecisionLabel(market) + percent : "No sample", cardAccessLabel(market),
    cardEffectiveness(observations?.rating), observed == null ? "No sample" :
      (observed > 0 ? "+" : "") + observed.toLocaleString("en-US", {maximumFractionDigits:2}), ratingEvidence(observations?.rating)];
}

export function outcomeDots(row: FlightRow) {
  const first = row.values[1] ?? null, second = row.values[2] ?? null, games = row.values[8];
  const delta = first == null || second == null ? null : Math.round((first - second) * 1000) / 10;
  const difference = delta === null ? "Difference unavailable" :
    (delta > 0 ? "+" : "") + delta.toLocaleString("en-US") + (Math.abs(delta) === 1 ? " percentage point" : " percentage points");
  return { first, second, label: difference + " · " + (games == null ? "game count unavailable" : quantity(games, "game")) };
}
