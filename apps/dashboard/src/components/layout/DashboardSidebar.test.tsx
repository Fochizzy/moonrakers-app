import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DashboardSidebar } from "./DashboardSidebar";

const { usePathnameMock, useSearchParamsMock } = vi.hoisted(() => ({
  usePathnameMock: vi.fn(() => "/"),
  useSearchParamsMock: vi.fn(() => new URLSearchParams()),
}));

vi.mock("next/navigation", () => ({
  usePathname: usePathnameMock,
  useSearchParams: useSearchParamsMock,
}));

function openEveryGroup() {
  for (const button of screen.getAllByRole("button", { expanded: false })) {
    if (button.getAttribute("aria-controls") !== "primary-navigation") fireEvent.click(button);
  }
}

describe("DashboardSidebar", () => {
  it("links every companion surface the app exposes", () => {
    usePathnameMock.mockReturnValue("/");
    render(<DashboardSidebar />);
    openEveryGroup();

    const hrefs = screen
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"));

    expect(hrefs).toEqual([
      "/app/",
      "/",
      "/app/?initialTab=game",
      "/app/connect-online",
      "/history",
      "/app/game-coach",
      "/card-rankings",
      "/strategy-charts",
      "/combos",
      "/flight-statistics",
      "/stats",
      "/compare",
      "/elo",
      "/insights",
      "/charts",
      "/analytics",
      "/app/quarterly-trends",
      "/app/pace",
      "/app/online-game",
      "/app/online-data",
      "/app/ai-crew-games",
      "/profile",
      "/players",
      "/player-profile",
      "/player-cards",
      "/app/add-players",
      "/definitions",
      "/app/data-backup",
    ]);
  });

  it.each([
    ["/summary/game-1", "Past games"],
    ["/game-trends/game-1", "Past games"],
    ["/charts/pace", "Charts"],
    ["/card-rankings", "Card Rankings"],
  ])("marks the parent destination for %s without also highlighting Home", (path, label) => {
    usePathnameMock.mockReturnValue(path);
    render(<DashboardSidebar />);

    expect(screen.getByRole("link", { current: "page" })).toHaveTextContent(label);
  });

  it("does not highlight a menu option for a shared route prefix", () => {
    usePathnameMock.mockReturnValue("/charts-archive");
    render(<DashboardSidebar />);

    expect(screen.queryByRole("link", { current: "page" })).not.toBeInTheDocument();
  });

  it("keeps Profile and Profiles from matching each other", () => {
    usePathnameMock.mockReturnValue("/player-profile/p1");
    render(<DashboardSidebar />);

    expect(screen.getByRole("link", { current: "page" })).toHaveAttribute(
      "href",
      "/player-profile",
    );
  });

  it("carries the focus player only to routes that read it", () => {
    usePathnameMock.mockReturnValue("/");
    useSearchParamsMock.mockReturnValue(
      new URLSearchParams({ focusPlayerId: "p1" }),
    );
    render(<DashboardSidebar />);
    openEveryGroup();

    const hrefFor = (label: string) =>
      screen.getByRole("link", { name: label }).getAttribute("href");

    expect(hrefFor("Open full app")).toBe("/app/");
    expect(hrefFor("Stats")).toBe("/stats?focusPlayerId=p1");
    expect(hrefFor("Player cards")).toBe("/player-cards?focusPlayerId=p1");
    // History and Definitions ignore the parameter, so it is not appended.
    expect(hrefFor("Past games")).toBe("/history");
    expect(hrefFor("Definitions")).toBe("/definitions");

    useSearchParamsMock.mockReturnValue(new URLSearchParams());
  });

  it("opens the group that holds the current page and keeps the main pages in view", () => {
    usePathnameMock.mockReturnValue("/elo");
    render(<DashboardSidebar />);

    expect(screen.getByRole("button", { name: /Player stats/ })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: /Cards and strategy/ })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link", { name: "Card Rankings" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Game Coach" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: /Player stats/ }));
    expect(screen.queryByRole("link", { name: "ELO ratings" })).not.toBeInTheDocument();
  });

  it("finds a page by its old name and says when nothing matches", () => {
    usePathnameMock.mockReturnValue("/");
    render(<DashboardSidebar />);

    fireEvent.change(screen.getByRole("searchbox", { name: "Find a page" }), { target: { value: "roster" } });
    expect(screen.getByRole("link", { name: "All players" })).toHaveAttribute("href", "/players");
    expect(screen.queryByRole("link", { name: "Home" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("searchbox", { name: "Find a page" }), { target: { value: "zzz" } });
    expect(screen.getByRole("status")).toHaveTextContent("No page matches that search.");
  });
});
