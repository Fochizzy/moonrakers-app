// Dependabot must never propose an Expo SDK package on its own. Those move
// together with `npx expo install --fix`, and most change the native runtime,
// so they can only ship in a new versioned build, never in an `eas update`.
// This reads Expo's own pin list, so a newly added SDK package that no
// ignore pattern in .github/dependabot.yml covers fails here.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");
const config = fs.readFileSync(
  path.join(projectRoot, ".github", "dependabot.yml"),
  "utf8",
);
const pkg = JSON.parse(
  fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"),
);
const sdkPins = require("expo/bundledNativeModules.json");

// The npm entry runs from its package-ecosystem line to the next entry.
const npmEntry = config
  .split(/^\s*- package-ecosystem:/m)
  .find((entry) => /^\s*npm\s*$/m.test(entry.split(/\r?\n/)[0]));
assert.ok(npmEntry, "expected an npm entry in .github/dependabot.yml");

// Each ignore entry is a `- dependency-name: "..."` line, optionally followed
// by an `update-types:` line. Without one, every version is ignored.
const lines = npmEntry.split(/\r?\n/);
const ignores = lines.flatMap((line, index) => {
  const match = line.match(/^\s*- dependency-name:\s*"([^"]+)"\s*$/);
  if (!match) return [];
  const next = lines[index + 1] ?? "";
  return [
    {
      pattern: match[1],
      updateTypes: /^\s*update-types:/.test(next) ? next : null,
    },
  ];
});

// Dependabot's `*` matches any run of characters, `/` included.
const globToRegExp = (glob) =>
  new RegExp(
    `^${glob
      .split("*")
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
      .join(".*")}$`,
  );
const ignoredOutright = ignores
  .filter((entry) => entry.updateTypes === null)
  .map((entry) => globToRegExp(entry.pattern));

const rootDeps = { ...pkg.dependencies, ...pkg.devDependencies };
const sdkManaged = Object.keys(rootDeps).filter(
  (name) => name === "expo" || Object.hasOwn(sdkPins, name),
);
assert.ok(
  sdkManaged.includes("react-native") && sdkManaged.includes("expo-router"),
  "expected Expo's pin list to cover react-native and expo-router",
);

const escaped = sdkManaged.filter(
  (name) => !ignoredOutright.some((pattern) => pattern.test(name)),
);
assert.deepEqual(
  escaped,
  [],
  `Dependabot would propose these Expo SDK packages on its own. Add them to the npm ignore list in .github/dependabot.yml: ${escaped.join(", ")}`,
);

// Majors are planned work: every npm dependency ignores them.
assert.ok(
  ignores.some(
    (entry) =>
      entry.pattern === "*" &&
      /version-update:semver-major/.test(entry.updateTypes ?? ""),
  ),
  'expected the npm entry to ignore semver-major updates for "*"',
);

console.log("dependabot-config.test.cjs passed");
