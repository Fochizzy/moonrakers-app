import { buildTotals, type TurnInputs } from "@/engine/gameEngine";
import { countPlayableTurns } from "@/utils/roundReplay";
import {
  HEAD_TO_HEAD_CURRENT_TURN_FIRST_PLACE_SCORE_BONUS,
  HEAD_TO_HEAD_OTHER_PLAYER_FIRST_PLACE_SCORE_BONUS,
  HEAD_TO_HEAD_SECOND_PLACE_SCORE_BONUS,
  sanitizeHeadToHeadSelection,
} from "@/utils/headToHeadMission";

export type SessionTurnState = TurnInputs;

export type SessionRound = {
  id: string;
  playerId: string;
  prestige: number;
  contracts: number;
  failures: number;
  assistRecipients: Record<string, number>;
  assistPrestigeRecipients: Record<string, number>;
  objectiveCount: number;
  objectivePrestige: number;
  createdAt: number;
  metaType?: "main" | "bonusObjective" | "headToHeadFirstPlace" | "headToHeadSecondPlace" | "prestigeLoss";
  linkedTurnId?: string;
  headToHeadScoreBonus?: number;
};

type SubmitRoundCandidateInput = {
  activeTurnPlayerId: string;
  current: SessionTurnState;
  existingRounds: SessionRound[];
  objectiveAwardsByPlayer?: Record<string, number>;
  prestigeLossByPlayer?: Record<string, number>;
  now?: () => number;
  createRoundId?: (playerId: string, createdAt: number) => string;
};

type EditRoundCandidateInput = {
  editingRoundId: string;
  current: SessionTurnState;
  existingRounds: SessionRound[];
  objectiveAwardsByPlayer?: Record<string, number>;
  prestigeLossByPlayer?: Record<string, number>;
  now?: () => number;
  createRoundId?: (playerId: string, createdAt: number) => string;
};

type FinishGameStateInput<TGamePlayer extends Record<string, unknown>> = {
  activeGame: Record<string, unknown>;
  players: TGamePlayer[];
  rounds: SessionRound[];
  winnerId: string | null;
};

function toNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function clampBinary(value: unknown): 0 | 1 {
  return toNumber(value) > 0 ? 1 : 0;
}

function clampObjectiveCount(value: unknown): number {
  return Math.max(0, Math.floor(toNumber(value)));
}

export function sanitizeCurrentTurnForRound(source: SessionTurnState): SessionTurnState {
  const assistRecipients = source.stayAtBase
    ? {}
    : Object.fromEntries(
        Object.entries(source.assistRecipients ?? {}).filter(([, value]) => toNumber(value) > 0),
      );

  const assistPrestigeRecipients = Object.fromEntries(
    Object.entries(source.assistPrestigeRecipients ?? {}).filter(
      ([playerId]) => toNumber(assistRecipients[playerId]) > 0,
    ),
  ) as Record<string, number>;

  const placements = sanitizeHeadToHeadSelection(
    source.stayAtBase ? null : source.headToHeadFirstPlaceId,
    source.stayAtBase ? null : source.headToHeadSecondPlaceId,
  );

  return {
    prestige: toNumber(source.prestige),
    contracts: source.stayAtBase ? 0 : clampBinary(source.contracts),
    failures: source.stayAtBase ? 0 : clampBinary(source.failures),
    assistRecipients,
    assistPrestigeRecipients,
    objectiveCount: clampObjectiveCount(source.objectiveCount),
    headToHeadFirstPlaceId: placements.firstPlaceId,
    headToHeadSecondPlaceId: placements.secondPlaceId,
  };
}

function createSessionRound(args: {
  playerId: string;
  current: SessionTurnState;
  createdAt: number;
  createRoundId?: (playerId: string, createdAt: number) => string;
}): SessionRound {
  return {
    id: args.createRoundId
      ? args.createRoundId(args.playerId, args.createdAt)
      : `${args.playerId}-${args.createdAt}`,
    playerId: args.playerId,
    prestige: toNumber(args.current.prestige),
    contracts: clampBinary(args.current.contracts),
    failures: clampBinary(args.current.failures),
    assistRecipients: { ...(args.current.assistRecipients ?? {}) },
    assistPrestigeRecipients: { ...(args.current.assistPrestigeRecipients ?? {}) },
    objectiveCount: clampObjectiveCount(args.current.objectiveCount),
    objectivePrestige: clampObjectiveCount(args.current.objectiveCount),
    createdAt: args.createdAt,
  };
}

export function createHeadToHeadPlacementRounds(args: {
  linkedTurnId: string;
  activeTurnPlayerId: string;
  current: SessionTurnState;
  now?: () => number;
  createRoundId?: (playerId: string, createdAt: number) => string;
}): SessionRound[] {
  const now = args.now ?? Date.now;
  const { firstPlaceId, secondPlaceId } = sanitizeHeadToHeadSelection(
    args.current.headToHeadFirstPlaceId,
    args.current.headToHeadSecondPlaceId,
  );

  if (!firstPlaceId || !secondPlaceId) {
    return [];
  }

  const firstCreatedAt = now();
  const secondCreatedAt = now();

  return [
    {
      id: args.createRoundId
        ? args.createRoundId(`${firstPlaceId}-head-to-head-first`, firstCreatedAt)
        : `${args.linkedTurnId}-h2h-first-${firstPlaceId}`,
      playerId: firstPlaceId,
      prestige: 1,
      contracts: 0,
      failures: 0,
      assistRecipients: {},
      assistPrestigeRecipients: {},
      objectiveCount: 0,
      objectivePrestige: 0,
      createdAt: firstCreatedAt,
      metaType: "headToHeadFirstPlace",
      linkedTurnId: args.linkedTurnId,
      headToHeadScoreBonus:
        firstPlaceId === args.activeTurnPlayerId
          ? HEAD_TO_HEAD_CURRENT_TURN_FIRST_PLACE_SCORE_BONUS
          : HEAD_TO_HEAD_OTHER_PLAYER_FIRST_PLACE_SCORE_BONUS,
    },
    {
      id: args.createRoundId
        ? args.createRoundId(`${secondPlaceId}-head-to-head-second`, secondCreatedAt)
        : `${args.linkedTurnId}-h2h-second-${secondPlaceId}`,
      playerId: secondPlaceId,
      prestige: 0,
      contracts: 0,
      failures: 0,
      assistRecipients: {},
      assistPrestigeRecipients: {},
      objectiveCount: 0,
      objectivePrestige: 0,
      createdAt: secondCreatedAt,
      metaType: "headToHeadSecondPlace",
      linkedTurnId: args.linkedTurnId,
      headToHeadScoreBonus: HEAD_TO_HEAD_SECOND_PLACE_SCORE_BONUS,
    },
  ];
}

export function createObjectiveBonusRounds(args: {
  linkedTurnId: string;
  objectiveAwardsByPlayer: Record<string, number>;
  now?: () => number;
  createRoundId?: (playerId: string, createdAt: number) => string;
}): SessionRound[] {
  const now = args.now ?? Date.now;
  const bonusRounds: SessionRound[] = [];

  for (const [playerId, count] of Object.entries(args.objectiveAwardsByPlayer ?? {})) {
    const objectiveCount = clampObjectiveCount(count);
    if (!playerId || objectiveCount <= 0) {
      continue;
    }

    const createdAt = now();
    bonusRounds.push({
      id: args.createRoundId
        ? args.createRoundId(`${playerId}-objective`, createdAt)
        : `${args.linkedTurnId}-obj-${playerId}`,
      playerId,
      prestige: 0,
      contracts: 0,
      failures: 0,
      assistRecipients: {},
      assistPrestigeRecipients: {},
      objectiveCount,
      objectivePrestige: objectiveCount,
      createdAt,
      metaType: "bonusObjective",
      linkedTurnId: args.linkedTurnId,
    });
  }

  return bonusRounds;
}

/**
 * Prestige lost by players who are on the active player's mission (assisting
 * that turn). Each loss is a linked side round owned by the player who lost
 * it, carrying negative direct prestige, so totals and undo/edit treat it like
 * bonus objectives. Players not on the mission cannot lose prestige here.
 */
export function createPrestigeLossRounds(args: {
  linkedTurnId: string;
  activeTurnPlayerId?: string;
  missionPlayerIds: Record<string, number>;
  prestigeLossByPlayer?: Record<string, number>;
  now?: () => number;
  createRoundId?: (playerId: string, createdAt: number) => string;
}): SessionRound[] {
  const now = args.now ?? Date.now;
  const lossRounds: SessionRound[] = [];

  for (const [playerId, amount] of Object.entries(args.prestigeLossByPlayer ?? {})) {
    const lost = clampObjectiveCount(amount);
    if (
      !playerId ||
      lost <= 0 ||
      playerId === args.activeTurnPlayerId ||
      toNumber(args.missionPlayerIds?.[playerId]) <= 0
    ) {
      continue;
    }

    const createdAt = now();
    lossRounds.push({
      id: args.createRoundId
        ? args.createRoundId(`${playerId}-prestige-loss`, createdAt)
        : `${args.linkedTurnId}-loss-${playerId}`,
      playerId,
      prestige: -lost,
      contracts: 0,
      failures: 0,
      assistRecipients: {},
      assistPrestigeRecipients: {},
      objectiveCount: 0,
      objectivePrestige: 0,
      createdAt,
      metaType: "prestigeLoss",
      linkedTurnId: args.linkedTurnId,
    });
  }

  return lossRounds;
}

export function buildSubmitRoundCandidate(
  input: SubmitRoundCandidateInput,
): { mainRound: SessionRound; nextRounds: SessionRound[] } {
  const now = input.now ?? Date.now;
  const createdAt = now();
  const current = sanitizeCurrentTurnForRound(input.current);
  const mainRound = {
    ...createSessionRound({
      playerId: input.activeTurnPlayerId,
      current,
      createdAt,
      createRoundId: input.createRoundId,
    }),
    metaType: "main" as const,
  };

  const bonusRounds = createObjectiveBonusRounds({
    linkedTurnId: mainRound.id,
    objectiveAwardsByPlayer: input.objectiveAwardsByPlayer ?? input.current.objectiveAwardsByPlayer ?? {},
    now,
    createRoundId: input.createRoundId,
  });
  const headToHeadRounds = createHeadToHeadPlacementRounds({
    linkedTurnId: mainRound.id,
    activeTurnPlayerId: input.activeTurnPlayerId,
    current,
    now,
    createRoundId: input.createRoundId,
  });

  const isMission = mainRound.contracts > 0 || mainRound.failures > 0 || headToHeadRounds.length > 0;
  const prestigeLossRounds = createPrestigeLossRounds({
    linkedTurnId: mainRound.id,
    activeTurnPlayerId: input.activeTurnPlayerId,
    missionPlayerIds: isMission ? mainRound.assistRecipients : {},
    prestigeLossByPlayer: input.prestigeLossByPlayer ?? input.current.prestigeLossByPlayer,
    now,
    createRoundId: input.createRoundId,
  });

  return {
    mainRound,
    nextRounds: [
      ...input.existingRounds,
      mainRound,
      ...bonusRounds,
      ...headToHeadRounds,
      ...prestigeLossRounds,
    ],
  };
}

export function buildEditRoundCandidate(
  input: EditRoundCandidateInput,
): { nextRounds: SessionRound[] } | null {
  const now = input.now ?? Date.now;
  const originalMainRound = input.existingRounds.find(
    (round) => round.id === input.editingRoundId && (!round.metaType || round.metaType === "main"),
  );

  if (!originalMainRound) {
    return null;
  }

  const createdAt = originalMainRound.createdAt ?? now();
  const current = sanitizeCurrentTurnForRound(input.current);
  const replacementMainRound: SessionRound = {
    ...createSessionRound({
      playerId: originalMainRound.playerId,
      current,
      createdAt,
      createRoundId: input.createRoundId,
    }),
    id: input.editingRoundId,
    metaType: "main",
    headToHeadScoreBonus: originalMainRound.headToHeadScoreBonus,
  };

  const replacementBonusRounds = createObjectiveBonusRounds({
    linkedTurnId: input.editingRoundId,
    objectiveAwardsByPlayer: input.objectiveAwardsByPlayer ?? input.current.objectiveAwardsByPlayer ?? {},
    now: () => createdAt,
    createRoundId: input.createRoundId,
  });
  const replacementHeadToHeadRounds = createHeadToHeadPlacementRounds({
    linkedTurnId: input.editingRoundId,
    activeTurnPlayerId: originalMainRound.playerId,
    current,
    now: () => createdAt,
    createRoundId: input.createRoundId,
  });

  const isMission = replacementMainRound.contracts > 0 || replacementMainRound.failures > 0 ||
    replacementHeadToHeadRounds.length > 0;
  const replacementPrestigeLossRounds = createPrestigeLossRounds({
    linkedTurnId: input.editingRoundId,
    activeTurnPlayerId: originalMainRound.playerId,
    missionPlayerIds: isMission ? replacementMainRound.assistRecipients : {},
    prestigeLossByPlayer: input.prestigeLossByPlayer ?? input.current.prestigeLossByPlayer,
    now: () => createdAt,
    createRoundId: input.createRoundId,
  });

  return {
    nextRounds: input.existingRounds.flatMap((round) => {
      if (round.id === originalMainRound.id) {
        return [
          replacementMainRound,
          ...replacementBonusRounds,
          ...replacementHeadToHeadRounds,
          ...replacementPrestigeLossRounds,
        ];
      }
      return round.linkedTurnId === originalMainRound.id ? [] : [round];
    }),
  };
}

export function prepareFinishGameState<TGamePlayer extends Record<string, unknown>>(
  input: FinishGameStateInput<TGamePlayer>,
) {
  const scoringPlayers = input.players.map((player) => ({
    id: String(player.id ?? ""),
    name: String(player.name ?? ""),
  }));
  const totals = buildTotals(input.rounds, scoringPlayers);

  return {
    winnerId: input.winnerId,
    cloudGame: {
      ...input.activeGame,
      players: input.players,
      rounds: input.rounds,
      totals,
      timeline: input.rounds,
      roundCount: countPlayableTurns(input.rounds),
    },
  };
}
