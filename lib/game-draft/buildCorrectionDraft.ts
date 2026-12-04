import {
  getConcededPlayerIds,
  getNextActiveTurnIndex,
  normalizeConcessions,
  normalizeTargetPrestige,
  resolveActiveTurnIndex,
} from "@/engine/concessions.ts";
import {
  buildTotals,
  getScoreForAssist,
  getScoreForContracts,
  getScoreForFailures,
  type Round,
} from "@/engine/gameEngine.ts";
import { createUuid } from "@/lib/ids/uuid.ts";
import { isPlayableTurnMetaType } from "@/utils/headToHeadMission.ts";

import type { GameDraft } from "./types.ts";

type CorrectableGame = {
  id: string;
  createdAt?: number;
  correctionVersion?: string | null;
  groupId?: string;
  groupName?: string;
  players?: Array<{
    id: string;
    name?: string;
    displayName?: string;
    initials?: string;
    color?: string;
    assignedCardArtIndex?: number | null;
    startOrder?: number;
  }>;
  rounds?: Round[];
  winnerId?: string;
  targetPrestige?: number | null;
  concessions?: unknown;
  totals?: NonNullable<GameDraft["gameplay"]>["totals"];
};

function finiteOr(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/**
 * Turns a finished game into an in-progress draft so the host can fix turns on
 * the normal game screen. Finishing that draft corrects the original game in
 * place instead of saving a new one (see draft.correction).
 */
export function buildCorrectionDraft({
  profileId,
  game,
  now = Date.now(),
  draftId = createUuid(),
}: {
  profileId: string;
  game: CorrectableGame;
  now?: number;
  draftId?: string;
}): GameDraft {
  const gameId = String(game?.id ?? "").trim();
  if (!gameId) {
    throw new Error("This game has no saved id, so it cannot be reopened.");
  }

  const orderedPlayers = (game.players ?? [])
    .map((player, index) => ({ player, index }))
    .sort(
      (left, right) =>
        finiteOr(left.player.startOrder, left.index) -
        finiteOr(right.player.startOrder, right.index),
    )
    .map(({ player }) => player)
    .filter((player) => String(player?.id ?? "").trim());

  if (orderedPlayers.length < 2) {
    throw new Error("This game needs at least two players to be reopened.");
  }

  const orderedIds = orderedPlayers.map((player) => String(player.id));
  const rounds: Round[] = (game.rounds ?? []).map((round) => ({
    ...round,
    assistRecipients: { ...(round.assistRecipients ?? {}) },
    assistPrestigeRecipients: { ...(round.assistPrestigeRecipients ?? {}) },
  }));

  if (!rounds.length) {
    throw new Error("This game has no round-by-round detail to correct.");
  }

  if (rounds.every((round) => !round.metaType && !round.headToHeadScoreBonus)) {
    // Legacy saves kept placement bonuses in each player's score but omitted
    // the attribution. Carry the saved bonus on their last available row.
    for (const playerId of orderedIds) {
      const saved = game.totals?.[playerId];
      if (!saved || !Number.isFinite(saved.score) || !Number.isFinite(saved.totalPrestige)) continue;
      const baseline = Number(saved.totalPrestige) + getScoreForContracts(saved.contracts ?? 0) +
        getScoreForAssist(saved.assists ?? 0) - getScoreForFailures(saved.failures ?? 0);
      const bonus = Number(saved.score) - baseline;
      if (bonus <= 0) continue;
      const lastRound = rounds.slice().reverse().find((round) => round.playerId === playerId);
      if (lastRound) lastRound.headToHeadScoreBonus = bonus;
    }
  }

  const playedTurns = rounds.filter((round) => isPlayableTurnMetaType(round.metaType));

  // The target and concessions come back with the game, so a correction can
  // add, undo or keep them. How the game ended is worked out again on save.
  const targetPrestige = normalizeTargetPrestige(game.targetPrestige);
  const concessions = normalizeConcessions(game.concessions).filter((concession) =>
    orderedIds.includes(concession.playerId),
  );
  const concededIds = getConcededPlayerIds(concessions);
  const lastTurnPlayerId = playedTurns[playedTurns.length - 1]?.playerId;
  const lastTurnIndex = lastTurnPlayerId ? orderedIds.indexOf(lastTurnPlayerId) : -1;
  const turnIndex = lastTurnIndex >= 0
    ? getNextActiveTurnIndex(lastTurnIndex, orderedIds, concededIds)
    : resolveActiveTurnIndex(playedTurns.length % orderedIds.length, orderedIds, concededIds);

  return {
    profileId: String(profileId ?? "").trim(),
    draftId,
    phase: "in_progress",
    revision: 0,
    updatedAt: now,
    deviceUpdatedAt: now,
    selectedPlayerIds: orderedIds,
    selectedGroupId: game.groupId ?? null,
    selectedGroupName: game.groupName ?? null,
    turnOrder: orderedIds,
    playerSnapshots: orderedPlayers.map((player) => ({
      id: String(player.id),
      name: player.name ?? player.displayName ?? "Unknown",
      initials: player.initials,
      color: player.color,
      assignedCardArtIndex: player.assignedCardArtIndex ?? null,
    })),
    gameplay: {
      turnIndex,
      rounds,
      totals: buildTotals(
        rounds,
        orderedPlayers.map((player) => ({ id: String(player.id), name: player.name ?? "" })),
      ) as unknown as NonNullable<GameDraft["gameplay"]>["totals"],
      current: {
        prestige: 0,
        contracts: 0,
        failures: 0,
        assistRecipients: {},
        assistPrestigeRecipients: {},
        objectiveCount: 0,
        headToHeadFirstPlaceId: null,
        headToHeadSecondPlaceId: null,
      },
      roundCount: playedTurns.length,
      // The winner is recomputed from the corrected scores when finishing.
      selectedWinnerId: null,
      targetPrestige,
      concessions,
      endReason: null,
    },
    correction: {
      gameId,
      gameCreatedAt: finiteOr(game.createdAt, now),
      savedWinnerId: String(game.winnerId ?? "").trim() || null,
      ...("correctionVersion" in game ? { expectedCorrectedAt: game.correctionVersion ?? null } : {}),
    },
  };
}
