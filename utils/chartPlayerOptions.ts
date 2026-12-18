import { isUnlinkedSnapshotId } from "@/lib/ids/playerSnapshotId";
import { ensureObject, normalizeId, normalizeLooseName } from "@/utils/chartValueNormalization";
import type { CommonOpponentOption, NormalizedGame, StorePlayer } from "@/utils/charts";

type SignedInComparableOption = {
  id?: unknown;
  name?: unknown;
  label?: unknown;
  displayName?: unknown;
  playerName?: unknown;
};

function collectComparableNameKeys(option: SignedInComparableOption | null | undefined) {
  return [
    normalizeLooseName(option?.name),
    normalizeLooseName(option?.label),
    normalizeLooseName(option?.displayName),
    normalizeLooseName(option?.playerName),
  ].filter(Boolean);
}

export function resolvePreferredChartPlayerId(args: {
  availablePlayers: StorePlayer[];
  routePlayerId?: string | null;
  authProfileId?: string | null;
  authSessionUserId?: string | null;
}) {
  const {
    availablePlayers,
    routePlayerId,
    authProfileId,
    authSessionUserId,
  } = args;

  const availableIds = new Set(
    (availablePlayers ?? [])
      .map((player) => normalizeId(player?.id))
      .filter(Boolean),
  );

  const explicitRouteId = normalizeId(routePlayerId);
  if (explicitRouteId && availableIds.has(explicitRouteId)) {
    return explicitRouteId;
  }

  const profileId = normalizeId(authProfileId);
  if (profileId && availableIds.has(profileId)) {
    return profileId;
  }

  const sessionUserId = normalizeId(authSessionUserId);
  if (sessionUserId && availableIds.has(sessionUserId)) {
    return sessionUserId;
  }

  return availablePlayers?.[0]?.id ? normalizeId(availablePlayers[0].id) : null;
}

export function resolveSignedInPlayerOptionId(args: {
  options: SignedInComparableOption[];
  authProfileId?: string | null;
  authSessionUserId?: string | null;
  authProfilePlayer?: SignedInComparableOption | null;
}) {
  const {
    options,
    authProfileId,
    authSessionUserId,
    authProfilePlayer,
  } = args;

  const normalizedAuthIds = [
    normalizeId(authProfileId),
    normalizeId(authSessionUserId),
    normalizeId(authProfilePlayer?.id),
  ].filter(Boolean);

  const matchedById = (options ?? []).find((option) =>
    normalizedAuthIds.includes(normalizeId(option?.id))
  );
  if (matchedById) {
    return normalizeId(matchedById.id);
  }

  const authNameKeys = collectComparableNameKeys(authProfilePlayer);
  if (authNameKeys.length > 0) {
    const matchedByName = (options ?? []).find((option) => {
      if (isUnlinkedSnapshotId(option?.id)) return false;
      const optionNameKeys = collectComparableNameKeys(option);
      return optionNameKeys.some((optionNameKey) => authNameKeys.includes(optionNameKey));
    });

    if (matchedByName) {
      return normalizeId(matchedByName.id);
    }
  }

  return normalizedAuthIds[0] ?? null;
}

export function prioritizeSignedInPlayerOptions(args: {
  players: StorePlayer[];
  games: NormalizedGame[];
  authProfileId?: string | null;
  authSessionUserId?: string | null;
  authProfilePlayer?: StorePlayer | null;
  commonPlayerLimit?: number;
  explicitPriorityPlayerIds?: Array<string | null | undefined>;
}): StorePlayer[] {
  const {
    players,
    games,
    authProfileId,
    authSessionUserId,
    authProfilePlayer,
    commonPlayerLimit = 4,
    explicitPriorityPlayerIds = [],
  } = args;

  const signedInPlayerId = resolveSignedInPlayerOptionId({
    options: players,
    authProfileId,
    authSessionUserId,
    authProfilePlayer,
  });

  const playersById = new Map<string, StorePlayer>();
  for (const player of players ?? []) {
    const normalizedPlayerId = normalizeId(player?.id);
    if (!normalizedPlayerId || playersById.has(normalizedPlayerId)) {
      continue;
    }

    playersById.set(normalizedPlayerId, player);
  }

  if (
    signedInPlayerId &&
    !playersById.has(signedInPlayerId) &&
    normalizeId(authProfilePlayer?.id) === signedInPlayerId
  ) {
    playersById.set(signedInPlayerId, {
      ...authProfilePlayer,
      id: signedInPlayerId,
    });
  }

  const alphabetizedPlayers = [...playersById.values()].sort((left, right) =>
    String(left?.name ?? "").localeCompare(String(right?.name ?? ""))
  );

  if (!signedInPlayerId) {
    return alphabetizedPlayers;
  }

  // A Set keeps the first occurrence and avoids repeated array scans as a
  // large shared roster adds explicit priority players.
  const prioritizedIds = new Set<string>([signedInPlayerId]);
  const commonPlayerIds = new Set<string>();
  for (const rawId of explicitPriorityPlayerIds) {
    const id = normalizeId(rawId);
    if (id && id !== signedInPlayerId && playersById.has(id)) {
      commonPlayerIds.add(id);
    }
  }
  const fallbackCommonPlayerIds = buildCommonOpponentOptions({
    playerId: signedInPlayerId,
    players: alphabetizedPlayers,
    games,
    limit: Math.max(0, commonPlayerLimit),
  }).map((player) => normalizeId(player.id));
  for (const fallbackCommonPlayerId of fallbackCommonPlayerIds) {
    if (
      !fallbackCommonPlayerId ||
      fallbackCommonPlayerId === signedInPlayerId ||
      commonPlayerIds.has(fallbackCommonPlayerId)
    ) {
      continue;
    }

    commonPlayerIds.add(fallbackCommonPlayerId);
    if (commonPlayerIds.size >= Math.max(0, commonPlayerLimit)) {
      break;
    }
  }

  for (const commonPlayerId of commonPlayerIds) {
    if (!commonPlayerId || prioritizedIds.has(commonPlayerId)) {
      continue;
    }

    prioritizedIds.add(commonPlayerId);
  }

  // Priority IDs already carry the desired ordering: no second sort or
  // per-comparison indexOf is needed.
  const prioritizedPlayers: StorePlayer[] = [];
  for (const id of prioritizedIds) {
    const player = playersById.get(id);
    if (player) prioritizedPlayers.push(player);
  }

  const remainingPlayers = alphabetizedPlayers.filter(
    (player) => !prioritizedIds.has(normalizeId(player?.id))
  );

  return [...prioritizedPlayers, ...remainingPlayers];
}

// Both sources use the same sanitized shape and stable frequency/name ranking.
function rankOpponentCounts(
  playerMap: Map<string, StorePlayer>,
  opponentCounts: Map<string, number>,
  limit: number,
): CommonOpponentOption[] {
  return [...opponentCounts.entries()]
    .map(([id, gamesPlayed]): CommonOpponentOption | null => {
      const player = playerMap.get(id);
      return player
        ? {
            id: String(player.id ?? id),
            name: player.name,
            color: player.color,
            initials: player.initials,
            assignedCardArtIndex:
              typeof player.assignedCardArtIndex === "number" &&
              Number.isFinite(player.assignedCardArtIndex)
                ? player.assignedCardArtIndex
                : null,
            artIndex:
              typeof player.artIndex === "number" &&
              Number.isFinite(player.artIndex)
                ? player.artIndex
                : null,
            gamesPlayed,
          }
        : null;
    })
    .filter((player): player is CommonOpponentOption => player !== null)
    .sort((left, right) => {
      if (right.gamesPlayed !== left.gamesPlayed) {
        return right.gamesPlayed - left.gamesPlayed;
      }

      const leftName = String(left.name ?? left.id ?? "").trim();
      const rightName = String(right.name ?? right.id ?? "").trim();
      return leftName.localeCompare(rightName);
    })
    .slice(0, Math.max(0, limit));
}

export function buildCommonOpponentOptions(args: {
  playerId?: string | null;
  players: StorePlayer[];
  games: NormalizedGame[];
  limit?: number;
}): CommonOpponentOption[] {
  const { playerId, players, games, limit = 5 } = args;
  const focusPlayerId = normalizeId(playerId);

  if (!focusPlayerId) {
    return [];
  }

  const playerMap = new Map<string, StorePlayer>();
  for (const player of players ?? []) {
    const normalizedId = normalizeId(player?.id);
    if (!normalizedId) continue;
    playerMap.set(normalizedId, player);
  }

  const opponentCounts = new Map<string, number>();

  for (const game of games ?? []) {
    const gamePlayerIds = new Set<string>();

    for (const player of Array.isArray(game?.players) ? game.players : []) {
      const normalizedId = normalizeId(player?.id);
      if (normalizedId) {
        gamePlayerIds.add(normalizedId);
      }
    }

    for (const rawId of Object.keys(game?.totals ?? {})) {
      const normalizedId = normalizeId(rawId);
      if (normalizedId) {
        gamePlayerIds.add(normalizedId);
      }
    }

    if (!gamePlayerIds.has(focusPlayerId)) {
      continue;
    }

    gamePlayerIds.delete(focusPlayerId);

    for (const opponentId of gamePlayerIds) {
      if (!playerMap.has(opponentId)) {
        continue;
      }

      opponentCounts.set(
        opponentId,
        (opponentCounts.get(opponentId) ?? 0) + 1,
      );
    }
  }

  return rankOpponentCounts(playerMap, opponentCounts, limit);
}

export function buildRecentGameOpponentOptions(args: {
  playerId?: string | null;
  players: StorePlayer[];
  recentGames: Array<Record<string, unknown>>;
  limit?: number;
}): CommonOpponentOption[] {
  const { playerId, players, recentGames, limit = 5 } = args;
  const focusPlayerId = normalizeId(playerId);

  if (!focusPlayerId) {
    return [];
  }

  const playerMap = new Map<string, StorePlayer>();
  for (const player of players ?? []) {
    const normalizedId = normalizeId(player?.id);
    if (!normalizedId || playerMap.has(normalizedId)) continue;
    playerMap.set(normalizedId, player);
  }

  const opponentCounts = new Map<string, number>();

  for (const game of recentGames ?? []) {
    const gamePlayers = Array.isArray(game?.players) ? game.players : [];
    const seenGamePlayerIds = new Set<string>();
    let includesFocusPlayer = false;

    for (const rawGamePlayer of gamePlayers) {
      const gamePlayer = ensureObject(rawGamePlayer);
      const normalizedId = normalizeId(gamePlayer.id ?? gamePlayer.profileId);
      if (!normalizedId || seenGamePlayerIds.has(normalizedId)) {
        continue;
      }

      seenGamePlayerIds.add(normalizedId);

      if (!playerMap.has(normalizedId)) {
        playerMap.set(normalizedId, {
          id: normalizedId,
          name:
            String(gamePlayer.name ?? gamePlayer.displayName ?? gamePlayer.playerName ?? "").trim() ||
            "Player",
          color: typeof gamePlayer.color === "string" ? gamePlayer.color : undefined,
          assignedCardArtIndex:
            typeof gamePlayer.assignedCardArtIndex === "number" &&
            Number.isFinite(gamePlayer.assignedCardArtIndex)
              ? gamePlayer.assignedCardArtIndex
              : null,
        });
      }

      if (normalizedId === focusPlayerId) {
        includesFocusPlayer = true;
      }
    }

    if (!includesFocusPlayer) {
      continue;
    }

    seenGamePlayerIds.delete(focusPlayerId);
    for (const opponentId of seenGamePlayerIds) {
      opponentCounts.set(opponentId, (opponentCounts.get(opponentId) ?? 0) + 1);
    }
  }

  return rankOpponentCounts(playerMap, opponentCounts, limit);
}
