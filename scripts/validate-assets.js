const fs = require("fs");
const path = require("path");

const projectRoot = path.join(__dirname, "..");

const requiredPlayerCards = Array.from({ length: 30 }, (_, i) =>
  `card-${String(i).padStart(2, "0")}.png`
);

function validateGroup(baseDir, files, label) {
  const missing = files.filter((file) => !fs.existsSync(path.join(baseDir, file)));

  if (missing.length) {
    console.error(`\nMissing ${label}:`);
    missing.forEach((file) => console.error(` - ${file}`));
    process.exitCode = 1;
  } else {
    console.log(`✓ ${label} OK`);
  }
}

function validatePhotoRegistry(filename, label) {
  const registryFile = path.join(projectRoot, "utils", filename);
  const registry = fs.readFileSync(registryFile, "utf8");
  const files = Array.from(
    registry.matchAll(/require\(["'](\.\.\/assets\/card-art\/[^"']+)["']\)/g),
    ([, file]) => file,
  );
  if (files.length === 0) {
    console.error(`No ${label} paths found in ${filename}.`);
    process.exitCode = 1;
    return;
  }
  validateGroup(path.dirname(registryFile), files, label);
}

validatePhotoRegistry("iconAccess.ts", "photo icons");
validatePhotoRegistry("playerPortraits.ts", "crew portraits");
validateGroup(
  path.join(projectRoot, "assets", "images", "player-cards"),
  requiredPlayerCards,
  "player cards"
);

if (process.exitCode !== 1) {
  console.log("\nAll required assets exist.");
}
