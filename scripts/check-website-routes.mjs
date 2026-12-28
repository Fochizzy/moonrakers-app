import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { get as httpsGet } from "node:https";
import path from "node:path";
import { text as readText } from "node:stream/consumers";
import { setTimeout as delay } from "node:timers/promises";
import { findEntryScriptPath } from "./build-web.mjs";

const site = "https://www.moonrakersapp.org";
const built = JSON.parse(await readFile("dist-website-app/version.json", "utf8"));
const screens = await readdir("app", { recursive: true });
const routes = new Set(["/app/"]);
for (const file of screens) {
  if (!/\.[jt]sx?$/.test(file) || /^[+_]/.test(path.basename(file))) continue;
  const route = file.split(path.sep).join("/")
    .replace(/(?:\.web)?\.[jt]sx?$/, "")
    .replace(/(^|\/)index$/, "")
    .split("/").filter((part) => part && !part.startsWith("("))
    .map((part) => part.startsWith("[") ? "sample" : part).join("/");
  if (/\.(?:native|android|ios)$/.test(route)) continue;
  routes.add("/app/" + route);
}

async function verify() {
  const get = (route, options = {}) =>
    fetch(site + route, { cache: "no-store", signal: globalThis.AbortSignal.timeout(15_000), ...options });
  const version = await get("/app/version.json");
  assert.equal(version.status, 200, "website release metadata");
  const live = await version.json();
  assert.equal(live.commit, built.commit, "website release commit");
  assert.equal(live.entry, built.entry, "website entry bundle");
  const bundle = await get(live.entry, { method: "HEAD" });
  assert.equal(bundle.status, 200);
  assert.match(bundle.headers.get("content-type") ?? "", /javascript/);

  for (const route of routes) {
    // Node fetch always sends Sec-Fetch-Mode: cors. Cloudflare serves the SPA
    // fallback to document navigations, so make the same request as a browser.
    const page = await new Promise((resolve, reject) => {
      httpsGet(site + route, {
        headers: { Accept: "text/html", "Sec-Fetch-Mode": "navigate" },
        signal: globalThis.AbortSignal.timeout(15_000),
      }, resolve).on("error", reject);
    });
    const html = await readText(page);
    assert.equal(page.statusCode, 200, route);
    assert.equal(findEntryScriptPath(html), built.entry, route);
  }
}

// The newly published version can take a moment to reach the runner's edge.
for (let attempt = 1; ; attempt++) {
  try {
    await verify();
    console.log(`Verified ${routes.size} website routes against app commit ${built.commit}.`);
    break;
  } catch (error) {
    if (attempt === 4) throw error;
    console.warn(error.message);
    await delay(5_000 * attempt);
  }
}
