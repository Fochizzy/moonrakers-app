import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  requireDashboardAccessMock,
  createAnalyticsRpcClientMock,
  getEloScreenMock,
} = vi.hoisted(() => ({
  requireDashboardAccessMock: vi.fn(),
  createAnalyticsRpcClientMock: vi.fn(),
  getEloScreenMock: vi.fn(),
}));

vi.mock("../auth/serverAccess", () => ({
  requireDashboardAccess: requireDashboardAccessMock,
}));

vi.mock("./rpcClient", () => ({
  createAnalyticsRpcClient: createAnalyticsRpcClientMock,
}));

vi.mock("./reconcileViewerRollup", () => ({
  reconcileViewerRollup: vi.fn(),
}));

vi.mock("@moonrakers/analytics-contract", () => ({
  getEloScreen: getEloScreenMock,
}));

import { loadEloScreen } from "./loadEloScreen";

describe("loadEloScreen", () => {
  const client = { rpc: vi.fn() };

  beforeEach(() => {
    requireDashboardAccessMock.mockReset();
    createAnalyticsRpcClientMock.mockReset();
    getEloScreenMock.mockReset();

    requireDashboardAccessMock.mockResolvedValue({
      supabase: { from: vi.fn() },
      userId: "viewer-profile-id",
    });
    createAnalyticsRpcClientMock.mockReturnValue(client);
    getEloScreenMock.mockResolvedValue({ leaderboardRows: [] });
  });

  it("uses the saved portrait on both the all-time and quarterly leaderboard", async () => {
    const row = { playerId: "player-id", color: "orange", assignedCardArtIndex: 25, currentElo: 120 };
    getEloScreenMock.mockResolvedValue({
      leaderboardRows: [row],
      quarterlyLeaderboards: [{ key: "2026-Q4", rows: [row] }],
    });
    const fetchPortraits = vi.fn().mockResolvedValue({
      data: [{ id: "player-id", favorite_color: "blue", assigned_card_art_index: 0 }],
    });
    requireDashboardAccessMock.mockResolvedValue({
      supabase: { from: () => ({ select: () => ({ in: fetchPortraits }) }) },
      userId: "viewer-profile-id",
    });

    const payload = await loadEloScreen();
    const expected = { ...row, color: "blue", assignedCardArtIndex: 0 };
    expect(payload.leaderboardRows).toEqual([expected]);
    expect(payload.quarterlyLeaderboards?.[0].rows).toEqual([expected]);
    expect(fetchPortraits).toHaveBeenCalledWith("id", ["player-id"]);
  });

  it("always reads as the authenticated profile and passes the focus separately", async () => {
    await loadEloScreen({
      focusPlayerId: "focused-player-id",
      opponentId: "rival-player-id",
      sortKey: "wins",
    });

    expect(getEloScreenMock).toHaveBeenCalledWith(client, {
      profileId: "viewer-profile-id",
      focusPlayerId: "focused-player-id",
      opponentId: "rival-player-id",
      sortKey: "wins",
    });
  });

  it("drops the blank filters the in-page form submits instead of casting them to uuid", async () => {
    // `?opponentId=&sortKey=elo` is what the ELO toolbar produces for "Any
    // rival"; forwarding "" made Postgres fail the whole call on the cast.
    await loadEloScreen({
      focusPlayerId: "focused-player-id",
      opponentId: "",
      sortKey: "elo",
    });

    expect(getEloScreenMock).toHaveBeenCalledWith(client, {
      profileId: "viewer-profile-id",
      focusPlayerId: "focused-player-id",
      opponentId: null,
      sortKey: "elo",
    });
  });

  it("treats the literal none sentinel as no filter", async () => {
    await loadEloScreen({
      focusPlayerId: "none",
      opponentId: "none",
      sortKey: "  ",
    });

    expect(getEloScreenMock).toHaveBeenCalledWith(client, {
      profileId: "viewer-profile-id",
      focusPlayerId: null,
      opponentId: null,
      sortKey: null,
    });
  });
});
