import React, { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import FlightCoach from "@/components/analytics/coach/FlightCoach";
import CoachPlayerPicker from "@/components/analytics/coach/CoachPlayerPicker";
import WinChanceChart from "@/components/analytics/coach/WinChanceChart";
import EmptyStateCard from "@/components/ui/EmptyStateCard";
import SectionCard from "@/components/ui/SectionCard";
import Text from "@/components/ui/Text";
import { useCoachReport } from "@/lib/coach/useCoachReport";
import { useAuthProfile, useAuthSession, usePlayers } from "@/store/useStore";
import { colors as themeColors } from "@/theme/colors";
import { getPlayerColor } from "@/utils/chartTheme";
import type { CoachReport } from "@/utils/gameCoach";
import {
  buildCautions,
  buildCoachGame,
  describeRivalAssist,
  describeTurn,
  describeTurningPoint,
  formatChance,
  getBlockedMessage,
  makeNameOf,
  markDecidingTurns,
  pickCoachPlayer,
  selectRivalAssists,
  toPercent,
  type CoachGame,
} from "@/utils/gameCoachPresentation";

const TITLE = "Game Coach";
const MAX_ASSIST_ROWS = 5;

type Props = {
  /** A saved game from the store or the cloud, in either stored shape. */
  game: unknown;
  initialTurn?: number;
  strategyOnly?:boolean;
  /** Set the chart and the turn list side by side on a computer. */
  wide?:boolean;
};

/** Win chances through one saved game, and the turns that decided it. */
export default function GameCoach({ game, initialTurn, strategyOnly=false, wide=false }: Props) {
  const raw = game as {players?:unknown; participants?:unknown; id?:string} | null;
  const roster = raw?.players ?? raw?.participants;
  return <>{!strategyOnly && <TurnCoach game={game} initialTurn={initialTurn} wide={wide} />}<FlightCoach strategyOnly={strategyOnly} gameId={raw?.id} size={Array.isArray(roster) ? roster.length : undefined} /></>;
}

function TurnCoach({ game, initialTurn, wide=false }: Props) {
  const directory = usePlayers();
  const coachGame = useMemo(
    () => buildCoachGame(game, Array.isArray(directory) ? directory : []),
    [directory, game],
  );
  const state = useCoachReport(coachGame);
  const blocked = getBlockedMessage(coachGame.blocked ?? state.report?.status ?? "ready");

  if (blocked) {
    return (
      <SectionCard title={TITLE} plainTitle>
        <EmptyStateCard message={blocked.message} hint={blocked.hint} />
      </SectionCard>
    );
  }
  if (state.status === "failed") {
    return (
      <SectionCard title={TITLE} plainTitle>
        <EmptyStateCard
          message="The coach could not read this game."
          hint="The rest of this game's results are not affected."
        />
      </SectionCard>
    );
  }
  if (state.status === "working") {
    return (
      <SectionCard title={TITLE} plainTitle>
        <View style={styles.working} accessibilityLiveRegion="polite">
          <ActivityIndicator color={themeColors.accent.primary} />
          <Text variant="caption">Working out each player&apos;s win chance, turn by turn…</Text>
        </View>
      </SectionCard>
    );
  }
  return <CoachReportView key={coachGame.id} game={coachGame} report={state.report} initialTurn={initialTurn} wide={wide} />;
}

function CoachReportView({ game, report, initialTurn, wide }: { game: CoachGame; report: CoachReport; initialTurn?: number; wide: boolean }) {
  const profileId = useAuthProfile()?.id;
  const sessionId = useAuthSession()?.user?.id;
  const nameOf = useMemo(() => makeNameOf(game.players), [game.players]);
  const lastStep = report.steps.length - 1;
  const [selectedStep, setSelectedStep] = useState(
    initialTurn !== undefined && initialTurn > 0 && initialTurn <= lastStep ? initialTurn :
      report.gameTurningPoints[0]?.step ?? report.gameBigTurns[0]?.step ?? lastStep,
  );
  const [pickedPlayerId, setPickedPlayerId] = useState<string | null>(null);
  const playerId = pickedPlayerId ?? pickCoachPlayer(game, report, profileId ?? sessionId);

  const stepNumber = Math.min(selectedStep, lastStep);
  const step = report.steps[stepNumber];
  const before = report.steps[stepNumber - 1];
  const marked = useMemo(() => markDecidingTurns(report), [report]);
  const cautions = buildCautions(game, report, nameOf);
  const assists = selectRivalAssists(report);
  const ownPoints = playerId ? report.turningPoints[playerId] ?? [] : [];
  const playerName = playerId ? nameOf(playerId) : "";

  const stepTitle = stepNumber === 0
    ? "Start"
    : `Turn ${stepNumber} of ${lastStep}`;
  const summary = `Line chart of each player's estimated win chance over ${lastStep} turns.${
    game.winnerId ? ` ${nameOf(game.winnerId)} won.` : ""
  } Use the turn buttons below to step through it.`;

  return (
    <View style={wide ? styles.wide : styles.stacked}>
      <SectionCard
        style={wide && styles.wideChart}
        title={TITLE}
        plainTitle
        subtitle={`Estimated win chance after every turn, racing to ${report.target}`}
      >
        {cautions.map((caution) => (
          <View key={caution} style={styles.caution}>
            <Text style={styles.cautionText}>{caution}</Text>
          </View>
        ))}

        <WinChanceChart
          report={report}
          players={game.players}
          marked={marked}
          focusPlayerId={playerId}
          selectedStep={stepNumber}
          onSelectStep={setSelectedStep}
          summary={summary}
        />

        <View style={styles.readout}>
          <View style={styles.stepper}>
            <StepButton
              label="Previous turn"
              symbol="‹"
              disabled={stepNumber <= 0}
              onPress={() => setSelectedStep(stepNumber - 1)}
            />
            <Text style={styles.stepTitle}>{stepTitle}</Text>
            <StepButton
              label="Next turn"
              symbol="›"
              disabled={stepNumber >= lastStep}
              onPress={() => setSelectedStep(stepNumber + 1)}
            />
          </View>
          <Text style={styles.sentence} accessibilityLiveRegion="polite">
            {describeTurn(stepNumber, report, game, nameOf)}
            {step?.final && !before?.final && game.winnerId ? ` ${nameOf(game.winnerId)} won the game.` : ""}
          </Text>
          {step ? game.players.map((player) => {
            const chance = step.chances[player.id] ?? 0;
            const change = before
              ? toPercent(chance) - toPercent(before.chances[player.id] ?? 0)
              : 0;
            const low = toPercent(step.low[player.id] ?? chance);
            const high = toPercent(step.high[player.id] ?? chance);
            const prestige = step.prestige[player.id] ?? 0;
            return (
              <View key={player.id} style={styles.chanceRow}>
                <View style={[styles.dot, { backgroundColor: getPlayerColor(player.color) }]} />
                <View style={styles.chanceNameWrap}>
                  <Text style={styles.chanceName} numberOfLines={1}>{player.name}</Text>
                  <Text style={styles.chanceMeta}>{prestige} prestige</Text>
                </View>
                <View style={styles.chanceValues}>
                  <View style={styles.chanceLine}>
                    {change ? (
                      <Text style={change > 0 ? styles.up : styles.down}>
                        {change > 0 ? `▲ ${change}` : `▼ ${-change}`}
                      </Text>
                    ) : null}
                    <Text style={styles.chance}>{formatChance(chance, step.final)}</Text>
                  </View>
                  {!step.final && high > low ? (
                    <Text style={styles.chanceMeta}>range {low} to {high}%</Text>
                  ) : null}
                </View>
              </View>
            );
          }) : null}
        </View>

        <Text variant="caption">
          These are estimates from logged turns only, so treat them as give or take 10 points. Cards,
          credits and table talk are not counted.
        </Text>
      </SectionCard>

      <SectionCard
        style={wide && styles.wideTurns}
        title="What decided it"
        plainTitle
        subtitle="Tap a turn to see it on the chart"
      >
        {marked.length ? null : (
          <Text variant="caption">No turn before the last one moved the odds.</Text>
        )}
        {[
          { side: "lost" as const, title: "Turns that lost it" },
          { side: "won" as const, title: "Turns that won it" },
        ].map(({ side, title }) => {
          const turns = marked.filter((turn) => turn.side === side);
          return turns.length ? (
            <View key={side} style={styles.list}>
              <Text variant="sectionTitle">{title}</Text>
              {turns.map(({ badge, point }) => (
                <TurnRow
                  key={point.turnId}
                  badge={badge}
                  color={getPlayerColor(game.players.find(({ id }) => id === point.actorId)?.color)}
                  selected={point.step === stepNumber}
                  text={describeTurningPoint(point, report, game, nameOf)}
                  onPress={() => setSelectedStep(point.step)}
                />
              ))}
            </View>
          ) : null;
        })}

        <View style={styles.group}>
          <Text variant="sectionTitle">Costliest turns by player</Text>
          <CoachPlayerPicker
            label="Show costliest turns for"
            players={game.players}
            selectedId={playerId}
            onSelect={setPickedPlayerId}
          />
          {ownPoints.length ? (
            <View style={styles.list}>
              {ownPoints.map((point) => (
                <TurnRow
                  key={point.turnId}
                  color={getPlayerColor(game.players.find(({ id }) => id === point.actorId)?.color)}
                  selected={point.step === stepNumber}
                  text={describeTurningPoint(point, report, game, nameOf)}
                  onPress={() => setSelectedStep(point.step)}
                />
              ))}
            </View>
          ) : (
            <Text variant="caption">None of {playerName}&apos;s own turns cost them win chance.</Text>
          )}
        </View>

        {assists.length ? (
          <View style={styles.group}>
            <Text variant="sectionTitle">Help that helped a rival</Text>
            <Text variant="caption">
              Sharing is often a fair trade. This is what it was worth to the other player.
            </Text>
            <View style={styles.list}>
              {assists.slice(0, MAX_ASSIST_ROWS).map((assist) => (
                <TurnRow
                  key={`${assist.turnId}-${assist.toId}`}
                  color={getPlayerColor(game.players.find(({ id }) => id === assist.toId)?.color)}
                  selected={assist.step === stepNumber}
                  text={describeRivalAssist(assist, game.winnerId, nameOf)}
                  onPress={() => setSelectedStep(assist.step)}
                />
              ))}
            </View>
            {assists.length > MAX_ASSIST_ROWS ? (
              <Text variant="caption">
                Showing the biggest {MAX_ASSIST_ROWS} of {assists.length}.
              </Text>
            ) : null}
          </View>
        ) : null}
      </SectionCard>
    </View>
  );
}

function StepButton({
  disabled,
  label,
  onPress,
  symbol,
}: {
  disabled: boolean;
  label: string;
  onPress: () => void;
  symbol: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.stepButton,
        disabled && styles.stepButtonDisabled,
        pressed && styles.pressed,
      ]}
    >
      <Text style={styles.stepSymbol}>{symbol}</Text>
    </Pressable>
  );
}

function TurnRow({
  badge,
  color,
  onPress,
  selected,
  text,
}: {
  badge?: string;
  color: string;
  onPress: () => void;
  selected: boolean;
  text: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityHint="Shows this turn on the chart"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.turnRow,
        { borderLeftColor: color },
        selected && styles.turnRowSelected,
        pressed && styles.pressed,
      ]}
    >
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ) : null}
      <Text style={styles.turnText}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stacked: { gap: 12 },
  wide: { flexDirection: "row", alignItems: "flex-start", gap: 16 },
  wideChart: { flex: 3, minWidth: 0 },
  wideTurns: { flex: 2, minWidth: 0 },
  working: {
    minHeight: 120,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  caution: {
    borderLeftWidth: 3,
    borderLeftColor: themeColors.accent.warning,
    backgroundColor: themeColors.accent.warningSoft,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  cautionText: {
    color: themeColors.text.primary,
    fontSize: 13,
    lineHeight: 18,
  },
  readout: {
    gap: 8,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: themeColors.border.tile,
    backgroundColor: themeColors.surface.tile,
  },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  stepButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: themeColors.border.brand,
    backgroundColor: themeColors.accent.primarySoft,
  },
  stepButtonDisabled: {
    opacity: 0.35,
  },
  stepSymbol: {
    color: themeColors.accent.primary,
    fontSize: 24,
    lineHeight: 28,
    fontWeight: "700",
  },
  stepTitle: {
    color: themeColors.text.primary,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  // Room for two lines, so stepping through turns does not move the rows below.
  sentence: {
    minHeight: 40,
    color: themeColors.text.body,
    fontSize: 14,
    lineHeight: 20,
  },
  chanceRow: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: themeColors.border.subtle,
  },
  chanceNameWrap: {
    flex: 1,
    minWidth: 0,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  chanceName: {
    color: themeColors.text.primary,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: "700",
  },
  chanceValues: {
    alignItems: "flex-end",
  },
  chanceLine: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8,
  },
  chance: {
    color: themeColors.text.primary,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  chanceMeta: {
    color: themeColors.text.secondary,
    fontSize: 12,
    lineHeight: 16,
    fontVariant: ["tabular-nums"],
  },
  up: {
    color: themeColors.accent.success,
    fontSize: 12,
    fontWeight: "700",
  },
  down: {
    color: themeColors.text.secondary,
    fontSize: 12,
    fontWeight: "700",
  },
  group: {
    gap: 10,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: themeColors.border.tile,
  },
  list: {
    gap: 8,
  },
  turnRow: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderLeftWidth: 4,
    borderColor: themeColors.border.tile,
    backgroundColor: themeColors.surface.tile,
  },
  turnRowSelected: {
    backgroundColor: themeColors.interaction.selected,
  },
  pressed: {
    opacity: 0.8,
  },
  badge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: themeColors.text.primary,
    backgroundColor: themeColors.background.deep,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    color: themeColors.text.primary,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "800",
  },
  turnText: {
    flex: 1,
    color: themeColors.text.body,
    fontSize: 14,
    lineHeight: 20,
  },
});
