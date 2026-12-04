import type { GameDraftGameplay } from "./types.ts";

/**
 * Callers that patch turn state (the game screen, the head-to-head mission
 * screen) predate targets and concessions and rebuild gameplay from scratch.
 * Fields they leave out keep their stored value instead of being wiped.
 */
export function carryForwardGameEndState(
  next: GameDraftGameplay,
  previous: GameDraftGameplay | null | undefined,
): GameDraftGameplay {
  return {
    ...next,
    targetPrestige:
      next.targetPrestige !== undefined ? next.targetPrestige : previous?.targetPrestige ?? null,
    concessions: next.concessions ?? previous?.concessions ?? [],
    endReason: next.endReason !== undefined ? next.endReason : previous?.endReason ?? null,
  };
}
