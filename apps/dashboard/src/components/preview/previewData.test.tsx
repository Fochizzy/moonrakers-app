import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DASHBOARD_CHARTS } from "@/components/charts/chartCatalog";
import { ChartRenderer } from "@/components/charts/ChartRenderer";

import {
  buildPreviewChartPayload,
  PREVIEW_FOCUS_PLAYER,
  PREVIEW_GAME_COUNT,
  PREVIEW_LEAGUE_ROWS,
  PREVIEW_LEAGUE_SUMMARY,
  PREVIEW_RIVAL_PLAYER,
} from "./previewData";
import * as previewSnapshot from "./previewSnapshot";
import {
  PREVIEW_ELO_HISTORY,
  PREVIEW_GAMES,
  PREVIEW_PLAYERS,
  PREVIEW_PRESTIGE_BY_OWN_ROUND,
} from "./previewSnapshot";

vi.mock("recharts", async () => {
  const { rechartsStub } = await import("../../test/rechartsStub");
  return rechartsStub;
});

/** Every string value reachable from `value`; object keys are not values. */
function collectStringValues(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(collectStringValues);
  if (value && typeof value === "object") {
    return Object.values(value).flatMap(collectStringValues);
  }
  return [];
}

describe("preview chart payloads", () => {
  it.each(DASHBOARD_CHARTS.map((chart) => [chart.key, chart.title]))(
    "renders %s (%s) without falling back to an empty state",
    (chartKey) => {
      const payload = buildPreviewChartPayload(chartKey);

      // A catalog entry with no payload would advertise a chart the preview
      // cannot actually show.
      expect(payload).not.toBeNull();

      const { container } = render(
        <ChartRenderer chartKey={chartKey} payload={payload!} />,
      );

      expect(container.querySelector(".empty")).toBeNull();
    },
  );
});

describe("preview league figures", () => {
  it("counts each player's games from the games they actually appear in", () => {
    expect(PREVIEW_LEAGUE_ROWS).toHaveLength(4);

    for (const row of PREVIEW_LEAGUE_ROWS) {
      const appearances = PREVIEW_GAMES.filter((game) =>
        game.some((result) => result.playerId === row.id),
      ).length;

      expect(row.games).toBe(appearances);
      expect(row.games).toBeLessThanOrEqual(PREVIEW_GAME_COUNT);
      expect(row.games).toBeGreaterThan(0);
    }
  });

  it("gives every player one rating point per game they played", () => {
    for (const row of PREVIEW_LEAGUE_ROWS) {
      const ratings = PREVIEW_ELO_HISTORY[row.id];

      expect(ratings).toHaveLength(row.games);
      expect(row.elo).toBe(ratings[ratings.length - 1]);
    }
  });

  it("shares out exactly one win per finished game", () => {
    const totalWins = PREVIEW_LEAGUE_ROWS.reduce(
      (total, row) => total + row.wins,
      0,
    );
    const gamesWithWinner = PREVIEW_GAMES.filter((game) =>
      game.some((result) => result.won),
    ).length;

    expect(totalWins).toBe(gamesWithWinner);
  });

  it("ranks the table by rating", () => {
    const ratings = PREVIEW_LEAGUE_ROWS.map((row) => row.elo);

    expect(ratings).toEqual([...ratings].sort((left, right) => right - left));
  });

  it("derives the league summary from the same rows the table renders", () => {
    const totalPrestige = PREVIEW_LEAGUE_ROWS.reduce(
      (total, row) => total + row.totalPrestige,
      0,
    );

    expect(PREVIEW_LEAGUE_SUMMARY.totalPrestige).toBe(totalPrestige);
    expect(PREVIEW_LEAGUE_SUMMARY.seatsPlayed).toBe(PREVIEW_GAMES.flat().length);
    expect(PREVIEW_LEAGUE_SUMMARY.closestMargin).toBeGreaterThanOrEqual(0);
    expect(PREVIEW_LEAGUE_SUMMARY.closestGameLabel).toMatch(/^G\d+$/);
  });

  it("points the matchup charts at the two most-seated players", () => {
    const bySeatCount = [...PREVIEW_LEAGUE_ROWS].sort(
      (left, right) => right.games - left.games,
    );

    expect(PREVIEW_FOCUS_PLAYER.id).toBe(bySeatCount[0]?.id);
    expect(PREVIEW_RIVAL_PLAYER.id).toBe(bySeatCount[1]?.id);
    expect(PREVIEW_FOCUS_PLAYER.id).not.toBe(PREVIEW_RIVAL_PLAYER.id);
  });
});

describe("preview snapshot integrity", () => {
  /**
   * An allowlist rather than a list of names to keep out: the preview is a
   * public page, so the test pins the four handles the players chose (public
   * by design) and fails on any other name, without the repo having to spell
   * out the private ones it is guarding against.
   */
  it("publishes only the players' chosen handles", () => {
    expect(PREVIEW_PLAYERS.map((player) => player.name).sort()).toEqual([
      "Fochizzy",
      "GregMtG",
      "Lurker",
      "RevLoki",
    ]);
    for (const player of PREVIEW_PLAYERS) {
      expect(player.id).toBe(player.name.toLowerCase());
    }

    // Every string the snapshot exports, at any depth, is one of those
    // players' ids, handles, or their own colour fields: a new free-text
    // field carrying a table name would fail here.
    const allowed = new Set<string>(
      PREVIEW_PLAYERS.flatMap((player) => [
        player.id,
        player.name,
        player.colorName,
        player.accent,
      ]),
    );
    const stray = collectStringValues(previewSnapshot).filter(
      (value) => !allowed.has(value),
    );
    expect(stray).toEqual([]);

    // Player-keyed maps carry the id as a key, which the value walk skips.
    const ids = new Set<string>(PREVIEW_PLAYERS.map((player) => player.id));
    for (const byPlayer of [PREVIEW_ELO_HISTORY, PREVIEW_PRESTIGE_BY_OWN_ROUND]) {
      expect(Object.keys(byPlayer).filter((key) => !ids.has(key))).toEqual([]);
    }
  });

  /**
   * Score is carried as the app recorded it, not recomputed. A quarter of the
   * rows sit above or below `prestige + 5·contracts + 3·assists − 4·failures`
   * because head-to-head mission bonuses are folded into the stored score and
   * are not a column on `game_participants`, so only the loose bound holds.
   */
  it("keeps every recorded score within reach of the scoring rules", () => {
    for (const game of PREVIEW_GAMES) {
      for (const result of game) {
        const withoutBonuses =
          result.totalPrestige +
          result.contracts * 5 +
          result.assists * 3 -
          result.failures * 4;

        expect(result.score).toBeGreaterThanOrEqual(0);
        expect(Math.abs(result.score - withoutBonuses)).toBeLessThanOrEqual(12);
      }
    }
  });

  it("keeps total prestige equal to its three recorded parts", () => {
    for (const game of PREVIEW_GAMES) {
      for (const result of game) {
        expect(result.totalPrestige).toBe(
          result.directPrestige +
            result.assistPrestigeReceived +
            result.objectivePrestige,
        );
      }
    }
  });
});
