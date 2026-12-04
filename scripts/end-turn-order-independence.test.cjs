const assert = require("node:assert/strict");

const { readGameScreenSource } = require("./support/game-screen-source.cjs");

const source = readGameScreenSource();

// End Turn must enable when the required fields are complete regardless of tap
// order. The chips and gate read the same draft, including on remount.

assert.match(
  source,
  /const contractChoice:\s*BinaryChoice =[^\n]*current\.contracts === 1[^\n]*\n\s*const failureChoice:\s*BinaryChoice =[^\n]*current\.failures === 1[\s\S]*const hasOutcomeSelection = contractChoice === 1 \|\| failureChoice === 1;/,
  "expected the End Turn gate and both chips to share the draft outcome",
);

assert.match(
  source,
  /const latestCurrentRef = useRef<CurrentTurnStats>\(current\);/,
  "expected the game screen to track the latest committed turn state in a ref",
);

assert.match(
  source,
  /if \(latestCurrentRef\.current !== current\) \{\s*commitGameplayPatch\(\{ current: latestCurrentRef\.current \}\);/,
  "expected pending taps to flush into the draft once it exists",
);

assert.match(
  source,
  /buildSubmitRoundCandidate\(\{\s*activeTurnPlayerId: activeTurnPlayer\.id,\s*current: latestCurrentRef\.current,/,
  "expected the saved round to be built from the same merged state the gate trusts",
);

assert.match(
  source,
  /buildEditRoundCandidate\(\{\s*editingRoundId,\s*current: latestCurrentRef\.current,/,
  "expected edited rounds to be built from the same merged state the gate trusts",
);

console.log("end-turn-order-independence.test.cjs passed");
