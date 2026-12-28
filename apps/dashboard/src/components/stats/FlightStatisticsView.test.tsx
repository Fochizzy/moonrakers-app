import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { FlightReport } from "@moonrakers/analytics-contract";
import { FlightStatisticsView } from "./FlightStatisticsView";

const report: FlightReport = { games: 2, archived: 1, complete: 1, verified: 1, rows: [
  { section: "partMarket", card: "p-st-spark-root", cardName: "Spark Root", name: "", n: 4, values: [3, 1, .25] },
  { section: "partMarket", card: "p-no-the-providence", cardName: "The Providence", name: "", n: 6, values: [1, 5, 5 / 6] },
] };

describe("flight charts", () => {
  it("shows both scopes in the chart and identifies a missing personal sample", async () => {
    const user = userEvent.setup();
    const yours = {...report, rows: [report.rows[0]!]};
    render(<FlightStatisticsView report={null} comparison={{yours,global:report}} size={null} initialSection="partMarket" />);
    const chart = screen.getByRole("region", {name:"Ship parts bought or traded out chart"});
    expect(within(chart).getByRole("button", {name:"View artwork for Spark Root · Yours"})).toBeInTheDocument();
    expect(within(chart).getByRole("button", {name:"View artwork for Spark Root · Global"})).toBeInTheDocument();
    await user.click(screen.getByText("All figures"));
    expect(screen.getByRole("columnheader", {name:"Scope"})).toBeInTheDocument();
    expect(screen.getByText("No sample")).toBeInTheDocument();
  });
  it("shows the matching artwork, updates measures and searches, and retains exact figures", async () => {
    const user = userEvent.setup();
    render(<FlightStatisticsView report={report} size={null} initialSection="partMarket" />);
    const chart = screen.getByRole("region", { name: "Ship parts bought or traded out chart" });
    const picture = within(chart).getByRole("button", { name: "View artwork for Spark Root" });
    expect(picture.querySelector("img")?.getAttribute("src")).toMatch(/\/parts\/p-st-spark-root.webp$/);
    await user.type(screen.getByRole("searchbox", { name: "Find a breakdown" }), "spark");
    expect(within(chart).queryByRole("button", { name: "View artwork for The Providence" })).toBeNull();
    expect(within(chart).getByText(/3 bought and 1 traded out/)).toBeInTheDocument();
    await user.selectOptions(screen.getByRole("combobox", { name: "Chart measure" }), "2");
    const row = within(chart).getByRole("button", { name: /Spark Root.*Trade-out rate/ });
    await user.click(row);
    expect(row).toHaveAttribute("aria-expanded", "true");
    expect(within(chart).getAllByText("25%").length).toBeGreaterThan(0);
    await user.click(screen.getByText("All figures"));
    expect(screen.getByRole("columnheader", { name: "Traded out" })).toBeInTheDocument();
  });
});
