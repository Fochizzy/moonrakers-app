import type { SupabaseClient } from "@supabase/supabase-js";

import type { DashboardPlayerOption } from "@/components/layout/DashboardTopbar";
import { resolvePlayerName } from "@/lib/playerName";

type ProfileNameRow = {
  id: string;
  player_name: string | null;
  display_name: string | null;
};

/**
 * Everyone the topbar's focus dropdown can switch to.
 *
 * Deleting an account keeps its profile row as a tombstone (`deleted_at` set,
 * `player_name` 'deleted-<id>') so old games and ELO replays still resolve,
 * and the profiles RLS does not hide it. Single-profile lookups by id should
 * still find a tombstone; a list of people to pick from should not.
 */
export async function loadFocusPlayerOptions(
  supabase: Pick<SupabaseClient, "from">,
): Promise<DashboardPlayerOption[]> {
  const { data } = await supabase
    .from("profiles")
    .select("id, player_name, display_name")
    .is("deleted_at", null);

  return ((data ?? []) as ProfileNameRow[])
    .map((row) => ({
      id: String(row.id),
      label: resolvePlayerName(row),
    }))
    .sort((left, right) => left.label.localeCompare(right.label));
}
