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
  input: Parameters<typeof buildCompletedGamePayload>[0] & {
    gameId: string;
    expectedCorrectedAt?: string | null;
  },
  deps: { supabaseClient?: SupabaseRpcClient } = {},
) {
  const gameId = String(input.gameId ?? "").trim();
  if (!gameId) {
    throw new Error("gameId is required to correct a game");
  }
  if (input.expectedCorrectedAt === undefined) {
    throw new Error("Discard this older correction draft and reopen the saved game from History.");
  }

  const payload = buildCompletedGamePayload(input);
  const supabaseClient =
    deps.supabaseClient ?? (await import("../supabase")).supabase;
  const { data, error } = await supabaseClient.rpc("correct_completed_game_v2", {
    target_game_id: gameId,
    payload,
    expected_corrected_at: input.expectedCorrectedAt,
  });

  if (error) {
    throw error;
  }

  return data ?? gameId;
}
