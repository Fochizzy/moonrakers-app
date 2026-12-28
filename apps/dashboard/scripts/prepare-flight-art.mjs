import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { cardIdsByFolder } from "../../../packages/analytics-contract/src/flightCardArt.ts";

const table = "https://play.moonrakersapp.org";
const output = fileURLToPath(new URL("../public/card-art/", import.meta.url));
// Use the same platform-specific image processor installed for the Next build.
const require = createRequire(import.meta.url);
const sharp = createRequire(require.resolve("next/package.json"))("sharp");

async function get(asset) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(new URL(asset, table), { redirect: "error", signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw Error(asset + " returned HTTP " + response.status);
      return response;
    } catch (error) {
      if (attempt === 3) throw error;
      await delay(500 * attempt);
    }
  }
}

export function tableArtFiles(css) {
  const files = new Map();
  // The public Table builds these rules from src/{crew,parts,contracts,...}
  // and src/actions. Only its content-hashed WebP paths are accepted.
  const pattern = /\.(?:oc\.|f-)([\w-]+)\s*\{\s*(?:background-image|--im)\s*:\s*url\(["']?(\/[\w-]+\.[0-9a-f]{10}\.webp)["']?\)/g;
  for (const match of css.matchAll(pattern)) {
    const [, id, file] = match;
    if (file.startsWith("/" + id + ".") || file.startsWith("/action-" + id + ".")) files.set(id, file);
  }
  return files;
}

export async function writeCardPictures(buffer, folder, id, destination = output) {
  const image = sharp(buffer).rotate();
  await Promise.all([["thumb", 192, 78], ["full", 1024, 87]].map(async ([size, pixels, quality]) => {
    const dir = path.join(destination, size, folder);
    await mkdir(dir, { recursive: true });
    await image.clone().resize({ width: pixels, height: pixels, fit: "inside", withoutEnlargement: true })
      .webp({ quality, effort: 3 }).toFile(path.join(dir, id + ".webp"));
  }));
}

async function main() {
  const html = await (await get("/")).text();
  const sheet = html.match(/<link\b[^>]*href=["'](\/table\.[0-9a-f]{10}\.css)["']/i)?.[1];
  if (!sheet) throw Error("Could not locate the published Table stylesheet.");
  const files = tableArtFiles(await (await get(sheet)).text());
  const cards = Object.entries(cardIdsByFolder).flatMap(([folder, ids]) => ids.map(id => ({ folder, id })));
  const missing = cards.filter(card => !files.has(card.id));
  if (missing.length) throw Error("Artwork missing from the published Table: " + missing.map(card => card.id).join(", "));
  let next = 0;
  async function prepareCards() {
    while (next < cards.length) {
      const { folder, id } = cards[next++];
      const image = Buffer.from(await (await get(files.get(id))).arrayBuffer());
      await writeCardPictures(image, folder, id);
    }
  }
  await Promise.all(Array.from({ length: 6 }, prepareCards));
  console.log("Prepared " + cards.length + " card pictures in thumbnail and full sizes.");
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) await main();
