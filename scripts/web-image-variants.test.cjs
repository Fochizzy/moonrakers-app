const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

// Shared display-sized image derivatives for web, Android and iOS. The
// originals remain available for app packaging and future regeneration, but
// interactive screens require only 4x-resolution display artwork.
// Regenerate the derivative and update sourceSha256 whenever its source changes.

const root = path.join(__dirname, "..");

const VARIANTS = [
  {
    variant: "assets/icon.display.png",
    source: "assets/icon.png",
    // The login screen's brand icon, drawn at 100x100: sharp up to 4x screens.
    size: 400,
    sourceSha256: "c5a7dc4c74c1c856667a264971745455dcd7b165856ba96080afd704c869ec56",
  },
  {
    variant: "assets/Header_2.display.png",
    source: "assets/Header_2.png",
    // AppHeader's emblem, drawn at 34 to 38 px.
    size: 160,
    sourceSha256: "cb918976964aef2604594ef503fe03f093174f5c7cb68857564be44a801e81aa",
  },
];

function readPngHeader(relPath) {
  const bytes = fs.readFileSync(path.join(root, relPath));
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `${relPath} is not a PNG`);
  assert.equal(bytes.subarray(12, 16).toString("ascii"), "IHDR", `${relPath} has no IHDR chunk`);
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    colorType: bytes[25],
    bytes: bytes.length,
  };
}

function sha256(relPath) {
  return crypto.createHash("sha256").update(fs.readFileSync(path.join(root, relPath))).digest("hex");
}

for (const { variant, source, size, sourceSha256 } of VARIANTS) {
  const original = readPngHeader(source);
  const display = readPngHeader(variant);

  assert.ok(
    sha256(source) === sourceSha256,
    `${source} changed: regenerate ${variant} from it (${size}x${size}) and update sourceSha256 in this test`,
  );
  assert.equal(display.width, size, `${variant} width`);
  assert.equal(display.height, size, `${variant} height`);
  assert.equal(
    display.width / display.height,
    original.width / original.height,
    `${variant} keeps the source's aspect ratio`,
  );
  assert.equal(display.colorType, original.colorType, `${variant} keeps the source's transparency`);
  assert.ok(
    display.bytes * 5 < original.bytes,
    `${variant} should be a fraction of ${source}'s size (${display.bytes} vs ${original.bytes} bytes)`,
  );
}

// Both screens use the small derivatives regardless of platform; packaging
// still uses the original launcher icon (covered by release-build-config).
const loginSource = fs.readFileSync(path.join(root, "app/login.tsx"), "utf8");
const headerSource = fs.readFileSync(path.join(root, "components/ui/AppHeader.tsx"), "utf8");
assert.ok(loginSource.includes('require("@/assets/icon.display.png")'));
assert.ok(headerSource.includes('require("../../assets/Header_2.display.png")'));
assert.ok(!loginSource.includes('require("@/assets/icon.png")'));
assert.ok(!headerSource.includes('require("../../assets/Header_2.png")'));

const buildScript = fs.readFileSync(path.join(root, "scripts/build-web.mjs"), "utf8");
assert.match(buildScript, /"--output-dir",\s*outputName,\s*"--clear",/, "both web builds start from a clean Metro cache");

console.log("web-image-variants.test.cjs passed");
