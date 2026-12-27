import { publishAppStatus } from "@/lib/app-status/store";
import { markRollupPossiblyStale } from "@/lib/cloud/analytics/reconcileStaleRollup";
import { loadHydratedCloudState } from "@/lib/cloud/loadHydratedCloudState";
import { refreshFinishedGameCloudState } from "@/lib/game-save/refreshFinishedGameCloudState";
import { resolveCloudGameSaveState } from "@/lib/game-save/resolveCloudGameSave";
import { saveCompletedGame } from "@/lib/game-save/saveCompletedGame";
import { saveOnlineGameLog } from "@/lib/online-data/onlineGameLogs";
import { noteOnlineDataSaved } from "@/lib/online-data/useOnlineDataLink";
import { mapOnlineGame, type OnlineGameProfile } from "@/lib/online-game/mapOnlineGame";
import { findRosterGroup } from "@/lib/online-game/matchOnlinePlayers";
import { isOnlineGameId } from "@/lib/online-game/onlineGameLink";
import type { OnlineGameResult } from "@/lib/online-game/onlineGameResult";
import { confirmOnlineRoster } from "@/lib/online-game/onlineProfile";
import { supabase } from "@/lib/supabase";
import { useStore, type AuthSession, type Group } from "@/store/useStore";

type LoggedGame = { gameId: string; hostId: string; participantProfileIds: string[] };

// Enable only in a build targeting a project with the verified import backend.
// An Edge rejection never falls through to the ordinary save path.
const useVerifiedImport = process.env.EXPO_PUBLIC_VERIFIED_ONLINE_IMPORT === "1";

/** A visible game ID alone doesn't establish participation or seat ownership. */
export async function findLoggedOnlineGame(
  result: OnlineGameResult,
  profileId: string,
  linked: readonly (string | null)[] = [],
): Promise<LoggedGame | null> {
  const { data, error } = await supabase
    .from("games")
    .select("id, host_profile_id, game_participants(profile_id, start_order)")
    .eq("client_game_id", result.gameId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const roster: { profile_id: string | null; start_order: number }[] = data.game_participants ?? [];
  const count = result.players.length;
  const bySeat = new Map(roster.map(({ profile_id, start_order }) =>
    [(result.firstSeat + start_order) % count, profile_id]));
  const participantProfileIds = roster.flatMap(({ profile_id }) => profile_id ? [profile_id] : []);
  if (!data.id || roster.length !== count || bySeat.size !== count || !participantProfileIds.includes(profileId)
      || roster.some(({ start_order }) => !Number.isInteger(start_order) || start_order < 0 || start_order >= count)
      || linked.some((id, seat) => id !== null && bySeat.get(seat) !== id)) {
    throw new Error("This game was saved with different players. Check the connected accounts.");
  }
  return { gameId: data.id, hostId: data.host_profile_id, participantProfileIds };
}

/**
 * A saved roster isn't evidence that a person played in this online game.
 * Each unlinked account requires its existing passcode for this game.
 */
export async function listPlayersNeedingPasscode(input: {
  profileId: string;
  playerIds: string[];
  verifiedIds: ReadonlySet<string>;
  groups: Group[];
}): Promise<string[]> {
  return input.playerIds.filter(
    (id) => id !== input.profileId && !input.verifiedIds.has(id),
  );
}

/** A friend or another device saved this game. Pull that save into this account
 * before acknowledging its queue, including after a lost save response. */
export async function refreshLoggedOnlineGame(
  session: NonNullable<AuthSession>,
  { gameId, hostId, participantProfileIds }: LoggedGame,
  result: OnlineGameResult,
) {
  const profileId = session.user.id;
  if (useStore.getState().authSession?.user?.id !== profileId) return false;
  // An app can close after commit but before the log and participant rollups.
  // Only the original host is allowed to rebuild these. Use the actual saved
  // roster, including guests chosen before that device closed.
  if (hostId === profileId) {
    await keepOnlineGameLog(profileId, gameId, result);
    await refreshFinishedGameCloudState({ gameId, participantProfileIds });
    if (useStore.getState().authSession?.user?.id !== profileId) return false;
  }
  const snapshot = await loadHydratedCloudState(session);
  if (useStore.getState().authSession?.user?.id !== profileId) return false;
  useStore.getState().hydrateCloudSnapshot(snapshot);
  return true;
}

export type OnlineGameSaveOutcome =
  | { status: "saved" | "already-logged"; gameId: string; refreshPending?: true }
  | { status: "needs-passcodes"; playerIds: string[] }
  | { status: "roster-changed" }
  | { status: "signed-out" };

/**
 * Adds the game's missions and cards. They are extra, so the saved game stands
 * whatever happens here; one more try covers a brief loss of signal.
 */
async function keepOnlineGameLog(profileId: string, gameId: string, result: OnlineGameResult) {
  if (!result.log) return;
  try {
    await saveOnlineGameLog(gameId, result).catch(() => saveOnlineGameLog(gameId, result));
    noteOnlineDataSaved(profileId);
  } catch (error) {
    console.warn("Saving the online game's missions and cards failed:", error);
  }
}

const isRepeatedGame = (error: unknown) =>
  (error as { code?: unknown } | null)?.code === "23505";

/** Saves through the same path as a game logged by hand, then refreshes alike. */
export async function saveOnlineGame(input: {
  session: NonNullable<AuthSession>;
  result: OnlineGameResult;
  profileBySeat: OnlineGameProfile[];
  verifiedIds: ReadonlySet<string>;
  /** Present for a result in this account's authenticated Table queue. */
  profileIdBySeat?: readonly (string | null)[];
  /** The Table explicitly reported no linked accounts on a fresh result read. */
  confirmedUnlinked?: boolean;
  groups: Group[];
}): Promise<OnlineGameSaveOutcome> {
  const { session, result, profileBySeat, groups } = input;
  const profileId = session.user.id;
  const stillSignedIn = () => useStore.getState().authSession?.user?.id === profileId;
  const mapped = mapOnlineGame(result, profileBySeat);
  const playerIds = profileBySeat.map((profile) => profile.id);

  const findExisting = () => findLoggedOnlineGame(result, profileId, input.profileIdBySeat);
  const logged = await findExisting();
  if (!stillSignedIn()) return { status: "signed-out" };
  if (logged) return await refreshLoggedOnlineGame(session, logged, result)
    ? { status: "already-logged", gameId: logged.gameId }
    : { status: "signed-out" };

  const group = findRosterGroup(playerIds, groups);
  if (!playerIds.includes(profileId) || playerIds.some((id) => id !== profileId && !input.verifiedIds.has(id))) {
    throw new Error("Verify each unlinked player with their passcode before saving.");
  }

  const cloudSave = resolveCloudGameSaveState({
    activeGame: {
      ...mapped.game,
      ...(group ? { groupId: group.id, groupName: group.name } : {}),
    } as unknown as Parameters<typeof resolveCloudGameSaveState>[0]["activeGame"],
    winnerId: mapped.winnerId,
    playerDirectory: profileBySeat,
    groupDirectory: groups,
  });
  if (cloudSave.unresolvedPlayerNames.length) {
    throw new Error(`${cloudSave.unresolvedPlayerNames.join(", ")} could not be matched to a player.`);
  }
  if (cloudSave.activeGame.players.some((player, i) => player.id !== mapped.game.players[i]?.id)) {
    throw new Error("The online game roster changed. Check each seat again.");
  }

  if (!stillSignedIn()) return { status: "signed-out" };
  let gameId: string;
  const links = input.profileIdBySeat ?? [];
  try {
    if (links.length) {
      if (!links.includes(profileId) || links.length !== playerIds.length ||
        links.some((id, seat) => id !== null && id !== playerIds[seat])) {
        throw new Error("Check the connected participants again.");
      }
    } else if (!input.confirmedUnlinked) {
      throw new Error("Check the connected participants again.");
    }
    const { data: auth } = await supabase.auth.getSession();
    if (!auth.session || auth.session.user.id !== profileId) return { status: "signed-out" };
    if (!await confirmOnlineRoster(auth.session.access_token, result, profileId, links)) {
      return { status: "roster-changed" };
    }
    if (!stillSignedIn()) return { status: "signed-out" };
    if (links.length && useVerifiedImport) {
      // Linked accounts are verified independently by the Edge function.
      // Send only explicit picks for unlinked seats, never scores or approvals.
      const { data, error } = await supabase.functions.invoke("register-online-game", {
        body: {
          code: result.code,
          gameId: result.gameId,
          choices: links.map((id, seat) => id === null ? playerIds[seat] : null),
        },
      });
      if (error || !isOnlineGameId(data?.gameId) || typeof data.alreadyLogged !== "boolean") {
        throw new Error("The game could not be verified. Check your connection and the players, then try again.");
      }
      gameId = data.gameId;
      if (data.alreadyLogged) {
        const existing = await findExisting();
        if (!existing || existing.gameId !== gameId) throw new Error("Could not confirm the saved players.");
        return await refreshLoggedOnlineGame(session, existing, result)
          ? { status: "already-logged", gameId }
          : { status: "signed-out" };
      }
    } else {
      // Table ownership locks seats, but grants no database privileges. The
      // existing RPC accepts an authorized exact group or game-scoped approvals.
      try {
        gameId = String(await saveCompletedGame({
          hostProfileId: profileId,
          activeGame: cloudSave.activeGame,
          winnerId: cloudSave.winnerId,
        }));
      } catch (error) {
        const message = (error as { message?: unknown } | null)?.message;
        if (typeof message === "string" && /^Player authorization expired\b/i.test(message)) {
          return { status: "needs-passcodes", playerIds: playerIds.filter((id) => id !== profileId) };
        }
        throw error;
      }
    }
  } catch (error) {
    // A friend logged it a moment earlier.
    const existing = isRepeatedGame(error) ? await findExisting() : null;
    if (!existing) throw error;
    return await refreshLoggedOnlineGame(session, existing, result)
      ? { status: "already-logged", gameId: existing.gameId }
      : { status: "signed-out" };
  }

  if (!stillSignedIn()) return { status: "signed-out" };
  await keepOnlineGameLog(profileId, gameId, result);

  let refreshError: unknown;
  try {
    await refreshFinishedGameCloudState({ gameId, participantProfileIds: playerIds });
  } catch (error) {
    refreshError = error;
  }
  if (!stillSignedIn()) return { status: "signed-out" };
  try {
    const snapshot = await loadHydratedCloudState(session);
    if (!stillSignedIn()) return { status: "signed-out" };
    useStore.getState().hydrateCloudSnapshot(snapshot);
  } catch (error) {
    refreshError ??= error;
  }

  if (refreshError) {
    console.error("Online game saved, but cloud refresh failed:", refreshError);
    markRollupPossiblyStale();
    publishAppStatus({
      scope: "cloud_refresh",
      state: "success_with_warning",
      title: "Game saved with refresh pending",
      detail: "The game was saved to Supabase. The latest history and stats will sync when available.",
    });
  } else {
    publishAppStatus({
      scope: "cloud_save",
      state: "success",
      title: "Game saved",
      detail: "Supabase save, analytics refresh, and local hydration are up to date.",
    });
  }
  return refreshError ? { status: "saved", gameId, refreshPending: true } : { status: "saved", gameId };
}
