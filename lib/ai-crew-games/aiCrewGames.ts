import type { AiCrewDeckGame } from "@/lib/ai-crew-games/aiCrewDecks";
import { toAiCrewDataGame, toAiCrewSummary, type AiCrewGameSummary } from "@/lib/ai-crew-games/aiCrewRecord";
import type { OnlineDataGame } from "@/lib/online-data/onlineGameStats";
import { readOnlineDeckGrades } from "@/lib/online-game/onlineDeckGrades";
import { readOnlineGameLog } from "@/lib/online-game/onlineGameLog";
import { isCompletedOnlineGame, isAiCrewGame, readOnlineGameResult, type OnlineGameResult } from "@/lib/online-game/onlineGameResult";
import { supabase } from "@/lib/supabase";

// Games with AI crew live in a table of their own. Nothing here touches saved
// games, and nothing that builds history, ratings or stats may read this table.
const TABLE = "ai_crew_games";
const PAGE_SIZE = 500;

export const AI_CREW_GAMES_UNAVAILABLE =
  "AI crew games are not available yet. Try again later.";

/** The table is missing: Postgres and the API each have their own code for it. */
function isMissingTable(error: unknown) {
  const code = (error as { code?: unknown } | null)?.code;
  return code === "42P01" || code === "PGRST205";
}

export class AiCrewGamesUnavailableError extends Error {
  constructor() {
    super(AI_CREW_GAMES_UNAVAILABLE);
    this.name = "AiCrewGamesUnavailableError";
  }
}

function toError(error: unknown) {
  return isMissingTable(error) ? new AiCrewGamesUnavailableError() : error;
}

export async function listAiCrewGames(profileId: string): Promise<AiCrewGameSummary[]> {
  const games: AiCrewGameSummary[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from(TABLE)
      .select("id, game_id, seat, finishedAt:result->>finishedAt, winner:result->winner, players:result->players, concessions:result->concessions, endReason:result->>endReason")
      .eq("profile_id", profileId)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw toError(error);
    const rows = (data ?? []) as unknown as (Omit<AiCrewGameSummary, "gameId"> & { game_id: string })[];
    games.push(...rows.filter(isCompletedOnlineGame).map(({ game_id: gameId, ...row }) => ({ ...row, gameId })));
    if (rows.length < PAGE_SIZE) return games;
  }
}

export async function loadAiCrewGame(profileId: string, gameId: string) {
  const { data, error } = await supabase
    .from(TABLE)
    .select("id, seat, result")
    .eq("profile_id", profileId)
    .eq("game_id", gameId)
    .maybeSingle();
  if (error) throw toError(error);
  if (!data) return null;
  const code = String((data.result as { code?: unknown } | null)?.code ?? "");
  const result = readOnlineGameResult(data.result, { code, gameId });
  return { ...toAiCrewSummary(String(data.id), Number(data.seat), result), result };
}

const LOG_PAGE_SIZE = 50;

/** The missions and cards of every AI crew game that has them. Only their own page asks. */
export async function listAiCrewDataGames(
  profileId: string,
  games: readonly AiCrewGameSummary[],
): Promise<OnlineDataGame[]> {
  const byId = new Map(games.map((game) => [game.gameId, game]));
  const found: OnlineDataGame[] = [];
  for (let from = 0; ; from += LOG_PAGE_SIZE) {
    const { data, error } = await supabase
      .from(TABLE)
      .select("game_id, log:result->log")
      .eq("profile_id", profileId)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + LOG_PAGE_SIZE - 1);
    if (error) throw toError(error);
    const rows = (data ?? []) as unknown as { game_id: string; log: unknown }[];
    for (const row of rows) {
      const game = byId.get(String(row.game_id));
      const log = game ? readOnlineGameLog(row.log, game.players.length) : null;
      if (game && log) found.push(toAiCrewDataGame(game, log));
    }
    if (rows.length < LOG_PAGE_SIZE) return found;
  }
}

/** What deck grades and coaching are made from, for every AI crew game. Only their own views ask. */
export async function listAiCrewDeckGames(
  profileId: string,
  games: readonly AiCrewGameSummary[],
): Promise<AiCrewDeckGame[]> {
  const byId = new Map(games.map((game) => [game.gameId, game]));
  const found: AiCrewDeckGame[] = [];
  for (let from = 0; ; from += LOG_PAGE_SIZE) {
    const { data, error } = await supabase
      .from(TABLE)
      .select("game_id, code:result->>code, turns:result->turns, log:result->log, decks:result->decks")
      .eq("profile_id", profileId)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + LOG_PAGE_SIZE - 1);
    if (error) throw toError(error);
    const rows = (data ?? []) as unknown as (Pick<OnlineGameResult, "code" | "turns"> & {
      game_id: string; log: unknown; decks: unknown;
    })[];
    for (const row of rows) {
      const game = byId.get(String(row.game_id));
      if (!game) continue;
      const seats = game.players.length;
      found.push({
        game, code: row.code, turns: row.turns ?? [],
        log: readOnlineGameLog(row.log, seats), decks: readOnlineDeckGrades(row.decks, seats),
      });
    }
    if (rows.length < LOG_PAGE_SIZE) return found;
  }
}

/** Saving the same game twice keeps the first one. */
export async function saveAiCrewGame(
  profileId: string,
  seat: number,
  result: OnlineGameResult,
): Promise<{ status: "saved"; game: AiCrewGameSummary } | { status: "already-logged" }> {
  if (!isCompletedOnlineGame(result)) throw new Error("Only finished games can be added.");
  if (!isAiCrewGame(result)) throw new Error("Only games with AI crew belong here.");
  const { data, error } = await supabase
    .from(TABLE)
    .insert({ profile_id: profileId, game_id: result.gameId, seat, result })
    .select("id")
    .single();
  if ((error as { code?: unknown } | null)?.code === "23505") return { status: "already-logged" };
  if (error) throw toError(error);
  return { status: "saved", game: toAiCrewSummary(String(data.id), seat, result) };
}

export async function deleteAiCrewGame(profileId: string, gameId: string) {
  const { error } = await supabase
    .from(TABLE)
    .delete()
    .eq("profile_id", profileId)
    .eq("game_id", gameId);
  if (error) throw toError(error);
}
