const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");

function read(relPath) {
  return fs.readFileSync(path.join(projectRoot, relPath), "utf8");
}

const assetSource = read(path.join("utils", "playerCardAssets.ts"));
const profileSource = read(path.join("app", "player-profile", "[playerId].tsx"));
const directorySource = read(path.join("app", "player-profile", "index.tsx"));
const colorPlayerCardSource = read(path.join("components", "ColorPlayerCard.tsx"));
const playerIconSource = read(path.join("components", "player", "PlayerCardIcon.tsx"));

assert.match(
  assetSource,
  /export function getPlayerCardSourceByArtIndex\(/,
  "expected player card assets to expose a shared art-index source resolver",
);

assert.doesNotMatch(
  profileSource,
  /getPlayerCardSourceByArtIndex|player-card-sheet\.png/,
  "expected player profile badges to use crew portraits instead of full-card crops",
);

assert.equal(
  [...profileSource.matchAll(/<PlayerCardIcon\s+player=\{selectedPlayer\}/g)].length,
  5,
  "expected the profile heading, three metrics, and recent games to show the selected player's photo",
);

assert.match(directorySource, /<PlayerCardIcon\s+player=\{player\}/);
assert.match(playerIconSource, /resolvePlayerIconArtwork\(player\)/);

assert.doesNotMatch(
  colorPlayerCardSource,
  /getPlayerCardSourceByArtIndex|player-card-sheet\.png/,
  "expected the Player Card screen to use the same crew portraits as the profile",
);

assert.match(
  colorPlayerCardSource,
  /resolvePlayerIconArtwork|<PlayerCardIcon/,
  "expected the Player Card screen to use the shared portrait source",
);

for (const screen of [profileSource, directorySource]) {
  assert.match(screen, /@\/components\/player\/PlayerCardIcon/);
}

for (const name of ["PlayerCardIcon.tsx", "ColorCardIcon.tsx"]) {
  assert.equal(
    fs.existsSync(path.join(projectRoot, "app", "player", name)),
    false,
    `expected the shared portrait component to stay outside Expo Router: ${name}`,
  );
}

console.log("player-card-source-consistency.test.cjs passed");
