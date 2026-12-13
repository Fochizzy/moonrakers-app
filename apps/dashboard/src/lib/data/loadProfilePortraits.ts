import type { requireDashboardAccess } from "../auth/serverAccess";

type DashboardSupabase = Awaited<ReturnType<typeof requireDashboardAccess>>["supabase"];
type ProfilePortrait = { color: string | null; assignedCardArtIndex: number | null };

export async function loadProfilePortraits(
  supabase: DashboardSupabase,
  playerIds: string[],
): Promise<Map<string, ProfilePortrait>> {
  const ids = [...new Set(playerIds.filter(Boolean))];
  if (!ids.length) return new Map();

  const { data, error } = await supabase
    .from("profiles")
    .select("id, favorite_color, assigned_card_art_index")
    .in("id", ids);

  // Keep the leaderboard and profile usable with their published portrait data.
  return new Map((error ? [] : data ?? []).map((profile) => [
    profile.id,
    { color: profile.favorite_color, assignedCardArtIndex: profile.assigned_card_art_index },
  ]));
}
