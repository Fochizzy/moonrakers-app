import { Game } from "@/store/useStore";
import { isUnlinkedSnapshotId } from "@/lib/ids/playerSnapshotId";
import { getTotalPrestigeFromTotals } from "@/utils/gameTotals";
import { isPlayableTurnMetaType } from "@/utils/headToHeadMission";
import { readFiniteNumber } from "@/utils/numbers";

export type ResolvedChartPlayer = {
  id: string;
  name: string;
  initials: string;
  color?: string;
  assignedCardArtIndex?: number | null;
  artIndex?: number | null;
  score: number;
  totalPrestige: number;
  prestige: number;
  directPrestige: number;
  assistPrestigeReceived: number;
  objectivePrestige: number;
  assists: number;
  contracts: number;
  failures: number;
  turns: number;
};

type ResolvedTotals = {
  [key: string]: unknown;
  score?: number;
  prestige?: number;
  totalPrestige?: number;
  directPrestige?: number;
  assistPrestigeReceived?: number;
  assistPrestigeSent?: number;
  prestigeLost?: number;
  prestigeFloorAdjustment?: number;
  assistPrestigeBySource?: Record<string, number>;
  assistPrestigeByPlayer?: Record<string, number>;
  assistPrestigeFromPlayers?: Record<string, number>;
  assistSources?: Record<string, number>;
  objectivePrestige?: number;
  objectiveCount?: number;
  assists?: number;
  contracts?: number;
  failures?: number;
  turns?: number;
  turnCount?: number;
};

function safeNumber(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0;
}

function ensureObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function normalizeLooseName(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/[^a-z0-9 ]+/g, "")
    .replace(/\s+/g, " ");
}

function getInitials(player: unknown): string {
  const source = ensureObject(player);
  if (typeof source.initials === "string" && source.initials.trim()) {
    return source.initials.trim().charAt(0).toUpperCase();
  }
  return String(source.name ?? "").trim().charAt(0).toUpperCase() || "?";
}

function normalizeAssistMap(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }

  const out: Record<string, number> = {};
  for (const [rawKey, rawValue] of Object.entries(value as Record<string, unknown>)) {
    const key = String(rawKey ?? "").trim();
    if (!key) continue;
    out[key] = safeNumber(rawValue);
  }
  return out;
}

function remapAssistMap(
  value: unknown,
  idMap: Record<string, string>
): Record<string, number> {
  const source = normalizeAssistMap(value);
  const out: Record<string, number> = {};

  for (const [rawKey, rawValue] of Object.entries(source)) {
    const mappedKey = idMap[String(rawKey)] ?? String(rawKey);
    out[mappedKey] = safeNumber(out[mappedKey]) + safeNumber(rawValue);
  }

  return out;
}

function mergeAssistMaps(
  ...maps: Array<Record<string, number> | undefined>
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const map of maps) {
    for (const [key, value] of Object.entries(map ?? {})) {
      out[key] = safeNumber(out[key]) + safeNumber(value);
    }
  }
  return out;
}

function buildResolvedPlayer(
  player: unknown,
  totals: ResolvedTotals,
  turns: number
): ResolvedChartPlayer {
  const totalPrestige = getTotalPrestigeFromTotals(totals);
  const source = ensureObject(player);

  return {
    id: String(source.id ?? ""),
    name: String(source.name ?? "Player"),
    initials: getInitials(player),
    color: typeof source.color === "string" ? source.color : undefined,
    assignedCardArtIndex:
      typeof source.assignedCardArtIndex === "number" &&
      Number.isFinite(source.assignedCardArtIndex)
        ? source.assignedCardArtIndex
        : null,
    artIndex:
      typeof source.artIndex === "number" && Number.isFinite(source.artIndex)
        ? source.artIndex
        : null,
    score: readFiniteNumber(totals.score) ?? totalPrestige,
    totalPrestige,
    prestige: totalPrestige,
    directPrestige: safeNumber(totals.directPrestige),
    assistPrestigeReceived: safeNumber(totals.assistPrestigeReceived),
    objectivePrestige: safeNumber(
      totals.objectivePrestige ?? totals.objectiveCount
    ),
    assists: safeNumber(totals.assists),
    contracts: safeNumber(totals.contracts),
    failures: safeNumber(totals.failures),
    turns,
  };
}

function mergeTotalsEntry(
  existing: ResolvedTotals | undefined,
  incoming: ResolvedTotals
): ResolvedTotals {
  const a = ensureObject(existing) as ResolvedTotals;
  const b = ensureObject(incoming) as ResolvedTotals;

  const directPrestige = safeNumber(a.directPrestige) + safeNumber(b.directPrestige);
  const assistPrestigeReceived =
    safeNumber(a.assistPrestigeReceived) + safeNumber(b.assistPrestigeReceived);
  const objectivePrestige =
    safeNumber(a.objectivePrestige ?? a.objectiveCount) +
    safeNumber(b.objectivePrestige ?? b.objectiveCount);
  const turns = safeNumber(a.turns ?? a.turnCount) + safeNumber(b.turns ?? b.turnCount);
  const totalPrestige = getTotalPrestigeFromTotals(a) + getTotalPrestigeFromTotals(b);

  return {
    ...a,
    ...b,
    score: safeNumber(a.score) + safeNumber(b.score),
    totalPrestige,
    prestige: totalPrestige,
    directPrestige,
    assistPrestigeReceived,
    assistPrestigeSent:
      safeNumber(a.assistPrestigeSent) + safeNumber(b.assistPrestigeSent),
    prestigeLost: safeNumber(a.prestigeLost) + safeNumber(b.prestigeLost),
    prestigeFloorAdjustment: safeNumber(a.prestigeFloorAdjustment) + safeNumber(b.prestigeFloorAdjustment),
    objectivePrestige,
    objectiveCount: objectivePrestige,
    assists: safeNumber(a.assists) + safeNumber(b.assists),
    contracts: safeNumber(a.contracts) + safeNumber(b.contracts),
    failures: safeNumber(a.failures) + safeNumber(b.failures),
    turns,
    turnCount: turns,
    assistPrestigeBySource: mergeAssistMaps(
      a.assistPrestigeBySource,
      b.assistPrestigeBySource
    ),
    assistPrestigeByPlayer: mergeAssistMaps(
      a.assistPrestigeByPlayer,
      b.assistPrestigeByPlayer
    ),
    assistPrestigeFromPlayers: mergeAssistMaps(
      a.assistPrestigeFromPlayers,
      b.assistPrestigeFromPlayers
    ),
    assistSources: mergeAssistMaps(a.assistSources, b.assistSources),
  };
}

function normalizeTotalsEntry(
  entry: Record<string, unknown>,
  rawPlayerId: string,
  canonicalPlayerId: string,
  idMap: Record<string, string>
): ResolvedTotals {
  const directPrestige = safeNumber(entry?.directPrestige);
  const assistPrestigeReceived = safeNumber(entry?.assistPrestigeReceived);
  const objectivePrestige = safeNumber(
    entry?.objectivePrestige ?? entry?.objectiveCount
  );
  const totalPrestige = getTotalPrestigeFromTotals(entry);
  const turns = safeNumber(entry?.turns ?? entry?.turnCount);

  const remappedAssistMap = remapAssistMap(
    entry?.assistPrestigeBySource ??
      entry?.assistPrestigeByPlayer ??
      entry?.assistPrestigeFromPlayers ??
      entry?.assistSources,
    idMap
  );

  return {
    ...entry,
    rawPlayerId,
    canonicalPlayerId,
    score: readFiniteNumber(entry?.score) ?? totalPrestige,
    totalPrestige,
    prestige: totalPrestige,
    directPrestige,
    assistPrestigeReceived,
    assistPrestigeSent: safeNumber(entry?.assistPrestigeSent),
    objectivePrestige,
    objectiveCount: objectivePrestige,
    assists: safeNumber(entry?.assists),
    contracts: safeNumber(entry?.contracts),
    failures: safeNumber(entry?.failures),
    turns,
    turnCount: turns,
    assistPrestigeBySource: remappedAssistMap,
    assistPrestigeByPlayer: remappedAssistMap,
    assistPrestigeFromPlayers: remappedAssistMap,
    assistSources: remappedAssistMap,
  };
}

function findTotalsEntry(
  player: unknown,
  players: unknown[],
  totalsMap: Record<string, unknown>
): ResolvedTotals {
  const source = ensureObject(player);
  const playerId = String(source.id ?? "").trim();
  if (playerId && totalsMap[playerId]) {
    return ensureObject(totalsMap[playerId]) as ResolvedTotals;
  }
  if (isUnlinkedSnapshotId(playerId)) return {};

  const nameKey = normalizeLooseName(source.name);
  if (nameKey) {
    const directByName = Object.entries(totalsMap).find(([entryId, entry]) => {
      if (isUnlinkedSnapshotId(entryId)) return false;
      const e = ensureObject(entry);
      return normalizeLooseName(e?.name ?? e?.playerName) === nameKey;
    });

    if (directByName) {
      return ensureObject(directByName[1]) as ResolvedTotals;
    }
  }

  for (const rawGamePlayer of players) {
    const gamePlayer = ensureObject(rawGamePlayer);
    const gamePlayerId = String(gamePlayer.id ?? "").trim();
    if (playerId && gamePlayerId === playerId && totalsMap[gamePlayerId]) {
      return ensureObject(totalsMap[gamePlayerId]) as ResolvedTotals;
    }

    if (
      nameKey &&
      normalizeLooseName(gamePlayer.name) === nameKey &&
      gamePlayerId &&
      !isUnlinkedSnapshotId(gamePlayerId) &&
      totalsMap[gamePlayerId]
    ) {
      return ensureObject(totalsMap[gamePlayerId]) as ResolvedTotals;
    }
  }

  return {};
}

function inferTurnsForPlayer(game: unknown, rawPlayerId: string, canonicalPlayerId: string): number {
  const source = ensureObject(game);
  const rounds = Array.isArray(source.rounds) ? source.rounds : [];
  if (rounds.length) {
    return rounds.filter((entry) => {
      const round = ensureObject(entry);
      const roundPlayerId = String(round.playerId ?? "").trim();
      return (roundPlayerId === canonicalPlayerId || roundPlayerId === rawPlayerId) &&
        isPlayableTurnMetaType(typeof round.metaType === "string" ? round.metaType : undefined);
    }).length;
  }
  const playerTotals = ensureObject(ensureObject(source.totals)[canonicalPlayerId]);
  return safeNumber(playerTotals.turns ?? playerTotals.turnCount);
}

function buildCanonicalPlayerMap(games: Game[]): ResolvedChartPlayer[] {
  const byId = new Map<string, ResolvedChartPlayer>();
  const byName = new Map<string, string>();

  for (const game of Array.isArray(games) ? games : []) {
    const players = Array.isArray(game?.players) ? game.players : [];
    const totalsMap = ensureObject(game?.totals);

    for (const player of players) {
      const rawId = String(player?.id ?? "").trim();
      const name = String(player?.name ?? "Player").trim() || "Player";
      const nameKey = isUnlinkedSnapshotId(rawId) ? "" : normalizeLooseName(name);

      const existingCanonicalId =
        (rawId && byId.has(rawId) && rawId) ||
        (nameKey && byName.get(nameKey)) ||
        rawId ||
        `player-${byId.size + 1}`;

      const entry = findTotalsEntry(player, players, totalsMap);
      const incoming = buildResolvedPlayer(
        {
          ...player,
          id: existingCanonicalId,
          name,
          initials: getInitials(player),
        },
        entry,
        inferTurnsForPlayer(game, rawId, existingCanonicalId)
      );

      const merged = byId.has(existingCanonicalId)
        ? buildResolvedPlayer(
            {
              ...byId.get(existingCanonicalId),
              ...incoming,
              id: existingCanonicalId,
              name: byId.get(existingCanonicalId)?.name || incoming.name,
              initials:
                byId.get(existingCanonicalId)?.initials || incoming.initials,
            },
            mergeTotalsEntry(byId.get(existingCanonicalId), incoming),
            safeNumber(byId.get(existingCanonicalId)?.turns) + safeNumber(incoming.turns)
          )
        : incoming;

      byId.set(existingCanonicalId, merged);
      if (nameKey && !byName.has(nameKey)) {
        byName.set(nameKey, existingCanonicalId);
      }
    }
  }

  return [...byId.values()].sort((a, b) =>
    String(a?.name ?? "").localeCompare(String(b?.name ?? ""))
  );
}

export function resolveAllGamesToPlayers(games: Game[]): ResolvedChartPlayer[] {
  return buildCanonicalPlayerMap(Array.isArray(games) ? games : []);
}

type CanonicalPlayerLike = {
  id: string;
  name?: string;
  initials?: string;
  color?: string;
  assignedCardArtIndex?: number | null;
  artIndex?: number | null;
};

type CanonicalGamePlayer = Game["players"][number] & {
  name: string;
  initials: string;
  artIndex?: number | null;
};

export function canonicalizeImportedGamesForCharts(
  games: Game[],
  canonicalPlayers?: CanonicalPlayerLike[]
): Game[] {
  const players =
    Array.isArray(canonicalPlayers) && canonicalPlayers.length > 0
      ? canonicalPlayers
      : resolveAllGamesToPlayers(games);

  const byId = new Map<string, CanonicalPlayerLike>();
  const byName = new Map<string, CanonicalPlayerLike>();

  for (const player of players) {
    const id = String(player?.id ?? "").trim();
    const nameKey = isUnlinkedSnapshotId(id) ? "" : normalizeLooseName(player?.name);
    if (id) byId.set(id, player);
    if (nameKey && !byName.has(nameKey)) byName.set(nameKey, player);
  }

  return (Array.isArray(games) ? games : []).map((game) => {
    const rawPlayers = Array.isArray(game?.players) ? game.players : [];
    const rawTotals = ensureObject(game?.totals);
    const idMap: Record<string, string> = {};
    const canonicalPlayersForGame: CanonicalGamePlayer[] = [];
    const canonicalTotals: Record<string, ResolvedTotals> = {};

    for (const rawPlayer of rawPlayers) {
      const rawId = String(rawPlayer?.id ?? "").trim();
      const rawNameKey = normalizeLooseName(rawPlayer?.name);
      const directTotals = ensureObject(rawTotals[rawId]);

      const matchedByName = isUnlinkedSnapshotId(rawId) ? undefined :
        byName.get(rawNameKey) ?? byName.get(normalizeLooseName(directTotals?.name ?? directTotals?.playerName));
      const matched = byId.get(rawId) ?? matchedByName;

      const canonicalId = String(matched?.id ?? rawId).trim() || rawId;
      idMap[rawId] = canonicalId;
      const rawPlayerWithArt = rawPlayer as typeof rawPlayer & {
        artIndex?: number | null;
      };

      canonicalPlayersForGame.push({
        ...rawPlayer,
        id: canonicalId,
        name: String(matched?.name ?? rawPlayer?.name ?? "Player"),
        initials: String(
          matched?.initials ?? rawPlayer?.initials ?? getInitials(rawPlayer)
        ),
        color: matched?.color ?? rawPlayer?.color,
        assignedCardArtIndex:
          typeof matched?.assignedCardArtIndex === "number"
            ? matched.assignedCardArtIndex
            : rawPlayer?.assignedCardArtIndex ?? null,
        artIndex:
          typeof matched?.artIndex === "number"
            ? matched.artIndex
            : rawPlayerWithArt.artIndex ?? null,
      });
    }

    for (const [rawPlayerId, rawEntry] of Object.entries(rawTotals)) {
      const entry = ensureObject(rawEntry);
      const linkedPlayer =
        rawPlayers.find((player) => String(player?.id ?? "") === String(rawPlayerId)) ?? null;

      const matchedByName = isUnlinkedSnapshotId(rawPlayerId) ? undefined :
        byName.get(normalizeLooseName(linkedPlayer?.name)) ??
        byName.get(normalizeLooseName(entry?.name ?? entry?.playerName));
      const matched = byId.get(rawPlayerId.trim()) ?? matchedByName;

      const canonicalId = String(
        matched?.id ?? idMap[String(rawPlayerId)] ?? String(rawPlayerId)
      ).trim();

      idMap[String(rawPlayerId)] = canonicalId;

      const normalizedEntry = normalizeTotalsEntry(
        entry,
        String(rawPlayerId),
        canonicalId,
        idMap
      );

      canonicalTotals[canonicalId] = mergeTotalsEntry(
        canonicalTotals[canonicalId],
        normalizedEntry
      );
    }

    const remapRoundList = (list: unknown[]) =>
      (Array.isArray(list) ? list : []).map((rawRound, index: number) => {
        const round = ensureObject(rawRound);

        return {
          ...round,
          id: String(round.id ?? `round-${index + 1}`),
          playerId: idMap[String(round.playerId ?? "")] ?? String(round.playerId ?? ""),
          assistRecipients: remapAssistMap(round.assistRecipients, idMap),
          assistPrestigeRecipients: remapAssistMap(
            round.assistPrestigeRecipients,
            idMap
          ),
        };
      });

    const remapWinnerId = (value: unknown) => {
      const raw = String(value ?? "").trim();
      if (!raw) return undefined;
      return idMap[raw] ?? raw;
    };

    const dedupedPlayers = new Map<string, CanonicalGamePlayer>();
    for (const player of canonicalPlayersForGame) {
      if (!dedupedPlayers.has(String(player.id))) {
        dedupedPlayers.set(String(player.id), player);
      }
    }

    for (const [playerId, totals] of Object.entries(canonicalTotals)) {
      if (!dedupedPlayers.has(playerId)) {
        const matched = byId.get(playerId);
        dedupedPlayers.set(playerId, {
          id: playerId,
          name: String(matched?.name ?? totals?.name ?? "Player"),
          initials: String(
            matched?.initials ?? getInitials({ name: matched?.name ?? totals?.name })
          ),
          color: matched?.color,
          assignedCardArtIndex:
            typeof matched?.assignedCardArtIndex === "number"
              ? matched.assignedCardArtIndex
              : null,
          artIndex:
            typeof matched?.artIndex === "number"
              ? matched.artIndex
              : null,
        });
      }
    }

    const rounds = remapRoundList(Array.isArray(game?.rounds) ? game.rounds : []);
    const timelineSource =
      Array.isArray(game?.timeline) && game.timeline.length > 0
        ? game.timeline
        : rounds;

    const timeline = remapRoundList(timelineSource);

    return {
      ...game,
      players: [...dedupedPlayers.values()],
      totals: canonicalTotals as Game["totals"],
      rounds: rounds as Game["rounds"],
      timeline: timeline as Game["timeline"],
      winnerId: remapWinnerId(game?.winnerId),
      selectedWinnerId: remapWinnerId(game?.selectedWinnerId),
      manualWinnerId: remapWinnerId(game?.manualWinnerId),
    };
  });
}
