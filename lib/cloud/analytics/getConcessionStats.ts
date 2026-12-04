import {
  executeAnalyticsReadRpc,
  getDefaultAnalyticsRpcClient,
  resolveAnalyticsCall,
  type AnalyticsRpcClient,
} from "./types.ts";

export type ConcessionStatsParams = {
  profileId: string;
  /** The player to describe; the signed-in player when omitted. */
  focusPlayerId?: string | null;
};

export type ConcessionStatsPayload = {
  generatedAt?: string;
  player?: {
    playerId?: string;
    gamesPlayed?: number;
    gamesWithTarget?: number;
    concessions?: number;
    conceded?: number;
    leftTable?: number;
    concessionRate?: number | null;
    avgProgressAtConcession?: number | null;
    avgTurnsBeforeConceding?: number | null;
    calledGames?: number;
    calledWins?: number;
    winsByConcession?: number;
    gamesWithOpponentConcession?: number;
    targetWins?: number;
    byTarget?: Array<{
      targetPrestige?: number;
      games?: number;
      wins?: number;
      winRate?: number | null;
    }>;
  };
  league?: {
    gamesPlayed?: number;
    gamesWithTarget?: number;
    playedOut?: number;
    called?: number;
    lastStanding?: number;
    calledRate?: number | null;
    gamesWithConcession?: number;
    mostCommonTarget?: number | null;
  };
};

export async function getConcessionStats(
  params: ConcessionStatsParams,
): Promise<ConcessionStatsPayload>;
export async function getConcessionStats(
  client: AnalyticsRpcClient,
  params: ConcessionStatsParams,
): Promise<ConcessionStatsPayload>;
export async function getConcessionStats(
  clientOrParams: AnalyticsRpcClient | ConcessionStatsParams | undefined,
  maybeParams?: ConcessionStatsParams,
): Promise<ConcessionStatsPayload> {
  const { client, params } = await resolveAnalyticsCall(
    getDefaultAnalyticsRpcClient,
    clientOrParams,
    maybeParams,
  );
  return executeAnalyticsReadRpc(
    client,
    "get_concession_stats",
    {
      focus_player_id: params.focusPlayerId ?? null,
    },
    params.profileId,
  );
}
