const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { readGameScreenSource } = require("./support/game-screen-source.cjs");

const projectRoot = path.resolve(__dirname, "..");

function read(relPath) {
  return fs.readFileSync(path.join(projectRoot, relPath), "utf8");
}

const controllerSource = read(path.join("lib", "game-session", "useGameSessionController.ts"));
const gameSource = readGameScreenSource();

assert.match(
  controllerSource,
  /const \[isFinishingGame, setIsFinishingGame\] = useState\(false\);/,
  "expected useGameSessionController to track an in-flight finish-game save state",
);

assert.match(
  controllerSource,
  /if \(isFinishingGame\) \{\s*return;\s*\}/,
  "expected useGameSessionController to bail out when a finish-game save is already running",
);

assert.match(
  controllerSource,
  /isFinishingGame,\s*commitFinishGame/,
  "expected useGameSessionController to expose the in-flight finish-game state",
);

// There is no manual Finish button: reaching the target ends the game from
// End Turn, and every early ending goes through Concessions. That button must
// still stand down while a save is in flight.
assert.match(
  gameSource,
  /concessionsDisabled:\s*boolean;/,
  "expected ActionsSection to accept a concessionsDisabled prop for the Concessions CTA",
);

assert.match(
  gameSource,
  /disabled=\{concessionsDisabled\}[\s\S]*onPress=\{onOpenConcessions\}/,
  "expected the Concessions button to disable itself while a save is in flight",
);

assert.match(
  gameSource,
  /concessionsDisabled=\{isFinishingGame \|\|/,
  "expected app/game.tsx to wire the shared finish-game loading state into ActionsSection",
);

assert.match(
  gameSource,
  /pointerEvents=\{isFinishingGame \? 'none' : 'auto'\}/,
  "expected gameplay inputs to stop accepting taps while Finish saves",
);
assert.match(
  gameSource,
  /function commitGameplayPatch[\s\S]*if \(!activeGame \|\| finishPendingRef\.current\)/,
  "expected queued input callbacks to leave the submitted draft unchanged",
);

assert.doesNotMatch(
  gameSource,
  /onFinishGame/,
  "expected the manual Finish Game action to be gone",
);

assert.doesNotMatch(
  gameSource,
  /await commitFinishGame\(\);[\s\S]*loadHydratedCloudState\(authSession as any\)/,
  "expected app/game.tsx to stop reloading the shared cloud snapshot after commitFinishGame because the controller already rehydrates it",
);

console.log("finish-game-submit-guard.test.cjs passed");
