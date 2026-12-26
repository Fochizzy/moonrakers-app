import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Alert,
  findNodeHandle,
  Platform,
  StyleSheet,
  Pressable,
  TextInput,
  ScrollView,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Swipeable } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';

import GameEndBadge from '@/components/game/GameEndBadge';
import AppStatusBanner from '@/components/status/AppStatusBanner';
import {
  useAuthSession,
  useAuthProfile,
  useGames,
  usePlayers,
  useHydrateCloudSnapshot,
  useStore,
} from '@/store/useStore';
import OnlineGameCard from "@/components/online-game/OnlineGameCard";
import ActionButton from '@/components/ui/ActionButton';
import EmptyStateCard from '@/components/ui/EmptyStateCard';
import HeroCard from '@/components/ui/HeroCard';
import PageShell from '@/components/ui/PageShell';
import SectionCard from '@/components/ui/SectionCard';
import Text from '@/components/ui/Text';
import { sortHistoryGames } from '@/lib/history/historyGameOrdering';
import { useHistoryDataManager } from '@/lib/history/useHistoryDataManager';
import { useResolvedGame } from '@/lib/cloud/useResolvedGame';
import { loadCloudGameById } from '@/lib/cloud/loadCloudGameById';
import { correctionUnavailableReason, prepareCorrection } from '@/lib/game-draft/reopenCorrection';
import { canResumeDraft } from '@/lib/game-draft/phase';
import { useSyncedGameDraft } from '@/lib/game-draft/useSyncedGameDraft';
import { isUnlinkedSnapshotId } from '@/lib/ids/playerSnapshotId';
import { APP_ROUTES, buildHomeRoute, buildSummaryRoute } from '@/utils/appRoutes';

import {
  getGameTurnCount,
  getWinnerIdFromGame,
} from '@/utils/gameTotals';
import { describeConcession, normalizeConcessions, type GameEndReason } from '@/engine/concessions';
import { COLORS } from '@/utils/colors';
import { getKnownPlayerAccent } from '@/utils/playerColor';
import { formatDate } from '@/utils/formatters';
import { hasMissingRoundByRoundDetail } from '@/utils/roundDetailAvailability';
import ScalePressable from '@/components/ui/ScalePressable';

import { colors as themeColors, palette as themePalette } from '@/theme/colors';
type Player = {
  id: string;
  name: string;
  color?: string;
  initials?: string;
  startOrder?: number;
  [key: string]: unknown;
};

type PlayerTotals = {
  prestige?: number;
  totalPrestige?: number;
  directPrestige?: number;
  assistPrestigeReceived?: number;
  score?: number;
  assists?: number;
  failures?: number;
  contracts?: number;
  objectivePrestige?: number;
};

type Round = {
  id?: string;
  playerId: string;
  prestige?: number;
};

type StoredGame = {
  id?: string;
  hostProfileId?: string;
  createdAt?: number;
  correctedAt?: number;
  winnerId?: string;
  selectedWinnerId?: string;
  manualWinnerId?: string;
  groupId?: string;
  groupName?: string;
  players?: unknown[];
  rounds?: Round[];
  timeline?: Round[];
  roundCount?: number;
  totals?: Record<string, PlayerTotals>;
  endReason?: GameEndReason;
  targetPrestige?: number | null;
  concessions?: unknown;
  [key: string]: unknown;
};

type HistoryFilter = 'all' | 'group' | 'mine';
type HistorySort = 'newest' | 'oldest' | 'winner' | 'rounds';

function normalizeHistoryId(value: unknown): string {
  return String(value ?? '').trim();
}

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as UnknownRecord)
    : {};
}

function isHistoryUuid(value: unknown): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    normalizeHistoryId(value)
  );
}

function normalizeHistoryName(value: unknown): string {
  return String(value ?? '').trim();
}

function getWinnerId(game?: StoredGame): string | undefined {
  return getWinnerIdFromGame(game);
}

function getRoundsCount(game: StoredGame): number {
  return getGameTurnCount(game);
}

function getWinnerColor(game: StoredGame, players: Player[]): string {
  const winnerId = getWinnerId(game);
  const color = players.find((player) => player.id === winnerId)?.color?.trim();
  return getKnownPlayerAccent(color) ?? (color || COLORS.accent);
}

function resolveHistoryPlayerId({
  players,
  authProfileId,
  authSessionUserId,
  authPlayerName,
  authDisplayName,
}: {
  players: Player[];
  authProfileId?: string | null;
  authSessionUserId?: string | null;
  authPlayerName?: string | null;
  authDisplayName?: string | null;
}) {
  for (const candidateId of [authProfileId, authSessionUserId]) {
    const normalizedCandidateId = normalizeHistoryId(candidateId);
    if (!normalizedCandidateId) continue;

    const matchedPlayer = players.find(
      (player) => normalizeHistoryId(player?.id) === normalizedCandidateId
    );
    if (matchedPlayer) {
      return normalizedCandidateId;
    }
  }

  for (const candidateName of [authPlayerName, authDisplayName]) {
    const normalizedCandidateName = normalizeHistoryName(candidateName).toLowerCase();
    if (!normalizedCandidateName) continue;

    const matchedPlayer = players.find(
      (player) => !isUnlinkedSnapshotId(player?.id) &&
        normalizeHistoryName(player?.name).toLowerCase() === normalizedCandidateName
    );
    if (matchedPlayer?.id) {
      return normalizeHistoryId(matchedPlayer.id);
    }
  }

  return '';
}

function gameIncludesPlayer(game: StoredGame, playerId: string) {
  const normalizedPlayerId = normalizeHistoryId(playerId);
  if (!normalizedPlayerId) return false;

  if (
    Array.isArray(game.players) &&
    game.players.some((player) => {
      const record = asRecord(player);
      return normalizeHistoryId(record.id ?? record.playerId) === normalizedPlayerId;
    })
  ) {
    return true;
  }

  if (
    Object.keys(game.totals ?? {}).some(
      (candidateId) => normalizeHistoryId(candidateId) === normalizedPlayerId
    )
  ) {
    return true;
  }

  if (
    Array.isArray(game.rounds) &&
    game.rounds.some((round) => normalizeHistoryId(round?.playerId) === normalizedPlayerId)
  ) {
    return true;
  }

  if (
    Array.isArray(game.timeline) &&
    game.timeline.some((round) => normalizeHistoryId(round?.playerId) === normalizedPlayerId)
  ) {
    return true;
  }

  return false;
}

function HistoryTab({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={styles.historyTab}
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      aria-selected={active}
    >
      <Text
        style={[styles.historyTabText, active && styles.historyTabTextActive]}
      >
        {label}
      </Text>
      <View
        style={[
          styles.historyTabUnderline,
          active && styles.historyTabUnderlineActive,
        ]}
      />
    </Pressable>
  );
}

export default function HistoryScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ gameId?: string | string[] }>();

  const authSession = useAuthSession();
  const authProfile = useAuthProfile();
  const rawPlayers = usePlayers();
  const rawGames = useGames();
  const hydrateCloudSnapshot = useHydrateCloudSnapshot();
  const { openCorrection, completeFinishedDraft, discardUnfinishedGame, restoreDraftForSession } = useSyncedGameDraft();
  const [reopeningGameId, setReopeningGameId] = useState<string | null>(null);
  const historyFocus = useRef<object | null>(null);
  const historyMutation = useRef<object | null>(null);
  useFocusEffect(useCallback(() => {
    historyFocus.current = {};
    return () => { historyFocus.current = null; };
  }, []));

  const players = useMemo<Player[]>(() => (Array.isArray(rawPlayers) ? rawPlayers : []), [rawPlayers]);
  const games = useMemo<StoredGame[]>(() => (Array.isArray(rawGames) ? rawGames : []), [rawGames]);
  const signedInPlayerId = useMemo(
    () =>
      resolveHistoryPlayerId({
        players,
        authProfileId: authProfile?.id,
        authSessionUserId: authSession?.user?.id,
        authPlayerName: authProfile?.player_name,
        authDisplayName: authProfile?.display_name,
      }),
    [
      players,
      authProfile?.id,
      authProfile?.player_name,
      authProfile?.display_name,
      authSession?.user?.id,
    ]
  );

  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');
  const [historySort, setHistorySort] = useState<HistorySort>('newest');
  const [selectedGroupName, setSelectedGroupName] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGameId, setSelectedGameId] = useState<string | undefined>();
  const [searchFocused, setSearchFocused] = useState(false);
  const [focusedLayoutVersion, setFocusedLayoutVersion] = useState(0);
  const scrollViewRef = React.useRef<ScrollView | null>(null);
  const gameRowRefs = React.useRef<Record<string, View | null>>({});
  const snappedGameIdRef = React.useRef<string>('');
  const {
    deletingGameId,
    removeGame,
    status: historyStatus,
    clearStatus: clearHistoryStatus,
  } = useHistoryDataManager({
    authSession,
    hydrateCloudSnapshot,
  });
  const focusedGameId = normalizeHistoryId(
    Array.isArray(params.gameId) ? params.gameId[0] : params.gameId ?? ''
  );

  const focusedGame = useResolvedGame<StoredGame>(focusedGameId).game;

  const availableHistoryGroups = useMemo(() => {
    const names = games
      .map((game) => String(game.groupName ?? '').trim())
      .filter((name) => name.length > 0);

    return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b));
  }, [games]);

  const displayedGames = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const filtered = [...games].filter((game) => {
      const isGroupGame = !!game.groupName;

      if (historyFilter === 'group' && !isGroupGame) return false;
      if (historyFilter === 'mine' && !gameIncludesPlayer(game, signedInPlayerId)) return false;
      if (
        historyFilter === 'group' &&
        selectedGroupName !== 'all' &&
        String(game.groupName ?? '').trim() !== selectedGroupName
      ) {
        return false;
      }

      if (!query) return true;

      const winnerId = getWinnerId(game);
      const winnerName = players.find((p) => p.id === winnerId)?.name?.toLowerCase() ?? '';
      const groupName = game.groupName?.toLowerCase() ?? '';
      const dateText = formatDate(game.createdAt).toLowerCase();
      const gameLabel = `game ${game.id ?? ''}`.toLowerCase();

      return (
        winnerName.includes(query) ||
        groupName.includes(query) ||
        dateText.includes(query) ||
        gameLabel.includes(query)
      );
    });

    const sorted = sortHistoryGames(filtered, { sort: historySort, players });

    // A deep link names one specific game, so it wins over the active filter
    // and search. This also carries a game the device has never synced, which
    // the resolver fetched from the cloud.
    if (
      focusedGameId &&
      focusedGame &&
      !sorted.some((game) => normalizeHistoryId(game?.id) === focusedGameId)
    ) {
      return [focusedGame, ...sorted];
    }

    return sorted;
  }, [
    focusedGame,
    focusedGameId,
    games,
    historyFilter,
    historySort,
    searchQuery,
    players,
    selectedGroupName,
    signedInPlayerId,
  ]);
  const focusedGameIndex = displayedGames.findIndex(
    (game) => normalizeHistoryId(game?.id) === focusedGameId,
  );

  useEffect(() => {
    if (historyFilter !== 'group') {
      if (selectedGroupName !== 'all') setSelectedGroupName('all');
      return;
    }

    if (
      selectedGroupName !== 'all' &&
      !availableHistoryGroups.includes(selectedGroupName)
    ) {
      setSelectedGroupName('all');
    }
  }, [historyFilter, selectedGroupName, availableHistoryGroups]);

  useEffect(() => {
    if (displayedGames.length === 0) {
      if (selectedGameId) setSelectedGameId(undefined);
      return;
    }

    const selectedStillVisible = displayedGames.some(
      (game) => game.id && game.id === selectedGameId
    );

    if (!selectedStillVisible && selectedGameId) {
      setSelectedGameId(undefined);
    }
  }, [displayedGames, selectedGameId]);

  useEffect(() => {
    if (!focusedGameId) {
      snappedGameIdRef.current = '';
      return;
    }

    if (focusedGameIndex < 0) {
      return;
    }

    if (selectedGameId !== focusedGameId) {
      setSelectedGameId(focusedGameId);
      snappedGameIdRef.current = '';
    }
  }, [focusedGameId, focusedGameIndex, selectedGameId]);

  useEffect(() => {
    if (!focusedGameId || focusedGameIndex < 0 || selectedGameId !== focusedGameId) {
      return;
    }

    const rowNode = gameRowRefs.current[focusedGameId];
    // A direct cloud result can be shown before the full History list loads.
    // Once the snapshot puts the game in its sorted position, scroll again.
    const focusKey = `${focusedGameId}:${focusedGameIndex}`;

    // react-native-web's findNodeHandle always throws, which took the whole
    // screen down whenever History opened on a game (for example Back to
    // History after reloading a summary). In the browser the row ref is the
    // DOM element itself, so measure it against the scroll container.
    if (Platform.OS === 'web') {
      if (!rowNode || snappedGameIdRef.current === focusKey) {
        return;
      }

      const scrollElement = (
        scrollViewRef.current as unknown as { getScrollableNode?: () => HTMLElement | null } | null
      )?.getScrollableNode?.();
      const rowElement = rowNode as unknown as HTMLElement;
      if (!scrollElement || typeof rowElement.getBoundingClientRect !== 'function') {
        return;
      }

      const y =
        rowElement.getBoundingClientRect().top -
        scrollElement.getBoundingClientRect().top +
        scrollElement.scrollTop;
      scrollViewRef.current?.scrollTo({ y: Math.max(y - 18, 0), animated: true });
      snappedGameIdRef.current = focusKey;
      return;
    }

    const scrollNode = scrollViewRef.current ? findNodeHandle(scrollViewRef.current) : null;
    if (!rowNode || !scrollNode || snappedGameIdRef.current === focusKey) {
      return;
    }

    rowNode.measureLayout(
      scrollNode,
      (_x, y) => {
        scrollViewRef.current?.scrollTo({
          y: Math.max(y - 18, 0),
          animated: true,
        });
        snappedGameIdRef.current = focusKey;
      },
      () => {}
    );
  }, [focusedGameId, focusedGameIndex, focusedLayoutVersion, selectedGameId]);

  const handleDeleteGame = (game: StoredGame, index: number) => {
    const normalizedGameId = normalizeHistoryId(game?.id);
    const normalizedHostProfileId = normalizeHistoryId(game?.hostProfileId);
    const signedInProfileId = normalizeHistoryId(authSession?.user?.id);

    if (!normalizedGameId || !isHistoryUuid(normalizedGameId)) {
      Alert.alert(
        'Delete unavailable',
        'Only games saved to your account can be deleted.'
      );
      return;
    }

    if (!signedInProfileId || !authSession?.user?.id) {
      Alert.alert('Login required', 'Log in before deleting a saved cloud game.');
      return;
    }

    const activeSession = authSession;

    if (!normalizedHostProfileId) {
      Alert.alert(
        'Delete unavailable',
        'This game has no saved owner, so it can\'t be deleted here.'
      );
      return;
    }

    if (normalizedHostProfileId !== signedInProfileId) {
      Alert.alert(
        'Delete unavailable',
        'Only the host who saved this game can delete it.'
      );
      return;
    }

    const winnerId = getWinnerId(game);
    const winnerName = players.find((p) => p.id === winnerId)?.name ?? 'Unknown';
    const label = `Game ${index + 1} • ${formatDate(game.createdAt)}`;

    Alert.alert(
      'Delete Game',
      `Delete this game permanently?\n\n${label}\nWinner: ${winnerName}\nRounds: ${getRoundsCount(
        game
      )}\n\nThis should remove it from history and all statistics.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            if (historyMutation.current || deletingGameId ||
                useStore.getState().authSession?.user?.id !== signedInProfileId) return;
            historyMutation.current = {};

            void (async () => {
              try {
                await removeGame(normalizedGameId, activeSession);
                const currentDraft = useStore.getState().gameDraft;
                if (currentDraft?.correction?.gameId === normalizedGameId) {
                  await completeFinishedDraft(currentDraft);
                }

                if (selectedGameId === normalizedGameId) {
                  setSelectedGameId(undefined);
                }

              } catch (error) {
                console.error('Delete Game failed:', error);
                Alert.alert(
                  "Couldn't delete game",
                  error instanceof Error
                    ? error.message
                    : 'Something went wrong deleting the game.'
                );
              } finally {
                historyMutation.current = null;
              }
            })();
          },
        },
      ]
    );
  };

  const handleCorrectGame = async (game: StoredGame) => {
    const gameId = normalizeHistoryId(game.id);
    const { authSession: currentSession, gameDraft, activeGame } = useStore.getState();
    const profileId = normalizeHistoryId(currentSession?.user?.id);
    const focus = historyFocus.current;
    if (!focus || historyMutation.current) return;
    const stillHere = () => historyFocus.current === focus &&
      useStore.getState().authSession?.user?.id === profileId;
    const unavailable = correctionUnavailableReason(game as Parameters<typeof prepareCorrection>[0], profileId);
    if (unavailable) {
      Alert.alert('Correction unavailable', unavailable);
      return;
    }
    if (gameDraft?.correction?.gameId === gameId && gameDraft.correction.expectedCorrectedAt !== undefined &&
        canResumeDraft(gameDraft)) {
      router.push(APP_ROUTES.game);
      return;
    }
    if (gameDraft || activeGame) {
      const isSetup = gameDraft?.phase === 'setup' || gameDraft?.phase === 'player_selection';
      const isOldCorrection = gameDraft?.correction?.gameId === gameId;
      Alert.alert(
        isSetup ? 'Unfinished game setup' : 'Game in progress',
        isSetup || isOldCorrection
          ? 'Discard this draft to reopen the saved game from History.'
          : 'Finish or discard the current game from Command before reopening another one.',
        isSetup || isOldCorrection ? [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Discard draft',
            style: 'destructive',
            onPress: async () => {
              if (!stillHere() || useStore.getState().gameDraft?.draftId !== gameDraft?.draftId) return;
              const result = await discardUnfinishedGame(profileId);
              if (result.ok) void handleCorrectGame(game);
              else Alert.alert("Couldn't discard draft", result.message);
            },
          },
        ] : undefined,
      );
      return;
    }

    const operation = {};
    historyMutation.current = operation;
    setReopeningGameId(gameId);
    let waitingForConfirmation = false;
    const clearOpening = () => {
      if (historyMutation.current !== operation) return;
      historyMutation.current = null;
      setReopeningGameId(null);
    };
    try {
      const freshGame = await loadCloudGameById(gameId);
      if (!stillHere()) return;
      if (!freshGame) throw new Error('The saved game is unavailable.');
      const { draft, scoreChanges } = prepareCorrection(freshGame, profileId);
      const scoreWarning = scoreChanges.length
        ? `\n\nReplaying the saved turns gives different scores for ${scoreChanges.join(', ')}. Review those scores before saving.`
        : '';
      Alert.alert(
        'Reopen game to correct it?',
        `${formatDate(freshGame.createdAt)}\n\nEdit turns from Previous Rounds or update Concessions. Save Corrections updates the game and recalculates the winner and ratings.${scoreWarning}`,
        [
          { text: 'Cancel', style: 'cancel', onPress: clearOpening },
          {
            text: 'Reopen',
            onPress: async () => {
              try {
                if (stillHere() && await openCorrection(draft, stillHere) && stillHere()) {
                  router.push(APP_ROUTES.game);
                }
              } catch (error) {
                if (!stillHere()) return;
                if (!useStore.getState().gameDraft) await restoreDraftForSession(profileId).catch(() => null);
                Alert.alert("Couldn't reopen game", error instanceof Error ? error.message : 'Try again.');
              } finally {
                clearOpening();
              }
            },
          },
        ],
        { cancelable: false },
      );
      waitingForConfirmation = true;
    } catch (error) {
      if (stillHere()) Alert.alert("Couldn't reopen game", error instanceof Error ? error.message : 'Try again.');
    } finally {
      if (!waitingForConfirmation) clearOpening();
    }
  };

  const handleOpenGameSummary = (game: StoredGame) => {
    if (!game?.id) {
      Alert.alert('Open unavailable', 'This game cannot be opened because it has no saved id.');
      return;
    }

    router.push(buildSummaryRoute(game.id));
  };

  return (
    <SafeAreaView edges={[]} style={{ flex: 1 }}>
    <PageShell density="compact" scrollRef={scrollViewRef}>
      <HeroCard
        eyebrow="History"
        title="Mission Archive"
        subtitle="Game timeline and mission logs"
        size="compact"
        headerAction={
          <ActionButton
            variant="ghost"
            title="Command"
            onPress={() => router.push(buildHomeRoute())}
            style={styles.backButton}
          />
        }
      />

      <AppStatusBanner
        status={historyStatus}
        onDismiss={historyStatus ? clearHistoryStatus : null}
      />

      <OnlineGameCard />

      <SectionCard title="Archive Controls" subtitle={`${displayedGames.length} visible`}>
        <View style={styles.archiveControlGroup}>
          <View style={styles.searchWrap}>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            placeholder="Search by winner, group, or date"
            placeholderTextColor={COLORS.sub}
            style={[styles.input, searchFocused && styles.inputFocused, searchQuery.length > 0 && styles.inputWithClear]}
          />
          {searchQuery.length > 0 ? (
            <Pressable
              onPress={() => setSearchQuery('')}
              style={({ pressed }) => [styles.searchClear, pressed && { opacity: 0.6 }]}
            >
              <Text style={styles.searchClearText}>✕</Text>
            </Pressable>
          ) : null}
          </View>

          <Text style={styles.archiveControlLabel}>Filter</Text>
          <View style={styles.historyTabRail} accessibilityRole="tablist" accessibilityLabel="Games to show">
          <HistoryTab
            label="All"
            active={historyFilter === 'all'}
            onPress={() => setHistoryFilter('all')}
          />
          <HistoryTab
            label="Groups"
            active={historyFilter === 'group'}
            onPress={() => setHistoryFilter('group')}
          />
          <HistoryTab
            label="Include Me"
            active={historyFilter === 'mine'}
            onPress={() => setHistoryFilter('mine')}
          />
          </View>

        {historyFilter === 'group' ? (
          <View style={styles.groupFilterSection}>
            <Text style={styles.groupFilterLabel}>Group</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.underlineSelectorRow}
              accessibilityRole="tablist"
              accessibilityLabel="Group"
            >
              <Pressable
                style={({ pressed }) => [styles.underlineTabButton, pressed && { opacity: 0.9 }]}
                onPress={() => setSelectedGroupName('all')}
                accessibilityRole="tab"
                accessibilityState={{ selected: selectedGroupName === 'all' }}
                aria-selected={selectedGroupName === 'all'}
              >
                <Text
                  style={[
                    styles.underlineTabText,
                    selectedGroupName === 'all' && styles.underlineTabTextActive,
                  ]}
                >
                  All Groups
                </Text>
                <View
                  style={[
                    styles.underlineTabLine,
                    selectedGroupName === 'all' && styles.underlineTabLineActive,
                  ]}
                />
              </Pressable>

              {availableHistoryGroups.map((groupName) => {
                const active = selectedGroupName === groupName;
                return (
                  <Pressable
                    key={groupName}
                    style={({ pressed }) => [styles.underlineTabButton, pressed && { opacity: 0.9 }]}
                    onPress={() => setSelectedGroupName(groupName)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    aria-selected={active}
                  >
                    <Text style={[styles.underlineTabText, active && styles.underlineTabTextActive]}>
                      {groupName}
                    </Text>
                    <View style={[styles.underlineTabLine, active && styles.underlineTabLineActive]} />
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}
        </View>

        <View style={styles.archiveControlGroup}>
          <Text style={styles.archiveControlLabel}>Sort By</Text>
          <View style={styles.historyTabRail} accessibilityRole="tablist" accessibilityLabel="Sort games">
          <HistoryTab
            label="Newest"
            active={historySort === 'newest'}
            onPress={() => setHistorySort('newest')}
          />
          <HistoryTab
            label="Oldest"
            active={historySort === 'oldest'}
            onPress={() => setHistorySort('oldest')}
          />
          <HistoryTab
            label="Winner"
            active={historySort === 'winner'}
            onPress={() => setHistorySort('winner')}
          />
          <HistoryTab
            label="Longest"
            active={historySort === 'rounds'}
            onPress={() => setHistorySort('rounds')}
          />
          </View>
        </View>
      </SectionCard>

      <SectionCard title="Game History" subtitle="Tap a card to expand actions">
        {displayedGames.length === 0 ? (
            <EmptyStateCard
              message="No matching mission logs."
              hint="Try a different search or filter, or finish a tracked game to populate history."
            />
          ) : (
            <View style={styles.historyList}>
              {displayedGames.map((game, index) => {
                const winnerId = getWinnerId(game);
                const winnerName = players.find((p) => p.id === winnerId)?.name ?? 'Unknown';
                const gameKey = game.id ?? `${game.createdAt ?? 'game'}-${index}`;
                const accentColor = getWinnerColor(game, players);
                const rounds = getRoundsCount(game);
                const isSelected = !!game.id && game.id === selectedGameId;
                const normalizedGameId = normalizeHistoryId(game?.id);
                const roundDetailUnavailable = hasMissingRoundByRoundDetail(game);

                return (
                  <View
                    key={gameKey}
                    ref={(node) => {
                      if (!normalizedGameId) return;
                      gameRowRefs.current[normalizedGameId] = node;
                    }}
                    onLayout={(_event) => {
                      if (!normalizedGameId) return;
                      if (normalizedGameId === focusedGameId) {
                        setFocusedLayoutVersion((current) => current + 1);
                      }
                    }}
                  >
                    <Swipeable
                      overshootRight={false}
                      renderRightActions={() => (
                        <View style={styles.swipeDeleteWrap}>
                          <ScalePressable onPress={() => handleDeleteGame(game, index)}>
                            <View style={styles.swipeDeleteAction}>
                              <Text style={styles.swipeDeleteText}>Delete</Text>
                            </View>
                          </ScalePressable>
                        </View>
                      )}
                    >
                      <ScalePressable
                        onPress={() => {
                          if (!game?.id) {
                            handleOpenGameSummary(game);
                            return;
                          }
                          setSelectedGameId((current) => (current === game.id ? undefined : game.id));
                        }}
                      >
                        <View style={[styles.leaderboardRow, isSelected && styles.leaderboardRowSelected]}>
                          <View style={[styles.gameCardAccent, { backgroundColor: accentColor }]} />

                        <View style={styles.leaderboardLeft}>
                          <View style={[styles.rankBadge, isSelected && styles.rankBadgeSelected]}>
                            <Text style={[styles.rankText, isSelected && styles.rankTextSelected]}>
                              {displayedGames.length - index}
                            </Text>
                          </View>

                          <View style={styles.gameInfoWrap}>
                            <Text style={styles.leaderboardName}>{winnerName}</Text>
                            <Text style={styles.leaderboardMeta}>
                              Won · {rounds} round{rounds === 1 ? '' : 's'}
                              {game.groupName ? `   ${game.groupName}` : ''}
                            </Text>
                            <Text style={styles.gameDateText}>{formatDate(game.createdAt)}</Text>
                            <GameEndBadge game={game} style={styles.gameEndBadge} />
                            {game.correctedAt ? (
                              <Text style={styles.importedGameNote}>
                                Corrected {formatDate(game.correctedAt)}
                              </Text>
                            ) : null}
                            {roundDetailUnavailable ? (
                              <Text style={styles.importedGameNote}>
                                Imported · no round-by-round detail
                              </Text>
                            ) : null}
                          </View>
                        </View>

                        <View style={styles.leaderboardRight}>
                          <View style={styles.chevronWrap}>
                            <Text style={[styles.chevronText, isSelected && styles.chevronTextActive]}>
                              {isSelected ? '▴' : '▾'}
                            </Text>
                          </View>
                        </View>
                        </View>
                      </ScalePressable>

                      {isSelected ? (
                        <View style={styles.expandedCard}>
                          <Text style={styles.cardSummary}>
                            Winner confirmed{game.groupName ? ` in ${game.groupName}` : ''}.
                          </Text>
                          {normalizeConcessions(game.concessions).map((concession) => (
                            <Text key={concession.playerId} style={styles.concessionLine}>
                              {players.find((p) => p.id === concession.playerId)?.name ?? 'A player'}:{' '}
                              {describeConcession(concession).toLowerCase()}
                            </Text>
                          ))}

                          <View style={styles.metricGridDense}>
                            <ScalePressable style={styles.metricCardDense} onPress={() => handleOpenGameSummary(game)}>
                              <View style={[styles.actionCard, { backgroundColor: COLORS.accentSoft }]}>
                                <Text style={[styles.metricValueCompact, { color: COLORS.accent }]}>Summary</Text>
                              </View>
                            </ScalePressable>

                            <ScalePressable
                              style={styles.metricCardDense}
                              onPress={() => {
                                if (!game?.id) {
                                  Alert.alert(
                                    'Replay unavailable',
                                    'This game cannot be replayed because it has no saved id.'
                                  );
                                  return;
                                }

                                router.push({
                                  pathname: APP_ROUTES.replay,
                                  params: {
                                    gameId: game.id,
                                    selectedGameId: game.id,
                                    source: 'history',
                                  },
                                });
                              }}
                            >
                              <View style={[styles.actionCard, { backgroundColor: COLORS.blueSoft }]}>
                                <Text style={[styles.metricValueCompact, { color: COLORS.blue }]}>Replay</Text>
                              </View>
                            </ScalePressable>

                            {!correctionUnavailableReason(
                              game as Parameters<typeof prepareCorrection>[0],
                              normalizeHistoryId(authSession?.user?.id),
                            ) ? (
                              <ScalePressable
                                style={styles.metricCardDense}
                                disabled={Boolean(reopeningGameId)}
                                accessibilityRole="button"
                                accessibilityLabel="Correct this game"
                                accessibilityHint="Reopens the game so you can fix turns, then save over it"
                                onPress={() => handleCorrectGame(game)}
                              >
                                <View style={[styles.actionCard, { backgroundColor: COLORS.greenSoft }]}>
                                  <Text style={[styles.metricValueCompact, { color: COLORS.green }]}>
                                    {reopeningGameId === normalizeHistoryId(game.id) ? 'Opening…' : 'Correct'}
                                  </Text>
                                </View>
                              </ScalePressable>
                            ) : null}

                            <ScalePressable style={styles.metricCardDense} onPress={() => handleDeleteGame(game, index)}>
                              <View style={[styles.actionCard, { backgroundColor: COLORS.redSoft }]}>
                                <Text style={[styles.metricValueCompact, { color: COLORS.red }]}>Delete</Text>
                              </View>
                            </ScalePressable>
                          </View>
                        </View>
                      ) : null}
                    </Swipeable>
                  </View>
                );
              })}
            </View>
          )}
      </SectionCard>
    </PageShell>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  backButton: {
    alignSelf: 'flex-start',
  },
  archiveControlGroup: {
    gap: 8,
  },
  archiveControlLabel: {
    color: COLORS.sub,
    fontSize: 12,
    fontWeight: '700',
  },
  searchWrap: {
    position: 'relative',
  },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 10,
    color: COLORS.text,
    backgroundColor: COLORS.input,
    fontSize: 12,
    fontWeight: '700',
  },
  inputWithClear: {
    paddingRight: 36,
  },
  searchClear: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchClearText: {
    color: COLORS.sub,
    fontSize: 12,
    fontWeight: '800',
  },
  inputFocused: {
    borderColor: COLORS.blue,
  },
  historyTabRail: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'flex-end',
    gap: 6,
  },
  historyTab: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    paddingVertical: 4,
    gap: 6,
  },
  historyTabText: {
    flexShrink: 1,
    color: COLORS.sub,
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: 0.15,
  },
  historyTabTextActive: {
    color: themeColors.text.body,
  },
  historyTabUnderline: {
    width: '100%',
    minWidth: 34,
    height: 2,
    borderRadius: 999,
    backgroundColor: 'transparent',
  },
  historyTabUnderlineActive: {
    backgroundColor: COLORS.blue,
  },
  underlineSelectorRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 12,
    rowGap: 8,
    alignItems: 'flex-end',
  },
  underlineTabButton: {
    paddingBottom: 2,
  },
  underlineTabText: {
    color: COLORS.sub,
    fontSize: 12,
    fontWeight: '700',
  },
  underlineTabTextActive: {
    color: COLORS.accent,
  },
  underlineTabLine: {
    marginTop: 4,
    height: 2,
    borderRadius: 999,
    backgroundColor: 'transparent',
  },
  underlineTabLineActive: {
    backgroundColor: COLORS.accent,
  },
  groupFilterSection: {
    marginTop: 2,
  },
  groupFilterLabel: {
    color: COLORS.sub,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
  },
  metricGridDense: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  metricCardDense: {
    flexGrow: 1,
    flexBasis: '22%',
  },
  actionCard: {
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 8,
    minHeight: 52,
    justifyContent: 'center',
  },
  metricValueCompact: {
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 19,
  },
  emptyText: {
    color: COLORS.sub,
    fontSize: 12,
  },
  historyList: {
    gap: 6,
  },
  swipeDeleteWrap: {
    justifyContent: 'center',
    paddingLeft: 10,
  },
  swipeDeleteAction: {
    minWidth: 88,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    paddingHorizontal: 12,
    backgroundColor: COLORS.redSoft,
    borderWidth: 1,
    borderColor: 'rgba(251,113,133,0.30)',
  },
  swipeDeleteText: {
    color: themePalette.red[200],
    fontWeight: '800',
    fontSize: 12,
  },
  leaderboardRow: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: COLORS.whiteSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  leaderboardRowSelected: {
    borderColor: COLORS.accent,
    backgroundColor: COLORS.accentSoft,
  },
  leaderboardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    paddingRight: 10,
  },
  leaderboardRight: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  rankBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.cardAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankBadgeSelected: {
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  rankText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '800',
  },
  rankTextSelected: {
    color: COLORS.accent,
  },
  leaderboardName: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 1,
  },
  leaderboardMeta: {
    color: COLORS.sub,
    fontSize: 12,
  },
  gameInfoWrap: {
    flex: 1,
  },
  gameDateText: {
    color: COLORS.muted,
    fontSize: 12,
    marginTop: 2,
  },
  gameEndBadge: {
    marginTop: 4,
  },
  concessionLine: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  importedGameNote: {
    // Informational, not a warning: most of the archive predates round logs.
    color: themeColors.text.subtle,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 3,
  },
  chevronWrap: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevronText: {
    color: COLORS.sub,
    fontSize: 12,
    fontWeight: '800',
  },
  chevronTextActive: {
    color: COLORS.accent,
  },
  gameCardAccent: {
    position: 'absolute',
    left: 0,
    top: 8,
    bottom: 8,
    width: 4,
    borderRadius: 999,
  },
  expandedCard: {
    backgroundColor: COLORS.cardAlt,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: COLORS.border,
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
    marginTop: -2,
    marginBottom: 4,
    padding: 8,
  },
  cardSummary: {
    color: COLORS.muted,
    fontSize: 12,
    marginBottom: 8,
  },
});
