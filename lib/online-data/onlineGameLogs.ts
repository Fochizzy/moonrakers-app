import type { OnlineDataGame } from "@/lib/online-data/onlineGameStats";
import { readOnlineGameLog } from "@/lib/online-game/onlineGameLog";
import type { OnlineGameResult } from "@/lib/online-game/onlineGameResult";
import { supabase } from "@/lib/supabase";

// Card logs of online games between people. They sit beside the saved games
// and nothing that ranks, rates or charts may read them.
const TABLE = "online_game_logs";
const PAGE_SIZE = 50;

/** The table is missing: Postgres and the API each have their own code for it. */
function isMissingTable(error: unknown) {
  const code = (error as { code?: unknown } | null)?.code;
  return code === "42P01" || code === "PGRST205";
}

/** Adds the log to a game that was just saved. The game stands without it. */
export async function saveOnlineGameLog(gameId: string, result: OnlineGameResult) {
  if (!result.log) return;
  const row = { game_id: gameId, first_seat: result.firstSeat, log: result.log };
  const { error } = await supabase.from(TABLE).insert(row);
  if (error && (error as { code?: unknown }).code !== "23505") throw error;
}

/** Whether there is anything for the page to show. False until its table exists. */
export async function hasOnlineGameLogs(): Promise<boolean> {
  const { data, error } = await supabase.from(TABLE).select("game_id").limit(1);
  if (error) {
    if (isMissingTable(error)) return false;
    throw error;
  }
  return Boolean(data?.length);
}

type LogRow = {
  game_id: string;
  first_seat: number;
  log: unknown;
  games: {
    created_at: string;
    finished_at: string | null;
    game_participants: {
      profile_id: string | null;
      start_order: number;
      is_winner: boolean;
      total_prestige: number | null;
      player_name_snapshot: string;
      display_name_snapshot: string | null;
    }[];
  } | null;
};

function readRow(row: LogRow, profileId: string): OnlineDataGame | null {
  const participants = [...(row.games?.game_participants ?? [])].sort(
    (a, b) => a.start_order - b.start_order,
  );
  const count = participants.length;
  const log = readOnlineGameLog(row.log, count);
  if (!row.games || !log || row.first_seat >= count) return null;
  // Saved games list players in turn order, starting with whoever went first.
  const bySeat = participants.map(
    (_, seat) => participants[(seat - row.first_seat + count) % count] as (typeof participants)[number],
  );
  return {
    gameId: String(row.game_id),
    finishedAt: row.games.finished_at ?? row.games.created_at,
    winner: bySeat.findIndex((participant) => participant.is_winner),
    mySeat: bySeat.findIndex((participant) => participant.profile_id === profileId),
    seats: bySeat.map((participant) => {
      if (participant.profile_id === profileId) return { key: profileId, name: "You" };
      const name = participant.display_name_snapshot || participant.player_name_snapshot;
      return { key: participant.profile_id ?? `name:${name}`, name };
    }),
    prestige: bySeat.map((participant) => participant.total_prestige ?? 0),
    log,
  };
}

/** Every online game this player was in that has a log, newest first. */
export async function loadOnlineDataGames(profileId: string): Promise<OnlineDataGame[]> {
  const games: OnlineDataGame[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from(TABLE)
      .select(
        "game_id, first_seat, log, games(created_at, finished_at, game_participants(profile_id, start_order, is_winner, total_prestige, player_name_snapshot, display_name_snapshot))",
      )
      .order("created_at", { ascending: false })
      .order("game_id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) {
      if (isMissingTable(error)) return [];
      throw error;
    }
    const rows = (data ?? []) as unknown as LogRow[];
    for (const row of rows) {
      const game = readRow(row, profileId);
      if (game) games.push(game);
    }
    if (rows.length < PAGE_SIZE) break;
  }
  return games.sort((a, b) => Date.parse(b.finishedAt) - Date.parse(a.finishedAt));
}
