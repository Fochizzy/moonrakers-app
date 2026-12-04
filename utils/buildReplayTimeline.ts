import {
  buildTotals,
  groupRoundsByTurn,
  type PlayerLike,
  type PlayerTotals,
  type Round,
} from "@/engine/gameEngine";
import { isPlayableTurnMetaType } from "@/utils/headToHeadMission";
import { normalizeReplayRounds } from "@/utils/roundReplay";

export type ReplayTimelineRound = {
  id?: string;
  playerId?: string;
  prestige?: number;
  contracts?: number;
  failures?: number;
  assistRecipients?: Record<string, number> | null;
  assistPrestigeRecipients?: Record<string, number> | null;
  objectiveCount?: number;
  objectivePrestige?: number;
  createdAt?: number;
  metaType?: Round["metaType"];
  linkedTurnId?: string;
  headToHeadScoreBonus?: number;
};

export type ReplayTimelineStep = {
  round: number;
  snapshot: Record<string, PlayerTotals>;
};

/**
 * Turns a saved game's rounds into the cumulative per-round snapshots the
 * replay stepper consumes. Each step holds the standings as of that turn,
 * including the assist attribution maps engine buildTotals records, so the
 * replay can name who assisted whom and what they gained.
 *
 * Bonus objectives, head-to-head placements, and mission losses appear on
 * their linked turn's snapshot even if their rows arrive out of order.
 */
export function buildReplayTimeline(
  rounds: readonly ReplayTimelineRound[] | null | undefined,
  players: readonly PlayerLike[] | null | undefined,
): ReplayTimelineStep[] {
  const safePlayers = Array.isArray(players) ? [...players] : [];
  const safeRounds = Array.isArray(rounds) ? rounds : [];

  if (!safeRounds.length || !safePlayers.length) return [];

  const steps: ReplayTimelineStep[] = [];
  const consumed: Round[] = [];

  for (const turn of groupRoundsByTurn(normalizeReplayRounds(safeRounds))) {
    const mainRound = turn[0];
    if (!mainRound) continue;
    consumed.push(...turn);
    const snapshot = buildTotals(consumed, safePlayers);

    if (!isPlayableTurnMetaType(mainRound.metaType)) {
      // Older timeline rows sometimes omit the parent reference.
      const previousStep = steps[steps.length - 1];
      if (previousStep) previousStep.snapshot = snapshot;
      continue;
    }

    steps.push({ round: steps.length + 1, snapshot });
  }

  return steps;
}

export default buildReplayTimeline;
