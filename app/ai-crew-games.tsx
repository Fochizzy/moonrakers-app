import React, { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

import OnlineDataSections from "@/components/online-data/OnlineDataSections";
import WatchReplayButton from "@/components/online-data/WatchReplayButton";
import { Coaching, DeckReview, GameDeckGrades } from "@/components/online-game/AiCrewDecks";
import OnlineGameSeats from "@/components/online-game/OnlineGameSeats";
import ActionButton from "@/components/ui/ActionButton";
import HeroCard from "@/components/ui/HeroCard";
import PageShell from "@/components/ui/PageShell";
import SectionCard from "@/components/ui/SectionCard";
import SegmentedControl from "@/components/ui/SegmentedControl";
import Text from "@/components/ui/Text";
import { addDeckGrades, type AiCrewDeckGame } from "@/lib/ai-crew-games/aiCrewDecks";
import {
  AiCrewGamesUnavailableError,
  listAiCrewDataGames,
  listAiCrewDeckGames,
  loadAiCrewGame,
} from "@/lib/ai-crew-games/aiCrewGames";
import { removeAiCrewGame, useAiCrewGames } from "@/lib/ai-crew-games/aiCrewGamesStore";
import {
  AI_CREW_LEVEL_LABELS,
  buildAiCrewRecord,
  concessionAt,
  didYouWin,
  replacementName,
  winningName,
  describeAiCrewTurn,
  describeSeatAi,
  getAiCrewLevel,
  getSeatAiLevel,
  getYourFinish,
  rankSeats,
  toAiCrewDataGame,
  type AiCrewGameSummary,
} from "@/lib/ai-crew-games/aiCrewRecord";
import { goBackOrReplace } from "@/lib/navigation/backNavigation";
import type { OnlineDataGame } from "@/lib/online-data/onlineGameStats";
import type { OnlineGameResult } from "@/lib/online-game/onlineGameResult";
import { formatSupabaseConfigError } from "@/lib/supabase";
import { useAuthSession } from "@/store/useStore";
import { colors as themeColors, palette as themePalette } from "@/theme/colors";
import { buildAiCrewGamesRoute, buildHomeRoute } from "@/utils/appRoutes";
import { formatShortDate } from "@/utils/formatters";

const ORDINALS = ["", "1st", "2nd", "3rd", "4th", "5th"];

const describeError = (error: unknown) =>
  error instanceof AiCrewGamesUnavailableError ? error.message : formatSupabaseConfigError(error);

const countGames = (count: number) => `${count} ${count === 1 ? "game" : "games"}`;
const countTurns = (count: number) => `${count} ${count === 1 ? "turn" : "turns"}`;
const countWins = (count: number) => `${count} ${count === 1 ? "win" : "wins"}`;

function describeFinish(game: AiCrewGameSummary) {
  const concession = concessionAt(game, game.seat);
  if (concession) return `You conceded after ${countTurns(concession.turnsPlayed)} with ${concession.prestige} prestige`;
  return `You finished ${ORDINALS[getYourFinish(game) ?? 0] ?? ""} of ${game.players.length}`;
}

/** Who else was at the table, with each AI crew's level. */
function describeTable(game: AiCrewGameSummary) {
  return game.players
    .filter((player) => player.seat !== game.seat)
    .map((player) => {
      const level = getSeatAiLevel(player);
      return level ? `${player.name} (AI, ${AI_CREW_LEVEL_LABELS[level].toLowerCase()})` : player.name;
    })
    .join(", ");
}

/** "Prestige: You 12, Bot 15", from first to last. */
function describeScores(game: AiCrewGameSummary) {
  const scores = rankSeats(game).map((player) =>
    `${player.seat === game.seat ? "You" : player.name} ${player.finalPrestige}`);
  return `Prestige: ${scores.join(", ")}`;
}

function GameDetail({ game, profileId }: { game: AiCrewGameSummary; profileId: string }) {
  const router = useRouter();
  const [result, setResult] = useState<OnlineGameResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const log = result?.log;
  const dataGames = useMemo(() => (log ? [toAiCrewDataGame(game, log, true)] : []), [game, log]);

  useEffect(() => {
    let active = true;
    setResult(null);
    setError(null);
    loadAiCrewGame(profileId, game.gameId)
      .then((loaded) => {
        if (!active) return;
        if (loaded) setResult(loaded.result);
        else setError("This game is no longer saved.");
      })
      .catch((loadError) => {
        if (active) setError(describeError(loadError));
      });
    return () => {
      active = false;
    };
  }, [game.gameId, profileId]);

  const deleteGame = async () => {
    setDeleting(true);
    try {
      await removeAiCrewGame(profileId, game.gameId);
      router.setParams({ gameId: "" });
    } catch (deleteError) {
      setDeleting(false);
      Alert.alert("Couldn't delete game", describeError(deleteError));
    }
  };

  return (
    <>
      <SectionCard
        title={`${winningName(game)} won`}
        subtitle={`${formatShortDate(game.finishedAt)}, ${describeFinish(game).toLowerCase()}`}
        plainTitle
      >
        <OnlineGameSeats
          rows={rankSeats(game).map((player) => {
            const change = concessionAt(game, player.seat);
            const replaced = change?.mode === "ai";
            const who = player.seat === game.seat ? "You" : player.name;
            return {
              seat: player.seat,
              name: replaced ? replacementName(game, player.seat) : player.name,
              color: player.color,
              prestige: player.finalPrestige,
              won: player.seat === game.winner,
              detail: change
                ? `${who} conceded after ${countTurns(change.turnsPlayed)} with ${change.prestige} prestige`
                : describeSeatAi(player) ?? [
                    player.seat === game.seat ? "You" : "Player",
                    ...(player.aiTurns ? [`AI played ${countTurns(player.aiTurns)}`] : []),
                  ].join(", "),
            };
          })}
        />
      </SectionCard>

      <WatchReplayButton log={log} />

      {result ? <GameDeckGrades game={game} result={result} /> : null}

      {dataGames.length ? <OnlineDataSections games={dataGames} /> : null}

      <SectionCard title="Turns" plainTitle>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {!error && !result ? <Text style={styles.body}>Getting the turns...</Text> : null}
        {result?.turns.map((turn) => {
          const line = describeAiCrewTurn(turn, result.players, result.concessions);
          return (
            <View key={turn.n} style={styles.turn}>
              <Text style={styles.turnNumber}>{turn.n}</Text>
              <View style={styles.copy}>
                <Text style={styles.name}>{line.title}</Text>
                <Text style={styles.body}>{line.action}</Text>
                <Text style={styles.detail}>{line.changes}</Text>
              </View>
            </View>
          );
        })}
      </SectionCard>

      <ActionButton
        title={deleting ? "Deleting..." : "Delete game"}
        variant="danger"
        disabled={deleting}
        onPress={() =>
          Alert.alert("Delete this game?", "It will be gone from your AI crew games for good.", [
            { text: "Cancel", style: "cancel" },
            {
              text: "Delete",
              style: "destructive",
              onPress: () => {
                void deleteGame();
              },
            },
          ])
        }
      />
    </>
  );
}

/** Missions, assists and cards over all AI crew games. */
function AllGamesData({ games, profileId }: { games: AiCrewGameSummary[]; profileId: string }) {
  const [found, setFound] = useState<OnlineDataGame[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    listAiCrewDataGames(profileId, games)
      .then((loaded) => {
        if (active) setFound(loaded);
      })
      .catch((loadError) => {
        if (active) setError(describeError(loadError));
      });
    return () => {
      active = false;
    };
  }, [games, profileId]);

  if (found?.length) return <OnlineDataSections games={found} />;
  return (
    <SectionCard>
      <Text style={styles.body}>
        {error ?? (found ? "Your saved games don't have this yet. New ones will." : "Getting your games...")}
      </Text>
    </SectionCard>
  );
}

/** Deck grades or coaching over all AI crew games. */
function AllGamesDecks({ games, profileId, view }: {
  games: AiCrewGameSummary[];
  profileId: string;
  view: "decks" | "coaching";
}) {
  const router = useRouter();
  const [found, setFound] = useState<AiCrewDeckGame[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    listAiCrewDeckGames(profileId, games)
      .then((loaded) => addDeckGrades(loaded))
      .then((graded) => {
        if (active) setFound(graded);
      })
      .catch((loadError) => {
        if (active) setError(describeError(loadError));
      });
    return () => {
      active = false;
    };
  }, [games, profileId]);

  if (!found) {
    return (
      <SectionCard>
        <Text style={styles.body}>{error ?? "Getting your decks..."}</Text>
      </SectionCard>
    );
  }
  if (view === "coaching") return <Coaching games={found} />;
  return (
    <DeckReview
      games={found}
      onOpen={(gameId) => router.setParams(buildAiCrewGamesRoute(gameId).params ?? {})}
    />
  );
}

const VIEWS = [
  { key: "games", label: "Games" },
  { key: "decks", label: "Deck grades" },
  { key: "coaching", label: "Coaching" },
  { key: "data", label: "Missions and cards" },
] as const;

/** Games with AI crew, on their own. No rating or stat ever reads them. */
export default function AiCrewGamesScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ gameId?: string | string[] }>();
  const gameId = (Array.isArray(params.gameId) ? params.gameId[0] : params.gameId) ?? "";
  const profileId = useAuthSession()?.user?.id ?? "";
  const { games, status, error } = useAiCrewGames();
  const game = games.find((entry) => entry.gameId === gameId);
  const record = buildAiCrewRecord(games);
  const [view, setView] = useState<(typeof VIEWS)[number]["key"]>("games");

  return (
    <PageShell preset="quiet" density="compact">
      <HeroCard
        eyebrow="Online"
        title="AI crew games"
        subtitle={games.length ? "These don't count in rankings." : undefined}
        size="compact"
        headerAction={
          <ActionButton
            title={game ? "All games" : "Back"}
            variant="ghost"
            onPress={() =>
              game ? router.setParams({ gameId: "" }) : goBackOrReplace(router, buildHomeRoute())
            }
          />
        }
      />

      {!games.length ? (
        <SectionCard>
          <Text style={styles.body}>
            {status === "failed"
              ? describeError(error)
              : status === "ready"
                ? "You have no AI crew games."
                : "Getting your games..."}
          </Text>
        </SectionCard>
      ) : null}

      {game ? <GameDetail key={game.gameId} game={game} profileId={profileId} /> : null}

      {games.length && !game ? (
        <SegmentedControl items={VIEWS} value={view} onChange={setView} />
      ) : null}

      {games.length && !game && view === "data" ? (
        <AllGamesData games={games} profileId={profileId} />
      ) : null}

      {games.length && !game && (view === "decks" || view === "coaching") ? (
        <AllGamesDecks games={games} profileId={profileId} view={view} />
      ) : null}

      {games.length && !game && view === "games" ? (
        <>
          <SectionCard title={`${countWins(record.wins)} in ${countGames(record.games)}`} plainTitle>
            {record.levels.map((line) => (
              <View key={line.level} style={styles.recordRow}>
                <Text style={styles.name}>{line.label}</Text>
                <Text style={styles.body}>
                  {countWins(line.wins)} in {countGames(line.games)}
                </Text>
              </View>
            ))}
          </SectionCard>

          <SectionCard title="Games" plainTitle>
            {games.map((entry) => (
              <Pressable
                key={entry.id}
                accessibilityRole="button"
                onPress={() => router.setParams(buildAiCrewGamesRoute(entry.gameId).params ?? {})}
                style={({ pressed }) => [styles.gameRow, pressed && styles.pressed]}
              >
                <View style={styles.copy}>
                  <Text style={styles.name}>
                    {didYouWin(entry)
                      ? "You won"
                      : `${winningName(entry)} won`}
                  </Text>
                  <Text style={styles.body}>
                    {didYouWin(entry) ? "" : `${describeFinish(entry)}. `}
                    Against {describeTable(entry)}
                  </Text>
                  <Text style={styles.detail}>{describeScores(entry)}</Text>
                </View>
                <View style={styles.meta}>
                  <Text style={styles.detail}>{formatShortDate(entry.finishedAt)}</Text>
                  <Text style={styles.detail}>{AI_CREW_LEVEL_LABELS[getAiCrewLevel(entry.players)]}</Text>
                </View>
              </Pressable>
            ))}
          </SectionCard>
        </>
      ) : null}
    </PageShell>
  );
}

const styles = StyleSheet.create({
  copy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  name: {
    color: themeColors.text.primary,
    fontSize: 16,
    fontWeight: "700",
  },
  body: {
    color: themeColors.text.body,
    fontSize: 14,
    lineHeight: 20,
  },
  detail: {
    color: themeColors.text.secondary,
    fontSize: 13,
  },
  error: {
    color: themePalette.red[300],
    fontSize: 14,
    lineHeight: 20,
  },
  recordRow: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  gameRow: {
    minHeight: 60,
    flexDirection: "row",
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: themeColors.border.subtle,
  },
  pressed: {
    opacity: 0.7,
  },
  meta: {
    alignItems: "flex-end",
    gap: 2,
  },
  turn: {
    flexDirection: "row",
    gap: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: themeColors.border.subtle,
  },
  turnNumber: {
    minWidth: 24,
    color: themeColors.text.secondary,
    fontSize: 14,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
});
