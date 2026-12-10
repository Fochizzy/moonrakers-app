import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { loadLatestReplayGameIdWithClient } from "./loadGameArchive";

describe("loadLatestReplayGameIdWithClient", () => {
  it("finds the latest eligible game past a short first Data API page", async () => {
    const viewerId = "10000000-0000-4000-8000-000000000001";
    const otherProfileId = "10000000-0000-4000-8000-000000000002";
    const seatedGameId = "20000000-0000-4000-8000-000000000001";
    const legacyHostedGameId = "20000000-0000-4000-8000-000000000002";
    const unrelatedGameId = "20000000-0000-4000-8000-000000000003";
    const latestHostedGameId = "20000000-0000-4000-8000-000000000004";
    const games = [
      {
        id: seatedGameId,
        createdAt: "2026-12-05T00:00:00Z",
        finishedAt: "2026-12-06T00:00:00Z",
        hostId: otherProfileId,
        seatProfileIds: [viewerId],
      },
      {
        id: legacyHostedGameId,
        createdAt: "2026-12-07T00:00:00Z",
        finishedAt: null,
        hostId: viewerId,
        seatProfileIds: [],
      },
      {
        id: unrelatedGameId,
        createdAt: "2026-12-08T00:00:00Z",
        finishedAt: "2026-12-09T00:00:00Z",
        hostId: otherProfileId,
        seatProfileIds: [otherProfileId],
      },
      {
        id: latestHostedGameId,
        createdAt: "2026-12-04T00:00:00Z",
        finishedAt: "2026-12-08T00:00:00Z",
        hostId: viewerId,
        seatProfileIds: [],
      },
    ];
    const dataApiLimit = 2;
    const requestedCursors: Array<string | null> = [];
    const fetchPage: typeof fetch = async (input) => {
      const url = new URL(String(input));
      expect(url.pathname).toBe("/rest/v1/games");
      expect(url.searchParams.get("select")).toBe(
        "id,created_at,finished_at,viewer_seat:game_participants()",
      );
      expect(url.searchParams.get("status")).toBe("eq.finished");
      expect(url.searchParams.get("viewer_seat.profile_id")).toBe(`eq.${viewerId}`);
      expect(url.searchParams.get("or")).toBe(
        `(host_profile_id.eq.${viewerId},viewer_seat.not.is.null)`,
      );
      expect(url.searchParams.get("order")).toBe("id.asc");
      const requestedLimit = Number(url.searchParams.get("limit"));
      expect(requestedLimit).toBeGreaterThan(dataApiLimit);

      const cursor = url.searchParams.get("id");
      requestedCursors.push(cursor);
      const lastId = cursor?.slice("gt.".length) ?? "";
      const page = games
        .filter((game) => game.id > lastId)
        .filter(
          (game) =>
            game.hostId === viewerId || game.seatProfileIds.some((id) => id === viewerId),
        )
        .slice(0, Math.min(requestedLimit, dataApiLimit))
        .map((game) => ({
          id: game.id,
          created_at: game.createdAt,
          finished_at: game.finishedAt,
        }));

      return Response.json(page);
    };
    const supabase = createClient("https://example.invalid", "test-key", {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { fetch: fetchPage },
    });

    await expect(loadLatestReplayGameIdWithClient(supabase, viewerId)).resolves.toBe(
      latestHostedGameId,
    );
    expect(requestedCursors).toEqual([
      null,
      `gt.${legacyHostedGameId}`,
      `gt.${latestHostedGameId}`,
    ]);
  });
});
