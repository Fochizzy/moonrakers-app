// Ratchet for the theme migration: files on the legacy allowlist may keep their
// existing hex colors but not gain more, and the allowlist may only shrink.
// Lower BUDGET whenever a migration removes literals.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const allowlist = require(path.join(projectRoot, "theme", "colorLiteralAllowlist.cjs"));

const BUDGET = 192;
const MAX_FILES = 62;
const HEX = /["'`]#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})["'`]/g;

let total = 0;
for (const rel of allowlist) {
  const file = path.join(projectRoot, rel);
  assert.ok(fs.existsSync(file), `${rel} is on the color allowlist but no longer exists; remove it`);
  total += (fs.readFileSync(file, "utf8").match(HEX) ?? []).length;
}

assert.ok(
  allowlist.length <= MAX_FILES,
  `the color allowlist grew to ${allowlist.length} files (max ${MAX_FILES}); use theme tokens instead`,
);
assert.ok(
  total <= BUDGET,
  `allowlisted files hold ${total} hex colors (budget ${BUDGET}); use tokens from theme/colors.ts`,
);

console.log("color-literal-budget.test.cjs passed");
