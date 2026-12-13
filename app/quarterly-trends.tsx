import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

import ActionButton from "@/components/ui/ActionButton";
import AppHeader from "@/components/ui/AppHeader";
import EmptyStateCard from "@/components/ui/EmptyStateCard";
import PageShell from "@/components/ui/PageShell";
import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import {
  getQuarterlyTrendsScreen,
  type QuarterlyTrendsElo,
  type QuarterlyTrendsScreenPayload,
} from "@/lib/cloud/analytics/getQuarterlyTrendsScreen";
import { useLiveAnalyticsQuery } from "@/lib/cloud/analytics/useLiveAnalyticsQuery";
import { goBackOrReplace } from "@/lib/navigation/backNavigation";
import { useAuthSession } from "@/store/useStore";
import { buildHomeRoute } from "@/utils/appRoutes";
import { toNumber } from "@/utils/numbers";
import {
  buildQuarterlyComparisonRows,
  buildQuarterlyInsights,
  type InsightTone,
  type QuarterlyComparisonRow,
} from "@/utils/quarterlyInsights";
import { formatElo, getEloColor } from "@/utils/ratingDisplay";

import { colors as themeColors, palette as themePalette } from '@/theme/colors';
const TONE_STYLE: Record<InsightTone, { mark: string; color: string }> = {
  up: { mark: "▲", color: themePalette.green[400] },
  down: { mark: "▼", color: themePalette.red[400] },
  steady: { mark: "■", color: themePalette.slate[300] },
  info: { mark: "●", color: themeColors.text.label },
};

const DIRECTION_STYLE: Record<QuarterlyComparisonRow["direction"], { mark: string; color: string }> = {
  better: { mark: "▲", color: themePalette.green[400] },
  worse: { mark: "▼", color: themePalette.red[400] },
  same: { mark: "=", color: themePalette.slate[300] },
  none: { mark: "", color: themePalette.slate[300] },
};

function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

function hasNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function percent(value: unknown): string {
  return hasNumber(value) ? `${Math.round(value * 100)}%` : "–";
}

function Chip({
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
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      aria-selected={active}
      style={({ pressed }) => [
        styles.chip,
        active && styles.chipActive,
        pressed && { opacity: 0.8 },
      ]}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

function EloTile({ label, elo }: { label: string; elo: QuarterlyTrendsElo | null | undefined }) {
  const rating = elo?.rating;
  const rank = elo?.rank;
  const ranked = elo?.rankedPlayers;
  return (
    <View style={styles.statCard}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text
        style={[
          styles.statValue,
          { color: hasNumber(rating) ? getEloColor(rating) : themeColors.text.muted },
        ]}
      >
        {hasNumber(rating) ? formatElo(rating) : "–"}
      </Text>
      <Text style={styles.statMeta}>
        {hasNumber(rank) && hasNumber(ranked) ? `${ordinal(rank)} of ${ranked}` : "Unranked"}
        {hasNumber(elo?.peak) ? ` · peak ${formatElo(elo.peak)}` : ""}
      </Text>
      <Text style={styles.statMeta}>
        {toNumber(elo?.games)} game{toNumber(elo?.games) === 1 ? "" : "s"}
      </Text>
    </View>
  );
}

export default function QuarterlyTrendsScreen() {
  const router = useRouter();
  const authSession = useAuthSession();
  const profileId = String(authSession?.user?.id ?? "").trim();

  const params = useLocalSearchParams<{ playerId?: string | string[] }>();
  const initialPlayerId = String(
    (Array.isArray(params.playerId) ? params.playerId[0] : params.playerId) ?? "",
  ).trim();
  const [focusPlayerId, setFocusPlayerId] = useState<string | null>(
    initialPlayerId && initialPlayerId !== profileId ? initialPlayerId : null,
  );
  const [quarterKey, setQuarterKey] = useState<string | null>(null);

  const trendsQuery = useLiveAnalyticsQuery<QuarterlyTrendsScreenPayload>({
    enabled: Boolean(profileId),
    queryKey: `quarterly-trends:${profileId || "anon"}:${focusPlayerId ?? "self"}:${quarterKey ?? "current"}`,
    load: () => getQuarterlyTrendsScreen({ profileId, focusPlayerId, quarterKey }),
  });

  const payload = trendsQuery.payload ?? null;
  const isSelf = !payload?.playerId || payload.playerId === profileId;
  const playerName = payload?.playerName ?? "Player";

  const insights = useMemo(
    () => (payload ? buildQuarterlyInsights(payload, { isSelf }) : []),
    [payload, isSelf],
  );
  const comparisonRows = useMemo(
    () => buildQuarterlyComparisonRows(payload?.windows?.quarter, payload?.windows?.allTime),
    [payload?.windows?.quarter, payload?.windows?.allTime],
  );
  const history = useMemo(
    () => (Array.isArray(payload?.history) ? payload.history : []),
    [payload?.history],
  );
  const opponents = useMemo(
    () => (Array.isArray(payload?.opponents) ? payload.opponents : []),
    [payload?.opponents],
  );
  const playerOptions = Array.isArray(payload?.playerOptions) ? payload.playerOptions : [];
  const quarters = Array.isArray(payload?.availableQuarters) ? payload.availableQuarters : [];
  const requestedPlayerId = focusPlayerId ?? profileId;
  const selectedPlayerId = playerOptions.some((option) => option.id === requestedPlayerId)
    ? requestedPlayerId
    : payload?.playerId;
  const selectedQuarterKey = quarterKey ?? quarters.find((quarter) => quarter.isCurrent)?.key ?? payload?.quarterKey;
  const maxHistoryGames = Math.max(1, ...history.map((entry) => toNumber(entry.games)));

  const allTimeGames = toNumber(payload?.windows?.allTime?.games);
  const quarterGames = toNumber(payload?.windows?.quarter?.games);
  const quarterLabel = payload?.quarterLabel ?? "This quarter";
  const progress = toNumber(payload?.quarterProgress);

  return (
    <PageShell preset="analytics" density="compact">
      <AppHeader
        eyebrow="Analytics"
        title="Quarterly Trends"
        subtitle="This quarter's play against your all-time norm"
        size="compact"
      />

      {playerOptions.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          accessibilityRole="tablist"
          accessibilityLabel="Player"
          contentContainerStyle={styles.chipRow}
        >
          {playerOptions.map((option) => (
            <Chip
              key={option.id}
              label={option.id === profileId ? `${option.name} (you)` : option.name}
              active={option.id === selectedPlayerId}
              onPress={() => setFocusPlayerId(option.id === profileId ? null : option.id)}
            />
          ))}
        </ScrollView>
      ) : null}

      {quarters.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          accessibilityRole="tablist"
          accessibilityLabel="Quarter"
          contentContainerStyle={styles.chipRow}
        >
          {quarters.map((quarter) => (
            <Chip
              key={quarter.key}
              label={quarter.isCurrent ? `${quarter.label} (now)` : quarter.label}
              active={quarter.key === selectedQuarterKey}
              onPress={() => setQuarterKey(quarter.isCurrent ? null : quarter.key)}
            />
          ))}
        </ScrollView>
      ) : null}

      {trendsQuery.loading && !payload ? (
        <EmptyStateCard message="Comparing this quarter with all time..." />
      ) : trendsQuery.error && !payload ? (
        <EmptyStateCard
          message="Quarterly trends could not load."
          hint="Check your connection, then try again from Analytics."
        />
      ) : !payload || allTimeGames === 0 ? (
        <EmptyStateCard
          message={`${isSelf ? "You haven't" : `${playerName} hasn't`} finished any games yet.`}
          hint="Trends compare a quarter with all-time play, so they fill in after a few saved games."
        />
      ) : (
        <>
          <SectionCard
            title="ELO"
            subtitle={
              payload.isCurrentQuarter
                ? `${quarterLabel} · ${Math.round(progress * 100)}% of the quarter gone`
                : `${quarterLabel} · finished`
            }
          >
            <View style={styles.statRow}>
              <EloTile label={quarterLabel} elo={payload.elo?.quarter} />
              <EloTile label="All time" elo={payload.elo?.allTime} />
            </View>
            <Text style={styles.footnote}>
              Quarterly ratings start from 0 each quarter; all time carries every game.
            </Text>
          </SectionCard>

          <SectionCard
            title="Insights"
            subtitle={`${isSelf ? "Your" : `${playerName}'s`} ${quarterLabel} compared with all time`}
          >
            <View style={styles.insightList}>
              {insights.map((insight) => {
                const tone = TONE_STYLE[insight.tone];
                return (
                  <View key={insight.key} style={styles.insightRow}>
                    <Text style={[styles.insightMark, { color: tone.color }]}>{tone.mark}</Text>
                    <Text style={styles.insightText}>{insight.text}</Text>
                  </View>
                );
              })}
            </View>
          </SectionCard>

          {quarterGames > 0 ? (
            <SectionCard title="Quarter vs all time" subtitle="Arrows show whether the quarter is better">
              <View style={styles.tableHeader}>
                <Text style={[styles.tableHead, styles.tableLabelCol]}>Stat</Text>
                <Text style={[styles.tableHead, styles.tableValueCol]}>{quarterLabel}</Text>
                <Text style={[styles.tableHead, styles.tableValueCol]}>All time</Text>
              </View>
              {comparisonRows.map((row) => {
                const direction = DIRECTION_STYLE[row.direction];
                return (
                  <View key={row.key} style={styles.tableRow}>
                    <Text style={[styles.tableLabel, styles.tableLabelCol]}>{row.label}</Text>
                    <Text style={[styles.tableValue, styles.tableValueCol, { color: direction.color }]}>
                      {row.quarter} {direction.mark}
                    </Text>
                    <Text style={[styles.tableMuted, styles.tableValueCol]}>{row.allTime}</Text>
                  </View>
                );
              })}
            </SectionCard>
          ) : null}

          {history.length > 0 ? (
            <SectionCard title="Quarter by quarter" subtitle="Games, win rate and quarterly ELO">
              <View style={styles.historyList}>
                {history.map((entry) => {
                  const games = toNumber(entry.games);
                  const selected = entry.key === payload.quarterKey;
                  return (
                    <Pressable
                      key={entry.key}
                      onPress={() => setQuarterKey(entry.isCurrent ? null : entry.key)}
                      style={[styles.historyRow, selected && styles.historyRowActive]}
                    >
                      <View style={styles.historyTop}>
                        <Text style={styles.historyLabel}>{entry.label}</Text>
                        <Text
                          style={[
                            styles.historyElo,
                            { color: hasNumber(entry.quarterElo) ? getEloColor(entry.quarterElo) : themeColors.text.muted },
                          ]}
                        >
                          {hasNumber(entry.quarterElo) ? formatElo(entry.quarterElo) : "–"}
                        </Text>
                      </View>
                      <View style={styles.barTrack}>
                        <View style={[styles.barFill, { width: `${(games / maxHistoryGames) * 100}%` }]} />
                        <View
                          style={[
                            styles.barWins,
                            { width: `${(toNumber(entry.wins) / maxHistoryGames) * 100}%` },
                          ]}
                        />
                      </View>
                      <Text style={styles.historyMeta}>
                        {games} game{games === 1 ? "" : "s"} · {toNumber(entry.wins)} won ·{" "}
                        {percent(entry.winRate)} win rate
                        {hasNumber(entry.avgPrestige) ? ` · ${entry.avgPrestige.toFixed(1)} prestige` : ""}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.footnote}>Bar: games played; bright part: games won.</Text>
            </SectionCard>
          ) : null}

          {opponents.length > 0 ? (
            <SectionCard title="Head to head" subtitle="Share of shared games finished ahead">
              <View style={styles.historyList}>
                {opponents.map((opponent) => {
                  const qShare =
                    opponent.quarterGames > 0 ? opponent.quarterAhead / opponent.quarterGames : null;
                  const aShare =
                    opponent.allTimeGames > 0 ? opponent.allTimeAhead / opponent.allTimeGames : null;
                  const color =
                    qShare === null || aShare === null
                      ? themePalette.slate[300]
                      : qShare - aShare >= 0.05
                        ? themePalette.green[400]
                        : aShare - qShare >= 0.05
                          ? themePalette.red[400]
                          : themePalette.slate[300];
                  return (
                    <View key={opponent.opponentId} style={styles.opponentRow}>
                      <Text style={styles.historyLabel}>{opponent.name}</Text>
                      <Text style={[styles.opponentValue, { color }]}>
                        {qShare === null
                          ? "No games this quarter"
                          : `${opponent.quarterAhead}/${opponent.quarterGames} (${percent(qShare)})`}
                      </Text>
                      <Text style={styles.historyMeta}>
                        All time {opponent.allTimeAhead}/{opponent.allTimeGames} ({percent(aShare)})
                      </Text>
                    </View>
                  );
                })}
              </View>
            </SectionCard>
          ) : null}
        </>
      )}

      <View style={styles.footer}>
        <ActionButton
          title="Back"
          variant="ghost"
          onPress={() => goBackOrReplace(router, buildHomeRoute("hubs"))}
        />
      </View>
    </PageShell>
  );
}

const styles = StyleSheet.create({
  chipRow: {
    flexDirection: "row",
    gap: 8,
    paddingVertical: 2,
  },
  chip: {
    minHeight: 44,
    justifyContent: "center",
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
    paddingHorizontal: 12,
  },
  chipActive: {
    borderBottomColor: themeColors.accent.primary,
  },
  chipText: {
    fontSize: 12,
    fontWeight: "700",
    color: themeColors.text.secondary,
  },
  chipTextActive: {
    color: themePalette.white,
  },
  statRow: {
    flexDirection: "row",
    gap: 10,
  },
  statCard: {
    flex: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: "rgba(9, 15, 31, 0.78)",
    borderWidth: 1,
    borderColor: "rgba(148, 163, 184, 0.14)",
    gap: 4,
  },
  statLabel: {
    color: themeColors.text.subtle,
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  statValue: {
    fontSize: 24,
    fontWeight: "800",
  },
  statMeta: {
    color: "rgba(226,232,240,0.66)",
    fontSize: 12,
    fontWeight: "600",
  },
  footnote: {
    marginTop: 10,
    color: "rgba(226,232,240,0.5)",
    fontSize: 12,
  },
  insightList: {
    gap: 10,
  },
  insightRow: {
    flexDirection: "row",
    gap: 8,
    alignItems: "flex-start",
  },
  insightMark: {
    fontSize: 12,
    fontWeight: "800",
    marginTop: 2,
    width: 12,
  },
  insightText: {
    flex: 1,
    color: themeColors.text.body,
    fontSize: 14,
    lineHeight: 19,
  },
  tableHeader: {
    flexDirection: "row",
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(148,163,184,0.16)",
  },
  tableHead: {
    color: themeColors.text.subtle,
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  tableRow: {
    flexDirection: "row",
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(148,163,184,0.08)",
  },
  tableLabelCol: {
    flex: 1.4,
  },
  tableValueCol: {
    flex: 1,
    textAlign: "right",
  },
  tableLabel: {
    color: themeColors.text.body,
    fontSize: 12,
    fontWeight: "600",
  },
  tableValue: {
    fontSize: 12,
    fontWeight: "800",
  },
  tableMuted: {
    color: "rgba(226,232,240,0.62)",
    fontSize: 12,
    fontWeight: "600",
  },
  historyList: {
    gap: 10,
  },
  historyRow: {
    gap: 4,
    borderRadius: 12,
    padding: 8,
    borderWidth: 1,
    borderColor: "transparent",
  },
  historyRowActive: {
    borderColor: "rgba(168,85,247,0.45)",
    backgroundColor: "rgba(168,85,247,0.08)",
  },
  historyTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  historyLabel: {
    color: themeColors.text.body,
    fontSize: 14,
    fontWeight: "700",
  },
  historyElo: {
    fontSize: 14,
    fontWeight: "800",
  },
  barTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(148,163,184,0.12)",
    overflow: "hidden",
  },
  barFill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: "rgba(168,85,247,0.35)",
  },
  barWins: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: themePalette.violet[300],
  },
  historyMeta: {
    color: "rgba(226,232,240,0.62)",
    fontSize: 12,
    fontWeight: "500",
  },
  opponentRow: {
    gap: 2,
  },
  opponentValue: {
    fontSize: 14,
    fontWeight: "800",
  },
  footer: {
    marginTop: 8,
  },
});
