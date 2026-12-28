import React, { useMemo, useState } from "react";
import { Image, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ViewStyle } from "react-native";
import { useRouter } from "expo-router";
import { cardExampleName, flightCardById, flightCardThumbnail, getCardExamples, strategyTableSize } from "@moonrakers/analytics-contract";
import { getDefaultAnalyticsRpcClient } from "@/lib/cloud/analytics/types";
import { useLiveAnalyticsQuery } from "@/lib/cloud/analytics/useLiveAnalyticsQuery";

import FlightCoach from "@/components/analytics/coach/FlightCoach";
import CoachPattern from "@/components/analytics/coach/CoachPattern";
import { WIDE_SCREEN_MIN_WIDTH } from "@/components/web/WebAppFrame";
import DeckTimeline from "@/components/analytics/insights/DeckTimeline";
import GameCoach from "@/components/analytics/GameCoach";
import ActionButton from "@/components/ui/ActionButton";
import EmptyStateCard from "@/components/ui/EmptyStateCard";
import SegmentedControl from "@/components/ui/SegmentedControl";
import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import { useResolvedGame } from "@/lib/cloud/useResolvedGame";
import { sortHistoryGames } from "@/lib/history/historyGameOrdering";
import {
  useAuthBootstrapStatus,
  useAuthProfile,
  useAuthSession,
  useGames,
  usePlayers,
  type Game,
} from "@/store/useStore";
import { colors as themeColors } from "@/theme/colors";
import { buildHomeRoute, buildSummaryRoute } from "@/utils/appRoutes";
import { formatDate } from "@/utils/formatters";
import { getWinnerIdFromGame } from "@/utils/gameTotals";

const GAMES_PER_PAGE = 8;

function describeGame(game: Game, nameOf: (id: string) => string | undefined) {
  const players = Array.isArray(game.players) ? game.players : [];
  const winnerId = getWinnerIdFromGame(game);
  const nameFor = (id: string | undefined) =>
    players.find((player) => player.id === id)?.name || nameOf(id ?? "") || "Unknown player";
  return {
    title: game.createdAt ? formatDate(game.createdAt) : "Saved game",
    detail: [
      game.groupName,
      players.map((player) => nameFor(player.id)).join(", "),
    ].filter(Boolean).join(": "),
    winner: winnerId ? `${nameFor(winnerId)} won` : "",
  };
}

/** A computer window gets the game list beside the review. Phones and tablets keep one column. */
export function useWideCoach() {
  const { width } = useWindowDimensions();
  return Platform.OS === "web" && width >= WIDE_SCREEN_MIN_WIDTH;
}

export type GameCoachParams = {
  view?:string;
  size?:string;
  flightTurn?: string;
  chartStep?: string;
  stat?: string;
  gameId?: string | string[];
  turn?: string;
  event?: string;
  card?: string;
};

export default function GameCoachView({ params = {} }: { params?: GameCoachParams }) {
  const router = useRouter();
  const wide = useWideCoach();
  const routeGameId = Array.isArray(params.gameId) ? params.gameId[0] : params.gameId;
  const requestedSize = strategyTableSize(params.size);
  const historySize = params.view==="strategy" && !routeGameId ? requestedSize : null;
  const rawGames = useGames();
  const rawPlayers = usePlayers();
  const bootstrapStatus = useAuthBootstrapStatus();
  const profileId = useAuthProfile()?.id;
  const sessionId = useAuthSession()?.user?.id;

  const games = useMemo<Game[]>(
    () => sortHistoryGames(Array.isArray(rawGames) ? rawGames : [], { sort: "newest", tableSize: historySize }),
    [rawGames, historySize],
  );
  const players = useMemo(() => (Array.isArray(rawPlayers) ? rawPlayers : []), [rawPlayers]);
  const patternPlayers = useMemo(
    () => players.map((player) => ({
      id: player.id,
      name: player.name || "Unknown player",
      color: player.color,
    })),
    [players],
  );
  const nameOf = (id: string) => players.find((player) => player.id === id)?.name;

  const [pickedGameId, setPickedGameId] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [visibleCount, setVisibleCount] = useState(GAMES_PER_PAGE);

  const [mode,setMode]=useState<"scores"|"strategy">(params.view==="strategy"?"strategy":"scores");
  const fromCharts=params.view==="strategy" && !routeGameId && !pickedGameId && Boolean(sessionId);
  const entryKey=["coach-recorded-game",sessionId,requestedSize ?? "all"].join("/");
  const recorded=useLiveAnalyticsQuery({enabled:fromCharts,queryKey:entryKey,load:async()=>{
    const examples=await getCardExamples(await getDefaultAnalyticsRpcClient(),requestedSize,false);
    return examples.find(example=>example.own)?.gameId ?? null;
  }});
  const findingGame=fromCharts && (recorded.queryKey!==entryKey || (recorded.lastSuccessAt==null && !recorded.error));
  const recordedId=fromCharts && recorded.queryKey===entryKey ? recorded.payload : null;
  const gameId = pickedGameId ?? routeGameId ?? recordedId ?? (findingGame ? undefined : games[0]?.id);
  const resolved = useResolvedGame<Game>(gameId);
  const requestedTurn = routeGameId === gameId && /^\d{1,4}$/.test(params.flightTurn ?? "") ? Number(params.flightTurn) : 0;
  const chartStep = requestedTurn > 0 && /^\d{1,4}$/.test(params.chartStep ?? "") ? Number(params.chartStep) : undefined;
  const game = resolved.game;
  const index = games.findIndex((entry) => entry.id === gameId);
  const newer = index > 0 ? games[index - 1] : undefined;
  const older = index >= 0 ? games[index + 1] : undefined;
  const loading = findingGame || bootstrapStatus === "loading" || resolved.status === "loading";
  const emptySize = Boolean(historySize && sessionId && !gameId && !loading);
  const requestedExample = Boolean(routeGameId && routeGameId === gameId && params.event !== undefined);
  const exampleKey = ["coach-card", sessionId, gameId, params.event, params.turn, params.card].join("/");
  const lookup = useLiveAnalyticsQuery({
    enabled: Boolean(sessionId && requestedExample), queryKey: exampleKey,
    load: async () => {
      const matches = await getCardExamples(await getDefaultAnalyticsRpcClient(), null, false, routeGameId, Number(params.event));
      return matches.find(entry => entry.gameId === routeGameId && entry.turn === Number(params.turn) &&
        entry.event === Number(params.event) && entry.card === params.card) ?? null;
    },
  });
  const example = requestedExample && sessionId && lookup.queryKey === exampleKey ? lookup.payload : null;
  const card = example && flightCardById.get(example.card);

  const notices = (
    <>
      {requestedTurn > 0 && game && (
        <SectionCard title={"Recorded Table turn " + requestedTurn} plainTitle>
          <Text>{chartStep ? "The score chart opens at this turn." : "This turn has no matching score-chart point."}</Text>
        </SectionCard>
      )}
      {requestedExample && <SectionCard title={example ? "Recorded turn " + example.turn : "Recorded card example"} plainTitle>
        {example ? <View style={styles.example}>
          {card && <Image source={{uri:flightCardThumbnail(card.art)}} style={styles.exampleArt} resizeMode="contain" accessibilityLabel={card.name} />}
          <View style={styles.action}><Text variant="sectionTitle">{cardExampleName(example)}</Text>
            <Text>{example.action} · {example.own ? "Your action" : "Another player at your table"}</Text>
            {example.mission && <Text variant="caption">Mission on this turn · {example.mission} · {example.outcome === "success" ? "Succeeded" : "Failed"}</Text>}
          </View></View> : <Text>{lookup.error ? "Recorded examples could not be loaded." :
            lookup.lastSuccessAt != null || !sessionId ? "This recorded card turn is unavailable." : "Loading the recorded turn."}</Text>}
      </SectionCard>}
    </>
  );
  const picker = (
    <>
      {emptySize ? (
        <SectionCard title="No matching game" plainTitle>
          <Text>No saved {historySize}-player game is available to review.</Text>
          <ActionButton title="Review all table sizes" variant="ghost" onPress={() => router.replace({
            pathname:"/game-coach",params:{view:"strategy"},
          })}/>
        </SectionCard>
      ) : !game ? (
        <SectionCard title={loading ? "Loading games" : mode==="strategy" && gameId ? "Game scorecard" : "No game to coach"} plainTitle>
          <EmptyStateCard
            message={
              loading
                ? "Fetching your saved games."
                : gameId
                  ? mode==="strategy" ? "The scorecard for this Table game is unavailable." : "That saved game could not be found."
                  : "You have no saved games yet."
            }
            hint={loading || gameId ? undefined : "Track a game and its coach will be here when it ends."}
            actionLabel={loading || gameId ? undefined : "Start a game"}
            onAction={loading || gameId ? undefined : () => router.push(buildHomeRoute())}
          />
        </SectionCard>
      ) : (
        <SectionCard title="Game" plainTitle subtitle={index >= 0 ? `${index + 1} of ${games.length}, newest first` : undefined}>
          {/* The open list already marks this game. */}
          {wide && index >= 0 && index < visibleCount ? null : <GameRow {...describeGame(game, nameOf)} selected />}
          <View style={styles.actions}>
            <ActionButton
              title="Newer"
              variant="ghost"
              disabled={!newer}
              onPress={() => { if (newer) setPickedGameId(newer.id); }}
              style={styles.action}
            />
            <ActionButton
              title="Older"
              variant="ghost"
              disabled={!older}
              onPress={() => { if (older) setPickedGameId(older.id); }}
              style={styles.action}
            />
            {wide ? null : <ActionButton
              title={choosing ? "Close" : "Browse"}
              variant="secondary"
              onPress={() => setChoosing(!choosing)}
              style={styles.action}
            />}
          </View>
          <SegmentedControl items={[{key:"scores",label:"Score review"},{key:"strategy",label:"Strategy review"}]}
            value={mode} onChange={setMode}/>
          {choosing || wide ? (
            <View style={styles.list}>
              {games.slice(0, visibleCount).map((entry) => (
                <GameRow
                  key={entry.id}
                  {...describeGame(entry, nameOf)}
                  selected={entry.id === gameId}
                  onPress={() => {
                    setPickedGameId(entry.id);
                    setChoosing(false);
                  }}
                />
              ))}
              {visibleCount < games.length ? (
                <ActionButton
                  title="Show more games"
                  variant="ghost"
                  onPress={() => setVisibleCount(visibleCount + GAMES_PER_PAGE)}
                />
              ) : null}
            </View>
          ) : null}
        </SectionCard>
      )}

    </>
  );
  const timeline = emptySize ? null : <DeckTimeline gameId={gameId} turn={requestedTurn || undefined} />;
  const review = (
    <>
      {mode === "strategy" || wide ? timeline : null}
      {game ? <GameCoach key={game.id + "/" + (example?.event ?? requestedTurn)} game={game} initialTurn={example?.chartTurn ?? chartStep} strategyOnly={mode==="strategy"} wide={wide} /> : !loading && !emptySize && <FlightCoach gameId={gameId} size={requestedSize ?? undefined} strategyOnly={mode==="strategy"} />}
      {mode === "strategy" || wide ? null : timeline}
    </>
  );
  const more = (
    <>
      {game ? (
        <ActionButton
          title="Full game summary"
          variant="ghost"
          onPress={() => router.push(buildSummaryRoute(game.id))}
        />
      ) : null}

      {!emptySize && <CoachPattern
        games={games}
        players={patternPlayers}
        signedInPlayerId={profileId ?? sessionId}
      />}
    </>
  );

  if (wide) {
    return (
      <View style={styles.wide}>
        <ScrollView style={[styles.rail, stickyRail]} contentContainerStyle={styles.railContent}>
          {picker}
          {more}
        </ScrollView>
        <View style={styles.main}>
          {notices}
          {review}
        </View>
      </View>
    );
  }
  return (
    <>
      {notices}
      {picker}
      {review}
      {more}
    </>
  );
}

function GameRow({
  detail,
  onPress,
  selected = false,
  title,
  winner,
}: {
  detail: string;
  onPress?: () => void;
  selected?: boolean;
  title: string;
  winner: string;
}) {
  const body = (
    <>
      <View style={styles.gameTop}>
        <Text style={styles.gameTitle}>{title}</Text>
        <Text style={styles.gameWinner}>{winner}</Text>
      </View>
      <Text variant="caption">{detail}</Text>
    </>
  );
  if (!onPress) return <View style={[styles.game, styles.gameSelected]}>{body}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[title, detail, winner].filter(Boolean).join(". ")}
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.game,
        selected && styles.gameSelected,
        pressed && styles.gamePressed,
      ]}
    >
      {body}
    </Pressable>
  );
}

// React Native has no type for these browser-only values. The rail is only used on the web.
const stickyRail = { position: "sticky", top: 16, maxHeight: "calc(100vh - 32px)" } as unknown as ViewStyle;

const styles = StyleSheet.create({
  wide: { flexDirection: "row", alignItems: "flex-start", gap: 18 },
  rail: { width: 330, flexGrow: 0, flexShrink: 0 },
  railContent: { gap: 14 },
  main: { flex: 1, minWidth: 0, gap: 16 },
  example: { flexDirection: "row", gap: 10, alignItems: "center" },
  exampleArt: { width: 70, height: 88 },
  actions: {
    flexDirection: "row",
    gap: 8,
  },
  action: {
    flex: 1,
    minWidth: 0,
  },
  list: {
    gap: 8,
  },
  game: {
    minHeight: 44,
    gap: 2,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: themeColors.border.tile,
    backgroundColor: themeColors.surface.tile,
  },
  gameSelected: {
    borderColor: themeColors.border.brand,
    backgroundColor: themeColors.interaction.selected,
  },
  gamePressed: {
    opacity: 0.8,
  },
  gameTop: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    columnGap: 12,
  },
  gameTitle: {
    color: themeColors.text.primary,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
  },
  gameWinner: {
    color: themeColors.text.brand,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "700",
  },
});
