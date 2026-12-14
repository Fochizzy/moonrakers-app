const assert = require("node:assert/strict");
const path = require("node:path");
require("./support/ts-require.cjs");

for (const extension of [".png", ".webp"]) {
  require.extensions[extension] = (module, filename) => {
    module.exports = filename;
  };
}

const { resolvePlayerIconArtwork } = require("../utils/playerPortraits.ts");
const { resolveCurrentPortraitAppearance, resolvePlayerPortraitChoice } = require("../utils/playerPortraitCatalog.ts");
const { getAllArtIndicesForColor } = require("../utils/cardAssignment.ts");
const { PLAYER_COLOR_NAMES } = require("../utils/playerColor.ts");

const oldAppearance = { color: "orange", assignedCardArtIndex: 25 };
const currentAppearance = resolveCurrentPortraitAppearance(oldAppearance, {
  color: "blue", assignedCardArtIndex: 0,
});
assert.equal(resolvePlayerPortraitChoice(currentAppearance).assetKey, "crew-icons/blue/ada-massa.png");
assert.deepEqual(resolveCurrentPortraitAppearance(oldAppearance, {
  color: " ", assignedCardArtIndex: -1,
}), oldAppearance);

const assignedPortraits = [
  [0, "blue", "ada-massa"],
  [2, "purple", "meg-gallak"],
  [3, "orange", "ryan-rogal"],
  [4, "yellow", "b3-ar"],
  [7, "purple", "sella-pelleon"],
  [9, "yellow", "nella-van-daval"],
  [10, "blue", "lee-van-cribb"],
  [11, "green", "at-0k"],
  [16, "green", "redacted"],
  [17, "purple", "moro-mada"],
  [18, "orange", "dana-powalki"],
  [19, "yellow", "myla-dystra"],
  [20, "blue", "lila-al-bindar"],
  [21, "green", "ryle-al-wren"],
  [23, "orange", "tantin-al-vale"],
  [24, "yellow", "zek-zarag"],
  [25, "orange", "crusse-parke"],
  [26, "green", "bill-bendo"],
  [28, "orange", "kary-powalk"],
  [29, "yellow", "kal-damar"],
];

for (const [assignedCardArtIndex, color, name] of assignedPortraits) {
  const artwork = resolvePlayerIconArtwork({ assignedCardArtIndex, color });
  assert.equal(artwork.color, color);
  assert.equal(path.basename(artwork.source), `${name}.png`);
  assert.deepEqual(resolvePlayerPortraitChoice({ assignedCardArtIndex }), {
    color,
    assetKey: `crew-icons/${color}/${name}.png`,
  });
}

const additionalPortraitColors = {
  "armitage.webp": "green",
  "baz.png": "orange",
  "crusse-parke.webp": "orange",
  "dr-umbrage.webp": "orange",
  "grinar-flok.webp": "orange",
  "imdar-shade.webp": "green",
  "io-mirage.webp": "purple",
  "io-mk8.webp": "blue",
  "jes-ofra.png": "purple",
  "kurt-bilar.webp": "blue",
  "lok-tekt.png": "green",
  "ma-kun.webp": "purple",
  "rez-uondu.png": "blue",
  "sol-forst.png": "yellow",
  "vanta-sae.webp": "purple",
  "vila-noir.webp": "blue",
};

for (const [alias, color, mismatchedIndex] of [
  [" #D283C4 ", "purple", 26],
  ["gold", "yellow", 26],
  ["#F28413", "orange", 4],
  [" Cyan ", "blue", 23],
  ["#14B8A6", "green", 3],
]) {
  const available = new Set();
  for (const key of "0123456789abcdefghijklmnopqrstuvwxyz") {
    const player = { id: `player-${key}`, color: alias };
    const unassigned = resolvePlayerIconArtwork(player);
    const reassigned = resolvePlayerIconArtwork({
      ...player,
      assignedCardArtIndex: mismatchedIndex,
    });
    assert.equal(unassigned.color, color);
    assert.equal(reassigned.source, unassigned.source);
    const filename = path.basename(unassigned.source);
    available.add(filename);
    const sourceColor = additionalPortraitColors[filename] ?? path.basename(path.dirname(unassigned.source));
    assert.equal(sourceColor, color);
  }
  for (const [filename, sourceColor] of Object.entries(additionalPortraitColors)) {
    if (sourceColor === color) assert.ok(available.has(filename));
  }
}

for (const color of PLAYER_COLOR_NAMES) {
  const indices = getAllArtIndicesForColor(color);
  const choices = indices.map((assignedCardArtIndex) => {
    const choice = resolvePlayerPortraitChoice({ id: "selected-player", color, assignedCardArtIndex });
    assert.equal(choice.color, color);
    assert.ok(choice.assetKey, `expected portrait for ${color} preset ${assignedCardArtIndex}`);
    assert.deepEqual(choice, resolvePlayerPortraitChoice({ name: "Commander", color, assignedCardArtIndex }));
    const sourceColor = additionalPortraitColors[path.posix.basename(choice.assetKey)] ??
      path.posix.basename(path.posix.dirname(choice.assetKey));
    assert.equal(sourceColor, color);
    return choice.assetKey;
  });
  assert.equal(new Set(choices).size, indices.length, `distinct new portraits for ${color} presets`);
}

assert.equal(
  resolvePlayerPortraitChoice({ color: "#93B241", assignedCardArtIndex: 1 }).assetKey,
  "crew-icons/green/strada-rysh.png",
  "replace selected green equipment art with a stable green portrait",
);
assert.equal(
  path.basename(resolvePlayerIconArtwork({ color: "blue", assignedCardArtIndex: -1, artIndex: 10 }).source),
  "lee-van-cribb.png",
  "support the older artIndex field when there is no valid assignment",
);
assert.equal(
  resolvePlayerIconArtwork({ id: "old-player", color: "unknown" }).source,
  undefined,
  "allow initials for a player without a known color or stored art",
);
assert.equal(
  path.basename(resolvePlayerIconArtwork({ assignedCardArtIndex: 26 }).source),
  "bill-bendo.png",
  "use the matching new portrait for a legacy character when no player color was stored",
);
assert.equal(
  resolvePlayerIconArtwork({ assignedCardArtIndex: 1 }).source,
  undefined,
  "use initials when no reliable color or crew assignment was stored",
);

console.log("player-portrait-color.test.cjs passed");
