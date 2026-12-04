import { useState } from "react";

import { normalizeTargetPrestige } from "@/engine/concessions";
import { publishAppStatus } from "@/lib/app-status/store";
import { deleteUserGameDraft } from "@/lib/cloud/game-drafts/deleteUserGameDraft";
import { hasFinishedGameDraft, loadUserGameDraft } from "@/lib/cloud/game-drafts/loadUserGameDraft";
import { saveUserGameDraft } from "@/lib/cloud/game-drafts/saveUserGameDraft";
import { resolveCloudGameSaveState } from "@/lib/game-save/resolveCloudGameSave";
import { useStore, type ActiveGame } from "@/store/useStore";
import { load, remove, save } from "@/utils/storage/storage";

import { buildDraftFromLegacyActiveGame } from "./buildDraftFromLegacyActiveGame";
import { carryForwardGameEndState } from "./carryForwardGameEndState";
import { resolveDraftResumeRoute } from "./phase";
import { shouldRemoteDraftWin } from "./resolveDraftRestoreWinner";
import type {
  GameDraft,
  GameDraftGameplay,
  GameDraftSyncState,
} from "./types";

function nowTimestamp() {
  return Date.now();
}

// Home, Setup, and Game share the same draft even while screens unmount.
let pendingSave: ReturnType<typeof setTimeout> | null = null;
let saveInFlight: Promise<void> = Promise.resolve();
let shadowWrite: Promise<unknown> = Promise.resolve();
const draftsBeingRemoved = new Set<string>();

function isCurrentProfile(profileId: string) {
  return useStore.getState().authSession?.user?.id === profileId;
}

function writeShadow(write: () => Promise<unknown>) {
  const next = shadowWrite.then(write, write);
  shadowWrite = next;
  return next;
}

function persistDraftShadow(draft: GameDraft, syncState: GameDraftSyncState) {
  return writeShadow(() => {
    if (!isCurrentProfile(draft.profileId)) return Promise.resolve();
    return save("gameDraft", {
      profileId: draft.profileId,
      draft,
      dirty: syncState.dirty,
      syncState: syncState.state,
      lastSyncedAt: syncState.lastSyncedAt ?? null,
    });
  });
}

type DiscardUnfinishedGameResult =
  | { ok: true }
  | { ok: false; message: string };

function createInitialGameplay(targetPrestige: number | null = null): GameDraftGameplay {
  return {
    turnIndex: 0,
    rounds: [],
    totals: {},
    current: {
      prestige: 0,
      contracts: 0,
      failures: 0,
      assistRecipients: {},
      assistPrestigeRecipients: {},
      objectiveCount: 0,
      headToHeadFirstPlaceId: null,
      headToHeadSecondPlaceId: null,
    },
    roundCount: 0,
    selectedWinnerId: null,
    targetPrestige,
    concessions: [],
    endReason: null,
  };
}

export function useSyncedGameDraft() {
  const authSession = useStore((state) => state.authSession);
  const players = useStore((state) => state.players);
  const groups = useStore((state) => state.groups);
  const gameDraft = useStore((state) => state.gameDraft);
  const syncState = useStore((state) => state.gameDraftSyncState);
  const hydrateGameDraft = useStore((state) => state.hydrateGameDraft);
  const setGameDraftSyncState = useStore((state) => state.setGameDraftSyncState);
  const clearGameDraft = useStore((state) => state.clearGameDraft);

  const [isDiscardingUnfinishedGame, setIsDiscardingUnfinishedGame] = useState(false);

  async function restoreDraftForSession(profileId: string) {
    const normalizedProfileId = String(profileId ?? "").trim();
    if (!isCurrentProfile(normalizedProfileId)) return null;

    const initialDraft = useStore.getState().gameDraft;
    publishAppStatus({
      scope: "game_draft",
      state: "running",
      title: "Restoring draft",
    });
    setGameDraftSyncState({
      state: "restoring",
    });

    await shadowWrite;
    const localShadow = await load("gameDraft", null);
    let remoteLoaded = true;
    const remoteDraft = await loadUserGameDraft(normalizedProfileId).catch(() => {
      remoteLoaded = false;
      return null;
    });
    if (!isCurrentProfile(normalizedProfileId)) return null;
    if (useStore.getState().gameDraft !== initialDraft) {
      return useStore.getState().gameDraft;
    }

    let localDraft = localShadow?.profileId === normalizedProfileId &&
      (!remoteLoaded || remoteDraft || localShadow.lastSyncedAt == null)
      ? localShadow.draft as GameDraft | null
      : null;
    if (remoteLoaded && !remoteDraft && localDraft && !localDraft.correction &&
        (localDraft.phase === "in_progress" || localDraft.phase === "ready_to_finish")) {
      const finished = await hasFinishedGameDraft(normalizedProfileId, localDraft.draftId).catch(() => false);
      if (!isCurrentProfile(normalizedProfileId) || useStore.getState().gameDraft !== initialDraft) return null;
      if (finished) localDraft = null;
    }
    const hasLocalUnsyncedChanges = Boolean(
      localShadow?.profileId === normalizedProfileId &&
        localShadow?.dirty &&
        localDraft,
    );

    const remoteRevision = Number(remoteDraft?.revision ?? -1);
    const localRevision = Number(localDraft?.revision ?? -1);
    const remoteWins = Boolean(remoteDraft && localDraft && remoteDraft.draftId !== localDraft.draftId) ||
      shouldRemoteDraftWin({
      hasRemoteDraft: Boolean(remoteDraft),
      hasLocalUnsyncedChanges,
      remoteRevision,
      localRevision,
    });

    const effectiveDraft = remoteWins ? remoteDraft : localDraft;
    const conflictMessage =
      remoteDraft &&
      localDraft &&
      hasLocalUnsyncedChanges &&
      remoteWins
        ? "This draft changed on another device while this device still had unsynced edits."
        : null;

    const dirty = !remoteWins && hasLocalUnsyncedChanges;
    const syncState: GameDraftSyncState = {
      state: !remoteLoaded ? "failed" : effectiveDraft ? (dirty ? "pending" : "saved") : "idle",
      dirty,
      lastSyncedAt: remoteDraft?.updatedAt ?? (remoteLoaded ? null : localShadow?.lastSyncedAt ?? null),
      conflictMessage,
    };
    hydrateGameDraft({ draft: effectiveDraft, syncState });

    if (effectiveDraft) {
      await persistDraftShadow(effectiveDraft, syncState);
      if (dirty && remoteLoaded && useStore.getState().gameDraft === effectiveDraft) queueRemoteSave(effectiveDraft);
    } else {
      await writeShadow(() => remove("gameDraft"));
    }

    publishAppStatus({
      scope: "game_draft",
      state: !remoteLoaded ? "stale" : effectiveDraft ? (dirty ? "stale" : "success") : "idle",
      title: !remoteLoaded ? "Draft sync unavailable" : effectiveDraft ? "Draft restored" : "No unfinished draft",
      detail: effectiveDraft
        ? `Resume on ${resolveDraftResumeRoute(effectiveDraft.phase)}.`
        : null,
    });

    return effectiveDraft;
  }

  async function ensureDraftForLegacyActiveGame(activeGame: ActiveGame | null) {
    if (!activeGame || gameDraft) {
      return gameDraft;
    }

    const profileId = String(authSession?.user?.id ?? "").trim();
    if (!profileId) {
      return null;
    }

    const convertedDraft = buildDraftFromLegacyActiveGame({
      profileId,
      activeGame,
    });

    const cloudPreview = resolveCloudGameSaveState({
      activeGame: activeGame as Parameters<typeof resolveCloudGameSaveState>[0]["activeGame"],
      winnerId: activeGame.selectedWinnerId ?? null,
      playerDirectory: players,
      groupDirectory: groups,
    });

    if (cloudPreview.unresolvedPlayerNames.length) {
      publishAppStatus({
        scope: "game_draft",
        state: "success_with_warning",
        title: "Cloud finish may be blocked",
        detail: `${cloudPreview.unresolvedPlayerNames.join(", ")} need Moonrakers accounts before this game can finish to Supabase.`,
      });
    }

    await replaceDraft(convertedDraft);
    return convertedDraft;
  }

  function queueRemoteSave({ profileId, draftId }: GameDraft) {
    if (pendingSave) clearTimeout(pendingSave);
    pendingSave = setTimeout(() => {
      pendingSave = null;
      saveInFlight = saveInFlight.then(async () => {
        const { gameDraft: draft, gameDraftSyncState } = useStore.getState();
        if (!isCurrentProfile(profileId) || draft?.draftId !== draftId ||
            draft.profileId !== profileId || draftsBeingRemoved.has(draftId) ||
            !gameDraftSyncState.dirty) return;

        setGameDraftSyncState({ state: "saving" });
        try {
          const saved = await saveUserGameDraft(draft, gameDraftSyncState.lastSyncedAt != null ? draft : null);
          const current = useStore.getState().gameDraft;
          if (!isCurrentProfile(profileId) || current?.draftId !== draftId || current.revision > saved.revision) return;
          const dirty = current !== draft;
          const updated = dirty ? { ...current, revision: saved.revision } : saved;
          const syncState: GameDraftSyncState = {
            state: dirty ? "pending" : "saved",
            dirty,
            lastSyncedAt: saved.updatedAt,
            conflictMessage: null,
          };
          hydrateGameDraft({ draft: updated, syncState });
          await persistDraftShadow(updated, syncState);
        } catch (error) {
          const current = useStore.getState().gameDraft;
          if (!isCurrentProfile(profileId) || current?.draftId !== draftId) return;
          setGameDraftSyncState({
            state: "failed",
            dirty: true,
            conflictMessage: error instanceof Error ? error.message : String(error),
          });
          await persistDraftShadow(current, useStore.getState().gameDraftSyncState);
          publishAppStatus({
            scope: "game_draft",
            state: "stale",
            title: "Draft sync paused",
            detail: useStore.getState().gameDraftSyncState.conflictMessage,
          });
        }
      });
    }, 250);
  }

  async function replaceDraft(nextDraft: GameDraft | null, options?: {
    markDirty?: boolean;
    queueSave?: boolean;
    syncState?: Partial<GameDraftSyncState>;
  }) {
    const current = useStore.getState();
    const existing = current.gameDraft;
    if (nextDraft && (
      !isCurrentProfile(nextDraft.profileId) ||
      draftsBeingRemoved.has(nextDraft.draftId) ||
      (existing && (existing.profileId !== nextDraft.profileId ||
        existing.draftId !== nextDraft.draftId ||
        (existing.correction && existing.correction.gameId !== nextDraft.correction?.gameId) ||
        ((existing.phase === "in_progress" || existing.phase === "ready_to_finish") &&
          (nextDraft.phase === "setup" || nextDraft.phase === "player_selection"))))
    )) return false;
    if (existing && nextDraft) nextDraft = { ...nextDraft, revision: existing.revision };

    const lastSyncedAt = existing ? current.gameDraftSyncState.lastSyncedAt ?? null : null;
    const dirty = options?.markDirty ?? Boolean(nextDraft);
    const nextState: GameDraftSyncState = {
      state: nextDraft
        ? dirty
          ? "pending"
          : "saved"
        : "idle",
      dirty,
      lastSyncedAt,
      conflictMessage: options?.syncState?.conflictMessage ?? null,
      ...options?.syncState,
    };

    hydrateGameDraft({
      draft: nextDraft,
      syncState: nextState,
    });

    if (!nextDraft) {
      clearGameDraft();
      await writeShadow(() => remove("gameDraft"));
      return true;
    }

    const persisted = persistDraftShadow(nextDraft, nextState);
    if (options?.queueSave !== false) {
      queueRemoteSave(nextDraft);
    }
    await persisted;
    return true;
  }

  async function openCorrection(draft: GameDraft, isActive: () => boolean) {
    if (!isCurrentProfile(draft.profileId) || useStore.getState().gameDraft ||
        useStore.getState().activeGame) {
      throw new Error("Finish or discard the current draft before reopening a saved game.");
    }
    const saved = await saveUserGameDraft(draft, null);
    if (!isCurrentProfile(draft.profileId)) return false;
    if (!isActive()) {
      await deleteUserGameDraft(saved.profileId, saved.draftId, saved.revision);
      return false;
    }
    if (useStore.getState().gameDraft || useStore.getState().activeGame) {
      await deleteUserGameDraft(saved.profileId, saved.draftId, saved.revision);
      throw new Error("A game was started while History was opening. Resume the current draft.");
    }
    return replaceDraft(saved, {
      markDirty: false,
      queueSave: false,
      syncState: { lastSyncedAt: saved.updatedAt },
    });
  }

  async function beginGameplay(options?: { targetPrestige?: number | null }) {
    const current = useStore.getState().gameDraft;
    if (!current || current.draftId !== gameDraft?.draftId ||
        current.profileId !== gameDraft.profileId || current.phase !== "setup" || current.correction) {
      return null;
    }

    const timestamp = nowTimestamp();
    const nextDraft: GameDraft = {
      ...current,
      phase: "in_progress",
      gameplay: createInitialGameplay(normalizeTargetPrestige(options?.targetPrestige)),
      updatedAt: timestamp,
      deviceUpdatedAt: timestamp,
    };

    return await replaceDraft(nextDraft) ? nextDraft : null;
  }

  async function updateGameplay(gameplay: GameDraftGameplay, phase: GameDraft["phase"] = "in_progress") {
    const current = useStore.getState().gameDraft;
    if (!gameDraft || current?.draftId !== gameDraft.draftId || current.profileId !== gameDraft.profileId) {
      return null;
    }

    const timestamp = Math.max(nowTimestamp(), current.deviceUpdatedAt + 1);
    const nextDraft: GameDraft = {
      ...current,
      phase,
      gameplay: carryForwardGameEndState(gameplay, current.gameplay),
      updatedAt: timestamp,
      deviceUpdatedAt: timestamp,
    };

    return await replaceDraft(nextDraft) ? nextDraft : null;
  }

  async function discardUnfinishedGame(profileIdOverride?: string | null): Promise<DiscardUnfinishedGameResult> {
    if (isDiscardingUnfinishedGame) {
      return { ok: false, message: "An unfinished-game discard is already running." };
    }

    const snapshot = useStore.getState();
    const draft = snapshot.gameDraft;
    const normalizedProfileId = profileIdOverride ?? snapshot.authSession?.user?.id ?? "";
    if (draft && (draft.profileId !== normalizedProfileId || draftsBeingRemoved.has(draft.draftId))) {
      return { ok: false, message: "The active draft changed. Try again." };
    }
    if (draft) draftsBeingRemoved.add(draft.draftId);

    setIsDiscardingUnfinishedGame(true);
    publishAppStatus({
      scope: "game_draft",
      state: "running",
      title: "Discarding unfinished game",
    });

    try {
      await saveInFlight;

      if (!isCurrentProfile(normalizedProfileId)) {
        return { ok: false, message: "The signed-in account changed." };
      }
      const current = useStore.getState().gameDraft;
      if (current && current.draftId !== draft?.draftId) {
        return { ok: false, message: "The active draft changed. Try again." };
      }
      if (current) {
        await deleteUserGameDraft(normalizedProfileId, current.draftId, current.revision);
      }

      if (isCurrentProfile(normalizedProfileId) && useStore.getState().gameDraft?.draftId === draft?.draftId) {
        clearGameDraft();
        await writeShadow(() => remove("gameDraft"));
      }

      publishAppStatus({
        scope: "game_draft",
        state: "success",
        title: "Unfinished game discarded",
      });

      return { ok: true };
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : String(error ?? "Unable to discard the unfinished game.");

      publishAppStatus({
        scope: "game_draft",
        state: "failed",
        title: "Couldn't discard unfinished game",
        detail: message,
      });

      return { ok: false, message };
    } finally {
      if (draft) draftsBeingRemoved.delete(draft.draftId);
      setIsDiscardingUnfinishedGame(false);
    }
  }

  async function completeFinishedDraft(draft: GameDraft | null) {
    if (!draft || !isCurrentProfile(draft.profileId) ||
        useStore.getState().gameDraft?.draftId !== draft.draftId) return;
    clearGameDraft();
    // The database deleted this draft in the transaction that saved the game.
    await writeShadow(() => remove("gameDraft"));
  }

  return {
    gameDraft,
    syncState,
    restoreDraftForSession,
    replaceDraft,
    openCorrection,
    completeFinishedDraft,
    beginGameplay,
    updateGameplay,
    ensureDraftForLegacyActiveGame,
    isDiscardingUnfinishedGame,
    discardUnfinishedGame,
    clearGameDraft,
    hydrateGameDraft,
    setGameDraftSyncState,
  };
}
