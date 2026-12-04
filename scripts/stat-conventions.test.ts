// Shared statistical conventions (packages/analytics-contract/src/statConventions.ts).
import assert from "node:assert/strict";
import {
  CORRELATION_MIN_GAMES,
  isEarlyRead,
  parWinRate,
  readCorrelation,
} from "../packages/analytics-contract/src/statConventions.ts";

const tooFew = readCorrelation(0.9, CORRELATION_MIN_GAMES - 1);
assert.equal(tooFew.kind, "insufficient", "a strong r on too few games is not shown as a number");

const undefinedRead = readCorrelation(Number.NaN, 20);
assert.equal(undefinedRead.kind, "undefined", "an undefined statistic is not reported as 0");

const strong = readCorrelation(-0.62, 20);
assert.equal(strong.kind, "value");
if (strong.kind === "value") {
  assert.equal(strong.strength, "strong");
  assert.equal(strong.direction, "negative");
}

const moderate = readCorrelation(0.3, 20);
assert.equal(moderate.kind === "value" && moderate.strength, "moderate", "0.3 is moderate");

const noLink = readCorrelation(0.05, 20);
assert.equal(noLink.kind === "value" && noLink.direction, "none", "tiny r has no direction");

assert.equal(isEarlyRead(3), true);
assert.equal(isEarlyRead(5), false);
assert.equal(parWinRate(4), 0.25);
assert.equal(parWinRate(1), null);
console.log("stat conventions ok");
