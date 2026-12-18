const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// The umbrella @expo/vector-icons entrypoint exports every icon family,
// causing Metro to export fonts the app never uses. Use family entrypoints.
function checkDirectory(dir) {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const target = path.join(dir, item.name);
    if (item.isDirectory()) {
      checkDirectory(target);
    } else if (/\.[jt]sx?$/.test(item.name)) {
      assert.doesNotMatch(fs.readFileSync(target, "utf8"),
        /(?:from\s+|require\(\s*|import\(\s*)["']@expo\/vector-icons["']/,
        `${target} must import only the needed vector icon family`);
    }
  }
}
for (const dir of ["app", "components", "lib", "utils", "store", "theme"]) {
  checkDirectory(path.join(__dirname, "..", dir));
}
console.log("vector icon family bundle regression passed");
