import {
  normalizeConcessions,
  normalizeGameEndReason,
  normalizeTargetPrestige,
} from "@/engine/concessions";
import type { TurnInputs } from "@/engine/gameEngine";
import type {
  GameDraft,
  GameDraftGameplay,
  GameDraftPhase,
  GameDraftPlayerSnapshot,
} from "@/lib/game-draft/types";

type GameDraftRow = {
  profile_id?: string | null;
  draft_id?: string | null;
  phase?: string | null;
  revision?: number | string | null;
  updated_at?: string | null;
  device_updated_at?: string | null;
  payload?: Record<string, unknown> | null;
};

const DRAFT_PHASES: GameDraftPhase[] = [
  "player_selection",
  "setup",
  "in_progress",
  "ready_to_finish",
];

function normalizeString(value: unknown) {
  return String(value ?? "").trim();
}

function normalizeNullableString(value: unknown) {
  const normalized = normalizeString(value);
  return normalized || null;
}

function normalizeNumber(value: unknown, fallback: number = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeTimestamp(value: unknown, fallback: number = Date.now()) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  const parsed = Date.parse(String(value ?? ""));
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizePhase(value: unknown): GameDraftPhase {
  return DRAFT_PHASES.includes(value as GameDraftPhase)
    ? (value as GameDraftPhase)
    : "player_selection";
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function normalizeNumericMap(value: unknown): Record<string, number> {
  return Object.fromEntries(
    Object.entries(asRecord(value)).map(([id, amount]) => [id, normalizeNumber(amount)]),
  );
}

function normalizeTurnInputs(record: Record<string, unknown>): TurnInputs {
  return {
    prestige: normalizeNumber(record.prestige),
    contracts: normalizeNumber(record.contracts),
    failures: normalizeNumber(record.failures),
    assistRecipients: normalizeNumericMap(record.assistRecipients),
    assistPrestigeRecipients: normalizeNumericMap(record.assistPrestigeRecipients),
    objectiveCount: normalizeNumber(record.objectiveCount),
    headToHeadFirstPlaceId: normalizeNullableString(record.headToHeadFirstPlaceId),
    headToHeadSecondPlaceId: normalizeNullableString(record.headToHeadSecondPlaceId),
    ...(record.objectiveAwardsByPlayer !== undefined && {
      objectiveAwardsByPlayer: normalizeNumericMap(record.objectiveAwardsByPlayer),
    }),
    ...(record.prestigeLossByPlayer !== undefined && {
      prestigeLossByPlayer: normalizeNumericMap(record.prestigeLossByPlayer),
    }),
    ...(record.stayAtBase === true && { stayAtBase: true }),
  };
}

function normalizeGameplay(value: unknown): GameDraftGameplay | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  const record = asRecord(value);
  const currentRecord = asRecord(record.current);
  const rounds = Array.isArray(record.rounds) ? (record.rounds as GameDraftGameplay["rounds"]) : [];
  const editingRoundId = normalizeNullableString(currentRecord.editingRoundId);
  const suspendedTurn = currentRecord.suspendedTurn
    ? normalizeTurnInputs(asRecord(currentRecord.suspendedTurn))
    : null;
  const editingKnownTurn = Boolean(editingRoundId && rounds.some((round) => round.id === editingRoundId));

  return {
    turnIndex: normalizeNumber(record.turnIndex),
    rounds,
    totals: asRecord(record.totals) as GameDraftGameplay["totals"],
    current: editingKnownTurn
      ? { ...normalizeTurnInputs(currentRecord), editingRoundId, suspendedTurn }
      : suspendedTurn ?? normalizeTurnInputs(currentRecord),
    roundCount: normalizeNumber(record.roundCount),
    selectedWinnerId: normalizeNullableString(record.selectedWinnerId),
    targetPrestige: normalizeTargetPrestige(record.targetPrestige),
    concessions: normalizeConcessions(record.concessions),
    endReason: normalizeGameEndReason(record.endReason),
  };
}

function normalizeCorrection(value: unknown): GameDraft["correction"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  const record = value as Record<string, unknown>;
  const gameId = normalizeString(record.gameId);
  if (!gameId) {
    return null;
  }

  return {
    gameId,
    ...("expectedCorrectedAt" in record ? {
      expectedCorrectedAt: normalizeNullableString(record.expectedCorrectedAt),
    } : {}),
    gameCreatedAt:
      typeof record.gameCreatedAt === "number" && Number.isFinite(record.gameCreatedAt)
        ? record.gameCreatedAt
        : null,
    savedWinnerId: normalizeString(record.savedWinnerId) || null,
  };
}

export function normalizeGameDraftRow(row: GameDraftRow | null): GameDraft | null {
  if (!row) {
    return null;
  }

  const payload =
    row.payload && typeof row.payload === "object" && !Array.isArray(row.payload)
      ? row.payload
      : {};

  const profileId = normalizeString(row.profile_id);
  const draftId = normalizeString(row.draft_id);

  if (!profileId || !draftId) {
    return null;
  }

  const playerSnapshots = Array.isArray(payload.playerSnapshots)
    ? payload.playerSnapshots
        .map((snapshot): GameDraftPlayerSnapshot | null => {
          if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
            return null;
          }

          const record = snapshot as Record<string, unknown>;
          const id = normalizeString(record.id);
          const name = normalizeString(record.name);

          if (!id || !name) {
            return null;
          }

          return {
            id,
            name,
            initials: normalizeString(record.initials) || undefined,
            color: normalizeString(record.color) || undefined,
            assignedCardArtIndex:
              typeof record.assignedCardArtIndex === "number" &&
              Number.isFinite(record.assignedCardArtIndex)
                ? record.assignedCardArtIndex
                : null,
          };
        })
        .filter(
          (snapshot): snapshot is GameDraftPlayerSnapshot => Boolean(snapshot),
        )
    : [];

  return {
    profileId,
    draftId,
    phase: normalizePhase(row.phase),
    revision: normalizeNumber(row.revision),
    updatedAt: normalizeTimestamp(row.updated_at),
    deviceUpdatedAt: normalizeTimestamp(row.device_updated_at),
    selectedPlayerIds: Array.isArray(payload.selectedPlayerIds)
      ? payload.selectedPlayerIds
          .map((playerId) => normalizeString(playerId))
          .filter(Boolean)
      : [],
    selectedGroupId: normalizeNullableString(payload.selectedGroupId),
    selectedGroupName: normalizeNullableString(payload.selectedGroupName),
    turnOrder: Array.isArray(payload.turnOrder)
      ? payload.turnOrder
          .map((playerId) => normalizeString(playerId))
          .filter(Boolean)
      : [],
    playerSnapshots,
    gameplay: normalizeGameplay(payload.gameplay),
    correction: normalizeCorrection(payload.correction),
  };
}
