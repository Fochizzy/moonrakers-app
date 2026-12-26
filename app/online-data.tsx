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
  | { status: "failed"; message: string }
  | { status: "ready"; games: OnlineDataGame[] };

const getWinner = (game: OnlineDataGame) =>
  game.winner >= 0 && game.winner === game.mySeat
    ? "You won"
    : `${game.seats[game.winner]?.name ?? "Unknown player"} won`;

/** What only an online game knows. No rating, ranking or stat ever reads it. */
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
        if (active) setLoaded({ status: "ready", games });
      })
      .catch((error) => {
        if (active) setLoaded({ status: "failed", message: formatSupabaseConfigError(error) });
      });
    return () => {
      active = false;
    };
  }, [profileId]);

  const games = useMemo(() => (loaded.status === "ready" ? loaded.games : []), [loaded]);
  const game = games.find((entry) => entry.gameId === gameId);
  const shown = useMemo(() => (game ? [game] : games), [game, games]);

  return (
    <PageShell preset="quiet" density="compact">
      <HeroCard
        eyebrow="Online"
        title={game ? getWinner(game) : "Online game data"}
        subtitle={
          game
            ? `${formatShortDate(game.finishedAt)}, ${game.seats.map((seat) => seat.name).join(", ")}`
            : games.length
              ? `From ${games.length === 1 ? "1 online game" : `${games.length} online games`}. Rankings don't use it.`
              : undefined
        }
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

      {game ? <WatchReplayButton log={game.log} /> : null}

      {!games.length ? (
        <SectionCard>
          <Text style={styles.body}>
            {loaded.status === "failed"
              ? loaded.message
              : loaded.status === "ready"
                ? "No online games with this data yet."
                : "Getting your online games..."}
          </Text>
        </SectionCard>
      ) : (
        <OnlineDataSections key={game?.gameId ?? "all"} games={shown} friends />
      )}

      {games.length && !game ? (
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
