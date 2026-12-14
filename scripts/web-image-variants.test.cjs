const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

// Web-only image variants. Metro bundles assets/<name>.web.png in place of
// assets/<name>.png for the browser build (Android and iOS keep the original),
// so phones on mobile data don't download 1254 px artwork that is drawn at
// 100 px or less. scripts/build-web.mjs exports with --clear because Metro's
// cache would otherwise keep pointing at the original's file.
//
// If you replace a source image, regenerate its variant (a square downscale to
// the size below, e.g. Lanczos in any image editor) and update sourceSha256.

const root = path.join(__dirname, "..");

const VARIANTS = [
  {
    variant: "assets/icon.web.png",
    source: "assets/icon.png",
    // The login screen's brand icon, drawn at 100x100: sharp up to 4x screens.
    size: 400,
    sourceSha256: "c5a7dc4c74c1c856667a264971745455dcd7b165856ba96080afd704c869ec56",
  },
  {
    variant: "assets/Header_2.web.png",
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
  const web = readPngHeader(variant);

  assert.ok(
    sha256(source) === sourceSha256,
    `${source} changed: regenerate ${variant} from it (${size}x${size}) and update sourceSha256 in this test`,
  );
  assert.equal(web.width, size, `${variant} width`);
  assert.equal(web.height, size, `${variant} height`);
  assert.equal(
    web.width / web.height,
    original.width / original.height,
    `${variant} keeps the source's aspect ratio`,
  );
  assert.equal(web.colorType, original.colorType, `${variant} keeps the source's transparency`);
  assert.ok(
    web.bytes * 5 < original.bytes,
    `${variant} should be a fraction of ${source}'s size (${web.bytes} vs ${original.bytes} bytes)`,
  );
}

// The screens keep requiring the original path; Metro swaps the file on web.
const loginSource = fs.readFileSync(path.join(root, "app/login.tsx"), "utf8");
const headerSource = fs.readFileSync(path.join(root, "components/ui/AppHeader.tsx"), "utf8");
assert.match(loginSource, /require\("@\/assets\/icon\.png"\)/);
assert.match(headerSource, /require\("\.\.\/\.\.\/assets\/Header_2\.png"\)/);
assert.doesNotMatch(loginSource + headerSource, /\.web\.png/, "screens must not require the web variant directly");

const buildScript = fs.readFileSync(path.join(root, "scripts/build-web.mjs"), "utf8");
assert.match(buildScript, /"--output-dir",\s*OUTPUT_DIR,\s*"--clear",/, "web builds start from a clean Metro cache");

console.log("web-image-variants.test.cjs passed");
