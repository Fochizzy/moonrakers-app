import React, { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import CoachPlayerPicker from "@/components/analytics/coach/CoachPlayerPicker";
import ActionButton from "@/components/ui/ActionButton";
import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import { runCoach } from "@/lib/coach/coachRunner";
import { colors as themeColors } from "@/theme/colors";
import type { CoachReport } from "@/utils/gameCoach";
import {
  buildCoachGame,
  buildCoachPattern,
  describePattern,
  MIN_PATTERN_GAMES,
  selectPatternGames,
} from "@/utils/gameCoachPresentation";

type Player = { id: string; name: string; color?: string };

type Run = {
  playerId: string;
  games: readonly unknown[];
  done: number;
  reports: CoachReport[];
};

type Props = {
  games: readonly unknown[];
  players: readonly Player[];
  signedInPlayerId?: string | null;
};

/** What one player's costliest turns have in common over their recent games. */
export default function CoachPattern({ games, players, signedInPlayerId }: Props) {
  const eligible = useMemo(
    () => players
      .map((player) => ({ ...player, games: selectPatternGames(games, player.id) }))
      .filter((player) => player.games.length >= MIN_PATTERN_GAMES)
      .sort((a, b) =>
        Number(b.id === signedInPlayerId) - Number(a.id === signedInPlayerId) ||
        b.games.length - a.games.length ||
        a.name.localeCompare(b.name)),
    [games, players, signedInPlayerId],
  );
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const cancel = useRef<(() => void) | null>(null);
  useEffect(() => () => cancel.current?.(), []);

  const player = eligible.find(({ id }) => id === pickedId) ?? eligible[0];
  if (!player) return null;

  const current = run?.playerId === player.id ? run : null;
  const working = current !== null && current.done < current.games.length;
  const pattern = current && !working ? buildCoachPattern(current.reports, player.id) : null;

  function start(chosen: NonNullable<typeof player>) {
    cancel.current?.();
    const next: Run = { playerId: chosen.id, games: chosen.games, done: 0, reports: [] };
    setRun(next);
    const step = (index: number, reports: CoachReport[]) => {
      if (index >= chosen.games.length) return;
      const game = buildCoachGame(chosen.games[index]);
      cancel.current = runCoach(game.id, game.input, (report) => {
        const collected = report ? [...reports, report] : reports;
        setRun({ ...next, done: index + 1, reports: collected });
        step(index + 1, collected);
      });
    };
    step(0, []);
  }

  return (
    <SectionCard
      title="Across games"
      plainTitle
      subtitle="What a player's costliest turns have in common"
    >
      <CoachPlayerPicker
        label="Player to look at"
        players={eligible}
        selectedId={player.id}
        onSelect={(id) => {
          if (id === player.id) return;
          cancel.current?.();
          setRun(null);
          setPickedId(id);
        }}
      />

      {!current ? (
        <ActionButton
          title={`Read ${player.name}'s last ${player.games.length} games`}
          subtitle="Takes a moment on a phone"
          variant="secondary"
          onPress={() => start(player)}
        />
      ) : null}

      {working ? (
        <View
          style={styles.progress}
          accessibilityRole="progressbar"
          accessibilityLabel="Reading games"
          accessibilityValue={{ min: 0, max: current.games.length, now: current.done }}
        >
          <Text variant="caption">Read {current.done} of {current.games.length} games</Text>
          <Bar percent={(100 * current.done) / current.games.length} />
        </View>
      ) : null}

      {pattern ? (
        <>
          <Text style={styles.sentence}>{describePattern(pattern, player.name)}</Text>
          {pattern.turns ? pattern.rows.map((row) => (
            <View
              key={row.kind}
              style={styles.patternRow}
              accessible
              accessibilityLabel={`${row.label}: ${row.count} of ${pattern.turns}`}
            >
              <View style={styles.patternLabels}>
                <Text style={styles.patternLabel}>{row.label}</Text>
                <Text style={styles.patternValue}>{row.count} ({row.percent}%)</Text>
              </View>
              <Bar percent={row.percent} />
            </View>
          )) : null}
          <Text variant="caption">
            Counts up to three of {player.name}&apos;s own turns per game, by estimated win chance lost.
          </Text>
        </>
      ) : current && !working ? (
        <Text variant="caption">
          Fewer than {MIN_PATTERN_GAMES} of these games have turns the coach can read, which is too
          few to show a pattern.
        </Text>
      ) : null}
    </SectionCard>
  );
}

function Bar({ percent }: { percent: number }) {
  return (
    <View style={styles.track}>
      <View style={[styles.fill, { width: `${Math.min(100, Math.max(0, percent))}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  progress: {
    gap: 8,
  },
  sentence: {
    color: themeColors.text.primary,
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "600",
  },
  patternRow: {
    gap: 6,
  },
  patternLabels: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  patternLabel: {
    color: themeColors.text.body,
    fontSize: 14,
  },
  patternValue: {
    color: themeColors.text.primary,
    fontSize: 14,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  track: {
    height: 6,
    borderRadius: 3,
    overflow: "hidden",
    backgroundColor: themeColors.border.tile,
  },
  fill: {
    height: 6,
    borderRadius: 3,
    backgroundColor: themeColors.accent.primary,
  },
});
