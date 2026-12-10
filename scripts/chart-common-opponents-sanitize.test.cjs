const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const projectRoot = path.resolve(__dirname, "..");
const originalResolveFilename = Module._resolveFilename;

Module._resolveFilename = function patchedResolveFilename(
  request,
  parent,
  isMain,
  options
) {
  if (request.startsWith("@/")) {
    request = path.join(projectRoot, request.slice(2));
  }

  return originalResolveFilename.call(this, request, parent, isMain, options);
};

for (const extension of [".ts", ".tsx"]) {
  require.extensions[extension] = function compileTypeScript(mod, filename) {
    const source = fs.readFileSync(filename, "utf8");
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
        allowJs: true,
      },
      fileName: filename,
    });

    mod._compile(outputText, filename);
  };
}

const {
  buildCommonOpponentOptions,
} = require("../utils/charts.ts");

const riskyPlayer = {
  id: "glen",
  name: "Glen",
  color: "#3B82F6",
  initials: "G",
  assignedCardArtIndex: 2,
};

Object.defineProperty(riskyPlayer, "normalized", {
  enumerable: true,
  get() {
    throw new Error("normalized getter should not be touched");
  },
});

const players = [
  { id: "iris", name: "Iris", color: "#A855F7", initials: "I" },
  riskyPlayer,
  { id: "jonah", name: "Jonah", color: "#22C55E", initials: "J" },
];

const games = [
  {
    id: "game-1",
    players: [
      { id: "iris", name: "Iris" },
      { id: "glen", name: "Glen" },
      { id: "jonah", name: "Jonah" },
    ],
    totals: {
      iris: { totalPrestige: 5 },
      glen: { totalPrestige: 7 },
      jonah: { totalPrestige: 6 },
    },
  },
  {
    id: "game-2",
    players: [
      { id: "iris", name: "Iris" },
      { id: "glen", name: "Glen" },
    ],
    totals: {
      iris: { totalPrestige: 4 },
      glen: { totalPrestige: 8 },
    },
  },
];

const options = buildCommonOpponentOptions({
  playerId: "iris",
  players,
  games,
  limit: 5,
});

assert.equal(options.length, 2, "expected common opponent options to be returned");
assert.equal(options[0].id, "glen", "expected Glen to be the most frequent opponent");
assert.equal(options[0].gamesPlayed, 2, "expected Glen to count both shared games");
assert.equal(options[0].name, "Glen", "expected the plain player shape to keep visible player fields");
assert.ok(
  !Object.prototype.hasOwnProperty.call(options[0], "normalized"),
  "expected sanitized opponent cards to avoid copying hidden player properties"
);

console.log("chart-common-opponents-sanitize.test.cjs passed");
