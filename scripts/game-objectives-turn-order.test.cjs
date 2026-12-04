const assert = require("node:assert/strict");
const { readGameScreenSource } = require("./support/game-screen-source.cjs");

const source = readGameScreenSource();

assert.match(
  source,
  /playersInTurnOrder:\s*Player\[];/,
  "expected ObjectivesSection to accept the full player list in turn order",
);

assert.match(
  source,
  /playersInTurnOrder\.map\(\(player,\s*index\)\s*=>\s*\(/,
  "expected ObjectivesSection to render objective rows from the turn-order player list",
);

assert.doesNotMatch(
  source,
  /<ObjectiveRow[\s\S]*title=\{currentPlayerName\}[\s\S]*\{otherPlayers\.map\(/,
  "expected ObjectivesSection to stop rendering the current player separately ahead of the turn-order rows",
);

assert.match(
  source,
  /<ObjectivesSection[\s\S]*playersInTurnOrder=\{turnEditorPlayers\}/,
  "expected the live game screen to pass the turn-order player list (minus conceded players on a live turn) into ObjectivesSection",
);

console.log("game-objectives-turn-order.test.cjs passed");
