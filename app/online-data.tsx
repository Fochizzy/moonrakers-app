import React, { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

import OnlineDataSections from "@/components/online-data/OnlineDataSections";
import WatchReplayButton from "@/components/online-data/WatchReplayButton";
import ActionButton from "@/components/ui/ActionButton";
import HeroCard from "@/components/ui/HeroCard";
import PageShell from "@/components/ui/PageShell";
import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import { goBackOrReplace } from "@/lib/navigation/backNavigation";
import { loadOnlineDataGames } from "@/lib/online-data/onlineGameLogs";
import type { OnlineDataGame } from "@/lib/online-data/onlineGameStats";
import { formatSupabaseConfigError } from "@/lib/supabase";
import { useAuthSession } from "@/store/useStore";
import { colors as themeColors } from "@/theme/colors";
import { buildHomeRoute, buildOnlineDataRoute } from "@/utils/appRoutes";
import { formatShortDate } from "@/utils/formatters";

type Loaded =
  | { status: "loading" }
  | { status: "failed"; profileId: string; message: string }
  | { status: "ready"; profileId: string; games: OnlineDataGame[] };

function getWinner(game: OnlineDataGame) {
  if (!game.seats[game.winner]) return "No recorded winner";
  return game.winner === game.mySeat ? "You won" : game.seats[game.winner]!.name + " won";
}

/** The card guide and the signed-in participant's saved online games. */
export default function OnlineDataScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ gameId?: string | string[] }>();
  const gameId = (Array.isArray(params.gameId) ? params.gameId[0] : params.gameId) ?? "";
  const profileId = useAuthSession()?.user?.id ?? "";
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });

  useEffect(() => {
    let active = true;
    setLoaded({ status: "loading" });
    if (!profileId) return undefined;
    loadOnlineDataGames(profileId)
      .then((games) => {
        if (active) setLoaded({ status: "ready", profileId, games });
      })
      .catch((error) => {
        if (active) setLoaded({ status: "failed", profileId, message: formatSupabaseConfigError(error) });
      });
    return () => {
      active = false;
    };
  }, [profileId]);

  const ready = loaded.status === "ready" && loaded.profileId === profileId;
  const games = useMemo(() => (ready ? loaded.games : []), [ready, loaded]);
  const game = games.find((entry) => entry.gameId === gameId);
  const shown = useMemo(() => (gameId ? (game ? [game] : []) : games), [gameId, game, games]);
  const error = loaded.status === "failed" && loaded.profileId === profileId ? loaded.message : "";

  return (
    <PageShell preset="quiet" density="compact">
      <HeroCard
        eyebrow="Online"
        title={game ? getWinner(game) : "Online game data"}
        subtitle={
          game
            ? `${formatShortDate(game.finishedAt)}, ${game.seats.map((seat) => seat.name).join(", ")}`
            : error || (!profileId ? "Sign in to see your game records alongside the card guide."
              : !ready ? "Loading your game records…"
              : gameId ? "No saved log is available for this game."
              : games.length ? `Cards and results from ${games.length} saved online game${games.length === 1 ? "" : "s"}.`
              : "Your card guide is ready. Game statistics appear here when you save an online game with a log.")
        }
        size="compact"
        headerAction={
          <ActionButton
            title={gameId ? "All games" : "Back"}
            variant="ghost"
            onPress={() =>
              gameId ? router.setParams({ gameId: "" }) : goBackOrReplace(router, buildHomeRoute())
            }
          />
        }
      />

      {game ? <WatchReplayButton log={game.log} /> : null}

      <OnlineDataSections key={profileId + "/" + gameId} games={shown} friends
        profileId={profileId} gameId={gameId || undefined} historyLoaded={ready} />

      {games.length > 0 && <SectionCard title="Flight decisions" plainTitle>
        <ActionButton title={game ? "Review this game’s decisions" : "Explore turn stops and mission shortfalls"} variant="ghost"
          onPress={()=>game ? router.push({pathname:"/game-coach",params:{gameId:game.gameId}}) : router.push({pathname:"/flight-statistics",params:{stat:"turnStops"}})} />
      </SectionCard>}
      {games.length > 0 && !gameId ? (
        <SectionCard title="Games" plainTitle>
          {games.map((entry) => (
            <Pressable
              key={entry.gameId}
              accessibilityRole="button"
              onPress={() => router.setParams(buildOnlineDataRoute(entry.gameId).params ?? {})}
              style={({ pressed }) => [styles.gameRow, pressed && styles.pressed]}
            >
              <View style={styles.copy}>
                <Text style={styles.name}>{getWinner(entry)}</Text>
                <Text style={styles.body}>{entry.seats.map((seat) => seat.name).join(", ")}</Text>
              </View>
              <Text style={styles.detail}>{formatShortDate(entry.finishedAt)}</Text>
            </Pressable>
          ))}
        </SectionCard>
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
});
