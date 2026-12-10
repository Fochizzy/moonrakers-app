import type { SupabaseClient } from "@supabase/supabase-js";

import { normalizeCloudSnapshot } from "../../../../../lib/cloud/normalizeCloudSnapshot";

import { requireDashboardAccess } from "../auth/serverAccess";
import { toGameArchive } from "./gameArchive";
import type { GameArchive } from "./gameArchiveTypes";

const GROUP_SELECT = `
  id,
  name,
  created_at,
  group_members (
    position,
    profile:profiles (
      id,
      player_name,
      display_name,
      favorite_color,
      assigned_card_art_index
    )
  )
`;

const GAME_SELECT = `
  id,
  host_profile_id,
  group_id,
  group_name_snapshot,
  created_at,
  winner_profile_id,
  game_participants (
    id,
    profile_id,
    is_unlinked_snapshot,
    player_name_snapshot,
    display_name_snapshot,
    color_snapshot,
    assigned_card_art_index_snapshot,
    start_order,
    total_prestige,
    direct_prestige,
    assist_prestige_received,
    objective_prestige,
    score,
    assists,
    failures,
    contracts,
    is_winner
  ),
  game_rounds (
    participant_id,
    round_index,
    prestige,
    contracts,
    failures,
    assist_recipients,
    assist_prestige_recipients,
    objective_count,
    objective_prestige,
    created_at,
    meta_type,
    linked_round_index,
    head_to_head_score_bonus
  )
`;

type ArchiveSupabaseClient = Pick<SupabaseClient, "from">;

function selectFinishedGames<Columns extends string>(
  supabase: ArchiveSupabaseClient,
  columns: Columns,
) {
  return supabase.from("games").select(columns).eq("status", "finished");
}

const REPLAY_GAME_SELECT = "id, created_at, finished_at, viewer_seat:game_participants()";
const REPLAY_GAME_PAGE_SIZE = 250;

export async function loadLatestReplayGameIdWithClient(
  supabase: ArchiveSupabaseClient,
  profileId: string,
): Promise<string | null> {
  let cursor: string | undefined;
  let latestGameId: string | null = null;
  let latestCompletion = -Infinity;
  let latestStart = -Infinity;

  for (;;) {
    // Match the replay RPC's host-or-linked-seat rule before paging.
    const query = selectFinishedGames(supabase, REPLAY_GAME_SELECT)
      .eq("viewer_seat.profile_id", profileId)
      .or(`host_profile_id.eq.${profileId},viewer_seat.not.is.null`)
      .order("id", { ascending: true })
      .limit(REPLAY_GAME_PAGE_SIZE);
    const { data, error } = await (cursor ? query.gt("id", cursor) : query);
    if (error) {
      throw error;
    }

    const games = data ?? [];
    const lastGame = games.at(-1);
    // The API may return fewer rows than requested even when more exist.
    if (!lastGame) {
      return latestGameId;
    }

    for (const game of games) {
      const startedAt = Date.parse(game.created_at);
      const finishedAt = game.finished_at ? Date.parse(game.finished_at) : startedAt;
      if (
        finishedAt > latestCompletion ||
        (finishedAt === latestCompletion && startedAt > latestStart)
      ) {
        latestGameId = game.id;
        latestCompletion = finishedAt;
        latestStart = startedAt;
      }
    }

    cursor = lastGame.id;
  }
}

/**
 * Read the signed-in player's finished-game archive straight from the row
 * tables, then reuse the app's snapshot normalizer so web totals, winners, and
 * round timelines match what the mobile app renders for the same data.
 */
export async function loadGameArchiveWithClient(
  supabase: ArchiveSupabaseClient,
  profileId: string,
): Promise<GameArchive> {
  const [profileResult, groupsResult, gamesResult] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "id, player_name, display_name, favorite_color, assigned_card_art_index",
      )
      .eq("id", profileId)
      .maybeSingle(),
    supabase.from("groups").select(GROUP_SELECT).order("name", {
      ascending: true,
    }),
    selectFinishedGames(supabase, GAME_SELECT).order("created_at", { ascending: false }),
  ]);

  if (profileResult.error) {
    throw profileResult.error;
  }

  if (groupsResult.error) {
    throw groupsResult.error;
  }

  if (gamesResult.error) {
    throw gamesResult.error;
  }

  const snapshot = normalizeCloudSnapshot({
    profile: (profileResult.data ?? null) as never,
    groups: (groupsResult.data ?? []) as never,
    games: (gamesResult.data ?? []) as never,
  });

  return toGameArchive(snapshot);
}

export async function loadGameArchive(): Promise<
  GameArchive & { profileId: string }
> {
  const { supabase, userId } = await requireDashboardAccess();
  const archive = await loadGameArchiveWithClient(supabase, userId);

  return { ...archive, profileId: userId };
}
