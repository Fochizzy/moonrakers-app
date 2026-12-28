import type { AnalyticsRpcClient } from "./internal.ts";
import { flightCardById, canonicalFlightCardId } from "./flightCardExplorer.ts";

export type CardExample = {
  gameId: string; turn: number; event: number; card: string; name: string; own: boolean;
  action: "Bought" | "Traded out" | "Played" | "Activated"; mission: string | null;
  outcome: "success" | "fail" | null; chartTurn: number | null;
};
export async function getCardExamples(client: AnalyticsRpcClient, size: number | null, tables: boolean, game?: string, event?: number) {
  if (game !== undefined && (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(game) ||
    !Number.isSafeInteger(event) || event! < 0)) return [];
  const { data, error } = await client.rpc<CardExample[]>("get_my_card_turn_examples", {
    p_size: size, p_tables: tables, p_game: game ?? null, p_event: event ?? null,
  });
  if (error || !Array.isArray(data)) throw new Error("Recorded card examples could not be loaded.");
  return data;
}
export function cardExampleParams(example: CardExample) {
  return { gameId: example.gameId, turn: String(example.turn), event: String(example.event), card: example.card };
}
export function cardExampleName(example: CardExample) {
  return flightCardById.get(example.card)?.name ?? example.name;
}
export function exampleForCard(examples: CardExample[], id: string, report: string, ownOnly = false, measure = "compare") {
  const market = report === "crewMarket" || report === "partMarket";
  const boughtOnly = market && ["0","7","8"].includes(measure) || report === "cardMoves" && measure === "0";
  const tradedOnly = market && ["1","2","3","4","9","10"].includes(measure);
  if (market && measure === "5" || report === "cardMoves" && measure !== "0" || report === "armory" && measure !== "0") return undefined;
  const choices = examples.filter(e => {
    const original = canonicalFlightCardId({card:e.card,section:"",name:""});
    return (e.card === id || original === id) && (!ownOnly || e.own) &&
      (!market || e.action === "Bought" || e.action === "Traded out") &&
      (!(boughtOnly || report === "armory") || e.action === "Bought") && (!tradedOnly || e.action === "Traded out");
  });
  if (report === "crew" || report === "parts" || report === "purchase") {
    return choices.find(e => e.action === "Played" || e.action === "Activated") ?? choices.find(e => e.action === "Bought");
  }
  return choices[0];
}
