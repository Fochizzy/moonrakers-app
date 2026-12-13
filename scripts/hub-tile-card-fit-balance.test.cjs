const fs = require("node:fs");
const path = require("node:path");

function read(relPath) {
  return fs.readFileSync(path.join(__dirname, "..", relPath), "utf8");
}

function expectMatch(source, regex, label) {
  if (!regex.test(source)) {
    throw new Error(`Missing ${label}: ${regex}`);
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

run("HubTileCard balances large artwork and readable horizontal copy", () => {
  const source = read("components/ui/HubTileCard.tsx");

  expectMatch(
    source,
    /isHorizontal && styles\.contentHorizontalGraphic/,
    "horizontal content can shrink beside the artwork"
  );
  expectMatch(
    source,
    /contentHorizontalGraphic:\s*\{[^}]*minWidth:\s*0,/,
    "horizontal content can wrap to available width"
  );
  expectMatch(
    source,
    /isHorizontal && styles\.textLeft/,
    "horizontal titles align beside the artwork"
  );
  expectMatch(
    source,
    /\(isTextOnly \|\| isHorizontal\) && styles\.textLeft/,
    "horizontal descriptions align with the title"
  );
  expectMatch(
    source,
    /textLeft:\s*\{[^}]*textAlign:\s*"left",/,
    "left-aligned copy"
  );
  expectMatch(
    source,
    /compact\s*\?\s*\(isHorizontal \? 54 : 58\)/,
    "short viewports use the compact artwork face"
  );
  expectMatch(
    source,
    /compact && styles\.cardCompact/,
    "short viewports reduce tile padding along with artwork size"
  );
});

if (process.exitCode > 0) {
  throw new Error("hub-tile-card-fit-balance.test.cjs failed");
}

console.log("hub-tile-card-fit-balance.test.cjs passed");
