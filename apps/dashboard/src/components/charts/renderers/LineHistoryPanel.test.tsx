import type { ComponentProps, ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Records what the panel hands to recharts, then renders the real recharts
 * components so the SVG they draw can be checked too. jsdom has no layout, so
 * ResponsiveContainer would measure 0x0 and draw nothing: the chart gets a
 * fixed size instead, and line animation is off so dots render at once.
 */
const captured = vi.hoisted(() => ({
  chartData: [] as Array<Array<Record<string, unknown>>>,
  lines: [] as Array<Record<string, unknown>>,
  tooltips: [] as Array<Record<string, unknown>>,
  tooltipIndex: undefined as number | undefined,
}));

vi.mock("recharts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("recharts")>();

  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children?: ReactNode }) => <>{children}</>,
    LineChart: (props: ComponentProps<typeof actual.LineChart>) => {
      captured.chartData.push(props.data as Array<Record<string, unknown>>);
      return <actual.LineChart {...props} width={640} height={360} />;
    },
    Line: (props: ComponentProps<typeof actual.Line>) => {
      captured.lines.push(props as Record<string, unknown>);
      return <actual.Line {...props} isAnimationActive={false} />;
    },
    Tooltip: (props: ComponentProps<typeof actual.Tooltip>) => {
      captured.tooltips.push(props as Record<string, unknown>);
      return <actual.Tooltip {...props} defaultIndex={captured.tooltipIndex} />;
    },
  };
});

import { LineHistoryPanel } from "./LineHistoryPanel";

const ASTRA = { id: "player-astra", name: "Astra", color: "#3B82F6" };
const COMET = { id: "player-comet", name: "Comet", color: "#14B8A6" };
// An unlinked guest gets a per-seat id, so it is in exactly one game. It is
// not on the roster either: the panel finds it in that game's snapshot.
const GUEST = { id: "unlinked-snapshot:participant-row-7", name: "Guest", color: "#F59E0B" };

function seat(player: typeof ASTRA, score: number) {
  return {
    playerId: player.id,
    playerName: player.name,
    label: player.name,
    color: player.color,
    score,
    totalPrestige: score,
  };
}

// Astra misses game 4 and scores a real 0 in game 3. Comet misses game 2.
// The guest only plays game 3.
const GAMES = [
  { label: "Game 1", snapshot: { [ASTRA.id]: seat(ASTRA, 10), [COMET.id]: seat(COMET, 6) } },
  { label: "Game 2", snapshot: { [ASTRA.id]: seat(ASTRA, 12) } },
  {
    label: "Game 3",
    snapshot: {
      [ASTRA.id]: seat(ASTRA, 0),
      [COMET.id]: seat(COMET, 9),
      [GUEST.id]: seat(GUEST, 4),
    },
  },
  { label: "Game 4", snapshot: { [COMET.id]: seat(COMET, 3) } },
  { label: "Game 5", snapshot: { [ASTRA.id]: seat(ASTRA, 8), [COMET.id]: seat(COMET, 7) } },
];

type LineMode = "raw" | "cumulative" | "average";

function renderLineHistory(mode: LineMode, metricKey = "score") {
  const view = render(
    <LineHistoryPanel
      payload={{
        title: "Score over time",
        data: {
          data: GAMES,
          players: [ASTRA, COMET],
          metricKey,
          mode,
        },
      }}
    />,
  );

  return { view, rows: captured.chartData.at(-1) ?? [] };
}

function seriesFor(rows: Array<Record<string, unknown>>, playerId: string) {
  return rows.map((row) => row[playerId]);
}

function curveFor(container: HTMLElement, color: string) {
  const curve = container.querySelector<SVGPathElement>(
    `path.recharts-line-curve[stroke="${color}"]`,
  );
  if (!curve) {
    throw new Error(`No line drawn in ${color}`);
  }

  return curve.getAttribute("d") ?? "";
}

function subpathCount(pathData: string) {
  return pathData.match(/M/g)?.length ?? 0;
}

function dotCount(container: HTMLElement, color: string) {
  return container.querySelectorAll(`circle.recharts-line-dot[fill="${color}"]`).length;
}

describe("LineHistoryPanel with uneven attendance", () => {
  beforeEach(() => {
    captured.chartData.length = 0;
    captured.lines.length = 0;
    captured.tooltips.length = 0;
    captured.tooltipIndex = undefined;
  });

  it("keeps a missed game absent in raw mode, and a played 0 as 0", () => {
    const { rows } = renderLineHistory("raw");

    expect(rows.map((row) => row.label)).toEqual([
      "Game 1",
      "Game 2",
      "Game 3",
      "Game 4",
      "Game 5",
    ]);
    expect(seriesFor(rows, ASTRA.id)).toEqual([10, 12, 0, null, 8]);
    expect(seriesFor(rows, COMET.id)).toEqual([6, null, 9, 3, 7]);
    expect(seriesFor(rows, GUEST.id)).toEqual([null, null, 4, null, null]);
  });

  it("totals only the games each player played in cumulative mode", () => {
    const { rows } = renderLineHistory("cumulative");

    expect(seriesFor(rows, ASTRA.id)).toEqual([10, 22, 22, null, 30]);
    expect(seriesFor(rows, COMET.id)).toEqual([6, null, 15, 18, 25]);
    expect(seriesFor(rows, GUEST.id)).toEqual([null, null, 4, null, null]);
  });

  it("averages over games played, not over the game's position", () => {
    const { rows } = renderLineHistory("average");

    // Astra played 4 of 5 games (the 0 counts as played): 30 / 4 = 7.5.
    // Reading game 4 as 0 and dividing by position gave 30 / 5 = 6.
    expect(seriesFor(rows, ASTRA.id)).toEqual([10, 11, 22 / 3, null, 7.5]);
    expect(seriesFor(rows, COMET.id)).toEqual([6, null, 7.5, 6, 6.25]);
    expect(seriesFor(rows, GUEST.id)).toEqual([null, null, 4, null, null]);
  });

  it("breaks the line at a missed game and draws no dot for it", () => {
    const { view } = renderLineHistory("raw");

    expect(captured.lines.map((line) => line.dataKey)).toEqual([ASTRA.id, COMET.id, GUEST.id]);
    expect(captured.lines.every((line) => line.connectNulls === false)).toBe(true);

    // Astra: games 1-3, gap, game 5. Comet: game 1, gap, games 3-5.
    expect(subpathCount(curveFor(view.container, ASTRA.color))).toBe(2);
    expect(subpathCount(curveFor(view.container, COMET.color))).toBe(2);
    expect(dotCount(view.container, ASTRA.color)).toBe(4);
    expect(dotCount(view.container, COMET.color)).toBe(4);

    // The guest is a single point: one subpath, one dot, no line to 0.
    expect(subpathCount(curveFor(view.container, GUEST.color))).toBe(1);
    expect(dotCount(view.container, GUEST.color)).toBe(1);
  });

  it("leaves a player who missed the game out of that game's tooltip", () => {
    captured.tooltipIndex = 3; // Game 4: only Comet played.
    const { view } = renderLineHistory("raw");

    expect(captured.tooltips.at(-1)?.filterNull).toBe(true);

    const tooltip = view.container.querySelector<HTMLElement>(".recharts-default-tooltip");
    expect(tooltip).not.toBeNull();
    expect(tooltip).toHaveTextContent("Game 4");
    expect(tooltip).toHaveTextContent("Comet");
    expect(tooltip).toHaveTextContent("3");
    expect(tooltip).not.toHaveTextContent("Astra");
    expect(tooltip).not.toHaveTextContent("Guest");
  });

  it("shows the empty state when no game carries the metric, instead of flat zeros", () => {
    renderLineHistory("raw", "objectivePrestige");

    expect(screen.getByText("No games in the selected sample carry this metric yet.")).toBeInTheDocument();
    expect(captured.chartData).toHaveLength(0);
  });
});
