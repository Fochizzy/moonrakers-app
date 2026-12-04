import {
  executeAnalyticsReadRpc,
  getDefaultAnalyticsRpcClient,
  resolveAnalyticsCall,
  type AnalyticsRpcClient,
} from "./types.ts";

export type QuarterlyTrendsScreenParams = {
  profileId: string;
  /** Whose play to read; defaults to the signed-in player. */
  focusPlayerId?: string | null;
  /** "2026-Q4"; defaults to the current quarter. */
  quarterKey?: string | null;
};

/** One window of play: the chosen quarter, or all time. */
export type QuarterlyTrendsWindow = {
  games: number;
  wins: number;
  winRate?: number | null;
  avgPlace?: number | null;
  avgFieldSize?: number | null;
  /** Finishing position from 1 (always first) to 0 (always last). */
  finishScore?: number | null;
  avgPrestige?: number | null;
  avgScore?: number | null;
  /** Prestige over the table average for that game; 1.0 is an even share. */
  prestigeIndex?: number | null;
  contractsPerGame?: number | null;
  failuresPerGame?: number | null;
  contractSuccessRate?: number | null;
  assistsPerGame?: number | null;
  assistPrestigeReceivedPerGame?: number | null;
  objectivePrestigePerGame?: number | null;
  avgWinMargin?: number | null;
  avgLossDeficit?: number | null;
  gamesPerWeek?: number | null;
  firstGameAt?: string | null;
  lastGameAt?: string | null;
};

export type QuarterlyTrendsElo = {
  rating?: number | null;
  peak?: number | null;
  avgDelta?: number | null;
  games?: number | null;
  rank?: number | null;
  rankedPlayers?: number | null;
};

export type QuarterlyTrendsHistoryEntry = {
  key: string;
  label: string;
  isCurrent: boolean;
  games: number;
  wins: number;
  winRate?: number | null;
  avgPrestige?: number | null;
  contractsPerGame?: number | null;
  failuresPerGame?: number | null;
  quarterElo?: number | null;
};

export type QuarterlyTrendsOpponent = {
  opponentId: string;
  name: string;
  quarterGames: number;
  quarterAhead: number;
  allTimeGames: number;
  allTimeAhead: number;
};

export type QuarterlyTrendsScreenPayload = {
  generatedAt?: string;
  playerId: string | null;
  playerName: string | null;
  quarterKey: string;
  quarterLabel: string;
  isCurrentQuarter: boolean;
  /** Share of the quarter elapsed, 0-1; 1 once it is over. */
  quarterProgress?: number;
  playerOptions: Array<{ id: string; name: string; gamesPlayed: number }>;
  availableQuarters: Array<{ key: string; label: string; isCurrent: boolean; games: number }>;
  elo: { allTime?: QuarterlyTrendsElo | null; quarter?: QuarterlyTrendsElo | null };
  windows: { quarter?: QuarterlyTrendsWindow; allTime?: QuarterlyTrendsWindow };
  /** Oldest quarter first. */
  history: QuarterlyTrendsHistoryEntry[];
  opponents: QuarterlyTrendsOpponent[];
};

export async function getQuarterlyTrendsScreen(
  params: QuarterlyTrendsScreenParams,
): Promise<QuarterlyTrendsScreenPayload>;
export async function getQuarterlyTrendsScreen(
  client: AnalyticsRpcClient,
  params: QuarterlyTrendsScreenParams,
): Promise<QuarterlyTrendsScreenPayload>;
export async function getQuarterlyTrendsScreen(
  clientOrParams: AnalyticsRpcClient | QuarterlyTrendsScreenParams | undefined,
  maybeParams?: QuarterlyTrendsScreenParams,
): Promise<QuarterlyTrendsScreenPayload> {
  const { client, params } = await resolveAnalyticsCall(
    getDefaultAnalyticsRpcClient,
    clientOrParams,
    maybeParams,
  );
  return executeAnalyticsReadRpc(
    client,
    "get_quarterly_trends_screen",
    {
      profile_id: params.profileId,
      focus_player_id: params.focusPlayerId ?? null,
      quarter_key: params.quarterKey ?? null,
    },
    params.profileId,
  );
}
