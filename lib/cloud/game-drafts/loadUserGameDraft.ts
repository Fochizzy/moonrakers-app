import type { GameDraft } from "@/lib/game-draft/types";
import { isUuid } from "@/lib/ids/uuid";
import { supabase } from "@/lib/supabase";

import { normalizeGameDraftRow } from "./normalizeGameDraftRow";

export async function loadUserGameDraft(profileId: string): Promise<GameDraft | null> {
  const normalizedProfileId = String(profileId ?? "").trim();
  if (!normalizedProfileId) {
    return null;
  }

  const { data, error } = await supabase.rpc("load_game_draft_v2", {
    target_profile_id: normalizedProfileId,
  });

  if (error) {
    throw new Error(error.message, { cause: error });
  }

  return normalizeGameDraftRow(data);
}

export async function hasFinishedGameDraft(profileId: string, draftId: string) {
  if (!isUuid(draftId)) return false;
  const { data, error } = await supabase.from("games").select("id")
    .eq("host_profile_id", profileId)
    .eq("client_game_id", draftId)
    .eq("status", "finished")
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}
