const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
require("./support/ts-require.cjs");

const {
  mergeRegisteredProfileIntoPlayer,
} = require(path.join(__dirname, "..", "utils", "registeredProfilePlayer.ts"));

const preserved = mergeRegisteredProfileIntoPlayer(
  {
    id: "p1",
    name: "Alpha Local",
    color: "blue",
    initials: "AL",
    assignedCardArtIndex: 7,
  },
  {
    id: "p1",
    name: "Alpha",
    displayName: "Alpha Prime",
    color: "blue",
    assignedCardArtIndex: null,
    hasSavedGames: false,
  },
);

assert.equal(
  preserved.assignedCardArtIndex,
  7,
  "Missing registered-profile card art should not erase a player's selected local card art",
);

const promoted = mergeRegisteredProfileIntoPlayer(
  {
    id: "p2",
    name: "Beta Local",
    color: "green",
    assignedCardArtIndex: 4,
  },
  {
    id: "p2",
    name: "Beta",
    displayName: "Beta Prime",
    color: "purple",
    assignedCardArtIndex: 12,
    hasSavedGames: true,
  },
);

assert.equal(
  promoted.assignedCardArtIndex,
  12,
  "Registered-profile card art should override stale local art when a real selection exists",
);

assert.equal(
  promoted.color,
  "purple",
  "Registered-profile color should stay authoritative when present",
);

console.log("home-command-player-card.test.cjs passed");
