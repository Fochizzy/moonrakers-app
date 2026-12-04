import {
  buildParticipantConcessionFields,
  normalizeConcessions,
  normalizeGameEndReason,
  normalizeTargetPrestige,
} from "@/engine/concessions.ts";
import { coerceUuid } from "@/lib/ids/uuid.ts";

type Input = {
  hostProfileId: string;
  activeGame: {
    id: string;
    createdAt?: number;
    groupId?: string;
    groupName?: string;
    targetPrestige?: number | null;
    endReason?: string | null;
    concessions?: unknown;
    players?: Array<{
      id: string;
      name?: string;
      displayName?: string;
      color?: string;
      assignedCardArtIndex?: number | null;
      startOrder?: number;
    }>;
    rounds?: Array<{
      id?: string;
      playerId: string;
      prestige?: number;
      contracts?: number;
      failures?: number;
      assistRecipients?: Record<string, number>;
      assistPrestigeRecipients?: Record<string, number>;
      objectiveCount?: number;
      objectivePrestige?: number;
      createdAt?: number;
      metaType?: string;
      linkedTurnId?: string;
      headToHeadScoreBonus?: number;
    }>;
    totals?: Record<
      string,
      {
        prestige?: number;
        totalPrestige?: number;
        directPrestige?: number;
        assistPrestigeReceived?: number;
        objectivePrestige?: number;
        score?: number;
        assists?: number;
        failures?: number;
        contracts?: number;
      }
    >;
  };
  winnerId?: string | null;
};

function toNumber(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toNonNegativeNumber(value: unknown) {
  return Math.max(0, toNumber(value));
}

function toNonNegativeRecord(value: Record<string, number> | undefined) {
  return Object.fromEntries(
    Object.entries(value ?? {}).map(([key, amount]) => [
      key,
      toNonNegativeNumber(amount),
    ]),
  );
}

export function buildCompletedGamePayload(input: Input) {
  const clientGameId = coerceUuid(input.activeGame.id);
  const concessions = normalizeConcessions(input.activeGame.concessions);
  const targetPrestige = normalizeTargetPrestige(input.activeGame.targetPrestige);
  const endReason = normalizeGameEndReason(input.activeGame.endReason);
  const rounds = input.activeGame.rounds ?? [];
  const roundIndexById = new Map<string, number>();
  rounds.forEach((round, index) => {
    if (round.id) roundIndexById.set(round.id, index);
  });

  return {
    host_profile_id: input.hostProfileId,
    ...(clientGameId ? { client_game_id: clientGameId } : {}),
    created_at: input.activeGame.createdAt
      ? new Date(input.activeGame.createdAt).toISOString()
      : undefined,
    group_id: input.activeGame.groupId ?? null,
    group_name_snapshot: input.activeGame.groupName ?? null,
    winner_profile_id: input.winnerId ?? null,
    // Older app versions send neither field; the server treats that as a game
    // played out with no recorded target.
    ...(targetPrestige !== null ? { target_prestige: targetPrestige } : {}),
    ...(endReason ? { end_reason: endReason } : {}),
    participants: (input.activeGame.players ?? []).map((player) => {
      const totals = input.activeGame.totals?.[player.id] ?? {};
      return {
        profile_id: player.id,
        player_name_snapshot: player.name ?? "Unknown Player",
        display_name_snapshot: player.displayName ?? null,
        color_snapshot: player.color ?? null,
        assigned_card_art_index_snapshot:
          typeof player.assignedCardArtIndex === "number" &&
          Number.isFinite(player.assignedCardArtIndex)
            ? player.assignedCardArtIndex
            : null,
        start_order: player.startOrder ?? 0,
        total_prestige: toNumber(totals.totalPrestige ?? totals.prestige),
        direct_prestige: toNumber(totals.directPrestige),
        assist_prestige_received: toNonNegativeNumber(totals.assistPrestigeReceived),
        objective_prestige: toNumber(totals.objectivePrestige),
        score: toNumber(totals.score),
        assists: toNumber(totals.assists),
        failures: toNumber(totals.failures),
        contracts: toNumber(totals.contracts),
        ...buildParticipantConcessionFields(player.id, concessions),
      };
    }),
    rounds: rounds.map((round, index) => ({
      participant_id: round.playerId,
      round_index: index,
      prestige: toNumber(round.prestige),
      contracts: toNumber(round.contracts),
      failures: toNumber(round.failures),
      assist_recipients: round.assistRecipients ?? {},
      assist_prestige_recipients: toNonNegativeRecord(
        round.assistPrestigeRecipients,
      ),
      objective_count: toNumber(round.objectiveCount),
      objective_prestige: toNumber(round.objectivePrestige),
      created_at: round.createdAt
        ? new Date(round.createdAt).toISOString()
        : undefined,
      // Turn structure, so a reopened game shows side rounds under their turn.
      meta_type: round.metaType ?? null,
      linked_round_index:
        round.linkedTurnId !== undefined
          ? roundIndexById.get(round.linkedTurnId) ?? null
          : null,
      head_to_head_score_bonus: toNumber(round.headToHeadScoreBonus),
    })),
  };
}
