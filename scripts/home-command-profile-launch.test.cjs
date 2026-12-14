const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..");

function read(relPath) {
  return fs.readFileSync(path.join(projectRoot, relPath), "utf8");
}

const homeSource = read(path.join("app", "index.tsx"));
const playersSource = read(path.join("app", "players.tsx"));
const hubsSource = read(path.join("utils", "appHubs.ts"));

assert.match(
  hubsSource,
  /key:\s*"players"[^}]*title:\s*"Players"[^}]*route:\s*APP_ROUTES\.players/,
  "Players goes to the hub, which contains the directory and cards",
);

assert.match(
  homeSource,
  /<HubTileCard[\s\S]*?href=\{card\.route\}/,
  "Hub buttons use their named destinations regardless of crew selection",
);

assert.match(
  playersSource,
  /signedInPlayerId \? \([\s\S]*title="My Profile"[\s\S]*buildPlayerProfileRoute\(signedInPlayerId\)/,
  "My Profile opens the signed-in player's profile",
);

assert.match(
  playersSource,
  /artwork=\{card\.key === "cards" \? playerArtwork : undefined\}/,
  "Only Player Cards uses the signed-in player's saved portrait",
);

console.log("home-command-profile-launch.test.cjs passed");
