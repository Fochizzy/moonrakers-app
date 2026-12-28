const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const { projectRoot } = require("./support/ts-require.cjs");
const { getCachedCoachReport, runCoach } = require("@/lib/coach/coachRunner");
const { analyzeGame } = require("@/utils/gameCoach");
const { APP_ROUTES } = require("@/utils/appRoutes");
const { getAnalyticsHubCards } = require("@/utils/appHubs");

const read = (...parts) => fs.readFileSync(path.join(projectRoot, ...parts), "utf8");

assert.ok(fs.existsSync(path.join(projectRoot, "app", `${APP_ROUTES.gameCoach.slice(1)}.tsx`)));
assert.ok(getAnalyticsHubCards().some((card) => card.route === APP_ROUTES.gameCoach));
assert.match(
  read("app", "summary.tsx"),
  /<GameCoach game=\{game\} \/>[\s\S]*title="Overview"/,
  "expected the coach to be open on the summary, above the detailed cards",
);
assert.match(read("app", "index.tsx"), /<LastGameCoachLink \/>/, "finishing a game lands on Home, so it needs a way to the coach");
assert.doesNotMatch(
  read("components", "analytics", "GameCoach.tsx"),
  /analyzeGame/,
  "expected chances to be worked out in the runner, not while rendering",
);

// Opening Coach from a table-size chart must not fall back to another size's latest game.
const { sortHistoryGames } = require("@/lib/history/historyGameOrdering");
const saved = [
  { id: "latest-three", createdAt: 40, players: [1, 2, 3] },
  { id: "earlier-four", createdAt: 10, players: [1, 2, 3, 4] },
  { id: "legacy-four", createdAt: 20, participants: [1, 2, 3, 4] },
  { id: "unknown", createdAt: 30 },
];
assert.deepEqual(sortHistoryGames(saved, { tableSize: 4 }).map(game => game.id), ["legacy-four", "earlier-four"]);
assert.deepEqual(sortHistoryGames(saved, { tableSize: 5 }), []);
assert.equal(sortHistoryGames(saved, { tableSize: null })[0].id, "latest-three");
assert.equal(saved[0].id, "latest-three");

const input = {
  players: [{ id: "iris" }, { id: "theo" }],
  rounds: [1, 2, 2, 1, 3].map((prestige, index) => ({
    id: `t${index}`, playerId: index % 2 ? "theo" : "iris", prestige, metaType: "main",
  })),
  targetPrestige: 6,
  winnerId: "iris",
};

async function main() {
  let later = false;
  const run = new Promise((resolve) => runCoach("g1", input, resolve));
  setTimeout(() => { later = true; }, 0);
  const report = await run;
  assert.ok(later, "expected the coach to let other work go first");
  assert.deepEqual(report, analyzeGame(input), "expected sliced work to match the whole");
  assert.equal(getCachedCoachReport("g1", input), report);
  assert.equal(getCachedCoachReport("g1", { ...input, targetPrestige: 7 }), null, "a corrected game is redone");

  let called = false;
  runCoach("g2", input, () => { called = true; })();
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(called, false, "expected a cancelled run to stay silent");
  console.log("game-coach-wiring.test.cjs passed");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
