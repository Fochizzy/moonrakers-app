import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";

import AnalyticsStateSection from "@/components/analytics/AnalyticsStateSection";
import PlayerCardIcon from "@/components/player/PlayerCardIcon";
import RankBadge from "@/components/RankBadge";
import DefinitionRichText from "@/components/ui/DefinitionRichText";
import Text from "@/components/ui/Text";
import type {
  EloLeaderboardRow,
  EloScreenParams,
  EloScreenPayload,
} from "@/lib/cloud/analytics/types";
import { useLiveAnalyticsQuery } from "@/lib/cloud/analytics/useLiveAnalyticsQuery";
import { formatSupabaseConfigError } from "@/lib/supabase";
import { useStore } from "@/store/useStore";
import { buildAnalyticsFreshnessPresentation } from "@/utils/analyticsFreshness";
import { buildPlayerProfileRoute } from "@/utils/appRoutes";
import { resolveCurrentPortraitAppearance } from "@/utils/playerPortraitCatalog";
import {
  ALL_TIME_PERIOD_KEY,
  STARTING_ELO,
  buildEloPeriods,
  formatElo,
} from "@/utils/ratingDisplay";
import { useAnalyticsRecovery } from "@/utils/useAnalyticsRecovery";
import { getInitials, n, normalizeId, normalizeName, sortLabel } from "./homeUtils";
import type { EnrichedPlayer, SortMetric } from "./homeTypes";

import { colors as themeColors, palette as themePalette } from '@/theme/colors';
function LeaderboardSkeleton() {
  return (
    <>
      {[0, 1, 2].map((i) => (
        <View key={i} style={[styles.lbCard, styles.skeletonCard]}>
          <View style={styles.playerRow}>
            <View style={styles.skeletonAvatar} />
            <View style={styles.lbPlayerInfo}>
              <View style={[styles.skeletonLine, { width: "55%" }]} />
              <View
                style={[styles.skeletonLine, { width: "75%", marginTop: 6, opacity: 0.5 }]}
              />
            </View>
            <View style={styles.skeletonBadge} />
          </View>
          <View style={[styles.skeletonLine, { width: "65%", marginTop: 2 }]} />
        </View>
      ))}
    </>
  );
}

export function HomeLeaderboardTab({
  profileId,
  fetchEloScreen,
}: {
  profileId: string | null;
  fetchEloScreen: (params: EloScreenParams) => Promise<EloScreenPayload>;
}) {
  const router = useRouter();
  const players = useStore((state) => (Array.isArray(state?.players) ? state.players : []));
  const games = useStore((state) => (Array.isArray(state?.games) ? state.games : []));
  const authProfile = useStore((state) => state.authProfile);
  const [sortBy, setSortBy] = useState<SortMetric>("elo");
  const [periodKey, setPeriodKey] = useState<string>(ALL_TIME_PERIOD_KEY);
  const [focusedOption, setFocusedOption] = useState<string | null>(null);
  const leaderboardQuery = useLiveAnalyticsQuery({
    enabled: Boolean(profileId),
    queryKey: `home-leaderboard:${profileId || "anon"}:${sortBy}`,
    load: () =>
      fetchEloScreen({
        profileId: String(profileId ?? "").trim(),
        focusPlayerId: null,
        opponentId: null,
        sortKey: sortBy,
      }),
  });
  const loading = leaderboardQuery.loading;
  const error = useMemo(() => {
    const nextError = leaderboardQuery.error;
    return nextError !== null
      ? formatSupabaseConfigError(nextError) || "Failed to load leaderboard data."
      : null;
  }, [leaderboardQuery.error]);
  const freshness = useMemo(
    () =>
      buildAnalyticsFreshnessPresentation({
        error,
        isStale: leaderboardQuery.isStale,
        lastSuccessAt: leaderboardQuery.lastSuccessAt,
        refresh: leaderboardQuery.refresh,
        retryLabel: "Retry leaderboard",
        staleEntityLabel: "leaderboard payload",
        staleMessage: leaderboardQuery.staleMessage,
      }),
    [
      error,
      leaderboardQuery.isStale,
      leaderboardQuery.lastSuccessAt,
      leaderboardQuery.refresh,
      leaderboardQuery.staleMessage,
    ],
  );
  const periods = useMemo(
    () => buildEloPeriods(leaderboardQuery.payload?.quarterlyLeaderboards),
    [leaderboardQuery.payload?.quarterlyLeaderboards],
  );
  const activePeriodKey = periods.some((period) => period.key === periodKey)
    ? periodKey
    : ALL_TIME_PERIOD_KEY;
  const sorted = useMemo<EnrichedPlayer[]>(() => {
    const payload = leaderboardQuery.payload;
    const quarter =
      activePeriodKey === ALL_TIME_PERIOD_KEY
        ? null
        : (payload?.quarterlyLeaderboards ?? []).find((entry) => entry.key === activePeriodKey);
    const source = quarter ? quarter.rows : payload?.leaderboardRows;
    // Older payload rows carried `id` instead of `playerId`; keep reading both.
    const rows: Array<EloLeaderboardRow & { id?: string }> = Array.isArray(source) ? source : [];
    const roster = new Map(players.map((player) => [normalizeId(player.id), player]));

    // Players with no rated games only carry the starting rating; keep them off the board.
    return rows
      .filter((row) => n(row?.gamesPlayed) > 0)
      .map((row) => {
        const id = normalizeId(row.playerId ?? row.id);
        const name = normalizeName(row.name) || "Unknown";
        const signedInAppearance = authProfile && id === normalizeId(authProfile.id)
          ? { color: authProfile.favorite_color, assignedCardArtIndex: authProfile.assigned_card_art_index }
          : null;
        const appearance = resolveCurrentPortraitAppearance(row, roster.get(id));
        return {
          id,
          name,
          ...resolveCurrentPortraitAppearance(appearance, signedInAppearance),
          initials: getInitials(name),
          elo: Number.isFinite(Number(row.currentElo)) ? n(row.currentElo) : STARTING_ELO,
          peakElo: Number.isFinite(Number(row.peakElo)) ? n(row.peakElo) : undefined,
          wins: n(row.wins),
          gamesPlayed: n(row.gamesPlayed),
          score: n(row.score),
          prestige: n(row.prestige),
          efficiency: n(row.efficiency),
          avgPrestige: n(row.avgPrestige),
        };
      });
  }, [activePeriodKey, authProfile, leaderboardQuery.payload, players]);
  const {
    recoveryState,
    messageTitle: leaderboardMessageTitle,
    messageBody: leaderboardMessageBody,
    primaryAction: leaderboardPrimaryAction,
    secondaryAction: leaderboardSecondaryAction,
  } = useAnalyticsRecovery({
    loading,
    error,
    playersCount: players.length,
    gamesCount: games.length,
    context: "leaderboard",
  });
  const leaderboardState =
    loading
      ? "loading"
      : error
        ? "error"
        : recoveryState.kind === "no-players" || recoveryState.kind === "no-games" || !sorted.length
          ? "empty"
          : ("ready" as const);

  const emptyQuarter =
    leaderboardState === "empty" &&
    activePeriodKey !== ALL_TIME_PERIOD_KEY &&
    recoveryState.kind !== "no-players" &&
    recoveryState.kind !== "no-games";

  return (
    <View style={styles.inlineLeaderboardRoot}>
      <ScrollView
        contentContainerStyle={styles.inlineLeaderboardContent}
        showsVerticalScrollIndicator={false}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.toggleRow}
        >
          {(
            ["elo", "wins", "games", "score", "prestige", "efficiency", "avgPrestige"] as SortMetric[]
          ).map((metric) => {
            const active = sortBy === metric;
            return (
              <Pressable
                key={metric}
                onPress={() => setSortBy(metric)}
                onFocus={() => setFocusedOption(`sort:${metric}`)}
                onBlur={() => setFocusedOption(null)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [
                  styles.toggle,
                  focusedOption === `sort:${metric}` && styles.toggleFocused,
                  pressed && styles.pressScaleSm,
                ]}
              >
                <Text style={[styles.toggleText, active && styles.toggleTextActive]}>
                  {sortLabel(metric)}
                </Text>
                <View style={[styles.toggleLine, active && styles.toggleLineActive]} />
              </Pressable>
            );
          })}
        </ScrollView>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.periodRow}
        >
          {periods.map((period) => {
            const active = activePeriodKey === period.key;
            return (
              <Pressable
                key={period.key}
                onPress={() => setPeriodKey(period.key)}
                onFocus={() => setFocusedOption(`period:${period.key}`)}
                onBlur={() => setFocusedOption(null)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [
                  styles.toggle,
                  focusedOption === `period:${period.key}` && styles.toggleFocused,
                  pressed && styles.pressScaleSm,
                ]}
              >
                <Text style={[styles.toggleText, active && styles.toggleTextActive]}>
                  {period.label}
                </Text>
                <View style={[styles.toggleLine, active && styles.toggleLineActive]} />
              </Pressable>
            );
          })}
        </ScrollView>

        <AnalyticsStateSection
          eyebrow="Home"
          title="Leaderboard"
          state={leaderboardState}
          sourceKind={freshness.sourceKind}
          sourceLabel={freshness.sourceLabel}
          sourceCaption={freshness.sourceCaption(
            "Ranked by ELO rating. Everyone starts at 0.",
          )}
          messageTitle={emptyQuarter ? "No games this quarter yet" : leaderboardMessageTitle}
          messageBody={
            emptyQuarter
              ? "Quarterly ELO starts at 0 each quarter. Finish a game to put players on this board."
              : leaderboardMessageBody
          }
          primaryAction={freshness.retryAction ?? leaderboardPrimaryAction}
          secondaryAction={freshness.retryAction ? null : leaderboardSecondaryAction}
          tone={error ? "danger" : leaderboardState === "ready" ? "info" : "warning"}
          helpCategory="elo"
        >
          {loading ? (
            <LeaderboardSkeleton />
          ) : (
            sorted.map((player, index) => (
              <Pressable
                key={player.id}
                onPress={() => router.push(buildPlayerProfileRoute(player.id))}
                style={({ pressed }) => [styles.lbCard, pressed && styles.lbCardPressed]}
              >
                <View style={styles.playerRow}>
                  <PlayerCardIcon player={player} size={34} borderRadius={8} />

                  <View style={styles.lbPlayerInfo}>
                    <View style={styles.lbNameRow}>
                      <Text style={index === 0 ? styles.metaRankTop : styles.metaRank}>
                        #{index + 1}
                      </Text>
                      <Text style={styles.lbName} numberOfLines={1}>
                        {player.name}
                      </Text>
                    </View>
                    <Text style={styles.lbSub} numberOfLines={1}>
                      {`${player.wins} wins · ${player.gamesPlayed} games · ${(player.efficiency * 100).toFixed(0)}% efficiency`}
                    </Text>
                  </View>

                  <RankBadge rating={player.elo} size="sm" />
                </View>

                <View style={styles.metaRow}>
                  {[
                    typeof player.peakElo === "number"
                      ? { key: "peak", label: "Peak", value: formatElo(player.peakElo) }
                      : null,
                    { key: "score", label: "Score", value: String(Math.round(player.score)) },
                    { key: "prestige", label: "Total Prestige", value: String(Math.round(player.prestige)) },
                    { key: "avg", label: "Prestige / Game", value: player.avgPrestige.toFixed(1) },
                  ]
                    .filter((stat): stat is { key: string; label: string; value: string } => stat !== null)
                    .map((stat) => (
                      <View key={stat.key} style={styles.metaStat}>
                        <DefinitionRichText
                          text={stat.label}
                          linkAppearance="quiet"
                          numberOfLines={1}
                          style={styles.metaLabel}
                        />
                        <Text style={styles.metaValue}>{stat.value}</Text>
                      </View>
                    ))}
                </View>
              </Pressable>
            ))
          )}
        </AnalyticsStateSection>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  inlineLeaderboardRoot: {
    flex: 1,
  },
  inlineLeaderboardContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24,
    gap: 10,
  },
  periodRow: {
    flexDirection: "row",
    gap: 14,
    paddingHorizontal: 4,
  },
  toggleRow: {
    flexDirection: "row",
    flexWrap: "nowrap",
    paddingHorizontal: 4,
    alignItems: "flex-end",
    columnGap: 14,
    rowGap: 8,
    marginBottom: 2,
  },
  toggle: {
    minHeight: 44,
    minWidth: 44,
    maxWidth: 144,
    alignItems: "center",
    justifyContent: "center",
  },
  toggleFocused: {
    outlineColor: themeColors.text.secondary,
    outlineStyle: "solid",
    outlineOffset: 1,
    outlineWidth: 1,
  },
  toggleText: {
    color: themeColors.text.secondary,
    textAlign: "center",
    fontWeight: "800",
    fontSize: 12,
  },
  toggleTextActive: {
    color: themeColors.accent.primary,
  },
  toggleLine: {
    marginTop: 4,
    height: 2,
    minWidth: 28,
    width: "100%",
    borderRadius: 999,
    backgroundColor: "transparent",
  },
  toggleLineActive: {
    backgroundColor: themeColors.accent.primary,
  },
  lbCard: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    gap: 12,
  },
  lbCardPressed: {
    backgroundColor: "rgba(255,255,255,0.07)",
    borderColor: "rgba(147,197,253,0.30)",
  },
  playerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  lbPlayerInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  lbNameRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8,
  },
  lbName: {
    flexShrink: 1,
    color: themePalette.white,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: "800",
  },
  lbSub: {
    color: themeColors.text.secondary,
    fontSize: 12,
    lineHeight: 16,
    fontVariant: ["tabular-nums"],
  },
  metaRow: {
    flexDirection: "row",
    gap: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.06)",
  },
  metaStat: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  metaLabel: {
    color: themeColors.text.muted,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  metaValue: {
    color: themeColors.text.primary,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  metaRank: {
    color: themeColors.text.secondary,
    fontSize: 14,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  metaRankTop: {
    color: themeColors.accent.primary,
    fontSize: 14,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  skeletonCard: {
    opacity: 0.55,
  },
  skeletonAvatar: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: "rgba(96,165,250,0.15)",
  },
  skeletonLine: {
    height: 10,
    borderRadius: 6,
    backgroundColor: "rgba(96,165,250,0.15)",
  },
  skeletonBadge: {
    width: 36,
    height: 20,
    borderRadius: 6,
    backgroundColor: "rgba(168,85,247,0.15)",
  },
  pressScaleSm: {
    transform: [{ scale: 0.975 }],
  },
});
