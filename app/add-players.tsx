import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { desktopLayout } from "@/components/web/desktopLayout";
import ProfileAppearancePicker from "@/components/player/ProfileAppearancePicker";
import PlayerCardIcon from "@/components/player/PlayerCardIcon";
import PlayerAccessModal, {
  type PlayerAccessOption,
} from "@/components/home/PlayerAccessModal";
import ActionButton from "@/components/ui/ActionButton";
import EmptyStateCard from "@/components/ui/EmptyStateCard";
import HeroCard from "@/components/ui/HeroCard";
import PageShell from "@/components/ui/PageShell";
import SectionCard from "@/components/ui/SectionCard";
import SegmentedControl from "@/components/ui/SegmentedControl";
import Text from "@/components/ui/Text";
import { buildSavedAuthProfile } from "@/lib/auth/registerFlow";
import { runSignOutFlow } from "@/lib/auth/signOutFlow";
import { canResumeDraft } from "@/lib/game-draft/phase";
import { useSyncedGameDraft } from "@/lib/game-draft/useSyncedGameDraft";
import { loadHydratedCloudState } from "@/lib/cloud/loadHydratedCloudState";
import {
  isValidPlayerPasscode,
  isValidPlayerUsername,
  removeMyPlayerPasscode,
  setMyPlayerName,
  setMyPlayerPasscode,
  verifyPlayerForGame,
} from "@/lib/cloud/playerAccess";
import { deleteOwnProfile } from "@/lib/cloud/deleteOwnProfile";
import { isDeletedAtColumnMissingError } from "@/lib/cloud/profileSoftDeleteCompat";
import {
  createVerifiedSharedGroup,
  deleteSharedGroup,
} from "@/lib/cloud/sharedGroups";
import { createUuid } from "@/lib/ids/uuid";
import { formatSupabaseConfigError, supabase } from "@/lib/supabase";
import {
  useClearAuthState,
  useSetPasswordRecoveryPending,
  useStore,
} from "@/store/useStore";
import { APP_ROUTES, buildHomeRoute } from "@/utils/appRoutes";
import { type CardColor } from "@/utils/cardAssignment";
import {
  filterGroupsByQuery,
  formatGroupUsageHint,
  rankGroupsWithUsage,
  type GroupSortMode,
} from "@/utils/groupUsageRanking";
import {
  canonicalizeSelectablePlayers,
  isLikelyRegisteredProfileId,
} from "@/utils/registeredProfilePlayer";
import { buildPlayerSelectionPreview } from "@/utils/playerSelectionPreview";
import {
  buildProfileAppearanceSavePayload,
  normalizePreferredProfileColor,
  resolveAssignedCardArtIndexForProfile,
} from "@/utils/profileAppearance";
import { getPlayerAccentColor } from "@/utils/turnTheme";

import { colors as themeColors, palette as themePalette } from '@/theme/colors';
type TabKey = "players" | "groups";

type PlayerLike = {
  id: string;
  name: string;
  color?: string;
  displayName?: string;
  hasSavedGames?: boolean;
  isGuest?: boolean;
  hasPasscode?: boolean;
  assignedCardArtIndex?: number | null;
};

type GroupLike = {
  id: string;
  name: string;
  playerIds: string[];
  createdAt?: number;
  inferredUseCount?: number;
  inferredRecentAt?: number;
};

type GameLike = {
  groupId?: string;
  createdAt?: number;
  players?: Array<
    | string
    | {
        id?: string;
        playerId?: string;
      }
  >;
  totals?: Record<string, unknown>;
};

type AddPlayersRouteParams = {
  profileSetup?: string | string[];
  tab?: string | string[];
};

type PendingVerifiedGroupSave = {
  name: string;
  playerIds: string[];
  draftId: string;
  currentPlayerId: string;
  remainingPlayerIds: string[];
  totalPasscodes: number;
};

const HISTORY_REPLACEMENT_NAME = "Mx. Doe";

const TAB_ITEMS = [
  { key: "players" as TabKey, label: "Players" },
  { key: "groups" as TabKey, label: "Saved Groups" },
] as const;

function getRouteParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

function normalizeTabParam(value?: string | string[]): TabKey {
  return String(getRouteParam(value) ?? "").trim().toLowerCase() === "groups"
    ? "groups"
    : "players";
}

function isTruthyRouteParam(value?: string | string[]) {
  const normalized = String(getRouteParam(value) ?? "")
    .trim()
    .toLowerCase();

  return normalized === "1" || normalized === "true" || normalized === "yes";
}

function asArray<T>(value: T[] | Record<string, T> | null | undefined): T[] {
  if (Array.isArray(value)) {
    return value;
  }

  if (value && typeof value === "object") {
    return Object.values(value);
  }

  return [];
}

function normalizeId(value: unknown): string {
  return String(value ?? "").trim();
}

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as UnknownRecord)
    : {};
}

function normalizeGame(raw: unknown): GameLike | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }

  const source = raw as UnknownRecord;

  const createdAt =
    typeof source.createdAt === "number" && Number.isFinite(source.createdAt)
      ? source.createdAt
      : undefined;

  return {
    groupId: normalizeId(source.groupId) || undefined,
    createdAt,
    players: Array.isArray(source.players)
      ? source.players.map((player: unknown) =>
          typeof player === "string"
            ? normalizeId(player)
            : {
                id: normalizeId(asRecord(player).id) || undefined,
                playerId: normalizeId(asRecord(player).playerId) || undefined,
              }
        )
      : undefined,
    totals:
      source.totals && typeof source.totals === "object"
        ? (source.totals as Record<string, unknown>)
        : undefined,
  };
}

function MetricPill({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <View style={styles.metricPill}>
      <Text variant="metricLabel">{label}</Text>
      <Text variant="metricValue">{value}</Text>
    </View>
  );
}

export default function AddPlayersScreen() {
  const router = useRouter();
  const routeParams = useLocalSearchParams<AddPlayersRouteParams>();

  const players = useStore((state) => state.players ?? []) as PlayerLike[];
  const groups = useStore((state) => state.groups ?? []) as GroupLike[];
  const rawGames = useStore((state) => state.games ?? []);
  const authSession = useStore((state) => state.authSession);
  const authProfile = useStore((state) => state.authProfile);
  const setAuthProfile = useStore((state) => state.setAuthProfile);
  const hydrateCloudSnapshot = useStore((state) => state.hydrateCloudSnapshot);
  const upsertRegisteredProfile = useStore(
    (state) => state.upsertRegisteredProfile,
  );
  const clearAuthState = useClearAuthState();
  const setPasswordRecoveryPending = useSetPasswordRecoveryPending();
  const setPlayers = useStore((state) => state.setPlayers);
  const resetStore = useStore((state) => state.resetStore);
  const { gameDraft } = useSyncedGameDraft();

  const requestedTab = useMemo(
    () => normalizeTabParam(routeParams.tab),
    [routeParams.tab],
  );
  const profileSetupHandoff = useMemo(
    () => isTruthyRouteParam(routeParams.profileSetup),
    [routeParams.profileSetup],
  );

  const [tab, setTab] = useState<TabKey>(requestedTab);
  const [showProfileSetupCallout, setShowProfileSetupCallout] = useState(
    profileSetupHandoff,
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingUsername, setSavingUsername] = useState(false);
  const [playerUsername, setPlayerUsername] = useState("");
  const [savingPasscode, setSavingPasscode] = useState(false);
  const [playerPasscode, setPlayerPasscode] = useState("");
  const [confirmPlayerPasscode, setConfirmPlayerPasscode] = useState("");
  const [deletingProfile, setDeletingProfile] = useState(false);
  const [savingGroup, setSavingGroup] = useState(false);
  const [deletingGroupId, setDeletingGroupId] = useState<string | null>(null);
  const [groupName, setGroupName] = useState("");
  const [groupSearchQuery, setGroupSearchQuery] = useState("");
  const [groupSortMode, setGroupSortMode] = useState<GroupSortMode>("most-played");
  const [selectedGroupPlayerIds, setSelectedGroupPlayerIds] = useState<string[]>([]);
  const [showAllGroupPlayers, setShowAllGroupPlayers] = useState(false);
  const [pendingVerifiedGroup, setPendingVerifiedGroup] =
    useState<PendingVerifiedGroupSave | null>(null);
  const [groupVerificationBusy, setGroupVerificationBusy] = useState(false);
  const [groupVerificationError, setGroupVerificationError] =
    useState<string | null>(null);

  const currentFavoriteColor = useMemo(
    () => normalizePreferredProfileColor(authProfile?.favorite_color),
    [authProfile?.favorite_color],
  );

  const currentAssignedCardArtIndex = useMemo(
    () =>
      resolveAssignedCardArtIndexForProfile({
        favoriteColor: currentFavoriteColor,
        assignedCardArtIndex: authProfile?.assigned_card_art_index ?? null,
      }),
    [authProfile?.assigned_card_art_index, currentFavoriteColor],
  );

  const [favoriteColor, setFavoriteColor] = useState<CardColor | null>(currentFavoriteColor);
  const [assignedCardArtIndex, setAssignedCardArtIndex] = useState<number | null>(
    currentAssignedCardArtIndex,
  );

  useEffect(() => {
    setFavoriteColor(currentFavoriteColor);
    setAssignedCardArtIndex(currentAssignedCardArtIndex);
  }, [currentAssignedCardArtIndex, currentFavoriteColor]);

  useEffect(() => {
    setShowProfileSetupCallout(profileSetupHandoff);
    if (profileSetupHandoff) {
      setTab("players");
      return;
    }

    setTab(requestedTab);
  }, [profileSetupHandoff, requestedTab]);

  const sortedPlayers = useMemo(
    () => [...players].sort((left, right) => left.name.localeCompare(right.name)),
    [players],
  );

  const games = useMemo(
    () =>
      asArray(rawGames)
        .map((game) => normalizeGame(game))
        .filter((game: GameLike | null): game is GameLike => Boolean(game)),
    [rawGames],
  );

  const playersById = useMemo(
    () => new Map(sortedPlayers.map((player) => [player.id, player] as const)),
    [sortedPlayers],
  );

  const selectableDirectory = useMemo(
    () => canonicalizeSelectablePlayers(players, groups),
    [groups, players],
  );

  const playerIdAliases = selectableDirectory.aliases;

  const rankedGroups = useMemo(
    () =>
      rankGroupsWithUsage(groups, games, {
        normalizePlayerId: (playerId) => normalizeId(playerIdAliases[playerId] ?? playerId),
      }),
    [games, groups, playerIdAliases],
  );

  const visibleGroups = useMemo(() => {
    const filteredGroups = filterGroupsByQuery(
      rankedGroups,
      groupSearchQuery,
      playersById,
    );

    if (groupSortMode === "recent") {
      return [...filteredGroups].sort((left, right) => {
        if ((right.inferredRecentAt ?? 0) !== (left.inferredRecentAt ?? 0)) {
          return (right.inferredRecentAt ?? 0) - (left.inferredRecentAt ?? 0);
        }
        if ((right.inferredUseCount ?? 0) !== (left.inferredUseCount ?? 0)) {
          return (right.inferredUseCount ?? 0) - (left.inferredUseCount ?? 0);
        }
        return left.name.localeCompare(right.name);
      });
    }

    if (groupSortMode === "az") {
      return [...filteredGroups].sort((left, right) => left.name.localeCompare(right.name));
    }

    return filteredGroups;
  }, [groupSearchQuery, groupSortMode, playersById, rankedGroups]);

  const hasSavedGroups = groups.length > 0;
  const hasGroupSearchQuery = groupSearchQuery.trim().length > 0;
  const signedInUserId = String(authSession?.user?.id ?? "").trim();
  const collapsedGroupPlayerPreview = useMemo(
    () =>
      buildPlayerSelectionPreview(sortedPlayers, {
        priorityPlayerIds: [signedInUserId, ...selectedGroupPlayerIds],
        maxVisible: 6,
      }),
    [selectedGroupPlayerIds, signedInUserId, sortedPlayers],
  );
  const visibleGroupPlayers = showAllGroupPlayers ? sortedPlayers : collapsedGroupPlayerPreview;
  const canToggleGroupPlayerPreview = sortedPlayers.length > collapsedGroupPlayerPreview.length;

  useEffect(() => {
    const validPlayerIds = new Set(sortedPlayers.map((player) => player.id));
    setSelectedGroupPlayerIds((current) => {
      const validSelection = current.filter((playerId) => validPlayerIds.has(playerId));
      const next = signedInUserId
        ? [signedInUserId, ...validSelection.filter((id) => id !== signedInUserId)].slice(
            0,
            5,
          )
        : validSelection.slice(0, 5);

      return next.length === current.length && next.every((id, index) => id === current[index])
        ? current
        : next;
    });
  }, [signedInUserId, sortedPlayers]);

  const activePlayerId = signedInUserId;
  const profileReady = Boolean(signedInUserId && authProfile?.player_name);
  const profileName =
    String(authProfile?.player_name ?? "").trim() ||
    "Signed-in player";
  const profileAccent = getPlayerAccentColor(favoriteColor ?? currentFavoriteColor ?? "blue");
  const existingProfilePlayer = players.find((player) => player.id === signedInUserId) ?? null;

  useEffect(() => {
    setPlayerUsername(profileName);
  }, [profileName, signedInUserId]);

  const unregisteredSelectedPlayers = useMemo(
    () =>
      sortedPlayers.filter(
        (player) =>
          selectedGroupPlayerIds.includes(player.id) &&
          !isLikelyRegisteredProfileId(player.id),
      ),
    [selectedGroupPlayerIds, sortedPlayers],
  );
  const pendingGroupPlayer = pendingVerifiedGroup
    ? (playersById.get(pendingVerifiedGroup.currentPlayerId) as
        | PlayerAccessOption
        | undefined) ?? null
    : null;
  const groupVerificationProgress = pendingVerifiedGroup
    ? `${
        pendingVerifiedGroup.totalPasscodes -
        pendingVerifiedGroup.remainingPlayerIds.length
      } of ${pendingVerifiedGroup.totalPasscodes}`
    : null;
  const draftedPlayerIds = useMemo(() => {
    if (!canResumeDraft(gameDraft)) {
      return new Set<string>();
    }

    return new Set(gameDraft.selectedPlayerIds);
  }, [gameDraft]);

  const hasProfileChanges =
    favoriteColor !== currentFavoriteColor ||
    assignedCardArtIndex !== currentAssignedCardArtIndex;
  const canSaveProfile =
    profileReady &&
    Boolean(favoriteColor) &&
    assignedCardArtIndex != null &&
    hasProfileChanges &&
    !savingProfile &&
    !deletingProfile;
  const hasPlayerPasscode = Boolean(existingProfilePlayer?.hasPasscode);
  const normalizedPlayerUsername = playerUsername.trim();
  const hasUsernameChanges = normalizedPlayerUsername !== profileName;
  const canSaveUsername =
    profileReady &&
    isValidPlayerUsername(normalizedPlayerUsername) &&
    hasUsernameChanges &&
    !savingUsername &&
    !deletingProfile;
  const canSavePasscode =
    isValidPlayerPasscode(playerPasscode) &&
    playerPasscode === confirmPlayerPasscode &&
    !savingPasscode;

  function handleFavoriteColorChange(nextColor: CardColor) {
    setFavoriteColor(nextColor);
    setAssignedCardArtIndex((current) =>
      resolveAssignedCardArtIndexForProfile({
        favoriteColor: nextColor,
        assignedCardArtIndex: current,
      }),
    );
  }

  async function refreshCloudGroupState() {
    if (!signedInUserId || !authSession?.user?.id) {
      return;
    }

    const hydratedSnapshot = await loadHydratedCloudState(authSession);
    hydrateCloudSnapshot(hydratedSnapshot);
  }

  function ensureSharedGroupAccess() {
    if (!signedInUserId) {
      Alert.alert("Login required", "Log in before managing shared groups.");
      router.push(APP_ROUTES.login);
      return false;
    }

    if (!profileReady) {
      Alert.alert("Finish profile", "Finish profile setup before managing shared groups.");
      router.push(APP_ROUTES.register);
      return false;
    }

    return true;
  }

  async function handleSaveProfile() {
    if (!canSaveProfile || !favoriteColor || assignedCardArtIndex == null || !signedInUserId) {
      return;
    }

    setSavingProfile(true);

    try {
      const payload = buildProfileAppearanceSavePayload({
        playerName: profileName,
        displayName: null,
        favoriteColor,
        assignedCardArtIndex,
      });

      let { error } = await supabase.from("profiles").upsert(
        {
          id: signedInUserId,
          deleted_at: null,
          ...payload,
        },
        {
          onConflict: "id",
        },
      );

      if (isDeletedAtColumnMissingError(error)) {
        ({ error } = await supabase.from("profiles").upsert(
          {
            id: signedInUserId,
            ...payload,
          },
          {
            onConflict: "id",
          },
        ));
      }

      if (error) {
        throw error;
      }

      setAuthProfile(
        buildSavedAuthProfile(
          signedInUserId,
          payload.player_name,
          "",
          payload.favorite_color,
          payload.assigned_card_art_index,
        ),
      );

      upsertRegisteredProfile?.({
        id: signedInUserId,
        name: payload.player_name,
        color: payload.favorite_color ?? undefined,
        assignedCardArtIndex: payload.assigned_card_art_index ?? null,
        hasSavedGames: Boolean(existingProfilePlayer?.hasSavedGames),
        isGuest: false,
        hasPasscode: hasPlayerPasscode,
      });

      setShowProfileSetupCallout(false);
      Alert.alert("Profile updated", "Your color and player card were saved.");
    } catch (error) {
      Alert.alert("Couldn't save profile", formatSupabaseConfigError(error));
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSaveUsername() {
    if (!canSaveUsername || !signedInUserId || !authProfile) return;

    setSavingUsername(true);
    try {
      const savedUsername = await setMyPlayerName(normalizedPlayerUsername);
      setAuthProfile({
        ...authProfile,
        id: signedInUserId,
        player_name: savedUsername,
        display_name: null,
      });
      upsertRegisteredProfile({
        id: signedInUserId,
        name: savedUsername,
        color: favoriteColor ?? currentFavoriteColor ?? undefined,
        assignedCardArtIndex,
        hasSavedGames: Boolean(existingProfilePlayer?.hasSavedGames),
        isGuest: false,
        hasPasscode: hasPlayerPasscode,
      });
      setPlayerUsername(savedUsername);
      Alert.alert(
        "Username changed",
        `Your username is now ${savedUsername}.`,
      );
    } catch (error) {
      Alert.alert("Couldn't change username", formatSupabaseConfigError(error));
    } finally {
      setSavingUsername(false);
    }
  }

  function syncPlayerPasscodeState(hasPasscode: boolean) {
    if (!signedInUserId) return;
    upsertRegisteredProfile({
      id: signedInUserId,
      name: profileName,
      color: favoriteColor ?? currentFavoriteColor ?? undefined,
      assignedCardArtIndex,
      hasSavedGames: Boolean(existingProfilePlayer?.hasSavedGames),
      isGuest: false,
      hasPasscode,
    });
  }

  async function handleSavePlayerPasscode() {
    if (!canSavePasscode) return;

    setSavingPasscode(true);
    try {
      await setMyPlayerPasscode(playerPasscode);
      syncPlayerPasscodeState(true);
      setPlayerPasscode("");
      setConfirmPlayerPasscode("");
      Alert.alert(
        hasPlayerPasscode ? "Passcode changed" : "Passcode set",
        "Other hosts can now verify this username when adding it to a game.",
      );
    } catch (error) {
      Alert.alert("Couldn't save passcode", formatSupabaseConfigError(error));
    } finally {
      setSavingPasscode(false);
    }
  }

  async function confirmRemovePlayerPasscode() {
    setSavingPasscode(true);
    try {
      await removeMyPlayerPasscode();
      syncPlayerPasscodeState(false);
      setPlayerPasscode("");
      setConfirmPlayerPasscode("");
      Alert.alert(
        "Passcode removed",
        "Other hosts cannot add this player until a new passcode is set.",
      );
    } catch (error) {
      Alert.alert("Couldn't remove passcode", formatSupabaseConfigError(error));
    } finally {
      setSavingPasscode(false);
    }
  }

  function handleRemovePlayerPasscode() {
    if (!hasPlayerPasscode || savingPasscode) return;
    Alert.alert(
      "Remove player passcode?",
      "This immediately revokes unused game authorizations for this player.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove Passcode",
          style: "destructive",
          onPress: () => {
            void confirmRemovePlayerPasscode();
          },
        },
      ],
    );
  }

  async function confirmDeleteProfile() {
    if (!signedInUserId || deletingProfile) {
      return;
    }

    setDeletingProfile(true);

    try {
      await deleteOwnProfile();
      setPlayers(players.filter((player) => player.id !== activePlayerId));
      resetStore?.();
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) {
        throw signOutError;
      }
      router.replace(APP_ROUTES.login);
    } catch (error) {
      Alert.alert("Couldn't delete profile", formatSupabaseConfigError(error));
    } finally {
      setDeletingProfile(false);
    }
  }

  const handleSignOut = async () => {
    await runSignOutFlow({
      setPasswordRecoveryPending,
      clearAuthState,
      router,
    });
  };

  function handleDeleteProfile() {
    if (!signedInUserId || deletingProfile) {
      return;
    }

    if (draftedPlayerIds.has(signedInUserId)) {
      Alert.alert(
        "Player used in active game",
        "Finish or delete the active game before deleting this player.",
      );
      return;
    }

    Alert.alert(
      "Delete My Profile",
      `${profileName} will be removed from the active roster, replaced with ${HISTORY_REPLACEMENT_NAME} in saved game history, and signed out on this device.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete My Profile",
          style: "destructive",
          onPress: () => {
            void confirmDeleteProfile();
          },
        },
      ],
    );
  }

  function toggleGroupPlayer(playerId: string) {
    if (playerId === signedInUserId) {
      return;
    }

    setSelectedGroupPlayerIds((current) =>
      current.includes(playerId)
        ? current.filter((id) => id !== playerId)
        : current.length >= 5
          ? current
          : [...current, playerId],
    );
  }

  async function handleCreateGroup() {
    const trimmed = groupName.trim();
    if (!trimmed) {
      Alert.alert("Group name required", "Enter a group name first.");
      return;
    }

    if (!ensureSharedGroupAccess()) {
      return;
    }

    const groupPlayerIds = [
      signedInUserId,
      ...selectedGroupPlayerIds.filter((playerId) => playerId !== signedInUserId),
    ].slice(0, 5);

    if (groupPlayerIds.length < 2) {
      Alert.alert("More players needed", "Select at least 2 players for a group.");
      return;
    }

    if (unregisteredSelectedPlayers.length > 0) {
      Alert.alert(
        "Registered players only",
        `${unregisteredSelectedPlayers
          .map((player) => player.name)
          .join(", ")} need an account before they can be added to a shared group.`,
      );
      return;
    }

    const playersWithoutPasscodes = groupPlayerIds
      .filter((playerId) => playerId !== signedInUserId)
      .flatMap((playerId) => {
        const player = playersById.get(playerId);
        return player?.hasPasscode === true ? [] : [player?.name ?? "Unknown player"];
      });

    if (playersWithoutPasscodes.length > 0) {
      Alert.alert(
        "Passcode required",
        `${playersWithoutPasscodes.join(", ")} must set a passcode before this group can be saved.`,
      );
      return;
    }

    const playersToVerify = groupPlayerIds.filter(
      (playerId) => playerId !== signedInUserId,
    );
    const [currentPlayerId, ...remainingPlayerIds] = playersToVerify;

    if (!currentPlayerId || !playersById.has(currentPlayerId)) {
      Alert.alert("Couldn't save group", "A selected player is no longer available.");
      return;
    }

    setSavingGroup(true);
    setGroupVerificationError(null);
    setPendingVerifiedGroup({
      name: trimmed,
      playerIds: groupPlayerIds,
      draftId: createUuid(),
      currentPlayerId,
      remainingPlayerIds,
      totalPasscodes: playersToVerify.length,
    });
  }

  function closeGroupVerification() {
    if (groupVerificationBusy) {
      return;
    }

    setPendingVerifiedGroup(null);
    setGroupVerificationError(null);
    setSavingGroup(false);
  }

  async function handleVerifyGroupPlayer(passcode: string) {
    if (!pendingVerifiedGroup || !pendingGroupPlayer || groupVerificationBusy) {
      return;
    }

    setGroupVerificationBusy(true);
    setGroupVerificationError(null);

    try {
      const verified = await verifyPlayerForGame({
        draftId: pendingVerifiedGroup.draftId,
        profileId: pendingVerifiedGroup.currentPlayerId,
        passcode,
      });

      if (!verified) {
        setGroupVerificationError("Incorrect passcode.");
        return;
      }

      const [nextPlayerId, ...remainingPlayerIds] =
        pendingVerifiedGroup.remainingPlayerIds;

      if (nextPlayerId) {
        setPendingVerifiedGroup({
          ...pendingVerifiedGroup,
          currentPlayerId: nextPlayerId,
          remainingPlayerIds,
        });
        return;
      }

      await createVerifiedSharedGroup({
        createdBy: signedInUserId,
        name: pendingVerifiedGroup.name,
        playerIds: pendingVerifiedGroup.playerIds,
        draftId: pendingVerifiedGroup.draftId,
      });
      setGroupName("");
      setSelectedGroupPlayerIds(signedInUserId ? [signedInUserId] : []);
      setPendingVerifiedGroup(null);
      setSavingGroup(false);

      try {
        await refreshCloudGroupState();
        Alert.alert(
          "Group saved",
          `${pendingVerifiedGroup.name} is ready for passcode-free group selection.`,
        );
      } catch {
        Alert.alert("Group saved", "Saved, but couldn't refresh yet.");
      }
    } catch (error) {
      setGroupVerificationError(formatSupabaseConfigError(error));
    } finally {
      setGroupVerificationBusy(false);
    }
  }

  async function handleDeleteGroup(group: GroupLike) {
    if (!group?.id) {
      return;
    }

    if (canResumeDraft(gameDraft) && gameDraft.selectedGroupId === group.id) {
      Alert.alert(
        "Group used in active game",
        "Finish or delete the active game before deleting this group.",
      );
      return;
    }

    if (!ensureSharedGroupAccess()) {
      return;
    }

    if (
      !isLikelyRegisteredProfileId(group.id) ||
      !group.playerIds.includes(signedInUserId)
    ) {
      Alert.alert("Can't delete group", "Only players in this group can delete it.");
      return;
    }

    setDeletingGroupId(group.id);

    try {
      await deleteSharedGroup(group.id);

      try {
        await refreshCloudGroupState();
      } catch {
        Alert.alert("Group deleted", "Deleted, but couldn't refresh yet.");
      }
    } catch (error) {
      Alert.alert("Couldn't delete group", formatSupabaseConfigError(error));
    } finally {
      setDeletingGroupId((current) => (current === group.id ? null : current));
    }
  }

  return (
    <SafeAreaView edges={["top", "bottom"]} style={{ flex: 1 }}>
    <PageShell preset="quiet" density="compact" scroll={false}>
      <HeroCard
        eyebrow="Players & Groups"
        title="Account & Groups"
        subtitle="Customize your player card and save tables for game setup."
        size="compact"
        variant="stat"
        actions={
          <View style={styles.heroActions}>
            <ActionButton
              title="Command"
              variant="secondary"
              onPress={() => router.push(buildHomeRoute())}
              style={styles.heroActionButton}
            />
            <ActionButton
              title="Sign out"
              variant="ghost"
              onPress={handleSignOut}
              style={styles.heroActionButton}
            />
          </View>
        }
      >
        <View style={styles.heroMetaRow}>
          <MetricPill label="Players" value={players.length} />
          <MetricPill label="Groups" value={groups.length} />
          <MetricPill label="Profile" value={profileReady ? "Ready" : "Setup"} />
        </View>
      </HeroCard>

      <SegmentedControl items={TAB_ITEMS} value={tab} onChange={(next) => setTab(next)} />

      {tab === "players" ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          {...desktopLayout("scroll-panels")}
          contentContainerStyle={styles.scrollContent}
        >
          <SectionCard
            style={styles.panel}
            title="Your player card"
            subtitle="Only the signed-in captain can change this profile."
          >
            {profileReady ? (
              <>
                {showProfileSetupCallout ? (
                  <View style={styles.profileSetupCallout}>
                    <Text style={styles.profileSetupCalloutEyebrow}>Next Step</Text>
                    <Text style={styles.profileSetupCalloutTitle}>
                      Choose your matching player card
                    </Text>
                    <Text style={styles.profileSetupCalloutText}>
                      Pick one of the matching card styles for your selected color, then
                      save changes.
                    </Text>
                  </View>
                ) : null}

                <View
                  style={[
                    styles.previewHeroCard,
                    {
                      borderColor: `${profileAccent}44`,
                      backgroundColor: `${profileAccent}14`,
                    },
                  ]}
                >
                  <PlayerCardIcon
                    player={{
                      id: signedInUserId,
                      name: profileName,
                      color: favoriteColor ?? currentFavoriteColor ?? "blue",
                      assignedCardArtIndex,
                    }}
                    size={124}
                    borderRadius={18}
                    showInitial={false}
                  />

                  <View style={styles.previewHeroCopy}>
                    <Text style={styles.previewHeroEyebrow}>Signed In</Text>
                    <Text style={styles.previewHeroTitle}>{profileName}</Text>
                    <Text style={styles.previewHeroSubtitle}>
                      Choose the color and card art tied to your account everywhere it
                      appears.
                    </Text>
                  </View>
                </View>

                <View style={styles.usernamePanel}>
                  <Text style={styles.passcodeTitle}>Username</Text>
                  <Text style={styles.passcodeHelp}>
                    Change the username shown in player lists and future games.
                  </Text>
                  <TextInput
                    value={playerUsername}
                    onChangeText={setPlayerUsername}
                    placeholder="Username"
                    placeholderTextColor={themeColors.text.subtle}
                    autoCapitalize="none"
                    autoCorrect={false}
                    maxLength={20}
                    style={styles.input}
                    onSubmitEditing={() => {
                      if (canSaveUsername) void handleSaveUsername();
                    }}
                  />
                  {normalizedPlayerUsername &&
                  !isValidPlayerUsername(normalizedPlayerUsername) ? (
                    <Text style={styles.passcodeError}>
                      Use 3–20 letters, numbers, dashes or underscores.
                    </Text>
                  ) : null}
                  <ActionButton
                    title={savingUsername ? "Saving..." : "Change username"}
                    disabled={!canSaveUsername}
                    onPress={() => {
                      void handleSaveUsername();
                    }}
                  />
                </View>

                <ProfileAppearancePicker
                  title={showProfileSetupCallout ? "Choose your player card" : "Appearance"}
                  subtitle={
                    showProfileSetupCallout
                      ? "Pick one of the matching card styles for your selected color, then save changes."
                      : "Pick the color and player card image that represent your account."
                  }
                  favoriteColor={favoriteColor}
                  assignedCardArtIndex={assignedCardArtIndex}
                  onSelectFavoriteColor={handleFavoriteColorChange}
                  onSelectAssignedCardArtIndex={setAssignedCardArtIndex}
                  allowCardSelection
                />

                <ActionButton
                  title={savingProfile ? "Saving..." : "Save changes"}
                  disabled={!canSaveProfile}
                  onPress={() => { void handleSaveProfile(); }}
                  style={hasProfileChanges && canSaveProfile ? styles.saveButtonPending : undefined}
                />

                <View style={styles.passcodePanel}>
                  <View style={styles.passcodeHeader}>
                    <View style={styles.flexGrow}>
                      <Text style={styles.passcodeTitle}>Player passcode</Text>
                      <Text style={styles.passcodeHelp}>
                        {hasPlayerPasscode
                          ? "Set. Enter and confirm a new code to change it."
                          : "Required when another host adds this username to a game."}
                      </Text>
                    </View>
                    <Text style={styles.passcodeStatus}>
                      {hasPlayerPasscode ? "SET" : "NOT SET"}
                    </Text>
                  </View>
                  <TextInput
                    value={playerPasscode}
                    onChangeText={setPlayerPasscode}
                    placeholder={
                      hasPlayerPasscode
                        ? "New passcode (3–8 letters or numbers)"
                        : "Passcode (3–8 letters or numbers)"
                    }
                    placeholderTextColor={themeColors.text.subtle}
                    autoCapitalize="none"
                    autoCorrect={false}
                    secureTextEntry
                    style={styles.input}
                  />
                  <TextInput
                    value={confirmPlayerPasscode}
                    onChangeText={setConfirmPlayerPasscode}
                    placeholder="Confirm passcode"
                    placeholderTextColor={themeColors.text.subtle}
                    autoCapitalize="none"
                    autoCorrect={false}
                    secureTextEntry
                    style={styles.input}
                  />
                  {confirmPlayerPasscode &&
                  playerPasscode !== confirmPlayerPasscode ? (
                    <Text style={styles.passcodeError}>Passcodes do not match.</Text>
                  ) : null}
                  <View style={styles.passcodeActions}>
                    <ActionButton
                      title={
                        savingPasscode
                          ? "Saving..."
                          : hasPlayerPasscode
                            ? "Change passcode"
                            : "Set passcode"
                      }
                      disabled={!canSavePasscode}
                      onPress={() => {
                        void handleSavePlayerPasscode();
                      }}
                      style={styles.passcodeAction}
                    />
                    {hasPlayerPasscode ? (
                      <ActionButton
                        title="Remove passcode"
                        variant="danger"
                        disabled={savingPasscode}
                        onPress={handleRemovePlayerPasscode}
                        style={styles.passcodeAction}
                      />
                    ) : null}
                  </View>
                </View>

                <ActionButton
                  title="Assign card art to other players"
                  variant="secondary"
                  onPress={() => router.push(APP_ROUTES.playerCards)}
                />

                <Text style={styles.deleteHint}>
                  Delete your profile — removes the sign-in account and replaces you with{" "}
                  {HISTORY_REPLACEMENT_NAME} in saved game history.
                </Text>

                <ActionButton
                  title={deletingProfile ? "Deleting..." : "Delete My Profile"}
                  variant="danger"
                  disabled={deletingProfile || savingProfile}
                  onPress={handleDeleteProfile}
                />
              </>
            ) : (
              <>
                <EmptyStateCard
                  message="Finish account setup before editing the signed-in player card here."
                  hint="Register or sign in first, then return to configure your card."
                />
                <ActionButton
                  title="Finish profile setup"
                  variant="secondary"
                  onPress={() => router.push(APP_ROUTES.register)}
                />
              </>
            )}
          </SectionCard>
        </ScrollView>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          {...desktopLayout("scroll-panels")}
          contentContainerStyle={styles.scrollContent}
        >
          <SectionCard
            style={styles.panel}
            title="Create saved group"
            subtitle="Enter each member's passcode once, then reuse the unchanged group from game setup without entering them again."
          >
            <TextInput
              value={groupName}
              onChangeText={setGroupName}
              placeholder="Group name"
              placeholderTextColor={themePalette.slate[500]}
              style={styles.input}
            />

            <View style={styles.groupSelectionSummary}>
              <Text style={styles.groupSelectionSummaryTitle}>
                {selectedGroupPlayerIds.length === 0
                  ? "No players selected yet"
                  : `${selectedGroupPlayerIds.length} players ready`}
              </Text>
              <Text style={styles.groupSelectionSummaryText}>
                {selectedGroupPlayerIds.length === 0
                  ? "Pick a table first, then save the group when the five seats feel right."
                  : sortedPlayers
                      .filter((player) => selectedGroupPlayerIds.includes(player.id))
                      .map((player) => player.name)
                      .join(" / ")}
              </Text>
            </View>

            <Text style={styles.smallLabel}>
              Select players ({selectedGroupPlayerIds.length}/5)
            </Text>
            <View style={styles.groupPlayerMetaRow}>
              <Text style={styles.groupPlayerMetaText}>
                {canToggleGroupPlayerPreview
                  ? `Showing ${visibleGroupPlayers.length} of ${sortedPlayers.length}`
                  : `${visibleGroupPlayers.length} available`}
              </Text>
              {canToggleGroupPlayerPreview ? (
                <Pressable
                  onPress={() => setShowAllGroupPlayers((current) => !current)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showAllGroupPlayers }}
                  style={({ pressed }) => [styles.groupPlayerToggleButton, pressed && styles.groupMenuPressed]}
                >
                  <Text style={styles.groupPlayerToggleText}>
                    {showAllGroupPlayers ? "Show Less" : "Show All"}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            <View style={styles.groupPlayerGrid}>
              {visibleGroupPlayers.map((player) => {
                const active = selectedGroupPlayerIds.includes(player.id);
                const accent = getPlayerAccentColor(player.color ?? "blue");

                return (
                  <Pressable
                    key={player.id}
                    onPress={() => toggleGroupPlayer(player.id)}
                    style={[
                      styles.groupPlayerTile,
                      active && {
                        borderColor: accent,
                        backgroundColor: `${accent}18`,
                      },
                    ]}
                  >
                    <PlayerCardIcon
                      player={player}
                      size={72}
                      borderRadius={14}
                      showInitial={false}
                    />
                    <Text style={styles.groupPlayerName} numberOfLines={1}>
                      {player.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <ActionButton
              title={savingGroup ? "Verifying..." : "Verify & Save Group"}
              disabled={savingGroup}
              onPress={() => { void handleCreateGroup(); }}
            />
          </SectionCard>

          <SectionCard
            style={styles.panel}
            title="Saved groups"
            subtitle={hasSavedGroups ? `${visibleGroups.length} visible` : "No saved groups yet"}
          >
            <TextInput
              value={groupSearchQuery}
              onChangeText={setGroupSearchQuery}
              placeholder="Search groups"
              placeholderTextColor={themePalette.slate[500]}
              style={styles.groupSearchInput}
            />

            <View style={styles.groupSortRow} accessibilityRole="tablist">
              {[
                { key: "most-played" as GroupSortMode, label: "Most Played" },
                { key: "recent" as GroupSortMode, label: "Recent" },
                { key: "az" as GroupSortMode, label: "A-Z" },
              ].map((option) => {
                const active = groupSortMode === option.key;

                return (
                  <Pressable
                    key={option.key}
                    onPress={() => setGroupSortMode(option.key)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    aria-selected={active}
                    style={({ pressed }) => [
                      styles.groupSortChip,
                      active && styles.groupSortChipActive,
                      pressed && styles.groupMenuPressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.groupSortChipText,
                        active && styles.groupSortChipTextActive,
                      ]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {visibleGroups.length === 0 ? (
              <EmptyStateCard
                message={hasSavedGroups && hasGroupSearchQuery ? "No saved groups match your search." : "No saved groups yet."}
                hint={hasSavedGroups && hasGroupSearchQuery ? undefined : "Select 2–5 players above and give your group a name to save it."}
              />
            ) : (
              <View style={styles.groupList}>
                {visibleGroups.map((group) => (
                  <View key={group.id} style={styles.groupCard}>
                    <View style={styles.groupCardTop}>
                      <View style={styles.flexGrow}>
                        <Text style={styles.groupName}>{group.name}</Text>
                        <Text style={styles.groupMeta}>{formatGroupUsageHint(group)}</Text>
                      </View>

                      <View style={styles.groupCountBadge}>
                        <Text style={styles.groupCountText}>{group.playerIds.length}</Text>
                      </View>

                      {profileReady &&
                      signedInUserId &&
                      isLikelyRegisteredProfileId(group.id) &&
                      group.playerIds.includes(signedInUserId) ? (
                        <Pressable
                          onPress={() => {
                            Alert.alert(
                              "Delete shared group",
                              `Delete ${group.name} for every member?`,
                              [
                                { text: "Cancel", style: "cancel" },
                                {
                                  text: "Delete",
                                  style: "destructive",
                                  onPress: () => {
                                    void handleDeleteGroup(group);
                                  },
                                },
                              ],
                            );
                          }}
                          disabled={deletingGroupId === group.id}
                          style={styles.deleteSmallBtn}
                        >
                          {deletingGroupId === group.id ? (
                            <ActivityIndicator color={themePalette.slate[100]} />
                          ) : (
                            <Text style={styles.deleteSmallBtnText}>Delete</Text>
                          )}
                        </Pressable>
                      ) : null}
                    </View>

                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.groupCardPlayers}
                    >
                      {group.playerIds.map((id) => {
                        const player = playersById.get(id);
                        if (!player) {
                          return null;
                        }

                        return (
                          <View key={id} style={styles.groupCardPlayer}>
                            <PlayerCardIcon
                              player={player}
                              size={54}
                              borderRadius={12}
                              showInitial={false}
                            />
                            <Text style={styles.groupCardPlayerName} numberOfLines={1}>
                              {player.name}
                            </Text>
                          </View>
                        );
                      })}
                    </ScrollView>
                  </View>
                ))}
              </View>
            )}
          </SectionCard>
        </ScrollView>
      )}
      <PlayerAccessModal
        mode={pendingVerifiedGroup ? "passcode" : null}
        purpose="group"
        verificationProgress={groupVerificationProgress}
        candidates={[]}
        pendingPlayer={pendingGroupPlayer}
        busy={groupVerificationBusy}
        error={groupVerificationError}
        onClose={closeGroupVerification}
        onSelectExisting={() => {}}
        onCreateGuest={() => {}}
        onVerify={(passcode) => {
          void handleVerifyGroupPlayer(passcode);
        }}
      />
    </PageShell>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  creationStepList: {
    gap: 8,
  },
  screen: {
    flex: 1,
    backgroundColor: themePalette.ink[950],
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(2,6,17,0.58)",
  },
  container: {
    flex: 1,
    paddingHorizontal: 14,
    paddingTop: 6,
    gap: 12,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  backBtn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  backText: {
    color: themePalette.white,
    fontSize: 24,
    fontWeight: "800",
  },
  headerTextWrap: {
    flex: 1,
  },
  title: {
    color: themePalette.white,
    fontSize: 32,
    fontWeight: "800",
  },
  subtitle: {
    color: themePalette.slate[450],
    fontSize: 14,
    marginTop: 2,
  },
  heroMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  heroActions: {
    width: "100%",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  heroActionButton: {
    flexGrow: 1,
    minWidth: 120,
  },
  metricPill: {
    minWidth: 86,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "rgba(5,14,31,0.72)",
    borderWidth: 1,
    borderColor: "rgba(96,165,250,0.22)",
    gap: 3,
  },
  scrollContent: {
    paddingBottom: 24,
    gap: 14,
  },
  panel: {
    borderRadius: 26,
    padding: 16,
    gap: 14,
    backgroundColor: "rgba(5,14,31,0.9)",
    borderWidth: 1,
    borderColor: "rgba(67,117,183,0.16)",
  },
  sectionTitle: {
    color: themePalette.white,
    fontSize: 20,
    fontWeight: "800",
  },
  helperText: {
    color: themeColors.text.subtle,
    fontSize: 12,
    marginTop: -4,
  },
  profileSetupCallout: {
    borderRadius: 20,
    padding: 14,
    gap: 6,
    backgroundColor: "rgba(96,165,250,0.14)",
    borderWidth: 1,
    borderColor: "rgba(125,211,252,0.3)",
  },
  profileSetupCalloutEyebrow: {
    color: themePalette.cyan[300],
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  profileSetupCalloutTitle: {
    color: themeColors.text.primary,
    fontSize: 20,
    fontWeight: "800",
  },
  profileSetupCalloutText: {
    color: themePalette.slate[100],
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "700",
  },
  previewHeroCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderRadius: 24,
    borderWidth: 1,
    padding: 14,
  },
  previewHeroCopy: {
    flex: 1,
    gap: 6,
  },
  previewHeroEyebrow: {
    color: themeColors.text.label,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.7,
    textTransform: "uppercase",
  },
  previewHeroTitle: {
    color: themePalette.white,
    fontSize: 24,
    fontWeight: "800",
  },
  previewHeroSubtitle: {
    color: themePalette.slate[200],
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "600",
  },
  saveButtonPending: {
    shadowColor: themePalette.violet[300],
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.55,
    shadowRadius: 14,
    elevation: 6,
    borderColor: "rgba(167,139,250,0.55)",
  },
  deleteHint: {
    color: themePalette.red[200],
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "700",
  },
  smallLabel: {
    color: themeColors.text.body,
    fontSize: 14,
    fontWeight: "800",
  },
  input: {
    backgroundColor: themePalette.ink[850],
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(67,117,183,0.18)",
    color: themePalette.white,
    fontSize: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  passcodePanel: {
    gap: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(96,165,250,0.22)",
    backgroundColor: "rgba(8,20,38,0.78)",
    padding: 14,
  },
  usernamePanel: {
    gap: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(96,165,250,0.22)",
    backgroundColor: "rgba(8,20,38,0.78)",
    padding: 14,
  },
  passcodeHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  passcodeTitle: {
    color: themeColors.text.primary,
    fontSize: 16,
    fontWeight: "800",
  },
  passcodeHelp: {
    color: themePalette.sky[300],
    fontSize: 12,
    lineHeight: 18,
    marginTop: 3,
  },
  passcodeStatus: {
    color: themePalette.cyan[300],
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.7,
  },
  passcodeError: {
    color: themePalette.red[300],
    fontSize: 12,
    fontWeight: "700",
  },
  passcodeActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  passcodeAction: {
    flexGrow: 1,
    minWidth: 150,
  },
  groupSelectionSummary: {
    borderRadius: 18,
    padding: 12,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    gap: 6,
  },
  groupSelectionSummaryTitle: {
    color: themeColors.text.primary,
    fontSize: 14,
    fontWeight: "800",
  },
  groupSelectionSummaryText: {
    color: themePalette.slate[200],
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "600",
  },
  groupPlayerGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  groupPlayerMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  groupPlayerMetaText: {
    flex: 1,
    color: themePalette.sky[300],
    fontSize: 12,
    fontWeight: "700",
  },
  groupPlayerToggleButton: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 8,
    borderBottomWidth: 2,
    borderBottomColor: themePalette.sky[300],
  },
  groupPlayerToggleText: {
    color: themePalette.sky[200],
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },
  groupPlayerTile: {
    width: "22.8%",
    alignItems: "center",
    gap: 6,
    borderRadius: 16,
    paddingVertical: 8,
    paddingHorizontal: 4,
    backgroundColor: "rgba(255,255,255,0.025)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
  },
  groupPlayerName: {
    color: themePalette.slate[50],
    fontSize: 12,
    fontWeight: "800",
    width: "100%",
    textAlign: "center",
  },
  groupList: {
    gap: 10,
  },
  groupSearchInput: {
    backgroundColor: themePalette.ink[850],
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(67,117,183,0.18)",
    color: themePalette.white,
    fontSize: 16,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  groupSortRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  groupMenuPressed: {
    opacity: 0.72,
  },
  groupSortChip: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 12,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  groupSortChipActive: {
    borderBottomColor: themePalette.sky[300],
  },
  groupSortChipText: {
    color: themePalette.slate[200],
    fontSize: 12,
    fontWeight: "800",
  },
  groupSortChipTextActive: {
    color: themePalette.white,
  },
  groupCard: {
    borderRadius: 18,
    padding: 12,
    backgroundColor: "rgba(255,255,255,0.03)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
    gap: 10,
  },
  groupCardTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  groupCountBadge: {
    minWidth: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
    backgroundColor: "rgba(96,165,250,0.12)",
    borderWidth: 1,
    borderColor: "rgba(96,165,250,0.24)",
  },
  groupCountText: {
    color: themeColors.text.label,
    fontSize: 12,
    fontWeight: "800",
  },
  flexGrow: {
    flex: 1,
  },
  groupName: {
    color: themePalette.white,
    fontSize: 16,
    fontWeight: "800",
  },
  groupMeta: {
    color: themePalette.slate[450],
    fontSize: 12,
    marginTop: 2,
  },
  deleteSmallBtn: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "rgba(239,68,68,0.12)",
    borderWidth: 1,
    borderColor: "rgba(239,68,68,0.26)",
  },
  deleteSmallBtnText: {
    color: themePalette.red[300],
    fontSize: 12,
    fontWeight: "800",
  },
  groupCardPlayers: {
    gap: 10,
    paddingRight: 6,
  },
  groupCardPlayer: {
    width: 62,
    alignItems: "center",
    gap: 4,
  },
  groupCardPlayerName: {
    color: themeColors.text.body,
    fontSize: 12,
    fontWeight: "700",
    width: "100%",
    textAlign: "center",
  },
});
