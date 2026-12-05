import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ChartRenderer } from "./ChartRenderer";

describe("ChartRenderer", () => {
  it("routes compare datasets into the comparison renderer family", () => {
    render(
      <ChartRenderer
        chartKey="compare"
        payload={{
          chartKey: "compare",
          generatedAt: "2026-07-04T03:00:00.000Z",
          title: "Compare players",
          data: { rows: [] },
        }}
      />,
    );

    expect(screen.getByText("Comparison Family")).toBeInTheDocument();
  });

  it("renders visible labels for comparison chart axes and series using the active metric", () => {
    render(
      <ChartRenderer
        chartKey="compare"
        payload={{
          chartKey: "compare",
          generatedAt: "2026-07-06T03:00:00.000Z",
          title: "Compare players",
          data: {
            rows: [
              { label: "Game 1", focusValue: 9, compareValue: 11 },
              { label: "Game 2", focusValue: 12, compareValue: 15 },
            ],
            metricKey: "failures",
            primaryLabel: "Fochizzy",
            comparisonLabel: "Corey",
          },
        }}
      />,
    );

    expect(screen.getByText("X: Failures")).toBeInTheDocument();
    expect(screen.getByText("Y: Shared game")).toBeInTheDocument();
    const figure = screen.getByRole("figure", { name: "Fochizzy vs Corey by failures" });
    const legend = within(figure).getByRole("list", { name: "Chart series" });
    expect(legend).toHaveTextContent("Fochizzy");
    expect(legend).toHaveTextContent("Corey");

    const disclosure = within(figure).getByText("Chart data");
    fireEvent.click(disclosure);
    expect(disclosure.closest("details")).toHaveAttribute("open");
    const table = within(figure).getByRole("table", { name: "Fochizzy vs Corey by failures" });
    expect(within(table).getByRole("columnheader", { name: "Corey" })).toBeInTheDocument();
    const firstGame = within(table).getByRole("row", { name: "Game 1 9 11" });
    expect(within(firstGame).getByRole("rowheader", { name: "Game 1" })).toBeInTheDocument();
  });

  it("routes sparkline datasets into the sparkline renderer family", () => {
    render(
      <ChartRenderer
        chartKey="sparkline"
        payload={{
          chartKey: "sparkline",
          generatedAt: "2026-07-06T03:00:00.000Z",
          title: "Sparkline",
          data: {
            data: [
              { label: "Game 1", assistEfficiency: 2 },
              { label: "Game 2", assistEfficiency: 4 },
            ],
            comparisonData: [
              { label: "Game 1", assistEfficiency: 1 },
              { label: "Game 2", assistEfficiency: 3 },
            ],
            metricKey: "assistEfficiency",
            primaryLabel: "Fochizzy",
            comparisonLabel: "Corey",
          },
        }}
      />,
    );

    expect(screen.getByText("Sparkline Family")).toBeInTheDocument();
    expect(screen.getByText("X: Game")).toBeInTheDocument();
    expect(screen.getByText("Y: Assist Efficiency")).toBeInTheDocument();
    expect(screen.queryByText("Comparison Family")).not.toBeInTheDocument();
  });

  it("routes radar datasets into a polar radar profile", () => {
    render(
      <ChartRenderer
        chartKey="radar"
        payload={{
          chartKey: "radar",
          generatedAt: "2026-07-06T03:00:00.000Z",
          title: "Radar",
          data: {
            rows: [
              { label: "Finisher", focusValue: 0.7, compareValue: 0.4 },
              { label: "Starter", focusValue: 0.5, compareValue: 0.6 },
              { label: "Supporter", focusValue: 0.3, compareValue: 0.8 },
              { label: "Receiver", focusValue: 0.6, compareValue: 0.4 },
            ],
          },
        }}
      />,
    );

    expect(screen.getByText("Radar Profile")).toBeInTheDocument();
    expect(screen.queryByText("Comparison Family")).not.toBeInTheDocument();
  });

  it("routes line-chart datasets into the line-history renderer family", () => {
    render(
      <ChartRenderer
        chartKey="line_chart"
        payload={{
          chartKey: "line_chart",
          generatedAt: "2026-07-06T03:00:00.000Z",
          title: "Line Chart",
          data: {
            data: [
              {
                label: "Game 1",
                snapshot: {
                  "focus-player": {
                    score: 12,
                    playerName: "Fochizzy",
                  },
                  "rival-player": {
                    score: 9,
                    playerName: "Corey",
                  },
                },
              },
              {
                label: "Game 2",
                snapshot: {
                  "focus-player": {
                    score: 16,
                    playerName: "Fochizzy",
                  },
                  "rival-player": {
                    score: 11,
                    playerName: "Corey",
                  },
                },
              },
            ],
            players: [
              { id: "focus-player", name: "Fochizzy", color: "#3B82F6" },
              { id: "rival-player", name: "Corey", color: "#A855F7" },
            ],
            statKey: "score",
            selectedPlayerIds: ["focus-player", "rival-player"],
            mode: "average",
          },
        }}
      />,
    );

    expect(screen.getByText("Line History")).toBeInTheDocument();
    expect(screen.queryByText("Chart Family")).not.toBeInTheDocument();
  });

  it("routes elo datasets into the elo trend renderer family", () => {
    render(
      <ChartRenderer
        chartKey="elo"
        payload={{
          chartKey: "elo",
          generatedAt: "2026-07-06T03:00:00.000Z",
          title: "Elo trend",
          data: {
            primaryLabel: "River",
            comparisonLabel: "Sam",
            opponentId: "rival",
            data: [
              { label: "Game 1", elo: 1000, compareElo: 1018 },
              { label: "Game 2", elo: 1024, compareElo: null },
            ],
          },
        }}
      />,
    );

    expect(screen.getByText("Elo Trend")).toBeInTheDocument();
    const legend = screen.getByLabelText("Chart series");
    expect(legend).toHaveTextContent("River");
    expect(legend).toHaveTextContent("Sam");
    expect(screen.queryByText("Cartesian Family")).not.toBeInTheDocument();
  });

  it("shows only the focus player when Opponent is None", () => {
    render(
      <ChartRenderer
        chartKey="elo"
        payload={{
          chartKey: "elo",
          generatedAt: "2026-07-06T03:00:00.000Z",
          data: {
            primaryLabel: "River",
            comparisonLabel: "Sam",
            opponentId: null,
            data: [{ label: "Game 1", elo: 939, compareElo: 1018 }],
          },
        }}
      />,
    );

    const legend = screen.getByLabelText("Chart series");
    expect(legend).toHaveTextContent("River");
    expect(legend).not.toHaveTextContent("Sam");
  });

  it("keeps both series from legacy Elo payloads without an opponent field", () => {
    render(
      <ChartRenderer
        chartKey="elo"
        payload={{
          chartKey: "elo",
          generatedAt: "2026-07-06T03:00:00.000Z",
          data: {
            primaryLabel: "River",
            comparisonLabel: "Sam",
            data: [{ label: "Game 1", focusElo: 939, opponentElo: 1018 }],
          },
        }}
      />,
    );

    const legend = screen.getByLabelText("Chart series");
    expect(legend).toHaveTextContent("River");
    expect(legend).toHaveTextContent("Sam");
  });

  it("renders each directed connection once when published aliases repeat it", () => {
    render(
      <ChartRenderer
        chartKey="relationship_graph"
        payload={{
          chartKey: "relationship_graph",
          generatedAt: "2026-07-06T03:00:00.000Z",
          title: "Assist Network",
          data: {
            players: [
              { id: "fochizzy", name: "Fochizzy", color: "#3B82F6" },
              { id: "greg", name: "GregMTG", color: "#14B8A6" },
              { id: "corey", name: "Corey", color: "#F59E0B" },
            ],
            edges: [{ fromId: "fochizzy", toId: "greg", weight: 4 }],
            relationships: [
              {
                id: "fochizzy-greg",
                from: "fochizzy",
                to: "greg",
                label: "Fochizzy → GregMTG",
                weight: 4,
              },
              {
                id: "greg-corey",
                from: "greg",
                to: "corey",
                label: "GregMTG -> Corey",
                weight: 2,
              },
            ],
          },
        }}
      />,
    );

    expect(screen.getByText("Assist Flow Network")).toBeInTheDocument();
    expect(screen.getByLabelText("Assist network diagram")).toBeInTheDocument();
    const players = screen.getByRole("list", { name: "Numbered players in the assist network" });
    expect(within(players).getByText("Fochizzy")).toBeInTheDocument();
    expect(within(players).getByText("GregMTG")).toBeInTheDocument();
    expect(within(players).getByText("Corey")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Chart data"));
    const table = screen.getByRole("table", { name: "Who helped whom" });
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    expect(within(table).getByRole("row", { name: /Fochizzy GregMTG/ })).toBeInTheDocument();
    expect(screen.queryByText("Network Family")).not.toBeInTheDocument();
  });

  it("renders relationship graphs from assist-network edge payloads that use sourceId and assistCount fields", () => {
    render(
      <ChartRenderer
        chartKey="relationship_graph"
        payload={{
          chartKey: "relationship_graph",
          generatedAt: "2026-07-06T03:00:00.000Z",
          title: "Assist Network",
          data: {
            nodes: [
              { id: "fochizzy", label: "Fochizzy", color: "#3B82F6" },
              { id: "greg", label: "GregMTG", color: "#14B8A6" },
              { id: "corey", label: "Corey", color: "#F59E0B" },
            ],
            edges: [
              {
                id: "fochizzy__greg",
                sourceId: "fochizzy",
                targetId: "greg",
                assistCount: 4,
              },
              {
                id: "greg__corey",
                sourceId: "greg",
                targetId: "corey",
                assistPrestige: 2,
              },
            ],
          },
        }}
      />,
    );

    expect(screen.getByLabelText("Assist network diagram")).toBeInTheDocument();
    const players = screen.getByRole("list", { name: "Numbered players in the assist network" });
    expect(within(players).getByText("Fochizzy")).toBeInTheDocument();
    expect(within(players).getByText("GregMTG")).toBeInTheDocument();
    expect(within(players).getByText("Corey")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Chart data"));
    const table = screen.getByRole("table", { name: "Who helped whom" });
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    expect(within(table).getByRole("row", { name: /Fochizzy GregMTG/ })).toBeInTheDocument();
  });

  it("renders relationship graphs from published links arrays", () => {
    render(
      <ChartRenderer
        chartKey="relationship_graph"
        payload={{
          chartKey: "relationship_graph",
          generatedAt: "2026-07-06T03:00:00.000Z",
          title: "Assist Network",
          data: {
            nodes: [
              { id: "fochizzy", label: "Fochizzy", color: "#3B82F6" },
              { id: "greg", label: "GregMTG", color: "#14B8A6" },
              { id: "corey", label: "Corey", color: "#F59E0B" },
            ],
            links: [
              {
                id: "fochizzy__greg",
                source: "fochizzy",
                target: "greg",
                value: 1.5,
                labelText: "1.5/game",
              },
              {
                id: "greg__corey",
                source: "greg",
                target: "corey",
                value: 0.8,
                labelText: "0.8/game",
              },
            ],
          },
        }}
      />,
    );

    expect(screen.getByLabelText("Assist network diagram")).toBeInTheDocument();
    const players = screen.getByRole("list", { name: "Numbered players in the assist network" });
    expect(within(players).getByText("Fochizzy")).toBeInTheDocument();
    expect(within(players).getByText("GregMTG")).toBeInTheDocument();
    expect(within(players).getByText("Corey")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Chart data"));
    const table = screen.getByRole("table", { name: "Who helped whom" });
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    expect(within(table).getByRole("row", { name: /Fochizzy GregMTG/ })).toBeInTheDocument();
  });
});
