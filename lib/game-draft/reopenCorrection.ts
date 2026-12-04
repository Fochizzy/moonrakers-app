import { isUuid } from "@/lib/ids/uuid.ts";
import { isPlayableTurnMetaType } from "@/utils/headToHeadMission.ts";
import { hasMissingRoundByRoundDetail } from "@/utils/roundDetailAvailability.ts";

import { buildCorrectionDraft } from "./buildCorrectionDraft.ts";

type SavedGame = Parameters<typeof buildCorrectionDraft>[0]["game"] & {
  hostProfileId?: string;
};

export function correctionUnavailableReason(game: SavedGame, profileId: string) {
  if (!isUuid(game.id)) return "Only Supabase-saved games can be reopened.";
  if (!profileId || game.hostProfileId !== profileId) {
    return "Only the host who saved this game can reopen it.";
  }
  if (!game.rounds?.some((round) => isPlayableTurnMetaType(round.metaType)) ||
      hasMissingRoundByRoundDetail(game)) {
    return "This game has no round-by-round detail to correct.";
  }
  if (!game.players || game.players.length < 2 ||
      game.players.some((player) => !isUuid(player.id)) ||
      new Set(game.players.map((player) => player.id)).size !== game.players.length) {
    return "The original players cannot all be matched to saved accounts.";
  }
  return null;
}

export function prepareCorrection(game: SavedGame, profileId: string) {
  const unavailable = correctionUnavailableReason(game, profileId);
  if (unavailable) throw new Error(unavailable);

  const draft = buildCorrectionDraft({ game, profileId });
  const scoreChanges = (game.players ?? []).flatMap((player) => {
    const saved = game.totals?.[player.id];
    const rebuilt = draft.gameplay?.totals[player.id];
    if (!saved || !rebuilt || (saved.score === rebuilt.score && saved.totalPrestige === rebuilt.totalPrestige)) {
      return [];
    }
    return [player.name ?? player.displayName ?? player.id];
  });
  return { draft, scoreChanges };
}
