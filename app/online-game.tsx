import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

import PlayerAccessModal, { type PlayerAccessMode } from "@/components/home/PlayerAccessModal";
import OnlineGameSeats from "@/components/online-game/OnlineGameSeats";
import PlayerSearchPicker from "@/components/players/PlayerSearchPicker";
import ActionButton from "@/components/ui/ActionButton";
import HeroCard from "@/components/ui/HeroCard";
import PageShell from "@/components/ui/PageShell";
import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import { concessionAt, describeSeatAi, replacementName, winningName } from "@/lib/ai-crew-games/aiCrewRecord";
import { addAiCrewGame, useAiCrewGames } from "@/lib/ai-crew-games/aiCrewGamesStore";
import { createGuestProfile, verifyPlayerForGame } from "@/lib/cloud/playerAccess";
import { goBackOrReplace } from "@/lib/navigation/backNavigation";
import { noteOnlineGameAdded } from "@/lib/online-game/importOnlineGames";
import { linkedProfilesForGame, matchOnlinePlayers } from "@/lib/online-game/matchOnlinePlayers";
import { buildOnlineGameLink, parseOnlineGameLink } from "@/lib/online-game/onlineGameLink";
import {
  loadPlayerChoices,
  rememberPlayerChoice,
  savePendingGameLink,
} from "@/lib/online-game/onlineGameMemory";
import {
  fetchOnlineGameResult,
  isAiCrewGame,
  ONLINE_GAME_ERROR_MESSAGES,
  OnlineGameError,
  type OnlineGameResult,
} from "@/lib/online-game/onlineGameResult";
import { listWaitingOnlineGames } from "@/lib/online-game/onlineProfile";
import {
  findLoggedOnlineGame,
  listPlayersNeedingPasscode,
  saveOnlineGame,
} from "@/lib/online-game/saveOnlineGame";
import { formatSupabaseConfigError, supabase } from "@/lib/supabase";
import {
  useAuthBootstrapStatus,
  useAuthProfile,
  useAuthSession,
  useGroups,
  usePlayers,
  useStore,
  type Player,
} from "@/store/useStore";
import { colors as themeColors, palette as themePalette } from "@/theme/colors";
import { buildAiCrewGamesRoute, buildHomeRoute, buildSummaryRoute } from "@/utils/appRoutes";
import { readClipboardText } from "@/utils/clipboard/readClipboardText";
import { formatShortDate } from "@/utils/formatters";
import { filterGroupsForSignedInPlayer } from "@/utils/homeCommandSelection";
import { matchesPlayerNameQuery, resolvePlayerDisplayName } from "@/utils/playerDisplayName";
import { buildCloudPlayableCommandDirectory } from "@/utils/registeredProfilePlayer";

const MAX_PICKER_ROWS = 6;

type Loaded =
  | { status: "idle" | "loading" }
  | { status: "failed"; message: string }
  | {
      status: "ready";
      result: OnlineGameResult;
      /** The saved game, when somebody has already logged this one. */
      loggedGameId: string | null;
      remembered: Record<string, string>;
      profileIdBySeat: (string | null)[];
    };

const describeError = (error: unknown) =>
  error instanceof OnlineGameError ? error.message : formatSupabaseConfigError(error);

export default function OnlineGameScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ link?: string | string[] }>();
  const linkParam = (Array.isArray(params.link) ? params.link[0] : params.link) ?? "";

  const session = useAuthSession();
  const profile = useAuthProfile();
  const bootstrapStatus = useAuthBootstrapStatus();
  const profileId = session?.user?.id ?? "";
  const rawPlayers = usePlayers();
  const rawGroups = useGroups();
  const { players, groups } = useMemo(
    () => buildCloudPlayableCommandDirectory<Player, (typeof rawGroups)[number]>(rawPlayers, rawGroups),
    [rawPlayers, rawGroups],
  );
  const myGroups = useMemo(() => filterGroupsForSignedInPlayer(groups, profileId), [groups, profileId]);
  const upsertRegisteredProfile = useStore((state) => state.upsertRegisteredProfile);
  const { games: aiCrewGames } = useAiCrewGames();

  const [text, setText] = useState(linkParam);
  const [clipboardError, setClipboardError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Loaded>({ status: "idle" });
  const [attempt, setAttempt] = useState(0);
  /** Answers given on this screen, by seat. */
  const [picked, setPicked] = useState<Record<number, string>>({});
  const [changingSeat, setChangingSeat] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const verifiedIds = useRef(new Set<string>());
  const [accessMode, setAccessMode] = useState<PlayerAccessMode>(null);
  const [accessQueue, setAccessQueue] = useState<string[]>([]);
  const [accessBusy, setAccessBusy] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [createdGuest, setCreatedGuest] = useState<{ username: string; passcode: string } | null>(null);

  useEffect(() => {
    if (linkParam) setText(linkParam);
  }, [linkParam]);

  const link = useMemo(() => parseOnlineGameLink(text), [text]);
  const linkKey = link ? buildOnlineGameLink(link) : "";

  // The app shows the login screen next and would forget the link.
  useEffect(() => {
    if (bootstrapStatus === "ready" && !profileId && linkKey) void savePendingGameLink(linkKey);
  }, [bootstrapStatus, linkKey, profileId]);

  useEffect(() => {
    setPicked({});
    setChangingSeat(null);
    setSaveError(null);
    setAccessMode(null);
    setAccessQueue([]);
    verifiedIds.current = new Set();
    const parsed = parseOnlineGameLink(linkKey);
    if (!parsed || !profileId) {
      setLoaded({ status: "idle" });
      return undefined;
    }

    let active = true;
    setLoaded({ status: "loading" });
    void (async () => {
      try {
        const result = await fetchOnlineGameResult(parsed);
        const { data } = await supabase.auth.getSession();
        if (!data.session || data.session.user.id !== profileId) throw new Error("Sign in again to add this game.");
        const [loggedGameId, remembered, waiting] = await Promise.all([
          // Saving checks again, so a failed look here only skips the early notice.
          isAiCrewGame(result) ? null : findLoggedOnlineGame(result.gameId).catch(() => null),
          loadPlayerChoices(profileId),
          listWaitingOnlineGames(data.session.access_token),
        ]);
        const profileIdBySeat = linkedProfilesForGame(waiting, result, profileId);
        if (active) {
          verifiedIds.current = new Set(profileIdBySeat.filter((id) => id !== null));
          setLoaded({ status: "ready", result, loggedGameId, remembered, profileIdBySeat });
        }
      } catch (error) {
        if (active) setLoaded({ status: "failed", message: describeError(error) });
      }
    })();
    return () => {
      active = false;
    };
  }, [attempt, linkKey, profileId]);

  const result = loaded.status === "ready" ? loaded.result : null;
  const remembered = loaded.status === "ready" ? loaded.remembered : undefined;
  const linked = loaded.status === "ready" ? loaded.profileIdBySeat : undefined;
  const isAiGame = result ? isAiCrewGame(result) : false;
  const loggedAiGame = isAiGame ? aiCrewGames.find((game) => game.gameId === result?.gameId) : undefined;
  const me = useMemo(() => {
    const known = players.find((player) => player.id === profileId);
    return {
      ...known,
      id: profileId,
      name: known?.name || profile?.player_name || "",
      displayName: known?.displayName || profile?.display_name || undefined,
    };
  }, [players, profile?.display_name, profile?.player_name, profileId]);

  /** The app player in each seat, or null. Friends stay names in an AI crew game. */
  const playerIdBySeat = useMemo<(string | null)[]>(() => {
    if (!result) return [];
    const people = result.players.filter((player) => !player.ai);
    const matched = matchOnlinePlayers({
      seats: result.players,
      me,
      players: isAiGame ? [] : players,
      groupMemberIds: new Set(myGroups.flatMap((group) => group.playerIds ?? [])),
      remembered,
      profileIdBySeat: linked,
      picked,
    });
    if (isAiGame) {
      const mySeat = linked?.includes(profileId)
        ? linked.indexOf(profileId)
        : loggedAiGame?.seat ?? (people.length === 1
          ? people[0]?.seat
          : people.find((player) => matched[player.seat] === profileId)?.seat);
      return result.players.map((player) => (player.seat === mySeat ? profileId : null));
    }
    return matched;
  }, [isAiGame, linked, loggedAiGame, me, myGroups, picked, players, profileId, remembered, result]);

  const mySeat = playerIdBySeat.indexOf(profileId);
  const findPlayer = useCallback(
    (id: string | null | undefined) =>
      id === profileId ? me : players.find((player) => player.id === id),
    [me, players, profileId],
  );
  const askingSeat = !result || isAiGame
    ? null
    : (changingSeat ?? result.players.find(({ seat }) => !playerIdBySeat[seat])?.seat ?? null);
  const everyoneKnown = isAiGame ? mySeat >= 0 : playerIdBySeat.every(Boolean);
  const loggedGameId = loaded.status === "ready" ? loaded.loggedGameId : null;
  const alreadyLogged = Boolean(loggedAiGame || loggedGameId);

  // Home stops asking about a game once it is in.
  useEffect(() => {
    if (result && alreadyLogged) noteOnlineGameAdded(result.gameId);
  }, [alreadyLogged, result]);

  const pasteLink = async () => {
    setClipboardError(null);
    try {
      const pasted = (await readClipboardText()).trim();
      if (pasted) setText(pasted);
      else setClipboardError("There is nothing to paste. Copy the game link first.");
    } catch {
      setClipboardError("The clipboard could not be read. Paste the link into the box.");
    }
  };

  const pickPlayer = (seat: number, playerId: string) => {
    if (linked?.[seat] || linked?.includes(playerId)) return;
    const name = result?.players[seat]?.name ?? "";
    setPicked((current) => ({
      ...Object.fromEntries(Object.entries(current).filter(([, id]) => id !== playerId)),
      [seat]: playerId,
    }));
    setChangingSeat(null);
    setQuery("");
    setSaveError(null);
    void rememberPlayerChoice(profileId, name, playerId);
  };

  const save = async (skipPasscodes = false) => {
    if (!result || !session || saving || !everyoneKnown || mySeat < 0) return;
    setSaving(true);
    setSaveError(null);
    try {
      if (isAiGame) {
        await addAiCrewGame(profileId, mySeat, result);
        router.replace(buildAiCrewGamesRoute(result.gameId));
        return;
      }

      const profileBySeat = playerIdBySeat.flatMap((id, seat) => {
        const player = findPlayer(id);
        // A connected friend may not have reached the local directory yet.
        if (!player && id && linked?.[seat] === id) return [{ id, name: result.players[seat]!.name }];
        return player ? [{ ...player, name: player.name ?? "" }] : [];
      });
      if (!skipPasscodes) {
        const waiting = await listPlayersNeedingPasscode({
          profileId,
          playerIds: profileBySeat.map((player) => player.id),
          verifiedIds: verifiedIds.current,
          groups: myGroups,
        });
        if (waiting.length) {
          setAccessQueue(waiting);
          setAccessError(null);
          setAccessMode("passcode");
          return;
        }
      }
      const outcome = await saveOnlineGame({
        session,
        result,
        profileBySeat,
        verifiedIds: verifiedIds.current,
        groups: myGroups,
      });
      if (outcome.status !== "signed-out") noteOnlineGameAdded(result.gameId);
      if (outcome.status === "already-logged") {
        setLoaded((current) =>
          current.status === "ready" ? { ...current, loggedGameId: outcome.gameId } : current,
        );
      } else if (outcome.status === "saved") {
        router.replace(buildSummaryRoute(outcome.gameId));
      }
    } catch (error) {
      console.error("Saving the online game failed:", error);
      setSaveError(describeError(error));
    } finally {
      setSaving(false);
    }
  };

  const verifyPlayer = async (passcode: string) => {
    const [playerId, ...rest] = accessQueue;
    if (!result || !playerId || accessBusy) return;
    setAccessBusy(true);
    setAccessError(null);
    try {
      if (!(await verifyPlayerForGame({ draftId: result.gameId, profileId: playerId, passcode }))) {
        setAccessError("Incorrect passcode.");
        return;
      }
      verifiedIds.current.add(playerId);
      setAccessQueue(rest);
      if (!rest.length) {
        setAccessMode(null);
        void save(true);
      }
    } catch (error) {
      setAccessError(formatSupabaseConfigError(error));
    } finally {
      setAccessBusy(false);
    }
  };

  const createGuest = async (input: { username: string; passcode: string }) => {
    if (!result || askingSeat === null || accessBusy) return;
    setAccessBusy(true);
    setAccessError(null);
    try {
      const guest = await createGuestProfile(input);
      const verified = await verifyPlayerForGame({
        draftId: result.gameId,
        profileId: guest.id,
        passcode: input.passcode,
      });
      if (verified) verifiedIds.current.add(guest.id);
      upsertRegisteredProfile({
        id: guest.id,
        name: guest.player_name,
        color: guest.favorite_color ?? undefined,
        assignedCardArtIndex: guest.assigned_card_art_index ?? null,
        hasSavedGames: false,
        isGuest: true,
        hasPasscode: true,
      });
      pickPlayer(askingSeat, guest.id);
      setCreatedGuest({ username: guest.player_name, passcode: input.passcode.trim() });
      setAccessMode("guest-created");
    } catch (error) {
      setAccessError(formatSupabaseConfigError(error));
    } finally {
      setAccessBusy(false);
    }
  };

  const seatRows = result
    ? result.players.map((player) => {
        const matched = findPlayer(playerIdBySeat[player.seat]);
        const row = {
          seat: player.seat,
          name: player.name,
          color: player.color,
          prestige: player.finalPrestige,
          won: player.seat === result.winner,
        };
        const ai = describeSeatAi(player);
        if (ai) return { ...row, detail: ai };
        const isMe = player.seat === mySeat;
        const change = concessionAt(result, player.seat);
        const linkedSeat = Boolean(linked?.[player.seat]);
        if (isAiGame) {
          if (change) {
            return {
              ...row,
              name: change.mode === "ai" ? replacementName(result, player.seat) : player.name,
              detail: `${isMe ? "You" : player.name} conceded with ${change.prestige} prestige`,
            };
          }
          return {
            ...row,
            detail: isMe ? "You" : player.aiTurns ? `AI played ${player.aiTurns} of their turns` : "Player",
          };
        }
        const identity = isMe ? "You" : matched ? `${resolvePlayerDisplayName(matched)} in the app`
          : linkedSeat ? "Linked account" : "Choose who this is";
        return {
          ...row,
          detail: change ? `${identity} · Conceded` : identity,
          waiting: !linkedSeat && !matched,
          ...(alreadyLogged || linkedSeat
            ? {}
            : {
                onPress: () => {
                  setQuery("");
                  setChangingSeat(player.seat);
                },
                pressLabel: `${player.name}, ${player.finalPrestige} prestige. Change who this is`,
              }),
        };
      })
    : [];

  const askingName = askingSeat === null ? "" : (result?.players[askingSeat]?.name ?? "");
  const groupMemberIds = new Set(myGroups.flatMap((group) => group.playerIds ?? []));
  const pickerPlayers = askingSeat === null
    ? []
    : [me, ...players.filter((player) => player.id !== profileId)]
        .filter((player) => {
          const seat = playerIdBySeat.indexOf(player.id);
          return seat < 0 || seat === askingSeat;
        })
        .filter((player) => matchesPlayerNameQuery(player, query))
        .sort((a, b) => Number(groupMemberIds.has(b.id)) - Number(groupMemberIds.has(a.id)))
        .slice(0, MAX_PICKER_ROWS);
  const people = result?.players.filter((player) => !player.ai) ?? [];
  const winner = result?.players[result.winner];
  const linkError = text.trim() && !link ? ONLINE_GAME_ERROR_MESSAGES["not-a-link"] : null;
  const notAPlayer = Boolean(result) && !isAiGame && everyoneKnown && mySeat < 0;

  return (
    <PageShell preset="quiet" density="compact">
      <HeroCard
        eyebrow="Online"
        title="Log an online game"
        size="compact"
        headerAction={
          <ActionButton
            title="Back"
            variant="ghost"
            onPress={() => goBackOrReplace(router, buildHomeRoute())}
          />
        }
      />

      <SectionCard title="Game link" plainTitle>
        <View style={styles.stack}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Paste the game link"
            placeholderTextColor={themeColors.text.muted}
            accessibilityLabel="Game link"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            selectTextOnFocus
            style={styles.input}
          />
          <ActionButton
            title="Paste"
            variant={result ? "ghost" : "primary"}
            onPress={() => {
              void pasteLink();
            }}
          />
          {clipboardError ? <Text style={styles.error}>{clipboardError}</Text> : null}
          {linkError ? <Text style={styles.error}>{linkError}</Text> : null}
          {loaded.status === "loading" ? <Text style={styles.body}>Getting the game...</Text> : null}
          {loaded.status === "failed" ? (
            <>
              <Text style={styles.error}>{loaded.message}</Text>
              <ActionButton
                title="Try again"
                variant="secondary"
                onPress={() => setAttempt((current) => current + 1)}
              />
            </>
          ) : null}
        </View>
      </SectionCard>

      {result && winner ? (
        <SectionCard
          title={`${winningName(result)} won with ${winner.points === null ? `${winner.finalPrestige} prestige` : `${winner.points} points`}`}
          subtitle={`${formatShortDate(result.finishedAt)}, ${result.turns.length} turns, ${result.rounds ? `played over ${result.rounds} rounds` : `played to ${result.target}`}`}
          plainTitle
        >
          <View style={styles.stack}>
            <OnlineGameSeats rows={seatRows} />

            {isAiGame && !alreadyLogged && mySeat < 0 ? (
              <View style={styles.stack}>
                <Text style={styles.question}>Which one is you?</Text>
                <View style={styles.choices}>
                  {people.map((player) => (
                    <ActionButton
                      key={player.seat}
                      title={player.name}
                      variant="secondary"
                      onPress={() => pickPlayer(player.seat, profileId)}
                    />
                  ))}
                </View>
              </View>
            ) : null}

            {askingSeat !== null && !alreadyLogged ? (
              <View style={styles.stack}>
                <Text style={styles.question}>Who is {askingName} in the app?</Text>
                <PlayerSearchPicker
                  items={pickerPlayers.map((player) => ({
                    id: player.id,
                    label: resolvePlayerDisplayName(player),
                    badge: player.id === profileId ? "You" : null,
                  }))}
                  query={query}
                  onQueryChange={setQuery}
                  onClearQuery={() => setQuery("")}
                  onSelect={(id) => pickPlayer(askingSeat, id)}
                  selectedIds={[playerIdBySeat[askingSeat] ?? ""].filter(Boolean)}
                  selectionMode="single"
                  placeholder="Search players"
                  emptyText="No players match that search."
                  activeLabel="Chosen"
                  inactiveLabel="Choose"
                  variant="list"
                />
                <ActionButton
                  title="New guest"
                  variant="ghost"
                  onPress={() => {
                    setAccessError(null);
                    setAccessMode("new-guest");
                  }}
                />
              </View>
            ) : null}

            <Text style={styles.body}>
              {isAiGame
                ? "Goes to AI crew games. Doesn't count in rankings."
                : "Goes to game history and counts in rankings."}
            </Text>

            {alreadyLogged ? (
              <>
                <Text style={styles.question}>This game is already logged.</Text>
                <ActionButton
                  title="Open game"
                  onPress={() =>
                    router.replace(
                      loggedGameId ? buildSummaryRoute(loggedGameId) : buildAiCrewGamesRoute(result.gameId),
                    )
                  }
                />
              </>
            ) : (
              <>
                {notAPlayer ? (
                  <Text style={styles.error}>Only someone who played in this game can log it.</Text>
                ) : null}
                {saveError ? <Text style={styles.error}>{saveError}</Text> : null}
                <ActionButton
                  title={saving ? "Saving..." : "Save"}
                  disabled={saving || !everyoneKnown || notAPlayer}
                  onPress={() => {
                    void save();
                  }}
                />
              </>
            )}
          </View>
        </SectionCard>
      ) : null}

      <PlayerAccessModal
        mode={accessMode}
        candidates={[]}
        pendingPlayer={findPlayer(accessQueue[0]) ?? null}
        createdGuest={createdGuest}
        busy={accessBusy}
        error={accessError}
        onClose={() => {
          setAccessMode(null);
          setAccessQueue([]);
          setCreatedGuest(null);
        }}
        onSelectExisting={() => undefined}
        onCreateGuest={(input) => {
          void createGuest(input);
        }}
        onVerify={(passcode) => {
          void verifyPlayer(passcode);
        }}
      />
    </PageShell>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: 12,
  },
  choices: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: themeColors.border.strong,
    borderRadius: 12,
    paddingHorizontal: 12,
    color: themeColors.text.primary,
    backgroundColor: themeColors.surface.tile,
    fontSize: 16,
  },
  body: {
    color: themeColors.text.body,
    fontSize: 14,
    lineHeight: 20,
  },
  question: {
    color: themeColors.text.primary,
    fontSize: 16,
    fontWeight: "700",
  },
  error: {
    color: themePalette.red[300],
    fontSize: 14,
    lineHeight: 20,
  },
});
