import { isPlayableTurnMetaType } from "@/utils/headToHeadMission";

export type PlayerLike = {
  id: string;
  name: string;
  color?: string;
  startOrder?: number;
};

export type TurnInputs = {
  prestige: number;
  contracts: number;
  failures: number;
  assistRecipients: Record<string, number>;
  assistPrestigeRecipients: Record<string, number>;
  objectiveCount: number;
  headToHeadFirstPlaceId?: string | null;
  headToHeadSecondPlaceId?: string | null;
  objectiveAwardsByPlayer?: Record<string, number>;
  prestigeLossByPlayer?: Record<string, number>;
  stayAtBase?: boolean;
};

export type CurrentTurnStats = TurnInputs & {
  editingRoundId?: string | null;
  suspendedTurn?: TurnInputs | null;
};

export type Round = {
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

export type PlayerTotals = {
  totalPrestige: number;
  directPrestige: number;
  objectiveCount: number;
  objectivePrestige: number;
  assistPrestigeReceived: number;
  assistPrestigeSent: number;
  /** Prestige recorded as lost on other players' missions, in full. */
  prestigeLost: number;
  /** Recorded loss that did not apply because the player's prestige hit 0. */
  prestigeFloorAdjustment: number;
  assistPrestigeBySource: Record<string, number>;
  assistCountBySource: Record<string, number>;
  score: number;
  assists: number;
  failures: number;
  contracts: number;
  headToHeadScoreBonus: number;

  // Clean metric set
  allContractsEfficiency: number;
  assistEfficiency: number;
  directEfficiency: number;
};

export type LeaderboardEntry = {
  playerId: string;
  id: string;
  player: PlayerLike;
  name: string;
  color?: string;
  totalPrestige: number;
  directPrestige: number;
  objectiveCount: number;
  objectivePrestige: number;
  assistPrestigeReceived: number;
  assistPrestigeSent: number;
  score: number;
  assists: number;
  failures: number;
  contracts: number;
  headToHeadScoreBonus: number;
  allContractsEfficiency: number;
  assistEfficiency: number;
  directEfficiency: number;
};

function n(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function nonNegativeNumber(value: unknown): number {
  return Math.max(0, n(value));
}

function objectiveCount(value: unknown): number {
  return Math.max(0, Math.floor(n(value)));
}

function nonNegativeInt(value: unknown): number {
  return Math.max(0, Math.floor(n(value)));
}

function safeDivide(numerator: number, denominator: number): number {
  return denominator > 0 ? numerator / denominator : 0;
}

function emptyTotals(): PlayerTotals {
  return {
    totalPrestige: 0,
    directPrestige: 0,
    objectiveCount: 0,
    objectivePrestige: 0,
    assistPrestigeReceived: 0,
    assistPrestigeSent: 0,
    prestigeLost: 0,
    prestigeFloorAdjustment: 0,
    assistPrestigeBySource: {},
    assistCountBySource: {},
    score: 0,
    assists: 0,
    failures: 0,
    contracts: 0,
    headToHeadScoreBonus: 0,
    allContractsEfficiency: 0,
    assistEfficiency: 0,
    directEfficiency: 0,
  };
}

export function createRound(
  playerId: string,
  current: CurrentTurnStats
): Round {
  const count = objectiveCount(current.objectiveCount);

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    playerId,
    prestige: n(current.prestige),
    contracts: Math.max(0, Math.min(1, n(current.contracts))),
    failures: Math.max(0, Math.min(1, n(current.failures))),
    assistRecipients: Object.fromEntries(
      Object.entries(current.assistRecipients ?? {}).filter(
        ([, value]) => n(value) > 0
      )
    ),
    assistPrestigeRecipients: Object.fromEntries(
      Object.entries(current.assistPrestigeRecipients ?? {}).filter(
        ([recipientId]) => n((current.assistRecipients ?? {})[recipientId]) > 0
      ).map(([recipientId, value]) => [recipientId, nonNegativeNumber(value)])
    ),
    objectiveCount: count,
    objectivePrestige: count,
    createdAt: Date.now(),
  };
}

export function getNextTurnIndex(
  currentIndex: number,
  playerCount: number
): number {
  if (playerCount <= 0) return 0;
  return (currentIndex + 1) % playerCount;
}

export function getTotalPrestigeFromTotals(
  totals?: Partial<PlayerTotals> | null
): number {
  return Math.max(
    0,
    n(totals?.directPrestige) +
      n(totals?.objectivePrestige) +
      n(totals?.assistPrestigeReceived) -
      n(totals?.prestigeLost) +
      n(totals?.prestigeFloorAdjustment)
  );
}

export function getScoreForAssist(assists: number): number {
  return Math.max(0, n(assists)) * 3;
}

export function getScoreForContracts(contracts: number): number {
  return Math.max(0, n(contracts)) * 5;
}

export function getScoreForFailures(failures: number): number {
  return Math.max(0, n(failures)) * 4;
}

/** Direct prestige per contract completed; 0 with no contracts. */
export function getDirectEfficiency(directPrestige: unknown, contracts: unknown): number {
  return safeDivide(n(directPrestige), n(contracts));
}

/** Assist prestige received per assist; 0 with no assists. */
export function getAssistEfficiency(assistPrestigeReceived: unknown, assists: unknown): number {
  return safeDivide(n(assistPrestigeReceived), n(assists));
}

/** Direct plus assist prestige per contract or assist; 0 with neither. */
export function getAllContractsEfficiency(
  directPrestige: unknown,
  assistPrestigeReceived: unknown,
  contracts: unknown,
  assists: unknown
): number {
  return safeDivide(
    n(directPrestige) + n(assistPrestigeReceived),
    n(contracts) + n(assists)
  );
}

export function buildTotals(
  rounds: Round[],
  players: PlayerLike[]
): Record<string, PlayerTotals> {
  const totals: Record<string, PlayerTotals> = {};

  for (const player of players) {
    totals[player.id] = emptyTotals();
  }

  for (const round of rounds) {
    let actorTotals = totals[round.playerId];
    if (!actorTotals) {
      actorTotals = emptyTotals();
      totals[round.playerId] = actorTotals;
    }

    const roundObjectiveCount = objectiveCount(
      round.objectiveCount ?? round.objectivePrestige
    );

    if (round.metaType === "prestigeLoss") {
      actorTotals.prestigeLost += Math.max(0, -n(round.prestige));
    } else {
      actorTotals.directPrestige += n(round.prestige);
    }
    actorTotals.objectiveCount += roundObjectiveCount;
    actorTotals.objectivePrestige += roundObjectiveCount;
    actorTotals.contracts += Math.max(0, Math.min(1, n(round.contracts)));
    actorTotals.failures += Math.max(0, Math.min(1, n(round.failures)));
    actorTotals.headToHeadScoreBonus += n(round.headToHeadScoreBonus);

    if (isPlayableTurnMetaType(round.metaType)) {
      for (const rawAssist of Object.values(round.assistRecipients ?? {})) {
        if (n(rawAssist) > 0) {
          actorTotals.assists += 1;
        }
      }

      for (const [recipientId, rawAssistPrestige] of Object.entries(
        round.assistPrestigeRecipients ?? {}
      )) {
        if (!totals[recipientId]) {
          totals[recipientId] = emptyTotals();
        }

        const recipientTotals = totals[recipientId];
        const assistPrestige = nonNegativeNumber(rawAssistPrestige);
        const assistCountForRecipient =
          n((round.assistRecipients ?? {})[recipientId]) > 0 ? 1 : 0;

        if (assistPrestige === 0 && assistCountForRecipient === 0) continue;

        recipientTotals.assistPrestigeReceived += assistPrestige;
        recipientTotals.assistPrestigeBySource[round.playerId] =
          n(recipientTotals.assistPrestigeBySource[round.playerId]) +
          assistPrestige;

        recipientTotals.assistCountBySource[round.playerId] =
          n(recipientTotals.assistCountBySource[round.playerId]) +
          assistCountForRecipient;

        actorTotals.assistPrestigeSent += assistPrestige;
      }
    }
  }

  for (const [playerId, adjustment] of Object.entries(
    getPrestigeFloorAdjustments(rounds)
  )) {
    if (!totals[playerId]) totals[playerId] = emptyTotals();
    totals[playerId].prestigeFloorAdjustment = adjustment;
  }

  for (const playerId of Object.keys(totals)) {
    const totalsForPlayer = totals[playerId];
    if (!totalsForPlayer) continue;

    totalsForPlayer.totalPrestige = getTotalPrestigeFromTotals(totalsForPlayer);

    totalsForPlayer.score =
      totalsForPlayer.totalPrestige +
      getScoreForContracts(totalsForPlayer.contracts) +
      getScoreForAssist(totalsForPlayer.assists) -
      getScoreForFailures(totalsForPlayer.failures) +
      n(totalsForPlayer.headToHeadScoreBonus);

    totalsForPlayer.allContractsEfficiency = getAllContractsEfficiency(
      totalsForPlayer.directPrestige,
      totalsForPlayer.assistPrestigeReceived,
      totalsForPlayer.contracts,
      totalsForPlayer.assists
    );

    totalsForPlayer.assistEfficiency = getAssistEfficiency(
      totalsForPlayer.assistPrestigeReceived,
      totalsForPlayer.assists
    );

    totalsForPlayer.directEfficiency = getDirectEfficiency(
      totalsForPlayer.directPrestige,
      totalsForPlayer.contracts
    );
  }

  return totals;
}

export function getLeaderboard(
  totals: Record<string, PlayerTotals>,
  players: PlayerLike[],
  _rounds: Round[] = []
): LeaderboardEntry[] {
  return players
    .map((player) => {
      const playerTotals = totals[player.id] ?? emptyTotals();

      return {
        playerId: player.id,
        id: player.id,
        player,
        name: player.name,
        color: player.color,
        totalPrestige: getTotalPrestigeFromTotals(playerTotals),
        directPrestige: n(playerTotals.directPrestige),
        objectiveCount: nonNegativeInt(playerTotals.objectiveCount),
        objectivePrestige: n(playerTotals.objectivePrestige),
        assistPrestigeReceived: n(playerTotals.assistPrestigeReceived),
        assistPrestigeSent: n(playerTotals.assistPrestigeSent),
        score: n(playerTotals.score),
        assists: nonNegativeInt(playerTotals.assists),
        failures: nonNegativeInt(playerTotals.failures),
        contracts: nonNegativeInt(playerTotals.contracts),
        headToHeadScoreBonus: n(playerTotals.headToHeadScoreBonus),
        allContractsEfficiency: n(playerTotals.allContractsEfficiency),
        assistEfficiency: n(playerTotals.assistEfficiency),
        directEfficiency: n(playerTotals.directEfficiency),
      };
    })
    .sort((a, b) => {
      if (b.totalPrestige !== a.totalPrestige) {
        return b.totalPrestige - a.totalPrestige;
      }
      if (b.score !== a.score) return b.score - a.score;
      return a.name.localeCompare(b.name);
    });
}

export function getLeadingPlayerIds(
  totals: Record<string, PlayerTotals>,
  players: PlayerLike[]
): string[] {
  const ranking = getLeaderboard(totals, players);
  const leader = ranking[0];
  if (!leader) return [];
  const best = leader.totalPrestige;
  return ranking
    .filter((entry) => entry.totalPrestige === best)
    .map((entry) => entry.id);
}

/** Groups rounds into turns in their recorded order, including linked side rows. */
export function groupRoundsByTurn<T extends { id?: string; linkedTurnId?: string }>(
  rounds: readonly T[],
): T[][] {
  const roundIds = new Set(rounds.map((round) => round.id).filter(Boolean));
  const linkedByTurn = new Map<string, T[]>();
  const turns: T[] = [];

  for (const round of rounds) {
    if (round.linkedTurnId && roundIds.has(round.linkedTurnId)) {
      const linked = linkedByTurn.get(round.linkedTurnId) ?? [];
      linked.push(round);
      linkedByTurn.set(round.linkedTurnId, linked);
    } else {
      turns.push(round);
    }
  }

  return turns.map((turn) => [turn, ...(linkedByTurn.get(turn.id ?? "") ?? [])]);
}

type PrestigeRound = Pick<
  Round,
  "playerId" | "prestige" | "objectiveCount" | "objectivePrestige" |
  "assistPrestigeRecipients" | "metaType"
>;

/** Apply mission results and floor prestige before awarding this turn's objectives. */
export function applyTurnPrestige(
  running: Record<string, number>,
  turn: readonly PrestigeRound[],
): Record<string, number> {
  for (const round of turn) {
    const prestige = round.metaType === "prestigeLoss"
      ? Math.min(0, n(round.prestige))
      : n(round.prestige);
    running[round.playerId] = n(running[round.playerId]) + prestige;

    if (isPlayableTurnMetaType(round.metaType)) {
      for (const [playerId, assist] of Object.entries(round.assistPrestigeRecipients ?? {})) {
        running[playerId] = n(running[playerId]) + nonNegativeNumber(assist);
      }
    }
  }

  const adjustments: Record<string, number> = {};
  for (const [playerId, prestige] of Object.entries(running)) {
    if (prestige < 0) {
      adjustments[playerId] = -prestige;
      running[playerId] = 0;
    }
  }

  for (const round of turn) {
    running[round.playerId] = n(running[round.playerId]) +
      objectiveCount(round.objectiveCount ?? round.objectivePrestige);
  }

  return adjustments;
}

/**
 * Prestige can never drop below 0, but losses are recorded in full. Replays
 * turns in order (a main round plus its linked side rounds) and returns, per
 * player, how much recorded loss was absorbed because the player hit 0.
 */
export function getPrestigeFloorAdjustments(rounds: Round[]): Record<string, number> {
  const running: Record<string, number> = {};
  const adjustments: Record<string, number> = {};

  for (const turn of groupRoundsByTurn(rounds)) {
    for (const [playerId, adjustment] of Object.entries(applyTurnPrestige(running, turn))) {
      adjustments[playerId] = n(adjustments[playerId]) + adjustment;
    }
  }

  return adjustments;
}
