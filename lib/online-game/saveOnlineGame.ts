import { publishAppStatus } from "@/lib/app-status/store";
import { markRollupPossiblyStale } from "@/lib/cloud/analytics/reconcileStaleRollup";
import { loadHydratedCloudState } from "@/lib/cloud/loadHydratedCloudState";
import { authorizeSharedGroupForFastSetup, isGroupFastSetupAuthorized } from "@/lib/cloud/sharedGroups";
import { refreshFinishedGameCloudState } from "@/lib/game-save/refreshFinishedGameCloudState";
import { resolveCloudGameSaveState } from "@/lib/game-save/resolveCloudGameSave";
import { saveCompletedGame } from "@/lib/game-save/saveCompletedGame";
import { saveOnlineGameLog } from "@/lib/online-data/onlineGameLogs";
import { noteOnlineDataSaved } from "@/lib/online-data/useOnlineDataLink";
import { mapOnlineGame, type OnlineGameProfile } from "@/lib/online-game/mapOnlineGame";
import { findRosterGroup } from "@/lib/online-game/matchOnlinePlayers";
import type { OnlineGameResult } from "@/lib/online-game/onlineGameResult";
import { supabase } from "@/lib/supabase";
import { useStore, type AuthSession, type Group } from "@/store/useStore";

/** The saved game this online game became, whoever logged it. */
export async function findLoggedOnlineGame(gameId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("games")
    .select("id")
    .eq("client_game_id", gameId)
    .maybeSingle();
  if (error) throw error;
  return data?.id ? String(data.id) : null;
}

/**
 * Who still has to enter a passcode before the game may be saved, under the
 * same rules as starting a game: nobody when the players are exactly a saved
 * group this account has already verified, otherwise everyone else not yet
 * verified for this game.
 */
export async function listPlayersNeedingPasscode(input: {
  profileId: string;
  playerIds: string[];
  verifiedIds: ReadonlySet<string>;
  groups: Group[];
}): Promise<string[]> {
  const waiting = input.playerIds.filter(
    (id) => id !== input.profileId && !input.verifiedIds.has(id),
  );
  if (!waiting.length) return [];
  const group = findRosterGroup(input.playerIds, input.groups);
  if (group && (await isGroupFastSetupAuthorized(group.id))) return [];
  return waiting;
}

export type OnlineGameSaveOutcome =
  | { status: "saved" | "already-logged"; gameId: string }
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
  groups: Group[];
}): Promise<OnlineGameSaveOutcome> {
  const { session, result, profileBySeat, groups } = input;
  const profileId = session.user.id;
  const stillSignedIn = () => useStore.getState().authSession?.user?.id === profileId;
  const mapped = mapOnlineGame(result, profileBySeat);
  const playerIds = profileBySeat.map((profile) => profile.id);

  const logged = await findLoggedOnlineGame(result.gameId);
  if (!stillSignedIn()) return { status: "signed-out" };
  if (logged) return { status: "already-logged", gameId: logged };

  const group = findRosterGroup(playerIds, groups);
  const everyoneVerified = playerIds.every((id) => id === profileId || input.verifiedIds.has(id));
  if (group && everyoneVerified) {
    // As when a group is picked for a game: once verified, not asked again.
    // The passcodes already cover this game, so a failure here can wait.
    await authorizeSharedGroupForFastSetup({ groupId: group.id, draftId: result.gameId }).catch(
      (error) => console.warn("Remembering the verified group failed:", error),
    );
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

  if (!stillSignedIn()) return { status: "signed-out" };
  let gameId: string;
  try {
    gameId = String(
      await saveCompletedGame({
        hostProfileId: profileId,
        activeGame: cloudSave.activeGame,
        winnerId: cloudSave.winnerId,
      }),
    );
  } catch (error) {
    // A friend logged it a moment earlier.
    const existing = isRepeatedGame(error) ? await findLoggedOnlineGame(result.gameId) : null;
    if (!existing) throw error;
    return { status: "already-logged", gameId: existing };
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
  return { status: "saved", gameId };
}
