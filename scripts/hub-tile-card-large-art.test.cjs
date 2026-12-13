const fs = require("node:fs");
const path = require("node:path");

function read(relPath) {
  return fs.readFileSync(path.join(__dirname, "..", relPath), "utf8");
}

function expectIncludes(source, pattern, label) {
  if (!source.includes(pattern)) {
    throw new Error(`Missing ${label}: ${pattern}`);
  }
}

function run(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    console.error(error.message);
    process.exitCode = 1;
  }
}

run("HubTileCard supports large artwork for square and horizontal hub layouts", () => {
  const source = read("components/ui/HubTileCard.tsx");

  expectIncludes(source, 'emphasis?: "default" | "large"', "large emphasis prop");
  expectIncludes(source, "(isHorizontal ? 82 : 94)", "large face sizes");
  expectIncludes(source, "size={iconSize}", "artwork uses the responsive square face");
  const artwork = read("components/ui/ArtworkButtonIcon.tsx");
  expectIncludes(artwork, "pointerEvents=\"none\"", "the artwork does not create a second tap target");
  expectIncludes(artwork, "top: pressed ? 3 : 0", "the artwork face depresses when tapped");
});

if (process.exitCode > 0) {
  throw new Error("hub-tile-card-large-art.test.cjs failed");
}

console.log("hub-tile-card-large-art.test.cjs passed");
