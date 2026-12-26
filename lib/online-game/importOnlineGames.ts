import { create } from "zustand";

import { addAiCrewGame } from "@/lib/ai-crew-games/aiCrewGamesStore";
import { matchOnlinePlayers, type MatchablePlayer } from "@/lib/online-game/matchOnlinePlayers";
import { loadPlayerChoices } from "@/lib/online-game/onlineGameMemory";
import {
  fetchOnlineGameResult,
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
  listPlayersNeedingPasscode,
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

/** Adds one game when nothing has to be asked. False leaves it for the player. */
async function addGame(game: WaitingOnlineGame, input: OnlineImportInput): Promise<boolean> {
  const { session, me, players, groups } = input;
  const profileId = session.user.id;
  const mySeat = game.profileIdBySeat.indexOf(profileId);
  const result = await fetchOnlineGameResult(game);

  if (isAiCrewGame(result)) {
    if (mySeat < 0 || result.players[mySeat]?.ai) return false;
    await addAiCrewGame(profileId, mySeat, result);
    return true;
  }

  // A friend may have added it, with the players already chosen.
  if (await findLoggedOnlineGame(result.gameId)) return true;

  const known = new Map(players.map((player) => [player.id, player]));
  known.set(me.id, me);
  const matched = matchOnlinePlayers({
    seats: result.players,
    me,
    players,
    groupMemberIds: new Set(groups.flatMap((group) => group.playerIds ?? [])),
    remembered: await loadPlayerChoices(profileId),
  });
  // Whoever connected their own account needs no matching and no passcode.
  const connected = new Set(game.profileIdBySeat.filter((id) => id !== null));
  const playerIds = result.players.map(({ seat }) => {
    const id = game.profileIdBySeat[seat];
    if (id) return id;
    const match = matched[seat];
    return match && !connected.has(match) ? match : null;
  });
  const profileBySeat = playerIds.flatMap((id) => {
    const player = id ? known.get(id) : undefined;
    return player
      ? [{ id: player.id, name: player.name ?? "", displayName: player.displayName ?? undefined }]
      : [];
  });
  if (profileBySeat.length !== result.players.length) return false;

  const waiting = await listPlayersNeedingPasscode({
    profileId,
    playerIds: profileBySeat.map((player) => player.id),
    verifiedIds: connected,
    groups,
  });
  if (waiting.length) return false;

  const outcome = await saveOnlineGame({ session, result, profileBySeat, verifiedIds: connected, groups });
  return outcome.status !== "signed-out";
}

let running: Promise<void> | null = null;

async function run(input: OnlineImportInput) {
  const { accessToken } = input;
  const { user } = input.session;
  const games = await listWaitingOnlineGames(accessToken);
  const added: string[] = [];
  const gone: string[] = [];
  const waiting: WaitingOnlineGame[] = [];

  for (const game of games) {
    try {
      if (await addGame(game, input)) added.push(game.gameId);
      else waiting.push(game);
    } catch (error) {
      if (error instanceof OnlineGameError && error.code === "not-found") gone.push(game.gameId);
      else {
        // The table keeps the game, so the next look tries again.
        console.warn("Adding an online game failed:", error);
        if (error instanceof OnlineGameError && error.code === "no-connection") break;
      }
    }
  }
  await markOnlineGamesAdded(accessToken, [...added, ...gone]);

  useOnlineImportStore.setState((state) => ({
    profileId: user.id,
    added: (state.profileId === user.id ? state.added : 0) + added.length,
    waiting,
  }));
}

/** Adds this account's finished online games. One look at a time. */
export function importOnlineGames(input: OnlineImportInput): Promise<void> {
  running ??= run(input).finally(() => {
    running = null;
  });
  return running;
}
