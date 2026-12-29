import { desktopLayout } from "@/components/web/desktopLayout";
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useKeepAwake } from 'expo-keep-awake';
import { View, ScrollView, Alert, Pressable, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from "react-native-safe-area-context";

import AppStatusBanner from '@/components/status/AppStatusBanner';
import type { GamePlayer } from '@/store/useStore';
import {
  useActiveGame,
  useClearActiveGame,
  useHydrateCloudSnapshot,
  useAuthSession,
  usePlayers,
  useGroups,
  useStore,
} from '@/store/useStore';
import ScreenBackground from '@/components/ui/ScreenBackground';
import Text from '@/components/ui/Text';
import { useSyncedGameDraft } from '@/lib/game-draft/useSyncedGameDraft';
import { useWebWakeLockOnReturn } from '@/lib/web/useWebWakeLockOnReturn';
import {
  buildEditRoundCandidate,
  buildSubmitRoundCandidate,
} from '@/lib/game-session/gameSessionController';
import { createUuid } from '@/lib/ids/uuid';
import { useGameSessionController } from '@/lib/game-session/useGameSessionController';
import { buildUndoLastTurnCandidate } from '@/lib/game-session/undoLastTurn';
import { getFallbackPlayerColor, resolveStoredPlayerColor } from '@/utils/playerColor';
import {
  buildTotals,
  getLeaderboard,
  type CurrentTurnStats,
} from '@/engine/gameEngine';
import {
  buildConcession,
  canCallGame as canCallGameNow,
  describeTargetWinReason,
  getConcededPlayerIds,
  getNextActiveTurnIndex,
  isTurnUndoBlockedByConcession,
  normalizeTargetPrestige,
  resolveActiveTurnIndex,
  resolveCalledGameStandings,
  resolveCorrectionEnd,
  resolveTargetOutcome,
  type ConcessionReason,
  type GameConcession,
  type GameEndReason,
  type TargetOutcome,
} from '@/engine/concessions';
import {
  getPlayerAccentColor,
} from '@/utils/turnTheme';
import { APP_ROUTES, buildHomeRoute } from '@/utils/appRoutes';
import {
  makePlayerWash,
  mixWithBlack,
  withAlpha,
} from '@/utils/gameScreenTheme';
import { sanitizeHeadToHeadSelection } from '@/utils/headToHeadMission';
import { toNumber } from '@/utils/numbers';
import { formatDuration } from '@/utils/turnPace';
import { formatDate } from '@/utils/formatters';
import { countPlayableTurns } from '@/utils/roundReplay';
import type { StoredPlayerTotals } from '@/utils/storage/storageKeys';
import {
  commitFeedback,
  selectionFeedback,
  successFeedback,
  warningFeedback,
} from '@/utils/haptics';

import ActionsSection from '@/components/game/ActionsSection';
import ActionButton from '@/components/ui/ActionButton';
import ConcessionsSheet from '@/components/game/ConcessionsSheet';
import GameOverPanel from '@/components/game/GameOverPanel';
import PickWinnerModal from '@/components/game/PickWinnerModal';
import TargetPrestigeModal from '@/components/game/TargetPrestigeModal';
import AssistSection from '@/components/game/AssistSection';
import CompactPlayerStrip from '@/components/game/CompactPlayerStrip';
import DirectPrestigeSection from '@/components/game/DirectPrestigeSection';
import ObjectivesSection from '@/components/game/ObjectivesSection';
import PreviousRoundsSection from '@/components/game/PreviousRoundsSection';
import {
  UI,
  clampCount,
  getDisplayRounds,
  initialCurrentState,
  type BinaryChoice,
  type HeadToHeadMissionSummary,
  type Player,
  type StoredRound,
} from '@/components/game/gameScreenUi';
import { styles } from '@/components/game/gameScreenStyles';

function buildEditStateFromRound(
  round: StoredRound,
  linkedRounds: StoredRound[]
): CurrentTurnStats {
  const firstPlaceRound =
    linkedRounds.find((linkedRound) => linkedRound.metaType === 'headToHeadFirstPlace') ?? null;
  const secondPlaceRound =
    linkedRounds.find((linkedRound) => linkedRound.metaType === 'headToHeadSecondPlace') ?? null;
  const headToHeadSelection = sanitizeHeadToHeadSelection(
    firstPlaceRound?.playerId,
    secondPlaceRound?.playerId,
  );
  const current: CurrentTurnStats = {
    prestige: toNumber(round?.prestige),
    contracts: Math.min(Math.max(toNumber(round?.contracts), 0), 1),
    failures: Math.min(Math.max(toNumber(round?.failures), 0), 1),
    assistRecipients: { ...(round?.assistRecipients ?? {}) },
    assistPrestigeRecipients: { ...(round?.assistPrestigeRecipients ?? {}) },
    objectiveCount: clampCount(round?.objectiveCount ?? round?.objectivePrestige),
    headToHeadFirstPlaceId: headToHeadSelection.firstPlaceId,
    headToHeadSecondPlaceId: headToHeadSelection.secondPlaceId,
  };

  const objectiveAwardsByPlayer: Record<string, number> = {};
  const prestigeLossByPlayer: Record<string, number> = {};

  for (const linkedRound of linkedRounds) {
    if (!linkedRound?.playerId) continue;
    if (linkedRound.playerId === round.playerId) continue;
    if (linkedRound.metaType === 'prestigeLoss') {
      prestigeLossByPlayer[linkedRound.playerId] = clampCount(-toNumber(linkedRound.prestige));
      continue;
    }
    if (linkedRound.metaType !== 'bonusObjective') continue;
    objectiveAwardsByPlayer[linkedRound.playerId] = clampCount(
      linkedRound.objectiveCount ?? linkedRound.objectivePrestige
    );
  }

  return {
    ...current,
    objectiveAwardsByPlayer,
    prestigeLossByPlayer,
    stayAtBase: !current.contracts && !current.failures && !current.headToHeadFirstPlaceId,
  };
}
export default function Game() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  // The phone sits on the table as the scoreboard for the whole session, so
  // hold the screen on for as long as this route is mounted. A browser that
  // cannot take the lock (no Screen Wake Lock API, or the tab was hidden) makes
  // the release on unmount reject unhandled, so swallow that rejection on web.
  useKeepAwake(
    undefined,
    Platform.OS === 'web' ? { suppressDeactivateWarnings: true } : undefined,
  );
  // Browsers drop that lock whenever the tab is hidden (the user checked
  // another app); on web, take it again when they come back. No-op on native.
  useWebWakeLockOnReturn();

  const activeGame = useActiveGame();
  const isCorrectingGame = Boolean(activeGame?.correctingGameId);
  const clearActiveGame = useClearActiveGame();
  const hydrateCloudSnapshot = useHydrateCloudSnapshot();
  const authSession = useAuthSession();
  const playerDirectory = usePlayers() ?? [];
  const groupDirectory = useGroups() ?? [];
  const {
    gameDraft,
    updateGameplay,
    hydrateGameDraft,
    ensureDraftForLegacyActiveGame,
    completeFinishedDraft,
  } = useSyncedGameDraft();

  const [commandFocused, setCommandFocused] = useState(false);
  const [assistsCollapsed, setAssistsCollapsed] = useState(false);
  const [objectivesCollapsed, setObjectivesCollapsed] = useState(false);
  const [showPreviousRounds, setShowPreviousRounds] = useState(false);
  const [collapsedAssistPlayers, setCollapsedAssistPlayers] = useState<Record<string, boolean>>({});
  const [hiddenAssistPlayers, setHiddenAssistPlayers] = useState<Record<string, boolean>>({});
  const [collapsingAssistPlayers, setCollapsingAssistPlayers] = useState<Record<string, boolean>>({});
  const [concessionsOpen, setConcessionsOpen] = useState(false);
  const [targetModalOpen, setTargetModalOpen] = useState(false);
  const [tiedLeaderIds, setTiedLeaderIds] = useState<string[] | null>(null);

  const scrollViewRef = useRef<ScrollView>(null);
  const finishPendingRef = useRef(false);
  const players = useMemo<Player[]>(
    () =>
      Array.isArray(activeGame?.players)
        ? activeGame.players.map((player: GamePlayer, index: number) => ({
            ...player,
            name: String(player.name ?? "").trim() || `Player ${index + 1}`,
            color: resolveStoredPlayerColor(player.color, index),
          }))
        : [],
    [activeGame?.players]
  );

  // Players who conceded keep their seat and their totals but take no more
  // turns and can't receive assists, objectives or placements.
  const concessions = useMemo<GameConcession[]>(
    () => activeGame?.concessions ?? [],
    [activeGame?.concessions],
  );
  const concededIds = useMemo(() => getConcededPlayerIds(concessions), [concessions]);
  const playerIds = useMemo(() => players.map((player) => player.id), [players]);
  const activePlayers = useMemo(
    () => players.filter((player) => !concededIds.has(player.id)),
    [players, concededIds],
  );
  const activePlayerIds = useMemo(() => activePlayers.map((player) => player.id), [activePlayers]);
  const targetPrestige = normalizeTargetPrestige(activeGame?.targetPrestige);
  const decidedEndReason: GameEndReason | null = activeGame?.endReason ?? null;
  const decidedWinnerId = decidedEndReason ? activeGame?.selectedWinnerId ?? null : null;

  const activeTurnIndex = resolveActiveTurnIndex(activeGame?.turnIndex ?? 0, playerIds, concededIds);
  const activeTurnPlayer = players[activeTurnIndex] as Player | undefined;
  const rounds = (activeGame?.rounds ?? []) as StoredRound[];
  const current = activeGame?.current ?? initialCurrentState;
  const editingRoundId = current.editingRoundId ?? null;
  const stayAtBaseSelected = current.stayAtBase === true;
  const contractChoice: BinaryChoice = !stayAtBaseSelected && current.contracts === 1 ? 1 : 0;
  const failureChoice: BinaryChoice = !stayAtBaseSelected && current.failures === 1 ? 1 : 0;
  const displayRounds = useMemo(() => getDisplayRounds(rounds), [rounds]);

  useEffect(() => {
    if (!activeGame || gameDraft || !authSession?.user?.id) {
      return;
    }

    void ensureDraftForLegacyActiveGame(activeGame);
  }, [activeGame, authSession?.user?.id, ensureDraftForLegacyActiveGame, gameDraft]);

  useEffect(() => {
    if (
      !activeGame &&
      gameDraft &&
      (gameDraft.phase === 'in_progress' || gameDraft.phase === 'ready_to_finish')
    ) {
      hydrateGameDraft({ draft: gameDraft });
    }
  }, [activeGame, gameDraft, hydrateGameDraft]);

  const editingRound = useMemo(
    () => rounds.find((round) => round.id === editingRoundId) ?? null,
    [rounds, editingRoundId]
  );

  const currentPlayer = editingRound
    ? players.find((player) => player.id === editingRound.playerId)
    : activeTurnPlayer;

  // Editing an old turn shows the table as it was then, conceded players
  // included; a live turn only offers players still in the game.
  const turnEditorPlayers = editingRoundId ? players : activePlayers;
  const otherPlayers = useMemo(
    () => turnEditorPlayers.filter((player) => player.id !== currentPlayer?.id),
    [turnEditorPlayers, currentPlayer?.id]
  );

  const totals = useMemo(() => buildTotals(rounds, players), [rounds, players]);

  const leaderboardEntries = useMemo(() => {
    const entries = getLeaderboard(totals, players, rounds);
    // Conceded players drop to the end of the strip: they can't win.
    return [
      ...entries.filter((entry) => !concededIds.has(entry.id)),
      ...entries.filter((entry) => concededIds.has(entry.id)),
    ];
  }, [totals, players, rounds, concededIds]);
  const headToHeadMissionSummary = useMemo<HeadToHeadMissionSummary | null>(() => {
    const selection = sanitizeHeadToHeadSelection(
      current.headToHeadFirstPlaceId,
      current.headToHeadSecondPlaceId,
    );
    if (!selection.firstPlaceId || !selection.secondPlaceId) {
      return null;
    }

    const firstPlaceName =
      players.find((player) => player.id === selection.firstPlaceId)?.name ?? '1st place set';
    const secondPlaceName =
      players.find((player) => player.id === selection.secondPlaceId)?.name ?? '2nd place set';

    return {
      firstPlaceName,
      secondPlaceName,
    };
  }, [current.headToHeadFirstPlaceId, current.headToHeadSecondPlaceId, players]);
  const headToHeadMissionActive = Boolean(headToHeadMissionSummary);
  const {
    isFinishingGame,
    currentStatus,
    clearCurrentStatus,
    commitFinishGame,
  } = useGameSessionController({
    activeGame: activeGame as Record<string, unknown> | null,
    players: players as Array<Record<string, unknown>>,
    rounds,
    winnerId: decidedWinnerId,
    authSession,
    playerDirectory: playerDirectory as Array<Record<string, unknown>>,
    groupDirectory: groupDirectory as Array<Record<string, unknown>>,
    clearActiveGame,
    onDraftFinished: () => completeFinishedDraft(gameDraft),
    hydrateCloudSnapshot,
    router,
  });

  const currentColor = currentPlayer?.color ?? getFallbackPlayerColor(0);
  const currentAccent = getPlayerAccentColor(currentColor);
  const currentDark = mixWithBlack(currentAccent, 0.8);
  const currentDarker = mixWithBlack(currentAccent, 0.88);
  // Keep the table in the box palette and reserve player color for turn cues.
  const appBackground = UI.black;
  const hasOutcomeSelection = contractChoice === 1 || failureChoice === 1;
  const canSubmitTurn = useMemo(() => {
    if (!activeGame || !currentPlayer) return false;
    if (decidedEndReason) return false;
    if (!editingRoundId && activePlayers.length < 2) return false;
    if (!stayAtBaseSelected && !headToHeadMissionActive && !hasOutcomeSelection) return false;
    if (stayAtBaseSelected) return true;
    return current.contracts !== 1 || current.failures !== 1;
  }, [
    activeGame,
    currentPlayer,
    decidedEndReason,
    editingRoundId,
    activePlayers.length,
    stayAtBaseSelected,
    headToHeadMissionActive,
    hasOutcomeSelection,
    current.contracts,
    current.failures,
  ]);

  const latestDisplayRound = useMemo(() => {
    if (!displayRounds.length) return null;
    return displayRounds[displayRounds.length - 1];
  }, [displayRounds]);

  const editingDisplayRoundNumber = useMemo(() => {
    if (!editingRoundId) return null;
    const index = displayRounds.findIndex((round) => round.id === editingRoundId);
    return index >= 0 ? index + 1 : null;
  }, [displayRounds, editingRoundId]);

  // Elapsed table time, anchored on the first saved turn — the same anchor the
  // summary's Pace section uses. activeGame.createdAt is reprojected from the
  // draft's updatedAt on every write, so it cannot serve as a start time.
  const gameStartedAt = useMemo(() => {
    if (activeGame?.correctingGameId) return null;
    let earliest: number | null = null;
    for (const round of displayRounds) {
      const stamp = toNumber(round?.createdAt);
      if (stamp > 0 && (earliest === null || stamp < earliest)) {
        earliest = stamp;
      }
    }
    return earliest;
  }, [activeGame?.correctingGameId, displayRounds]);

  const [elapsedLabel, setElapsedLabel] = useState<string | null>(null);

  useEffect(() => {
    if (!gameStartedAt) {
      setElapsedLabel(null);
      return undefined;
    }

    const update = () =>
      setElapsedLabel(formatDuration(Math.max(0, Date.now() - gameStartedAt)));

    update();
    const timer = setInterval(update, 30_000);
    return () => clearInterval(timer);
  }, [gameStartedAt]);

  // Rapid taps can fire before the draft projection re-renders; composing each
  // patch onto the last *committed* current (not the render snapshot) keeps
  // them order-independent.
  const latestCurrentRef = useRef<CurrentTurnStats>(current);

  useEffect(() => {
    latestCurrentRef.current = current;
  }, [current]);

  // updateGameplay drops writes made before the synced draft exists (fresh
  // game, slow draft creation): the chip lights up from local state but the
  // draft never hears about it, leaving End Turn dead in an order-dependent
  // way. When the draft appears, flush the pending intent.
  useEffect(() => {
    if (!gameDraft || !activeGame) {
      return;
    }
    if (latestCurrentRef.current !== current) {
      commitGameplayPatch({ current: latestCurrentRef.current });
    }
    // Keyed to draftId alone on purpose: flush pending taps once per draft arrival.
  }, [gameDraft?.draftId]);

  function commitGameplayPatch(
    patch: Partial<{
      current: CurrentTurnStats;
      rounds: StoredRound[];
      totals: Record<string, StoredPlayerTotals>;
      turnIndex: number;
      selectedWinnerId: string | null;
      targetPrestige: number | null;
      concessions: GameConcession[];
      endReason: GameEndReason | null;
    }>,
    phase: 'in_progress' | 'ready_to_finish' = 'in_progress',
  ) {
    if (!activeGame || finishPendingRef.current) {
      return;
    }

    const nextRounds = patch.rounds ?? rounds;
    const nextGameplay = {
      turnIndex: patch.turnIndex ?? activeGame.turnIndex,
      rounds: nextRounds,
      totals: patch.totals ?? totals,
      current: patch.current ?? latestCurrentRef.current,
      roundCount: countPlayableTurns(nextRounds),
      selectedWinnerId:
        'selectedWinnerId' in patch
          ? patch.selectedWinnerId ?? null
          : activeGame.selectedWinnerId ?? null,
      targetPrestige:
        'targetPrestige' in patch
          ? patch.targetPrestige ?? null
          : normalizeTargetPrestige(activeGame.targetPrestige),
      concessions: patch.concessions ?? activeGame.concessions ?? [],
      endReason:
        'endReason' in patch ? patch.endReason ?? null : activeGame.endReason ?? null,
    };

    latestCurrentRef.current = nextGameplay.current;

    // updateGameplay reprojects activeGame from the draft synchronously, so the
    // UI already reflects this patch on the next render. Writing activeGame
    // directly as well would be overwritten by that projection immediately.
    void updateGameplay(
      nextGameplay,
      phase,
    );
  }

  function updateCurrent(patch: Partial<CurrentTurnStats>) {
    commitGameplayPatch({ current: { ...latestCurrentRef.current, ...patch } });
  }

  function clearHeadToHeadMission() {
    updateCurrent({ headToHeadFirstPlaceId: null, headToHeadSecondPlaceId: null });
  }

  function applyContractChoice(next: 0 | 1) {
    selectionFeedback();
    updateCurrent(next ? { contracts: 1, failures: 0 } : { contracts: 0 });
  }

  function applyFailureChoice(next: 0 | 1) {
    selectionFeedback();
    updateCurrent(next ? { failures: 1, contracts: 0 } : { failures: 0 });
  }

  function toggleAssist(playerId: string, next: 0 | 1, options?: { silent?: boolean }) {
    if (!options?.silent) selectionFeedback();
    const latest = latestCurrentRef.current;
    const assistRecipients = { ...latest.assistRecipients };
    const assistPrestigeRecipients = { ...latest.assistPrestigeRecipients };
    const prestigeLossByPlayer = { ...latest.prestigeLossByPlayer };

    assistRecipients[playerId] = next;

    if (next === 1) {
      assistPrestigeRecipients[playerId] = toNumber(assistPrestigeRecipients[playerId]);

      setHiddenAssistPlayers((prev) => ({
        ...prev,
        [playerId]: false,
      }));

      setCollapsedAssistPlayers((prev) => ({
        ...prev,
        [playerId]: false,
      }));
    } else {
      assistPrestigeRecipients[playerId] = 0;
      delete prestigeLossByPlayer[playerId];

      setHiddenAssistPlayers((prev) => ({
        ...prev,
        [playerId]: true,
      }));

      setCollapsedAssistPlayers((prev) => ({
        ...prev,
        [playerId]: true,
      }));
    }

    updateCurrent({ assistRecipients, assistPrestigeRecipients, prestigeLossByPlayer });
  }

  function hideAssistPlayerAnimated(playerId: string) {
    selectionFeedback();
    setCollapsingAssistPlayers((prev) => ({
      ...prev,
      [playerId]: true,
    }));

    toggleAssist(playerId, 0, { silent: true });
    setTimeout(() => {
      setCollapsingAssistPlayers((prev) => ({ ...prev, [playerId]: false }));
    }, 180);
  }

  function restoreHiddenAssistPlayer(playerId: string) {
    selectionFeedback();
    setHiddenAssistPlayers((prev) => ({ ...prev, [playerId]: false }));
    setCollapsedAssistPlayers((prev) => ({ ...prev, [playerId]: false }));
  }

  /**
   * The assist stepper shows one net number per player on the mission:
   * positive is prestige they gain, negative is prestige they lose. The full
   * loss is recorded; totals floor the player's prestige at 0.
   */
  function setAssistPrestige(playerId: string, value: number) {
    selectionFeedback();
    const latest = latestCurrentRef.current;
    if (latest.stayAtBase || toNumber(latest.assistRecipients[playerId]) <= 0) return;

    const next = Math.floor(toNumber(value));
    updateCurrent({
      prestigeLossByPlayer: {
        ...latest.prestigeLossByPlayer,
        [playerId]: next < 0 ? -next : 0,
      },
      assistPrestigeRecipients: {
        ...latest.assistPrestigeRecipients,
        [playerId]: Math.max(0, next),
      },
    });
  }

  function setOtherPlayerObjective(playerId: string, value: number) {
    selectionFeedback();
    updateCurrent({
      objectiveAwardsByPlayer: {
        ...latestCurrentRef.current.objectiveAwardsByPlayer,
        [playerId]: clampCount(value),
      },
    });
  }

  function clearObjectives() {
    selectionFeedback();
    updateCurrent({ objectiveCount: 0, objectiveAwardsByPlayer: {} });
    setObjectivesCollapsed(true);
  }

  function clearAssistsAndCollapse() {
    selectionFeedback();
    const assistRecipients: Record<string, number> = {};
    const assistPrestigeRecipients: Record<string, number> = {};
    const nextCollapsed: Record<string, boolean> = {};
    const nextHidden: Record<string, boolean> = {};

    for (const player of otherPlayers) {
      assistRecipients[player.id] = 0;
      assistPrestigeRecipients[player.id] = 0;
      nextCollapsed[player.id] = false;
      nextHidden[player.id] = true;
    }

    setCollapsedAssistPlayers(nextCollapsed);
    setHiddenAssistPlayers(nextHidden);
    setCollapsingAssistPlayers({});
    updateCurrent({ assistRecipients, assistPrestigeRecipients, prestigeLossByPlayer: {} });
    setAssistsCollapsed(false);
  }

  if (!activeGame?.players?.length || !activeTurnPlayer || !currentPlayer) {
    return (
      <View style={[styles.screen, { backgroundColor: UI.black }]}>
        <View style={styles.emptyWrap}>
          <Text style={styles.emptyTitle}>No active game</Text>
        </View>
      </View>
    );
  }

  function resetTurnEditorState() {
    setAssistsCollapsed(false);
    setObjectivesCollapsed(false);
    setShowPreviousRounds(false);
    setCollapsedAssistPlayers({});
    setHiddenAssistPlayers({});
    setCollapsingAssistPlayers({});
  }

  function toggleStayAtBase() {
    selectionFeedback();
    const stayAtBase = !latestCurrentRef.current.stayAtBase;
    updateCurrent(stayAtBase
      ? { stayAtBase, headToHeadFirstPlaceId: null, headToHeadSecondPlaceId: null }
      : { stayAtBase });
  }

  function saveRoundAndAdvance() {
    try {
      if (finishPendingRef.current) return;
      if (!canSubmitTurn || !activeGame || !activeTurnPlayer) {
        warningFeedback();
        Alert.alert('Invalid turn', 'Please fix the turn inputs first.');
        return;
      }

      const historicalTime = activeGame.correctingGameId
        ? Math.max(activeGame.createdAt, ...rounds.map((round) => round.createdAt))
        : null;
      const candidate = buildSubmitRoundCandidate({
        activeTurnPlayerId: activeTurnPlayer.id,
        current: latestCurrentRef.current,
        existingRounds: rounds,
        ...(historicalTime !== null && { now: () => historicalTime, createRoundId: createUuid }),
      });
      const nextTotals = buildTotals(candidate.nextRounds, players);

      // A reopened game waits for Save Corrections. During live play, Go
      // Back leaves a target-reaching turn uncommitted for the table to fix.
      const outcome = isCorrectingGame ? null : resolveTargetOutcome({
        targetPrestige,
        totals: nextTotals,
        activePlayerIds,
        turnPlayerId: activeTurnPlayer.id,
      });

      if (outcome) {
        confirmTargetReached({
          outcome,
          rounds: candidate.nextRounds,
          totals: nextTotals,
          title: 'End the game?',
        });
        return;
      }

      commitGameplayPatch({
        rounds: candidate.nextRounds,
        current: { ...initialCurrentState },
        turnIndex: getNextActiveTurnIndex(activeTurnIndex, playerIds, concededIds),
        totals: nextTotals,
      });

      commitFeedback();
      resetTurnEditorState();
    } catch (error) {
      console.error('End Turn failed:', error);
      warningFeedback();
      Alert.alert('Error', 'Something went wrong ending the turn.');
    }
  }

  function saveEdit() {
    try {
      if (!editingRoundId || !canSubmitTurn || finishPendingRef.current) return;
      const candidate = buildEditRoundCandidate({
        editingRoundId,
        current: latestCurrentRef.current,
        existingRounds: rounds,
      });
      if (!candidate) return;
      const nextTotals = buildTotals(candidate.nextRounds, players);

      // During live play, an edit can reach the target and prompt the table
      // to finish. Historical edits stay in the draft until Save Corrections.
      const outcome = isCorrectingGame ? null : resolveTargetOutcome({
        targetPrestige,
        totals: nextTotals,
        activePlayerIds,
        turnPlayerId: editingRound?.playerId ?? null,
      });

      if (outcome) {
        confirmTargetReached({
          outcome,
          rounds: candidate.nextRounds,
          totals: nextTotals,
          title: 'This edit ends the game',
          cancelLabel: 'Cancel Edit',
          onCancel: () => {
            commitGameplayPatch({ current: latestCurrentRef.current.suspendedTurn ?? initialCurrentState });
            resetTurnEditorState();
          },
        });
        return;
      }

      commitGameplayPatch({
        rounds: candidate.nextRounds,
        totals: nextTotals,
        current: latestCurrentRef.current.suspendedTurn ?? initialCurrentState,
      });

      commitFeedback();
      resetTurnEditorState();
    } catch (error) {
      console.error('Save Edit failed:', error);
      warningFeedback();
      Alert.alert('Error', 'Something went wrong saving the edit.');
    }
  }

  function undoLastTurn() {
    if (editingRoundId || !activeGame || finishPendingRef.current) {
      return;
    }

    if (isTurnUndoBlockedByConcession({ rounds, concessions })) {
      const latest = concessions[concessions.length - 1];
      warningFeedback();
      Alert.alert(
        'Undo the concession first',
        `${nameOf(latest?.playerId)} conceded after the last turn. Undo their concession from Concessions, then undo the turn.`,
      );
      return;
    }

    const candidate = buildUndoLastTurnCandidate({
      existingRounds: rounds,
      turnIndex: activeGame.turnIndex,
      playerIds: players.map((player) => player.id),
    });

    if (!candidate) {
      warningFeedback();
      Alert.alert('Nothing to undo', 'No turns have been saved yet.');
      return;
    }

    const undonePlayerName =
      players.find((player) => player.id === candidate.removedRound.playerId)?.name ??
      'that player';

    Alert.alert(
      'Undo last turn?',
      `This removes ${undonePlayerName}'s most recent turn and hands the turn back to them.`,
      [
        { text: 'Keep it', style: 'cancel' },
        {
          text: 'Undo turn',
          style: 'destructive',
          onPress: () => {
            if (finishPendingRef.current) return;
            try {
              const nextTotals = buildTotals(candidate.nextRounds, players);

              commitGameplayPatch({
                rounds: candidate.nextRounds,
                current: { ...initialCurrentState },
                turnIndex: candidate.nextTurnIndex,
                totals: nextTotals,
              });

              commitFeedback();
              resetTurnEditorState();
            } catch (error) {
              console.error('Undo Last Turn failed:', error);
              warningFeedback();
              Alert.alert('Error', 'Something went wrong undoing that turn.');
            }
          },
        },
      ],
    );
  }

  function editPreviousRound(round: StoredRound) {
    try {
      const linkedRounds = rounds.filter((candidate) => candidate.linkedTurnId === round.id);
      if (latestCurrentRef.current.editingRoundId || finishPendingRef.current) return;
      const editState = buildEditStateFromRound(round, linkedRounds);
      const nextHidden = Object.fromEntries(
        players
          .filter((player) => player.id !== round.playerId)
          .map((player) => [player.id, toNumber(editState.assistRecipients[player.id]) <= 0]),
      );

      resetTurnEditorState();
      setHiddenAssistPlayers(nextHidden);
      commitGameplayPatch({
        current: {
          ...editState,
          editingRoundId: round.id,
          suspendedTurn: latestCurrentRef.current,
        },
      });
    } catch (error) {
      console.error('Edit Previous Round failed:', error);
      Alert.alert('Error', 'Could not load that round for editing.');
    }
  }

  function togglePreviousRounds() {
    if (finishPendingRef.current) return;
    if (latestCurrentRef.current.editingRoundId) {
      selectionFeedback();
      commitGameplayPatch({ current: latestCurrentRef.current.suspendedTurn ?? initialCurrentState });
      resetTurnEditorState();
      return;
    }

    if (!latestDisplayRound) {
      warningFeedback();
      Alert.alert('No previous turn', 'There are no saved turns to edit yet.');
      return;
    }
    selectionFeedback();
    setShowPreviousRounds((prev) => !prev);
  }

  function nameOf(playerId: string | null | undefined) {
    return players.find((player) => player.id === playerId)?.name ?? 'That player';
  }

  /**
   * Saves a reopened game over the original. How it ended is worked out again
   * from the corrected turns and concessions, so adding or undoing a
   * concession here changes the result, and the server recalculates ELO in
   * the same transaction as the correction.
   */
  function saveCorrections() {
    if (!activeGame?.correctingGameId || latestCurrentRef.current.editingRoundId ||
        !canCommitDecision()) return;

    if (!displayRounds.length) {
      warningFeedback();
      Alert.alert('No turns saved', 'A corrected game needs at least one turn.');
      return;
    }

    const lastTurnPlayerId = displayRounds[displayRounds.length - 1]?.playerId ?? null;
    const end = resolveCorrectionEnd({
      targetPrestige,
      totals: totals as Record<string, { totalPrestige?: number; score?: number }>,
      activePlayerIds,
      lastTurnPlayerId,
      savedWinnerId: gameDraft?.correction?.savedWinnerId ?? null,
    });
    if (!end) return;

    if (end.kind === 'pick_winner') {
      // No one reached the target and the lead is tied: the game is saved as
      // called once the host picks the winner.
      setTiedLeaderIds(end.leaderIds);
      return;
    }

    const winnerName = nameOf(end.winnerId);
    const outcomeLine =
      end.endReason === 'last_standing'
        ? `${winnerName} wins by concession at ${formatAgainstTarget(prestigeOf(end.winnerId))}.`
        : end.endReason === 'called'
          ? `${winnerName} leads at ${formatAgainstTarget(prestigeOf(end.winnerId))} and wins. The game is saved as called.`
          : `${winnerName} wins at ${formatAgainstTarget(prestigeOf(end.winnerId))}.`;
    const concessionLine = concessions.length
      ? `\n\nConceded: ${concessions.map((concession) => nameOf(concession.playerId)).join(', ')}.`
      : '';

    Alert.alert(
      'Save corrections?',
      `${outcomeLine}${concessionLine}\n\nThis replaces the saved game, and ratings are recalculated.`,
      [
        { text: 'Keep Editing', style: 'cancel' },
        {
          text: 'Save Corrections',
          style: 'destructive',
          onPress: () => {
            void decideAndFinish({ winnerId: end.winnerId, endReason: end.endReason });
          },
        },
      ],
    );
  }

  function prestigeOf(
    playerId: string | null | undefined,
    sourceTotals: Record<string, { totalPrestige?: number }> = totals,
  ) {
    return toNumber(sourceTotals[playerId ?? '']?.totalPrestige);
  }

  function formatAgainstTarget(prestige: number) {
    return targetPrestige === null ? `${prestige}` : `${prestige} / ${targetPrestige}`;
  }

  function canCommitDecision() {
    if (!activeGame || finishPendingRef.current || isFinishingGame) return false;
    const latest = useStore.getState();
    if (latest.activeGame?.id === activeGame.id &&
        latest.gameDraft?.draftId === gameDraft?.draftId &&
        latest.gameDraft?.deviceUpdatedAt === gameDraft?.deviceUpdatedAt &&
        latest.authSession?.user?.id === authSession?.user?.id) {
      return true;
    }
    warningFeedback();
    Alert.alert('Game changed', 'Review the latest turns and try again.');
    return false;
  }

  async function submitFinish(overrides: Parameters<typeof commitFinishGame>[0]) {
    finishPendingRef.current = true;
    try {
      await commitFinishGame(overrides);
    } finally {
      finishPendingRef.current = false;
    }
  }

  /**
   * Records the decision on the draft first (so a failed save leaves a game
   * that can be saved again, not one that has to be replayed), then saves.
   */
  async function decideAndFinish(decision: {
    winnerId: string;
    endReason: GameEndReason;
    rounds?: StoredRound[];
    totals?: Record<string, StoredPlayerTotals>;
    concessions?: GameConcession[];
    targetPrestige?: number;
  }) {
    if (!canCommitDecision()) return;
    const decidedRounds = decision.rounds ?? rounds;
    const decidedTotals = decision.totals ?? (totals as Record<string, StoredPlayerTotals>);
    const decidedConcessions = decision.concessions ?? concessions;
    const decidedTarget = decision.targetPrestige ?? targetPrestige;

    commitGameplayPatch(
      {
        rounds: decidedRounds,
        totals: decidedTotals,
        current: { ...initialCurrentState },
        concessions: decidedConcessions,
        targetPrestige: decidedTarget,
        selectedWinnerId: decision.winnerId,
        endReason: decision.endReason,
      },
      'ready_to_finish',
    );
    resetTurnEditorState();
    successFeedback();

    await submitFinish({
      rounds: decidedRounds,
      totals: decidedTotals,
      winnerId: decision.winnerId,
      endReason: decision.endReason,
      targetPrestige: decidedTarget,
      concessions: decidedConcessions,
    });
  }

  function confirmTargetReached(args: {
    outcome: TargetOutcome;
    rounds: StoredRound[];
    totals: Record<string, StoredPlayerTotals>;
    title: string;
    cancelLabel?: string;
    onCancel?: () => void;
  }) {
    const winnerName = nameOf(args.outcome.winnerId);
    const reachedLines = args.outcome.reachedPlayerIds
      .map((playerId) => `${nameOf(playerId)}: ${formatAgainstTarget(prestigeOf(playerId, args.totals))}`)
      .join('\n');
    const reasonLine =
      args.outcome.reachedPlayerIds.length > 1
        ? `\n\n${describeTargetWinReason(args.outcome.reason, winnerName)}`
        : '';

    successFeedback();
    Alert.alert(
      args.title,
      `${winnerName} reaches ${formatAgainstTarget(prestigeOf(args.outcome.winnerId, args.totals))} and wins.` +
        (args.outcome.reachedPlayerIds.length > 1 ? `\n\n${reachedLines}` : '') +
        reasonLine,
      [
        {
          text: args.cancelLabel ?? 'Go Back',
          style: 'cancel',
          onPress: args.onCancel,
        },
        {
          text: 'End Game',
          onPress: () => {
            void decideAndFinish({
              winnerId: args.outcome.winnerId,
              endReason: 'played_out',
              rounds: args.rounds,
              totals: args.totals,
            });
          },
        },
      ],
    );
  }

  function openConcessions() {
    if (latestCurrentRef.current.editingRoundId || !canCommitDecision()) return;
    selectionFeedback();
    setConcessionsOpen(true);
  }

  function applyConcession(playerId: string, reason: ConcessionReason) {
    if (!canCommitDecision() || latestCurrentRef.current.editingRoundId || !activePlayerIds.includes(playerId)) return;

    const nextConcessions = [
      ...concessions,
      buildConcession({
        playerId,
        rounds,
        totals: totals as Record<string, { totalPrestige?: number }>,
        existing: concessions,
        reason,
      }),
    ];
    const nextConcededIds = getConcededPlayerIds(nextConcessions);
    const remaining = players.filter((player) => !nextConcededIds.has(player.id));
    setConcessionsOpen(false);

    if (remaining.length === 0) return;
    if (!isCorrectingGame && remaining.length === 1) {
      const winner = remaining[0]!;
      if (!getDisplayRounds(rounds).length) {
        // Nothing has been played, so there is no result to record.
        Alert.alert(
          'No turns played yet',
          'A game that ends before anyone takes a turn has no result. Discard it from Command instead.',
        );
        return;
      }
      Alert.alert(
        `${winner.name} wins`,
        `Everyone else has conceded. ${winner.name} wins at ${formatAgainstTarget(prestigeOf(winner.id))}.`,
        [
          { text: 'Undo Concession', style: 'cancel' },
          {
            text: 'End Game',
            onPress: () => {
              void decideAndFinish({
                winnerId: winner.id,
                endReason: 'last_standing',
                concessions: nextConcessions,
              });
            },
          },
        ],
      );
      return;
    }

    const isTurnPlayer = activeTurnPlayer?.id === playerId;

    // Strip the conceded player out of the turn being entered so a pending
    // assist, objective or placement can't keep awarding them prestige.
    const live = latestCurrentRef.current;
    const assistRecipients = { ...(live.assistRecipients ?? {}) };
    const assistPrestigeRecipients = { ...(live.assistPrestigeRecipients ?? {}) };
    const objectiveAwardsByPlayer = { ...live.objectiveAwardsByPlayer };
    const prestigeLossByPlayer = { ...live.prestigeLossByPlayer };
    delete assistRecipients[playerId];
    delete assistPrestigeRecipients[playerId];
    delete objectiveAwardsByPlayer[playerId];
    delete prestigeLossByPlayer[playerId];
    const placementsInvolvePlayer =
      live.headToHeadFirstPlaceId === playerId || live.headToHeadSecondPlaceId === playerId;

    commitGameplayPatch({
      concessions: nextConcessions,
      turnIndex: isTurnPlayer
        ? getNextActiveTurnIndex(activeTurnIndex, playerIds, nextConcededIds)
        : activeTurnIndex,
      current: isTurnPlayer
        ? { ...initialCurrentState }
        : {
            ...live,
            assistRecipients,
            assistPrestigeRecipients,
            objectiveAwardsByPlayer,
            prestigeLossByPlayer,
            ...(placementsInvolvePlayer
              ? { headToHeadFirstPlaceId: null, headToHeadSecondPlaceId: null }
              : {}),
          },
    });

    if (isTurnPlayer) {
      resetTurnEditorState();
    }

    commitFeedback();
  }

  function confirmConcession(playerId: string) {
    const name = nameOf(playerId);
    const isTurnPlayer = activeTurnPlayer?.id === playerId;
    const isHost = authSession?.user?.id === playerId;

    Alert.alert(
      `${name} concedes?`,
      `${name} leaves at ${formatAgainstTarget(prestigeOf(playerId))}. It counts as a loss, and they take no more turns.` +
        (isTurnPlayer ? ' Their unfinished turn is discarded.' : '') +
        (isHost ? ' You can still record and save the game.' : ''),
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Had to Leave', onPress: () => applyConcession(playerId, 'left_table') },
        { text: 'Concede', style: 'destructive', onPress: () => applyConcession(playerId, 'conceded') },
      ],
    );
  }

  function undoLatestConcession() {
    const latest = concessions[concessions.length - 1];
    if (!latest) return;

    Alert.alert(
      `Undo ${nameOf(latest.playerId)}'s concession?`,
      `${nameOf(latest.playerId)} rejoins the game with ${formatAgainstTarget(prestigeOf(latest.playerId))} and takes turns again.`,
      [
        { text: 'Keep It', style: 'cancel' },
        {
          text: 'Undo Concession',
          onPress: () => {
            commitGameplayPatch({ concessions: concessions.slice(0, -1) });
            setConcessionsOpen(false);
            commitFeedback();
          },
        },
      ],
    );
  }

  const callGameAllowed = !isCorrectingGame && canCallGameNow({ rounds, activePlayerIds });

  function callGameWithWinner(winnerId: string) {
    setTiedLeaderIds(null);
    setConcessionsOpen(false);
    void decideAndFinish({ winnerId, endReason: 'called' });
  }

  function startCallGame() {
    if (!callGameAllowed) return;
    const standings = resolveCalledGameStandings({
      totals: totals as Record<string, { totalPrestige?: number; score?: number }>,
      activePlayerIds,
    });
    const leaderId = standings.leaderIds[0];
    if (!leaderId) return;

    if (standings.leaderIds.length > 1) {
      setConcessionsOpen(false);
      setTiedLeaderIds(standings.leaderIds);
      return;
    }

    Alert.alert(
      'Call the game?',
      `${nameOf(leaderId)} leads with ${formatAgainstTarget(prestigeOf(leaderId))} and wins. ` +
        'Every result counts, and the game is marked as called. A turn being entered now is not counted.',
      [
        { text: 'Keep Playing', style: 'cancel' },
        { text: 'Call Game', style: 'destructive', onPress: () => callGameWithWinner(leaderId) },
      ],
    );
  }

  function applyTargetPrestige(nextTarget: number) {
    if (!canCommitDecision() || latestCurrentRef.current.editingRoundId) return;
    const outcome = isCorrectingGame ? null : resolveTargetOutcome({
      targetPrestige: nextTarget,
      totals: totals as Record<string, { totalPrestige?: number; score?: number }>,
      activePlayerIds,
      turnPlayerId: null,
    });

    if (!outcome) {
      commitGameplayPatch({ targetPrestige: nextTarget });
      setTargetModalOpen(false);
      setConcessionsOpen(false);
      commitFeedback();
      return;
    }

    // Lowering the target below someone's prestige would end the game on the
    // spot; say so instead of doing it silently.
    Alert.alert(
      'That ends the game',
      `${nameOf(outcome.winnerId)} already has ${prestigeOf(outcome.winnerId)}, which reaches ${nextTarget}.`,
      [
        { text: 'Pick Another', style: 'cancel' },
        {
          text: 'End Game',
          onPress: () => {
            setTargetModalOpen(false);
            setConcessionsOpen(false);
            void decideAndFinish({
              winnerId: outcome.winnerId,
              endReason: 'played_out',
              targetPrestige: nextTarget,
            });
          },
        },
      ],
    );
  }

  function saveDecidedGame() {
    if (!decidedEndReason || !decidedWinnerId || !canCommitDecision()) return;
    void submitFinish({
      winnerId: decidedWinnerId,
      endReason: decidedEndReason,
      targetPrestige,
      concessions,
    });
  }

  function backToGame() {
    if (!activeGame || !decidedEndReason) return;

    const reopen = {
      endReason: null,
      selectedWinnerId: null,
    } as const;

    if (isCorrectingGame) {
      commitGameplayPatch(reopen);
    } else if (decidedEndReason === 'last_standing') {
      commitGameplayPatch({ ...reopen, concessions: concessions.slice(0, -1) });
    } else if (decidedEndReason === 'played_out') {
      const candidate = buildUndoLastTurnCandidate({
        existingRounds: rounds,
        turnIndex: activeGame.turnIndex,
        playerIds,
      });
      if (!candidate) {
        commitGameplayPatch(reopen);
      } else {
        commitGameplayPatch({
          ...reopen,
          rounds: candidate.nextRounds,
          totals: buildTotals(candidate.nextRounds, players),
          turnIndex: candidate.nextTurnIndex,
          current: { ...initialCurrentState },
        });
      }
    } else {
      commitGameplayPatch(reopen);
    }

    resetTurnEditorState();
    commitFeedback();
  }

  const gameOverCopy = (() => {
    if (!decidedEndReason || !decidedWinnerId) return null;
    const winnerName = nameOf(decidedWinnerId);
    const standing = formatAgainstTarget(prestigeOf(decidedWinnerId));
    switch (decidedEndReason) {
      case 'called':
        return {
          title: `${winnerName} wins`,
          detail: `The table called the game with ${winnerName} leading at ${standing}.`,
          back: 'Resume Game',
        };
      case 'last_standing':
        return {
          title: `${winnerName} wins`,
          detail: `Everyone else conceded. ${winnerName} finishes at ${standing}.`,
          back: 'Undo Last Concession',
        };
      case 'played_out':
      default:
        return {
          title: `${winnerName} wins`,
          detail: `${winnerName} reached the target at ${standing}.`,
          back: 'Undo Last Turn',
        };
    }
  })();

  const latestConcession = concessions[concessions.length - 1] ?? null;
  const tiedLeaders = (tiedLeaderIds ?? []).map((id) => ({ id, name: nameOf(id) }));
  const roundDetails = [elapsedLabel, targetPrestige === null ? null : `to ${targetPrestige}`]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={[styles.screen, { backgroundColor: appBackground }]}>
      <ScreenBackground preset="tactical" />

      <View
        pointerEvents="none"
        style={[
          styles.starfieldDim,
          { backgroundColor: withAlpha(UI.black, 0.54) },
        ]}
      />

      <View
        pointerEvents="none"
        style={[
          styles.pageWash,
          {
            backgroundColor: stayAtBaseSelected
              ? withAlpha(UI.signal, 0.025)
              : makePlayerWash(currentAccent, 0.02),
          },
        ]}
      />

      <View
        style={[
          styles.heroStickyShell,
          {
            paddingTop: 10 + insets.top,
            backgroundColor: appBackground,
          },
        ]}
      >
        <View
          style={[
            styles.heroCard,
            {
              borderColor: editingRoundId ? withAlpha(UI.signal, 0.28) : withAlpha(currentAccent, 0.24),
              borderTopColor: editingRoundId ? UI.signal : currentAccent,
              backgroundColor: UI.panelElevated,
            },
          ]}
        >
          <View style={styles.heroTopRow}>
            <View
              style={[
                styles.roundBadge,
                {
                  backgroundColor: currentDarker,
                  borderColor: withAlpha(currentAccent, 0.22),
                },
              ]}
            >
              <Text style={styles.roundBadgeText}>
                Round {editingDisplayRoundNumber ?? displayRounds.length + 1}
              </Text>
              {roundDetails ? <Text style={styles.roundBadgeDetails}>{roundDetails}</Text> : null}
            </View>

            <View style={styles.heroHeaderCopy}>
              {editingRoundId ? (
                <Text style={styles.heroEyebrow}>Editing Previous Turn</Text>
              ) : null}

              <View
                style={[
                  styles.nameBadge,
                  {
                    backgroundColor: currentDark,
                    borderColor: withAlpha(currentAccent, 0.62),
                  },
                ]}
              >
                <Text
                  style={[styles.nameBadgeText, { color: currentAccent }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {currentPlayer.name}
                </Text>
              </View>
            </View>

            <Pressable
              style={[styles.commandButton, commandFocused && styles.controlFocused]}
              disabled={isFinishingGame}
              accessibilityRole="button"
              onFocus={() => setCommandFocused(true)}
              onBlur={() => setCommandFocused(false)}
              onPress={() => {
                if (!finishPendingRef.current) router.push(buildHomeRoute());
              }}
            >
              <Text style={styles.commandButtonText}>Command</Text>
            </Pressable>
          </View>
        </View>
      </View>

      <ScrollView
        {...desktopLayout("scroll-panels")}
        ref={scrollViewRef}
        pointerEvents={isFinishingGame ? 'none' : 'auto'}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.container,
          {
            paddingTop: 0,
            paddingBottom: 14 + insets.bottom,
          },
        ]}
      >
        <CompactPlayerStrip
          entries={leaderboardEntries}
          activePlayerId={currentPlayer.id}
          concededPlayerIds={concededIds}
          targetPrestige={targetPrestige}
        />

        {activeGame.correctingGameId ? (
          <View
            accessibilityRole="summary"
            style={[
              styles.sectionCard,
              { borderColor: withAlpha(UI.success, 0.45), backgroundColor: withAlpha(UI.success, 0.1) },
            ]}
          >
            <Text style={styles.sectionTitle}>
              Correcting game from {formatDate(activeGame.createdAt)}
            </Text>
            <Text style={styles.previousRoundMetric}>
              Fix turns with Edit Previous Turn, and add or undo a concession from Concessions.
              Save Corrections replaces the original and recalculates ratings.
            </Text>
            {!gameOverCopy ? (
              <ActionButton
                title={isFinishingGame ? 'Saving…' : 'Save Corrections'}
                onPress={saveCorrections}
                disabled={isFinishingGame || Boolean(editingRoundId)}
                accessibilityLabel="Save corrections over the original game"
              />
            ) : null}
          </View>
        ) : null}

        <AppStatusBanner
          status={currentStatus}
          onDismiss={currentStatus ? clearCurrentStatus : null}
        />

        {gameOverCopy ? (
          <GameOverPanel
            title={gameOverCopy.title}
            detail={gameOverCopy.detail}
            backLabel={isCorrectingGame ? 'Keep Editing' : gameOverCopy.back}
            saveLabel={isCorrectingGame ? 'Save Corrections' : undefined}
            busy={isFinishingGame}
            bottomInset={insets.bottom}
            onSave={saveDecidedGame}
            onBack={backToGame}
          />
        ) : (
        <>
        <DirectPrestigeSection
          currentDirectPrestige={toNumber(current.prestige)}
          onSetDirectPrestige={(next) => {
            selectionFeedback();
            updateCurrent({ prestige: next });
          }}
          currentAccent={currentAccent}
          contractChoice={contractChoice}
          failureChoice={failureChoice}
          onSelectContract={applyContractChoice}
          onSelectFailure={applyFailureChoice}
          stayAtBaseSelected={stayAtBaseSelected}
          headToHeadMissionSummary={headToHeadMissionSummary}
          onOpenHeadToHeadMission={() => {
            if (!finishPendingRef.current) router.push(APP_ROUTES.headToHeadMission);
          }}
          onClearHeadToHeadMission={clearHeadToHeadMission}
        />

        {!stayAtBaseSelected && (
          <AssistSection
            currentAccent={currentAccent}
            otherPlayers={otherPlayers}
            currentAssistRecipients={current.assistRecipients ?? {}}
            currentAssistPrestigeRecipients={current.assistPrestigeRecipients ?? {}}
            currentPrestigeLossByPlayer={current.prestigeLossByPlayer ?? {}}
            onToggleAssist={toggleAssist}
            onSetAssistPrestige={setAssistPrestige}
            collapsed={assistsCollapsed}
            onToggleCollapsed={() => setAssistsCollapsed((value) => !value)}
            onSelectNone={clearAssistsAndCollapse}
            collapsedByPlayer={collapsedAssistPlayers}
            setCollapsedAssistPlayers={setCollapsedAssistPlayers}
            hiddenAssistPlayers={hiddenAssistPlayers}
            onRestoreHiddenPlayer={restoreHiddenAssistPlayer}
            collapsingAssistPlayers={collapsingAssistPlayers}
            onHideAssistAnimated={hideAssistPlayerAnimated}
          />
        )}

        <ObjectivesSection
          currentAccent={currentAccent}
          currentPlayerId={currentPlayer.id}
          currentObjectiveCount={clampCount(current.objectiveCount)}
          onSetCurrentObjectiveCount={(next) => {
            selectionFeedback();
            updateCurrent({ objectiveCount: next });
          }}
          playersInTurnOrder={turnEditorPlayers}
          objectiveAwardsByPlayer={current.objectiveAwardsByPlayer ?? {}}
          onSetOtherPlayerObjective={setOtherPlayerObjective}
          collapsed={objectivesCollapsed}
          onToggleCollapsed={() => setObjectivesCollapsed((value) => !value)}
          onSelectNone={clearObjectives}
        />

        {showPreviousRounds ? (
          <PreviousRoundsSection
            displayRounds={displayRounds}
            allRounds={rounds}
            players={players}
            onEditPreviousRound={editPreviousRound}
            onUndoLastTurn={undoLastTurn}
            canUndoLastTurn={!editingRoundId && displayRounds.length > 0}
          />
        ) : null}

        <ActionsSection
          bottomInset={insets.bottom}
          currentAccent={currentAccent}
          editingRoundId={editingRoundId}
          canSubmitTurn={canSubmitTurn && !isFinishingGame}
          canEditPreviousTurn={!!latestDisplayRound && !isFinishingGame}
          showPreviousRounds={showPreviousRounds}
          stayAtBaseSelected={stayAtBaseSelected}
          concessionsDisabled={isFinishingGame || Boolean(editingRoundId)}
          onStayAtBase={toggleStayAtBase}
          onEditPreviousTurn={togglePreviousRounds}
          onSaveOrAdvance={editingRoundId ? saveEdit : saveRoundAndAdvance}
          onOpenConcessions={openConcessions}
        />
        </>
        )}
      </ScrollView>

      <ConcessionsSheet
        isCorrectingGame={isCorrectingGame}
        visible={concessionsOpen}
        activePlayers={activePlayers.map((player) => ({
          id: player.id,
          name: player.name,
          totalPrestige: prestigeOf(player.id),
        }))}
        targetPrestige={targetPrestige}
        canCallGame={callGameAllowed}
        callGameHint={
          callGameAllowed
            ? 'End now; the leader wins'
            : 'Every player needs a turn first'
        }
        latestConcessionName={latestConcession ? nameOf(latestConcession.playerId) : null}
        busy={isFinishingGame}
        onConcedePlayer={confirmConcession}
        onCallGame={startCallGame}
        onUndoConcession={undoLatestConcession}
        onChangeTarget={() => {
          setConcessionsOpen(false);
          setTargetModalOpen(true);
        }}
        onClose={() => setConcessionsOpen(false)}
      />

      <PickWinnerModal
        isCorrectingGame={isCorrectingGame}
        visible={tiedLeaders.length > 1}
        candidates={tiedLeaders}
        prestige={prestigeOf(tiedLeaders[0]?.id)}
        targetPrestige={targetPrestige}
        onPick={callGameWithWinner}
        onCancel={() => setTiedLeaderIds(null)}
      />

      {/* A draft started before targets existed has no way to end, so it
          must get a target before play continues. */}
      <TargetPrestigeModal
        visible={!decidedEndReason && (targetModalOpen || (!isCorrectingGame && targetPrestige === null))}
        initialValue={targetPrestige}
        required={!isCorrectingGame && targetPrestige === null}
        title={targetPrestige === null ? 'What is this game played to?' : 'Change the target'}
        message={
          isCorrectingGame
            ? 'The corrected result uses this target when you save.'
            : targetPrestige === null
            ? 'This game started before targets were recorded. Set one so the game can end when a player reaches it.'
            : 'The game ends when a player reaches the new target at the end of a turn.'
        }
        onConfirm={applyTargetPrestige}
        onCancel={() => setTargetModalOpen(false)}
      />
    </View>
  );
}
