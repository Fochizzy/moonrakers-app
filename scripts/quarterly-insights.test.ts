import assert from "node:assert/strict";

import {
  buildQuarterlyComparisonRows,
  buildQuarterlyInsights,
} from "../utils/quarterlyInsights.ts";

// RevLoki's real Q4 2026 read against all time, as the RPC returned it.
const revLoki = {
  playerId: "rev",
  playerName: "RevLoki",
  quarterKey: "2026-Q4",
  quarterLabel: "Q4 2026",
  isCurrentQuarter: true,
  quarterProgress: 0.706,
  playerOptions: [],
  availableQuarters: [],
  elo: {
    allTime: { rating: 60, peak: 80, avgDelta: 1.9, games: 32, rank: 1, rankedPlayers: 4 },
    quarter: { rating: 31, peak: 49, avgDelta: 4.4, games: 7, rank: 1, rankedPlayers: 4 },
  },
  windows: {
    quarter: {
      games: 7, wins: 5, winRate: 0.7143, avgPlace: 1.57, finishScore: 0.7857,
      avgPrestige: 13.14, prestigeIndex: 1.221, contractsPerGame: 5.86,
      failuresPerGame: 0.14, contractSuccessRate: 0.9762, assistsPerGame: 1.86,
      avgWinMargin: 5.2, avgLossDeficit: 5, gamesPerWeek: 0.76,
    },
    allTime: {
      games: 32, wins: 16, winRate: 0.5, avgPlace: 1.81, finishScore: 0.6458,
      avgPrestige: 12.41, prestigeIndex: 1.145, contractsPerGame: 5.84,
      failuresPerGame: 0.5, contractSuccessRate: 0.9212, assistsPerGame: 1.28,
      avgWinMargin: 5.88, avgLossDeficit: 5.38, gamesPerWeek: 0.91,
    },
  },
  history: [
    { key: "2026-Q2", label: "Q2 2026", isCurrent: false, games: 15, wins: 7, winRate: 0.4667, quarterElo: 29 },
    { key: "2026-Q3", label: "Q3 2026", isCurrent: false, games: 10, wins: 4, winRate: 0.4, quarterElo: 33 },
    { key: "2026-Q4", label: "Q4 2026", isCurrent: true, games: 7, wins: 5, winRate: 0.7143, quarterElo: 31 },
  ],
  opponents: [
    { opponentId: "f", name: "Fochizzy", quarterGames: 7, quarterAhead: 6, allTimeGames: 27, allTimeAhead: 18 },
    { opponentId: "l", name: "Lurker", quarterGames: 6, quarterAhead: 4, allTimeGames: 18, allTimeAhead: 13 },
    { opponentId: "g", name: "GregMtG", quarterGames: 3, quarterAhead: 2, allTimeGames: 26, allTimeAhead: 14 },
  ],
};

const byKey = (list: Array<{ key: string; tone: string; text: string }>) =>
  Object.fromEntries(list.map((item) => [item.key, item]));

// Second person when it is your own page.
const self = byKey(buildQuarterlyInsights(revLoki, { isSelf: true }));
assert.equal(self.overall.tone, "up");
assert.equal(
  self.overall.text,
  "Overall, you are playing better this quarter than your all-time norm, with an average place of 1.57 against 1.81 all time.",
);
assert.equal(
  self["win-rate"].text,
  "You are winning 71% of games this quarter (5 of 7), up from 50% all time.",
);
assert.equal(
  self.elo.text,
  "Your Q4 2026 rating is +31, 1st of 4 for the quarter; all time you are at +60, 1st of 4.",
);
assert.equal(self["elo-delta"].tone, "up");
assert.match(self["previous-quarter"].text, /^Compared with last quarter \(Q3 2026\), your win rate is up from 40% to 71%/);
assert.equal(
  self.failures.text,
  "Failed missions are down to 0.14 a game from 0.5 all time, putting contract success at 98% (all time 92%).",
);
assert.equal(self.prestige.tone, "up");
assert.equal(self.assists.tone, "info");
assert.match(self["matchup-up"].text, /^Against Fochizzy, you finished ahead 6 of 7 times this quarter \(86%\)/);
// Fochizzy moved 19 points; Lurker (-5) and GregMtG (+13) stay inside the 15-point bar.
assert.equal(self["matchup-down"], undefined);
// 0.76 vs 0.91 games a week is under the 25% swing needed to mention pace.
assert.equal(self.pace, undefined);
assert.equal(self["small-sample"], undefined);

// Third person when viewing someone else.
const other = byKey(buildQuarterlyInsights(revLoki, { isSelf: false }));
assert.equal(
  other["win-rate"].text,
  "RevLoki is winning 71% of games this quarter (5 of 7), up from 50% all time.",
);
assert.match(other.overall.text, /than their all-time norm/);
assert.equal(
  self["elo-delta"].text,
  "You are gaining 4.4 rating points a game this quarter, against an all-time average of +1.9 a game.",
);
assert.match(other["matchup-up"].text, /^Against Fochizzy, RevLoki finished ahead/);

// A short quarter gets a caution first, and an empty one says so plainly.
const short = buildQuarterlyInsights(
  { ...revLoki, windows: { ...revLoki.windows, quarter: { ...revLoki.windows.quarter, games: 2, wins: 1 } } },
  { isSelf: true },
);
assert.equal(short[0].key, "small-sample");
assert.match(short[0].text, /^Only 2 games this quarter so far/);

const empty = buildQuarterlyInsights(
  { ...revLoki, windows: { ...revLoki.windows, quarter: { games: 0, wins: 0 } } },
  { isSelf: true },
);
assert.equal(empty.length, 1);
assert.equal(empty[0].key, "no-quarter-games");

const never = buildQuarterlyInsights(
  { ...revLoki, windows: { quarter: { games: 0, wins: 0 }, allTime: { games: 0, wins: 0 } } },
  { isSelf: false },
);
assert.equal(never[0].text, "RevLoki hasn't finished any games yet, so there is nothing to compare.");

// Comparison table: fewer failures is better, a lower average place is better.
const rows = Object.fromEntries(
  buildQuarterlyComparisonRows(revLoki.windows.quarter, revLoki.windows.allTime).map((row) => [row.key, row]),
);
assert.equal(rows.winRate.quarter, "71%");
assert.equal(rows.winRate.direction, "better");
assert.equal(rows.failuresPerGame.direction, "better");
assert.equal(rows.avgPlace.direction, "better");
assert.equal(rows.prestigeIndex.quarter, "+22%");
assert.equal(rows.assistsPerGame.direction, "none");

console.log("quarterly insights ok");
