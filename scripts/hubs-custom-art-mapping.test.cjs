const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");

function read(relPath) {
  return fs.readFileSync(path.join(projectRoot, relPath), "utf8");
}

const iconAccessSource = read(path.join("utils", "iconAccess.ts"));
const appHubsSource = read(path.join("utils", "appHubs.ts"));

const iconPaths = Object.fromEntries(
  [...iconAccessSource.matchAll(/(\w+):\s*require\("([^"]+)"\)/g)].map(
    ([, key, imagePath]) => [key, imagePath]
  )
);

const expectedPhotos = {
  addRemoves: "navigation-icons/crew-roster.png",
  charts: "navigation-icons/charts-art.png",
  compare: "navigation-icons/compare-ships.png",
  elo: "navigation-icons/prestige-art.png",
  hazardDieHub: "components/hazard-die-01-double.png",
  history: "navigation-icons/history-art.png",
  missionHub: "navigation-icons/mission-trends.png",
  miss: "base-icons/miss.png",
  moneyHub: "components/coin-1-pile.png",
  objectiveHub: "contract-photo-extras/clandestine.png",
  playerCard: "navigation-icons/player-card-art.png",
  prestigeHub: "navigation-icons/prestige-track.png",
  profile: "navigation-icons/profile-art.png",
  reactorCard: "navigation-icons/reactor-card-art.png",
  shield: "navigation-icons/shield-art.png",
  shieldCard: "navigation-icons/shield-card-art.png",
  ships: "navigation-icons/ship-fleet.png",
  statistics: "navigation-icons/stats-art.png",
  thruster: "navigation-icons/thruster-art.png",
  thrusterCard: "navigation-icons/thruster-card-art.png",
  blue: "upgraded-components/cyan-upgrade.png",
  green: "upgraded-components/lime-upgrade.png",
  purple: "upgraded-components/lavender-upgrade.png",
  orange: "upgraded-components/copper-upgrade.png",
  yellow: "upgraded-components/champagne-upgrade.png",
};

for (const [key, photo] of Object.entries(expectedPhotos)) {
  assert.equal(iconPaths[key], `../assets/card-art/${photo}`, `${key} uses its matching photo`);
}

for (const [key, photo] of Object.entries(iconPaths)) {
  assert.match(photo, /^\.\.\/assets\/card-art\//, `${key} uses the photographed artwork set`);
  assert.ok(fs.existsSync(path.resolve(projectRoot, "utils", photo)), `${key} has a bundled photo`);
}

assert.match(
  appHubsSource,
  /key:\s*"history"[^}]*iconKey:\s*"history"/,
  "expected the History tile to use the History artwork"
);

assert.match(
  appHubsSource,
  /key:\s*"analytics"[^}]*iconKey:\s*"reactorCard"/,
  "expected the analytics bridge tile to use the full Reactor card"
);

assert.match(
  appHubsSource,
  /key:\s*"players"[^}]*iconKey:\s*"shieldCard"/,
  "expected the players bridge tile to use the full Shield card"
);

assert.match(
  appHubsSource,
  /key:\s*"definitions"[^}]*iconKey:\s*"thrusterCard"/,
  "expected the definitions bridge tile to use the full Thruster card"
);

const bridgeBlock = appHubsSource.match(
  /const BRIDGE_DESTINATIONS: HubCard\[] = \[([\s\S]*?)\];/
);

assert.ok(bridgeBlock, "expected the hubs source to define BRIDGE_DESTINATIONS");

const bridgeIconKeys = [...bridgeBlock[1].matchAll(/iconKey:\s*"([^"]+)"/g)].map(
  (match) => match[1]
);

assert.equal(
  bridgeIconKeys.length,
  4,
  "expected four bridge destination icon assignments"
);

assert.equal(
  new Set(bridgeIconKeys).size,
  bridgeIconKeys.length,
  "expected each bridge destination to use a different artwork key"
);

assert.match(
  appHubsSource,
  /key:\s*"cards"[^}]*iconKey:\s*"playerCard"/,
  "expected the Player Card tile to use the player card portrait"
);

console.log("hubs-custom-art-mapping.test.cjs passed");
