import { supabase } from "@/lib/supabase";

export async function deleteUserGameDraft(profileId: string, draftId: string, revision?: number) {
  const normalizedProfileId = String(profileId ?? "").trim();
  if (!normalizedProfileId || !draftId) {
    return;
  }

  const { error } = await supabase.rpc("delete_game_draft_v2", {
    target_profile_id: normalizedProfileId,
    target_draft_id: draftId,
    expected_revision: revision ?? null,
  });

  if (error) {
    throw new Error(error.message, { cause: error });
  }
}
