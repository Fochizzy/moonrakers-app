import type { GameDraft } from "@/lib/game-draft/types";
import { supabase } from "@/lib/supabase";

import { normalizeGameDraftRow } from "./normalizeGameDraftRow";

export async function saveUserGameDraft(
  draft: GameDraft,
  expected: Pick<GameDraft, "draftId" | "revision"> | null,
): Promise<GameDraft> {
  const profileId = String(draft?.profileId ?? "").trim();
  const draftId = String(draft?.draftId ?? "").trim();

  if (!profileId) {
    throw new Error("Signed-in profile required to save a game draft.");
  }

  if (!draftId) {
    throw new Error("Draft id required to save a game draft.");
  }

  const { data, error } = await supabase.rpc("write_game_draft_v2", {
    target_profile_id: profileId,
    next_draft_id: draftId,
    next_phase: draft.phase,
    next_device_updated_at: new Date(draft.deviceUpdatedAt).toISOString(),
    expected_draft_id: expected?.draftId ?? null,
    expected_revision: expected?.revision ?? null,
    next_payload: {
      selectedPlayerIds: draft.selectedPlayerIds,
      selectedGroupId: draft.selectedGroupId ?? null,
      selectedGroupName: draft.selectedGroupName ?? null,
      turnOrder: draft.turnOrder,
      playerSnapshots: draft.playerSnapshots,
      gameplay: draft.gameplay ?? null,
      correction: draft.correction ?? null,
    },
  });

  if (error) {
    throw new Error(error.message, { cause: error });
  }

  const saved = normalizeGameDraftRow(data);
  if (!saved) {
    throw new Error("Your draft changed on another device. Reopen the app to load the current draft.");
  }
  return saved;
}
