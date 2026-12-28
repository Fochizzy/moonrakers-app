const assert = require("node:assert/strict");
const { mkdtemp, readFile, rm } = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const sharp = require("sharp");

test("Table stylesheet links resolve only to the pictured card's published file", async () => {
  const { tableArtFiles } = await import("../apps/dashboard/scripts/prepare-flight-art.mjs");
  const files = tableArtFiles([
    ".oc.p-st-spark-root{background-image:url(/p-st-spark-root.dbbba74fd8.webp)}",
    ".f-reactorPlus{--im:url('/action-reactorPlus.d49aa5ee4e.webp')}",
    ".oc.w-st-naka{background-image:url(/w-st-another.14243f91c5.webp)}",
  ].join("\n"));
  assert.equal(files.get("p-st-spark-root"), "/p-st-spark-root.dbbba74fd8.webp");
  assert.equal(files.get("reactorPlus"), "/action-reactorPlus.d49aa5ee4e.webp");
  assert.equal(files.has("w-st-naka"), false);
});

test("the thumbnail and large picture both preserve the complete image", async () => {
  const { writeCardPictures } = await import("../apps/dashboard/scripts/prepare-flight-art.mjs");
  const dir = await mkdtemp(path.join(os.tmpdir(), "flight-card-size-"));
  try {
    const image = await sharp({ create: { width: 600, height: 900, channels: 3, background: "white" } }).png().toBuffer();
    await writeCardPictures(image, "parts", "test-card", dir);
    const thumb = await sharp(await readFile(path.join(dir, "thumb", "parts", "test-card.webp"))).metadata();
    const full = await sharp(await readFile(path.join(dir, "full", "parts", "test-card.webp"))).metadata();
    assert.deepEqual([thumb.width, thumb.height, full.width, full.height], [128, 192, 600, 900]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
