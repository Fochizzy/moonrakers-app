import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  requireDashboardAccessMock,
  createAnalyticsRpcClientMock,
  getPlayerProfileScreenMock,
} = vi.hoisted(() => ({
  requireDashboardAccessMock: vi.fn(),
  createAnalyticsRpcClientMock: vi.fn(),
  getPlayerProfileScreenMock: vi.fn(),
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
  getPlayerProfileScreen: getPlayerProfileScreenMock,
}));

import { loadProfileScreen } from "./loadProfileScreen";

describe("loadProfileScreen", () => {
  const client = { rpc: vi.fn() };

  beforeEach(() => {
    requireDashboardAccessMock.mockReset();
    createAnalyticsRpcClientMock.mockReset();
    getPlayerProfileScreenMock.mockReset();

    requireDashboardAccessMock.mockResolvedValue({
      supabase: { from: vi.fn() },
      userId: "viewer-profile-id",
    });
    createAnalyticsRpcClientMock.mockReturnValue(client);
    getPlayerProfileScreenMock.mockResolvedValue({ hero: {} });
  });

  it("uses the focused player's saved portrait instead of a published snapshot", async () => {
    const hero = { id: "focused-player-id", color: "orange", assignedCardArtIndex: 25, name: "Pilot" };
    getPlayerProfileScreenMock.mockResolvedValue({ hero });
    const fetchPortrait = vi.fn().mockResolvedValue({
      data: [{ id: hero.id, favorite_color: "blue", assigned_card_art_index: 0 }],
    });
    requireDashboardAccessMock.mockResolvedValue({
      supabase: { from: () => ({ select: () => ({ in: fetchPortrait }) }) },
      userId: "viewer-profile-id",
    });

    const payload = await loadProfileScreen({ focusPlayerId: hero.id });
    expect(payload.hero).toEqual({ ...hero, color: "blue", assignedCardArtIndex: 0 });
  });

  it("reads as the authenticated profile with the requested player in focus", async () => {
    await loadProfileScreen({
      focusPlayerId: "focused-player-id",
      opponentId: "rival-player-id",
    });

    expect(getPlayerProfileScreenMock).toHaveBeenCalledWith(client, {
      profileId: "viewer-profile-id",
      focusPlayerId: "focused-player-id",
      opponentId: "rival-player-id",
    });
  });

  it("nulls out blank query-string filters rather than sending them as uuids", async () => {
    await loadProfileScreen({ focusPlayerId: "", opponentId: "" });

    expect(getPlayerProfileScreenMock).toHaveBeenCalledWith(client, {
      profileId: "viewer-profile-id",
      focusPlayerId: null,
      opponentId: null,
    });
  });
});
