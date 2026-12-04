import {
  HEAD_TO_HEAD_CURRENT_TURN_FIRST_PLACE_SCORE_BONUS,
  HEAD_TO_HEAD_OTHER_PLAYER_FIRST_PLACE_SCORE_BONUS,
  HEAD_TO_HEAD_SECOND_PLACE_SCORE_BONUS,
  sanitizeHeadToHeadSelection,
} from "@/utils/headToHeadMission";

export type SessionTurnState = {
  prestige: number;
  contracts: number;
  failures: number;
  assistRecipients: Record<string, number>;
  assistPrestigeRecipients: Record<string, number>;
  objectiveCount: number;
  headToHeadFirstPlaceId?: string | null;
  headToHeadSecondPlaceId?: string | null;
};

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
  objectiveAwardsByPlayer: Record<string, number>;
  prestigeLossByPlayer?: Record<string, number>;
  now?: () => number;
  createRoundId?: (playerId: string, createdAt: number) => string;
};

type EditRoundCandidateInput = {
  editingRoundId: string;
  current: SessionTurnState;
  existingRounds: SessionRound[];
  objectiveAwardsByPlayer: Record<string, number>;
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
  const assistRecipients = Object.fromEntries(
    Object.entries(source.assistRecipients ?? {}).filter(([, value]) => toNumber(value) > 0),
  ) as Record<string, number>;

  const assistPrestigeRecipients = Object.fromEntries(
    Object.entries(source.assistPrestigeRecipients ?? {}).filter(
      ([playerId]) => toNumber(assistRecipients[playerId]) > 0,
    ),
  ) as Record<string, number>;

  return {
    prestige: toNumber(source.prestige),
    contracts: clampBinary(source.contracts),
    failures: clampBinary(source.failures),
    assistRecipients,
    assistPrestigeRecipients,
    objectiveCount: clampObjectiveCount(source.objectiveCount),
    ...sanitizeHeadToHeadSelection(
      source.headToHeadFirstPlaceId,
      source.headToHeadSecondPlaceId,
    ),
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
  const mainRound = {
    ...createSessionRound({
      playerId: input.activeTurnPlayerId,
      current: sanitizeCurrentTurnForRound(input.current),
      createdAt,
      createRoundId: input.createRoundId,
    }),
    metaType: "main" as const,
  };

  const bonusRounds = createObjectiveBonusRounds({
    linkedTurnId: mainRound.id,
    objectiveAwardsByPlayer: input.objectiveAwardsByPlayer,
    now,
    createRoundId: input.createRoundId,
  });
  const headToHeadRounds = createHeadToHeadPlacementRounds({
    linkedTurnId: mainRound.id,
    activeTurnPlayerId: input.activeTurnPlayerId,
    current: input.current,
    now,
    createRoundId: input.createRoundId,
  });

  const prestigeLossRounds = createPrestigeLossRounds({
    linkedTurnId: mainRound.id,
    activeTurnPlayerId: input.activeTurnPlayerId,
    missionPlayerIds: mainRound.assistRecipients,
    prestigeLossByPlayer: input.prestigeLossByPlayer,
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
    (round) => round.id === input.editingRoundId,
  );

  if (!originalMainRound) {
    return null;
  }

  const replacementMainRound: SessionRound = {
    ...createSessionRound({
      playerId: originalMainRound.playerId,
      current: sanitizeCurrentTurnForRound(input.current),
      createdAt: originalMainRound.createdAt ?? now(),
      createRoundId: input.createRoundId,
    }),
    id: input.editingRoundId,
    metaType: "main",
  };

  const filteredRounds = input.existingRounds.filter(
    (round) => round.id !== input.editingRoundId && round.linkedTurnId !== input.editingRoundId,
  );

  const replacementBonusRounds = createObjectiveBonusRounds({
    linkedTurnId: input.editingRoundId,
    objectiveAwardsByPlayer: input.objectiveAwardsByPlayer,
    now,
    createRoundId: input.createRoundId,
  });
  const replacementHeadToHeadRounds = createHeadToHeadPlacementRounds({
    linkedTurnId: input.editingRoundId,
    activeTurnPlayerId: originalMainRound.playerId,
    current: input.current,
    now,
    createRoundId: input.createRoundId,
  });

  const replacementPrestigeLossRounds = createPrestigeLossRounds({
    linkedTurnId: input.editingRoundId,
    activeTurnPlayerId: originalMainRound.playerId,
    missionPlayerIds: replacementMainRound.assistRecipients,
    prestigeLossByPlayer: input.prestigeLossByPlayer,
    now,
    createRoundId: input.createRoundId,
  });

  return {
    nextRounds: [
      ...filteredRounds,
      replacementMainRound,
      ...replacementBonusRounds,
      ...replacementHeadToHeadRounds,
      ...replacementPrestigeLossRounds,
    ].sort((left, right) => toNumber(left.createdAt) - toNumber(right.createdAt)),
  };
}

export function prepareFinishGameState<TGamePlayer extends Record<string, unknown>>(
  input: FinishGameStateInput<TGamePlayer>,
) {
  return {
    winnerId: input.winnerId,
    cloudGame: {
      ...input.activeGame,
      players: input.players,
      rounds: input.rounds,
      timeline: input.rounds,
      roundCount: input.rounds.length,
    },
  };
}
