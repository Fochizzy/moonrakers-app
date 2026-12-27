import { useEffect } from "react";
import { create } from "zustand";

import {
  AiCrewGamesUnavailableError,
  deleteAiCrewGame,
  listAiCrewGames,
  saveAiCrewGame,
} from "@/lib/ai-crew-games/aiCrewGames";
import { sortAiCrewGames, type AiCrewGameSummary } from "@/lib/ai-crew-games/aiCrewRecord";
import type { OnlineGameResult } from "@/lib/online-game/onlineGameResult";
import { useAuthSession, useStore } from "@/store/useStore";
import { load, remove, save } from "@/utils/storage/storage";

type AiCrewGamesState = {
  /** Whose games these are. They are never shown to another account. */
  profileId: string | null;
  games: AiCrewGameSummary[];
  status: "idle" | "loading" | "ready" | "failed";
  error: unknown;
};

const EMPTY: AiCrewGamesState = { profileId: null, games: [], status: "idle", error: null };

/** Kept out of the app's main store on purpose: no stats screen can reach it. */
export const useAiCrewGamesStore = create<AiCrewGamesState>(() => EMPTY);

let latestRequest = 0;

const isCurrent = (profileId: string) =>
  useStore.getState().authSession?.user?.id === profileId &&
  useAiCrewGamesStore.getState().profileId === profileId;

function setGames(profileId: string, games: AiCrewGameSummary[]) {
  const sorted = sortAiCrewGames(games);
  useAiCrewGamesStore.setState({ profileId, games: sorted, status: "ready", error: null });
  void save("aiCrewGames", { profileId, games: sorted });
}

/** Loads this account's games: the device's copy first, then the cloud's. */
export async function refreshAiCrewGames(profileId: string) {
  const request = ++latestRequest;
  const isLatest = () => request === latestRequest && isCurrent(profileId);
  const state = useAiCrewGamesStore.getState();
  useAiCrewGamesStore.setState({
    profileId,
    games: state.profileId === profileId ? state.games : [],
    status: "loading",
    error: null,
  });

  if (state.profileId !== profileId) {
    const cached = await load("aiCrewGames", null);
    if (!isLatest()) return;
    if (cached?.profileId === profileId) useAiCrewGamesStore.setState({ games: sortAiCrewGames(cached.games) });
  }

  try {
    const games = await listAiCrewGames(profileId);
    if (isLatest()) setGames(profileId, games);
  } catch (error) {
    if (!isLatest()) return;
    // Without its table the page has nothing to offer, whatever was kept here.
    if (error instanceof AiCrewGamesUnavailableError) setGames(profileId, []);
    useAiCrewGamesStore.setState({ status: "failed", error });
  }
}

export function clearAiCrewGames() {
  latestRequest += 1;
  useAiCrewGamesStore.setState(EMPTY);
  void remove("aiCrewGames");
}

/** Saves a game and shows its page's entry points at once. */
export async function addAiCrewGame(profileId: string, seat: number, result: OnlineGameResult) {
  const outcome = await saveAiCrewGame(profileId, seat, result);
  if (useStore.getState().authSession?.user?.id !== profileId) return outcome;
  if (outcome.status === "saved") {
    const { profileId: owner, games } = useAiCrewGamesStore.getState();
    setGames(profileId, [...(owner === profileId ? games : []), outcome.game]);
  }
  await refreshAiCrewGames(profileId);
  return outcome;
}

export async function removeAiCrewGame(profileId: string, gameId: string) {
  await deleteAiCrewGame(profileId, gameId);
  if (!isCurrent(profileId)) return;
  // An answer already on its way could still hold the deleted game.
  latestRequest += 1;
  setGames(
    profileId,
    useAiCrewGamesStore.getState().games.filter((game) => game.gameId !== gameId),
  );
}

/** The signed-in player's AI crew games, loaded on first use. */
export function useAiCrewGames(): AiCrewGamesState {
  const profileId = useAuthSession()?.user?.id ?? null;
  const state = useAiCrewGamesStore();

  useEffect(() => {
    if (!profileId) return;
    const { profileId: owner, status } = useAiCrewGamesStore.getState();
    if (owner !== profileId || status === "failed") void refreshAiCrewGames(profileId);
  }, [profileId]);

  return profileId && state.profileId === profileId ? state : EMPTY;
}
