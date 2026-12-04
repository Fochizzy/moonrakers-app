import { useRef, useState } from "react";
import { Alert } from "react-native";

import { publishAppStatus, useClearAppStatus, useCurrentAppStatus } from "@/lib/app-status/store";
import { markRollupPossiblyStale } from "@/lib/cloud/analytics/reconcileStaleRollup";
import { loadHydratedCloudState } from "@/lib/cloud/loadHydratedCloudState";
import { createSharedGroup } from "@/lib/cloud/sharedGroups";
import { resolveCloudGameSaveState } from "@/lib/game-save/resolveCloudGameSave";
import { refreshFinishedGameCloudState } from "@/lib/game-save/refreshFinishedGameCloudState";
import { correctCompletedGame } from "@/lib/game-save/correctCompletedGame";
import { saveCompletedGame } from "@/lib/game-save/saveCompletedGame";
import { formatSupabaseConfigError } from "@/lib/supabase";
import { useStore, type AuthSession } from "@/store/useStore";
import { buildHomeRoute } from "@/utils/appRoutes";

import type { GameConcession, GameEndReason } from "@/engine/concessions.ts";

import { prepareFinishGameState, type SessionRound } from "./gameSessionController.ts";

type AuthSessionLike = {
  user?: {
    id?: string | null;
  } | null;
} | null;

type CloudGameSaveInput = Parameters<typeof resolveCloudGameSaveState>[0];

/**
 * What decided the game. Passed straight from the action that ended it (End
 * Turn, a concession, a call) so the save never reads a render that predates
 * the deciding turn.
 */
export type FinishGameOverrides = {
  rounds?: SessionRound[];
  totals?: Record<string, unknown>;
  winnerId: string;
  endReason: GameEndReason;
  targetPrestige?: number | null;
  concessions?: GameConcession[];
};

type RouterLike = {
  replace: (href: string | ReturnType<typeof buildHomeRoute>) => void;
};

type HookArgs = {
  activeGame: Record<string, unknown> | null;
  players: Array<Record<string, unknown>>;
  rounds: SessionRound[];
  winnerId?: string | null;
  authSession: AuthSessionLike;
  playerDirectory: Array<Record<string, unknown>>;
  groupDirectory: Array<Record<string, unknown>>;
  clearActiveGame: () => void;
  onDraftFinished?: () => Promise<void> | void;
  // Typed against what this hook actually passes in, so the store's stricter
  // hydrate function is assignable under strictFunctionTypes.
  hydrateCloudSnapshot: (
    input: Awaited<ReturnType<typeof loadHydratedCloudState>>,
  ) => void;
  router: RouterLike;
};

export function useGameSessionController(args: HookArgs) {
  const clearStatus = useClearAppStatus();
  const currentStatus = useCurrentAppStatus();
  const finishInFlightRef = useRef(false);
  const [isFinishingGame, setIsFinishingGame] = useState(false);

  // Runs after navigation starts so the game screen never paints its
  // no-active-game fallback, but stays awaited: a promise continuation still
  // runs when the app is backgrounded, whereas a requestAnimationFrame callback
  // is throttled or dropped entirely. Stranding it there would leave the draft
  // row in Supabase and the finished game resumable on the next launch.
  async function runFinishedGameCleanup(profileId: string, gameId: unknown) {
    try {
      await args.onDraftFinished?.();
    } catch (cleanupError) {
      console.error("Finished game cleanup failed:", cleanupError);
    } finally {
      const current = useStore.getState();
      if (current.authSession?.user?.id === profileId && current.activeGame?.id === gameId &&
          !current.gameDraft) args.clearActiveGame();
    }
  }

  async function commitFinishGame(overrides?: FinishGameOverrides) {
    if (isFinishingGame) {
      return;
    }

    if (finishInFlightRef.current) {
      return;
    }

    finishInFlightRef.current = true;
    setIsFinishingGame(true);

    try {
      if (!args.activeGame) {
        return;
      }

      if (!args.authSession?.user?.id) {
        publishAppStatus({
          scope: "cloud_save",
          state: "failed",
          title: "Login required",
          detail: "Log in before saving a cloud game.",
        });
        Alert.alert("Login required", "Log in before saving a cloud game.");
        return;
      }
      const profileId = args.authSession.user.id;
      const stillSignedIn = () => useStore.getState().authSession?.user?.id === profileId;
      if (!stillSignedIn() || useStore.getState().activeGame?.id !== args.activeGame.id) return;

      const winnerId = String(
        overrides?.winnerId ??
        args.winnerId ??
          (args.activeGame as Record<string, unknown>)?.selectedWinnerId ??
          (args.activeGame as Record<string, unknown>)?.winnerId ??
          (args.activeGame as Record<string, unknown>)?.manualWinnerId ??
          "",
      ).trim() || null;

      publishAppStatus({
        scope: "cloud_save",
        state: "running",
        title: "Saving game",
        detail: "Publishing this result to Supabase and refreshing your local view.",
      });

      const prepared = prepareFinishGameState({
        activeGame: {
          ...args.activeGame,
          ...(overrides?.totals ? { totals: overrides.totals } : {}),
          ...(overrides?.endReason ? { endReason: overrides.endReason } : {}),
          ...(overrides && overrides.targetPrestige !== undefined
            ? { targetPrestige: overrides.targetPrestige }
            : {}),
          ...(overrides?.concessions ? { concessions: overrides.concessions } : {}),
        },
        players: args.players,
        rounds: overrides?.rounds ?? args.rounds,
        winnerId,
      });

      const cloudSave = resolveCloudGameSaveState({
        // prepareFinishGameState works over loose records, so the prepared game
        // has no declared `id`; the resolver normalizes it defensively.
        activeGame: prepared.cloudGame as unknown as CloudGameSaveInput["activeGame"],
        winnerId: prepared.winnerId,
        playerDirectory: args.playerDirectory as CloudGameSaveInput["playerDirectory"],
        groupDirectory: args.groupDirectory as CloudGameSaveInput["groupDirectory"],
      });

      if (cloudSave.unresolvedPlayerNames.length) {
        const detail = `${cloudSave.unresolvedPlayerNames.join(", ")} need Moonrakers accounts before this game can be saved to Supabase.`;
        publishAppStatus({
          scope: "cloud_save",
          state: "failed",
          title: "Registered players required",
          detail,
        });
        Alert.alert("Registered players required", detail);
        return;
      }

      const correctingGameId = String(
        (args.activeGame as Record<string, unknown>)?.correctingGameId ?? "",
      ).trim();

      let cloudGame = cloudSave.activeGame;
      // A correction keeps the game's original group, so never create one here.
      if (cloudSave.createGroupRequest && !correctingGameId) {
        const sharedGroup = await createSharedGroup({
          createdBy: args.authSession.user.id!,
          name: cloudSave.createGroupRequest.name,
          playerIds: cloudSave.createGroupRequest.playerIds,
        });

        cloudGame = {
          ...cloudGame,
          groupId: sharedGroup.id,
          groupName: sharedGroup.name,
        };
      }

      if (!stillSignedIn() || useStore.getState().activeGame?.id !== args.activeGame.id) return;
      const correctionVersion = args.activeGame.expectedCorrectedAt;
      const savedGameId = correctingGameId
        ? await correctCompletedGame({
            gameId: correctingGameId,
            expectedCorrectedAt: typeof correctionVersion === 'string' || correctionVersion === null
              ? correctionVersion : undefined,
            hostProfileId: profileId,
            activeGame: cloudGame,
            winnerId: cloudSave.winnerId,
          })
        : await saveCompletedGame({
            hostProfileId: profileId,
            activeGame: cloudGame,
            winnerId: cloudSave.winnerId,
          });

      if (!stillSignedIn()) return;
      const shouldNavigate = useStore.getState().activeGame?.id === args.activeGame.id;
      if (shouldNavigate) args.router.replace(buildHomeRoute());
      await runFinishedGameCleanup(profileId, args.activeGame.id);
      if (!stillSignedIn()) return;

      try {
        publishAppStatus({
          scope: "cloud_refresh",
          state: "running",
          title: "Refreshing saved game state",
          detail: "Pulling the latest Supabase snapshot and analytics into this device.",
        });

        let rollupError: unknown;
        try {
          await refreshFinishedGameCloudState({
            gameId: String(savedGameId),
            participantProfileIds: (cloudGame.players ?? [])
              .map((player) => String((player as { id?: string | null })?.id ?? "").trim())
              .filter(Boolean),
            // correct_completed_game rebuilds ELO itself, so a corrected
            // concession or result is rated before the save returns.
            eloAlreadyRefreshed: Boolean(correctingGameId),
          });
        } catch (error) {
          rollupError = error;
        }

        if (!stillSignedIn()) return;
        if (rollupError) markRollupPossiblyStale();
        const hydratedSnapshot = await loadHydratedCloudState(args.authSession as AuthSession);
        if (!stillSignedIn()) return;
        args.hydrateCloudSnapshot(hydratedSnapshot);
        if (rollupError) throw rollupError;

        publishAppStatus({
          scope: "cloud_save",
          state: "success",
          title: correctingGameId ? "Corrections saved" : "Game saved",
          detail: "Supabase save, analytics refresh, and local hydration are up to date.",
        });
      } catch (refreshError) {
        console.error("Finished game saved, but cloud refresh failed:", refreshError);
        // The rollup is now known to be behind this save; make sure the
        // once-per-session reconcile re-checks instead of trusting its earlier run.
        markRollupPossiblyStale();
        if (!stillSignedIn()) return;
        publishAppStatus({
          scope: "cloud_refresh",
          state: "success_with_warning",
          title: "Game saved with refresh pending",
          detail: "The game was saved to Supabase. The latest history and stats will sync when available.",
        });
        Alert.alert(
          "Game saved",
          "The game was saved to Supabase. The latest history and stats will sync when available.",
        );
      }
    } catch (error) {
      console.error("Finish Game failed:", error);
      if (useStore.getState().authSession?.user?.id !== args.authSession?.user?.id) return;
      const detail =
        formatSupabaseConfigError(error) || "Something went wrong finishing the game.";
      publishAppStatus({
        scope: "cloud_save",
        state: "failed",
        title: "Couldn't save game",
        detail,
      });
      Alert.alert("Couldn't save game", detail);
    } finally {
      finishInFlightRef.current = false;
      setIsFinishingGame(false);
    }
  }

  return {
    currentStatus:
      currentStatus?.scope === "cloud_save" || currentStatus?.scope === "cloud_refresh"
        ? currentStatus
        : null,
    clearCurrentStatus: () => {
      clearStatus("cloud_save");
      clearStatus("cloud_refresh");
    },
    isFinishingGame,
    commitFinishGame,
  };
}
