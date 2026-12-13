import React from "react";
import { StyleSheet, View } from "react-native";

import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import {
  getConcessionStats,
  type ConcessionStatsPayload,
} from "@/lib/cloud/analytics/getConcessionStats";
import { useLiveAnalyticsQuery } from "@/lib/cloud/analytics/useLiveAnalyticsQuery";
import { COLORS } from "@/utils/colors";

function count(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function percent(value: unknown): string {
  if (value === null || value === undefined) return "—";
  const parsed = Number(value);
  return Number.isFinite(parsed) ? `${parsed}%` : "—";
}

function plain(value: unknown, suffix = ""): string {
  if (value === null || value === undefined) return "—";
  const parsed = Number(value);
  return Number.isFinite(parsed) ? `${parsed}${suffix}` : "—";
}

function Tile({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <View
      style={[
        styles.tile,
        accent ? { borderColor: `${accent}88`, backgroundColor: `${accent}12` } : null,
      ]}
    >
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={styles.tileValue}>{value}</Text>
    </View>
  );
}

/**
 * How games end: targets reached, games called early, and concessions, for the
 * focused player and across the league. Reads get_concession_stats on its own
 * so the rest of the stats screen does not wait on it.
 */
export default function ConcessionStatsSection({
  profileId,
  focusPlayerId,
  focusPlayerLabel,
}: {
  profileId: string;
  focusPlayerId: string | null;
  focusPlayerLabel: string | null;
}) {
  const query = useLiveAnalyticsQuery<ConcessionStatsPayload>({
    enabled: Boolean(profileId),
    queryKey: `concession-stats:${profileId || "anon"}:${focusPlayerId || "self"}`,
    load: () => getConcessionStats({ profileId, focusPlayerId }),
  });

  const player = query.payload?.player ?? {};
  const league = query.payload?.league ?? {};
  const byTarget = Array.isArray(player.byTarget) ? player.byTarget : [];
  const who = focusPlayerLabel ?? "You";

  let body: React.ReactNode;
  if (query.loading && !query.payload) {
    body = <Text style={styles.message}>Loading how games end…</Text>;
  } else if (query.error && !query.payload) {
    body = (
      <Text style={styles.message}>
        Concession stats are unavailable right now. They appear once the server has the
        concessions update.
      </Text>
    );
  } else if (count(league.gamesWithTarget) === 0 && count(league.called) === 0 && count(league.gamesWithConcession) === 0) {
    body = (
      <Text style={styles.message}>
        No games have a target, a concession or a call yet. Games started from now on record
        the target they are played to.
      </Text>
    );
  } else {
    body = (
      <>
        <Text style={styles.subTitle}>{who}</Text>
        <View style={styles.grid}>
          <Tile label="Concessions" value={plain(player.concessions)} accent={COLORS.danger} />
          <Tile label="Concession rate" value={percent(player.concessionRate)} />
          <Tile label="Had to leave" value={plain(player.leftTable)} />
          <Tile
            label="Avg progress at concession"
            value={percent(player.avgProgressAtConcession)}
          />
          <Tile label="Avg turns before conceding" value={plain(player.avgTurnsBeforeConceding)} />
          <Tile label="Wins at the target" value={plain(player.targetWins)} accent={COLORS.success} />
          <Tile label="Won called games" value={`${count(player.calledWins)} / ${count(player.calledGames)}`} />
          <Tile label="Won by concession" value={plain(player.winsByConcession)} />
        </View>

        {byTarget.length > 0 ? (
          <>
            <Text style={styles.subTitle}>{who} by target</Text>
            <View style={styles.targetTable}>
              {byTarget.map((row) => (
                <View key={String(row.targetPrestige)} style={styles.targetRow}>
                  <Text style={styles.targetCell}>Play to {plain(row.targetPrestige)}</Text>
                  <Text style={styles.targetCellMuted}>
                    {count(row.wins)} / {count(row.games)} won
                  </Text>
                  <Text style={styles.targetCell}>{percent(row.winRate)}</Text>
                </View>
              ))}
            </View>
          </>
        ) : null}

        <Text style={styles.subTitle}>All games</Text>
        <View style={styles.grid}>
          <Tile label="Reached the target" value={plain(league.playedOut)} />
          <Tile label="Called early" value={plain(league.called)} />
          <Tile label="Called rate" value={percent(league.calledRate)} />
          <Tile label="Won by concession" value={plain(league.lastStanding)} />
          <Tile label="Games with a concession" value={plain(league.gamesWithConcession)} />
          <Tile label="Most common target" value={plain(league.mostCommonTarget)} />
        </View>
      </>
    );
  }

  return (
    <SectionCard
      eyebrow="Games"
      title="How Games End"
      subtitle="Concessions, called games and targets. Conceding counts as a loss."
    >
      <View style={styles.body}>{body}</View>
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: 8,
  },
  message: {
    color: COLORS.textMuted,
    fontSize: 12,
    lineHeight: 18,
  },
  subTitle: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: "800",
    marginTop: 4,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 6,
  },
  tile: {
    width: "48.5%",
    minWidth: 0,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 7,
    backgroundColor: "rgba(22,35,56,0.96)",
    borderWidth: 1,
    borderColor: COLORS.borderSoft,
    gap: 2,
  },
  tileLabel: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.45,
  },
  tileValue: {
    fontSize: 12,
    fontWeight: "800",
    color: COLORS.textPrimary,
  },
  targetTable: {
    gap: 4,
  },
  targetRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "rgba(22,35,56,0.96)",
  },
  targetCell: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: "800",
  },
  targetCellMuted: {
    color: COLORS.textMuted,
    fontSize: 12,
  },
});
