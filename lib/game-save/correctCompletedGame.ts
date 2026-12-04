import { buildCompletedGamePayload } from "./buildCompletedGamePayload";

type SupabaseRpcClient = {
  rpc: (
    name: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: unknown }>;
};

/**
 * Replaces a finished game's rounds, totals and winner in place. The game keeps
 * its id, date, group and players; the server rejects a different player set.
 */
export async function correctCompletedGame(
  input: Parameters<typeof buildCompletedGamePayload>[0] & { gameId: string },
  deps: { supabaseClient?: SupabaseRpcClient } = {},
) {
  const gameId = String(input.gameId ?? "").trim();
  if (!gameId) {
    throw new Error("gameId is required to correct a game");
  }

  const payload = buildCompletedGamePayload(input);
  const supabaseClient =
    deps.supabaseClient ?? (await import("../supabase")).supabase;
  const { data, error } = await supabaseClient.rpc("correct_completed_game", {
    target_game_id: gameId,
    payload,
  });

  if (error) {
    throw error;
  }

  return data ?? gameId;
}
