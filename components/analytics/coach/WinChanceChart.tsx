import React, { useMemo, useState } from "react";
import { type GestureResponderEvent, Platform, StyleSheet, View } from "react-native";
import Svg, { Circle, G, Line, Path, Text as SvgText } from "react-native-svg";

import { buildLineSeriesIdentities } from "@/components/charts/lineSeriesIdentity";
import { colors as themeColors, palette as themePalette } from "@/theme/colors";
import { useTheme } from "@/theme";
import type { CoachReport } from "@/utils/gameCoach";
import { buildTurnTicks, spreadLabels, stackBadges, type MarkedTurn } from "@/utils/gameCoachPresentation";
import { getPlayerColor, withAlpha } from "@/utils/chartTheme";

const HEIGHT = 250;
const PLOT = { top: 12, bottom: 36, left: 40, right: 88 } as const;
const LABEL_GAP = 15;
const BADGE_GAP = 18;
const MAX_LABEL_LENGTH = 9;
const PERCENT_TICKS = [0, 25, 50, 75, 100] as const;

type Props = {
  report: CoachReport;
  players: readonly { id: string; name: string; color: string }[];
  /** Deciding turns, badged to match the list under the chart. */
  marked: readonly MarkedTurn[];
  /** The player whose line is drawn heavier, with its low to high range. */
  focusPlayerId: string | null;
  selectedStep: number;
  onSelectStep: (step: number) => void;
  summary: string;
};

function shorten(name: string): string {
  return name.length > MAX_LABEL_LENGTH ? `${name.slice(0, MAX_LABEL_LENGTH - 1)}…` : name;
}

/** One line per player, 0 to 100 percent, with a turn picked by tap or drag. */
export default function WinChanceChart({
  report,
  players,
  marked,
  focusPlayerId,
  selectedStep,
  onSelectStep,
  summary,
}: Props) {
  const [width, setWidth] = useState(0);
  const { fonts } = useTheme();
  const fontFamily = fonts.family.sans;
  const { steps } = report;
  const lastStep = Math.max(1, steps.length - 1);
  const plotWidth = Math.max(1, width - PLOT.left - PLOT.right);
  const plotHeight = HEIGHT - PLOT.top - PLOT.bottom;
  const plotBottom = PLOT.top + plotHeight;

  const lines = useMemo(() => {
    const x = (step: number) => PLOT.left + (plotWidth * step) / lastStep;
    const y = (chance: number) => PLOT.top + plotHeight * (1 - chance);
    const trace = (points: readonly [number, number][]) =>
      points.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`).join(" ");

    return buildLineSeriesIdentities([...players]).map((player) => ({
      ...player,
      stroke: getPlayerColor(player.color),
      path: trace(steps.map((step) => [x(step.step), y(step.chances[player.id] ?? 0)])),
      band: `${trace([
        ...steps.map((step): [number, number] => [x(step.step), y(step.high[player.id] ?? 0)]),
        ...[...steps].reverse().map((step): [number, number] => [x(step.step), y(step.low[player.id] ?? 0)]),
      ])} Z`,
    }));
  }, [lastStep, players, plotHeight, plotWidth, steps]);

  const x = (step: number) => PLOT.left + (plotWidth * step) / lastStep;
  const y = (chance: number) => PLOT.top + plotHeight * (1 - chance);

  const finalStep = steps[steps.length - 1];
  // Everyone but the winner ends at 0, so the last forecast orders their labels.
  const settledStep = [...steps].reverse().find((step) => !step.final) ?? finalStep;
  const labelled = [...lines].sort((a, b) =>
    (finalStep?.chances[b.id] ?? 0) - (finalStep?.chances[a.id] ?? 0) ||
    (settledStep?.chances[b.id] ?? 0) - (settledStep?.chances[a.id] ?? 0),
  );
  const labelYs = spreadLabels(
    labelled.map((line) => y(finalStep?.chances[line.id] ?? 0)),
    LABEL_GAP,
    PLOT.top + 2,
    plotBottom,
  );
  // The focused line is drawn last so it sits on top.
  const drawn = [...lines].sort((a, b) => Number(a.id === focusPlayerId) - Number(b.id === focusPlayerId));
  const focused = lines.find((line) => line.id === focusPlayerId);
  const selected = steps[selectedStep];

  const badgeYs = stackBadges(
    marked.map(({ point }) => ({
      x: x(point.step),
      y: y(steps[point.step]?.chances[point.actorId] ?? 0),
    })),
    BADGE_GAP,
  );

  function selectAt(event: GestureResponderEvent) {
    const position = (event.nativeEvent.locationX - PLOT.left) / plotWidth;
    onSelectStep(Math.round(Math.min(1, Math.max(0, position)) * lastStep));
  }

  return (
    <View
      style={styles.chart}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      accessible
      accessibilityRole="image"
      accessibilityLabel={summary}
    >
      {width > 0 ? (
        <Svg width={width} height={HEIGHT}>
          {PERCENT_TICKS.map((percent) => (
            <G key={percent}>
              <Line
                x1={PLOT.left}
                x2={PLOT.left + plotWidth}
                y1={y(percent / 100)}
                y2={y(percent / 100)}
                stroke={percent === 0 ? themeColors.border.emphasis : themeColors.border.tile}
              />
              <SvgText
                fontFamily={fontFamily}
                x={PLOT.left - 6}
                y={y(percent / 100) + 4}
                fill={themeColors.text.subtle}
                fontSize={11}
                textAnchor="end"
              >
                {`${percent}%`}
              </SvgText>
            </G>
          ))}
          {buildTurnTicks(lastStep, width < 440 ? 5 : 8).map((turn) => (
            <SvgText
              fontFamily={fontFamily}
              key={turn}
              x={x(turn)}
              y={plotBottom + 15}
              fill={themeColors.text.subtle}
              fontSize={11}
              textAnchor="middle"
            >
              {turn === 0 ? "Start" : String(turn)}
            </SvgText>
          ))}
          <SvgText
            fontFamily={fontFamily}
            x={PLOT.left + plotWidth / 2}
            y={plotBottom + 31}
            fill={themeColors.text.subtle}
            fontSize={11}
            textAnchor="middle"
          >
            Turn
          </SvgText>

          {focused ? <Path d={focused.band} fill={withAlpha(focused.stroke, 0.2)} /> : null}
          <Line
            x1={x(selectedStep)}
            x2={x(selectedStep)}
            y1={PLOT.top}
            y2={plotBottom}
            stroke={themeColors.text.brand}
            strokeWidth={1.5}
          />
          {drawn.map((line) => (
            <Path
              key={line.id}
              d={line.path}
              fill="none"
              stroke={line.stroke}
              strokeWidth={line.id === focusPlayerId ? 3 : 1.75}
              strokeLinejoin="round"
              strokeDasharray={line.strokeDasharray ?? undefined}
            />
          ))}
          {labelled.map((line, index) => {
            const labelY = labelYs[index] ?? 0;
            return (
              <G key={line.id}>
                <Line
                  x1={x(lastStep) + 2}
                  y1={y(finalStep?.chances[line.id] ?? 0)}
                  x2={x(lastStep) + 12}
                  y2={labelY}
                  stroke={line.stroke}
                  strokeWidth={1.25}
                />
                <SvgText
                  fontFamily={fontFamily}
                  x={x(lastStep) + 15}
                  y={labelY + 4}
                  fill={line.stroke}
                  fontSize={12}
                  fontWeight={line.id === focusPlayerId ? "800" : "600"}
                >
                  {shorten(line.name)}
                </SvgText>
              </G>
            );
          })}
          {drawn.map((line) => (
            <Circle
              key={line.id}
              cx={x(selectedStep)}
              cy={y(selected?.chances[line.id] ?? 0)}
              r={4}
              fill={line.stroke}
              stroke={themePalette.ink[950]}
              strokeWidth={1.5}
            />
          ))}
          {marked.map(({ badge, point }, index) => (
            <G key={point.turnId}>
              <Circle
                cx={x(point.step)}
                cy={badgeYs[index] ?? 0}
                r={8}
                fill={themePalette.ink[950]}
                stroke={themeColors.text.primary}
                strokeWidth={1.25}
              />
              <SvgText
                fontFamily={fontFamily}
                x={x(point.step)}
                y={(badgeYs[index] ?? 0) + 4}
                fill={themeColors.text.primary}
                fontSize={11}
                fontWeight="800"
                textAnchor="middle"
              >
                {badge}
              </SvgText>
            </G>
          ))}
        </Svg>
      ) : null}
      {/* Sits over the drawing so touch positions are always measured from it.
          A vertical swipe still scrolls the page. */}
      <View
        testID="win-chance-touch"
        style={[styles.touch, Platform.OS === "web" && styles.touchWeb]}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={selectAt}
        onResponderMove={selectAt}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  chart: {
    height: HEIGHT,
    width: "100%",
  },
  touch: {
    ...StyleSheet.absoluteFill,
  },
  touchWeb: {
    cursor: "pointer",
    touchAction: "pan-y",
    userSelect: "none",
  } as object,
});
