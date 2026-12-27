import { create } from "zustand";

import { addAiCrewGame } from "@/lib/ai-crew-games/aiCrewGamesStore";
import { linkedProfilesForGame, type MatchablePlayer } from "@/lib/online-game/matchOnlinePlayers";
import {
  fetchOnlineGameForImport,
  isAiCrewGame,
  OnlineGameError,
} from "@/lib/online-game/onlineGameResult";
import {
  listWaitingOnlineGames,
  markOnlineGamesAdded,
  type WaitingOnlineGame,
} from "@/lib/online-game/onlineProfile";
import {
  findLoggedOnlineGame,
  refreshLoggedOnlineGame,
  saveOnlineGame,
} from "@/lib/online-game/saveOnlineGame";
import type { AuthSession, Group } from "@/store/useStore";

export type OnlineImportState = {
  profileId: string | null;
  /** Games added by themselves since the app was opened. */
  added: number;
  /** Games that need an answer first: who a player is, or a passcode. */
  waiting: WaitingOnlineGame[];
};

const EMPTY: OnlineImportState = { profileId: null, added: 0, waiting: [] };

export const useOnlineImportStore = create<OnlineImportState>(() => EMPTY);

/** The player finished adding this one by hand. */
export function noteOnlineGameAdded(gameId: string) {
  useOnlineImportStore.setState(({ waiting }) => ({
    waiting: waiting.filter((game) => game.gameId !== gameId),
  }));
}

export type OnlineImportInput = {
  session: NonNullable<AuthSession>;
  accessToken: string;
  me: MatchablePlayer;
  players: readonly MatchablePlayer[];
  groups: Group[];
};

/** Never assign an unlinked account from a nickname, remembered answer or group. */
async function addGame(game: WaitingOnlineGame, input: OnlineImportInput) {
  const { session, me, players, groups } = input;
  const profileId = session.user.id;
  const { result, linkedCount } = await fetchOnlineGameForImport(game);
  const profileIdBySeat = linkedProfilesForGame([game], result, profileId);
  if (linkedCount !== profileIdBySeat.filter(Boolean).length) throw new OnlineGameError("busy");
  const mySeat = profileIdBySeat.indexOf(profileId);
  if (mySeat < 0) return "waiting";

  if (isAiCrewGame(result)) {
    const outcome = await addAiCrewGame(profileId, mySeat, result);
    return outcome.status;
  }

  // A friend may have added it, with the players already chosen.
  const logged = await findLoggedOnlineGame(result, profileId, profileIdBySeat);
  if (logged) {
    return await refreshLoggedOnlineGame(session, logged, result, true) ? "already-logged" : "signed-out";
  }
  if (profileIdBySeat.includes(null)) return "waiting";

  const known = new Map(players.map((player) => [player.id, player]));
  known.set(me.id, me);
  const profileBySeat = result.players.map(({ seat, name }) => {
    const id = profileIdBySeat[seat]!;
    const player = known.get(id);
    // The verified ID, not the directory's freshness, establishes ownership.
    return { id, name: player?.name || name, displayName: player?.displayName ?? undefined };
  });
  const outcome = await saveOnlineGame({
    session, result, profileBySeat, verifiedIds: new Set(), groups, profileIdBySeat,
  });
  if (outcome.status === "needs-passcodes" || outcome.status === "roster-changed") {
    // This branch has no manual seats. Retry delivery without prompting.
    throw new OnlineGameError("busy");
  }
  if (outcome.status === "saved" && outcome.refreshPending) return "refresh-pending";
  return outcome.status;
}

const running = new Map<string, Promise<void>>();
let latestProfile = "";

async function run(input: OnlineImportInput) {
  const { accessToken } = input;
  const { user } = input.session;
  const games = await listWaitingOnlineGames(accessToken);
  const added: string[] = [];
  const acknowledged: string[] = [];
  const waiting: WaitingOnlineGame[] = [];

  // Newest roster wins if a late link was delivered twice.
  for (const game of new Map(games.map((entry) => [entry.gameId, entry])).values()) {
    if (latestProfile !== user.id) return;
    try {
      const status = await addGame(game, input);
      if (status === "signed-out") return;
      if (status === "waiting") waiting.push(game);
      else {
        if (status === "saved" || status === "refresh-pending") added.push(game.gameId);
        if (status !== "refresh-pending") acknowledged.push(game.gameId);
      }
    } catch (error) {
      if (error instanceof OnlineGameError && error.code === "not-found") acknowledged.push(game.gameId);
      else {
        // The table keeps the game, so the next look tries again.
        console.warn("Adding an online game failed:", error);
        const previous = useOnlineImportStore.getState();
        if (previous.profileId === user.id && previous.waiting.some((item) => item.gameId === game.gameId)) {
          waiting.push(game);
        }
        if (error instanceof OnlineGameError && error.code === "no-connection") {
          if (previous.profileId === user.id) {
            waiting.push(...previous.waiting.filter((item) =>
              !acknowledged.includes(item.gameId) && !waiting.some((entry) => entry.gameId === item.gameId)));
          }
          break;
        }
      }
    }
  }
  if (latestProfile !== user.id) return;

  useOnlineImportStore.setState((state) => ({
    profileId: user.id,
    added: (state.profileId === user.id ? state.added : 0) + added.length,
    waiting,
  }));
  // Network failure here leaves durable rows in place. The next pass will
  // hydrate the existing game without adding or counting it a second time.
  await markOnlineGamesAdded(accessToken, acknowledged);
}

/** Adds this account's finished online games. One look at a time. */
export function importOnlineGames(input: OnlineImportInput): Promise<void> {
  const id = input.session.user.id;
  latestProfile = id;
  const active = running.get(id);
  if (active) return active;
  const request = run(input).finally(() => { running.delete(id); });
  running.set(id, request);
  return request;
}
