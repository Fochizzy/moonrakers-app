import type { Round } from "@/engine/gameEngine";
import { isLinkedTurnMetaType, isPlayableTurnMetaType } from "@/utils/headToHeadMission";
import { readFiniteNumber } from "@/utils/numbers";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function number(value: unknown): number {
  return readFiniteNumber(value) ?? 0;
}

function numericRecord(value: unknown): Record<string, number> {
  return Object.fromEntries(
    Object.entries(asRecord(value)).map(([id, amount]) => [id, number(amount)]),
  );
}

export function readRoundMetaType(value: unknown): Round["metaType"] {
  const type = typeof value === "string" ? value : undefined;
  return type === "main" || isLinkedTurnMetaType(type) ? (type as Round["metaType"]) : undefined;
}

/** Normalize recorded turns and older timeline entries for engine replay. */
export function normalizeReplayRounds(rounds: readonly unknown[]): Round[] {
  return rounds.flatMap((entry, index) => {
    const round = asRecord(entry);
    const playerId = String(round.playerId ?? "").trim();
    if (!playerId) return [];

    const objectiveCount = Math.max(0, Math.floor(number(round.objectiveCount ?? round.objectivePrestige)));
    const assistPrestigeRecipients = numericRecord(round.assistPrestigeRecipients);
    const inlineAssistPrestige = number(round.assistPrestigeReceived);
    if (inlineAssistPrestige > 0 && !Object.keys(assistPrestigeRecipients).length) {
      // Imported timelines can store the actor's received prestige on the row.
      assistPrestigeRecipients[playerId] = inlineAssistPrestige;
    }

    return [{
      id: String(round.id ?? `replay-round-${index}`),
      playerId,
      prestige: number(round.directPrestige ?? round.prestige),
      contracts: number(round.contracts),
      failures: number(round.failures),
      assistRecipients: numericRecord(round.assistRecipients),
      assistPrestigeRecipients,
      objectiveCount,
      objectivePrestige: objectiveCount,
      createdAt: number(round.createdAt),
      metaType: readRoundMetaType(round.metaType),
      linkedTurnId: typeof round.linkedTurnId === "string" ? round.linkedTurnId : undefined,
      headToHeadScoreBonus: number(round.headToHeadScoreBonus),
    }];
  });
}

export function countPlayableTurns(rounds: readonly unknown[]): number {
  return rounds.filter((round) => {
    const metaType = asRecord(round).metaType;
    return isPlayableTurnMetaType(typeof metaType === "string" ? metaType : undefined);
  }).length;
}
