// Builds the browser version of the app into dist-web/ for the moonrakers-app
// Worker (wrangler.jsonc), checks that the files Cloudflare and home-screen
// installs need made it into the output, and writes dist-web/version.json,
// which open tabs poll to notice a new deploy.
//
// Run it through `npm run web:build`, which checks the bundled assets first.
// The helpers are exported for scripts/web-build-script.test.ts; importing
// this file does not start a build.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import process from "node:process";
import { URL, fileURLToPath } from "node:url";

export const OUTPUT_DIR = "dist-web";
const WEBSITE_BASE = "/app";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

// Expo's hashed entry bundle. version.json carries this path, and the update
// checker compares it with the script the open tab is running.
const ENTRY_PATH_PATTERN = /^(?:\/app)?\/_expo\/static\/js\/web\/entry-[^/]+\.js$/;

const GIT_SHA_PATTERN = /^[0-9a-f]{7,64}$/;

/** The path part of a URL or src attribute: no origin, query or fragment. */
export function toUrlPath(src) {
  return new URL(src, "http://localhost").pathname;
}

function readAttribute(tag, name) {
  const match = tag.match(
    new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i"),
  );
  return match ? (match[1] ?? match[2] ?? match[3]) : null;
}

/**
 * The opening `<tagName ...>` tags outside HTML comments, in document order.
 * Comments and tags are matched in one left-to-right pass, as a browser's
 * tokenizer reads them: a tag inside a comment is consumed by the comment
 * match, and a comment left unclosed runs to the end of the document.
 * Nothing is stripped out of the HTML, so no leftover text can reassemble a
 * tag.
 */
function findTagsOutsideComments(html, tagName) {
  const pattern = new RegExp(`<!--[\\s\\S]*?(?:-->|$)|<${tagName}\\b[^>]*>`, "gi");
  return [...html.matchAll(pattern)]
    .map(([match]) => match)
    .filter((match) => !match.startsWith("<!--"));
}

/**
 * The entry bundle path from the exported index.html, for example
 * "/_expo/static/js/web/entry-<hash>.js". Throws unless exactly one script
 * tag loads an entry bundle.
 */
export function findEntryScriptPath(html) {
  const entries = [];
  for (const tag of findTagsOutsideComments(html, "script")) {
    const src = readAttribute(tag, "src");
    if (!src) continue;
    const pathname = toUrlPath(src);
    if (ENTRY_PATH_PATTERN.test(pathname)) entries.push(pathname);
  }

  if (entries.length !== 1) {
    throw new Error(
      `Expected exactly one entry bundle script in index.html, found ${entries.length}` +
        (entries.length ? `: ${entries.join(", ")}` : "."),
    );
  }

  return entries[0];
}

/**
 * Same-origin files that index.html links for the browser and for home-screen
 * installs (manifest, favicon, apple-touch-icon), as URL paths.
 */
export function findLinkedFiles(html) {
  const files = [];
  for (const tag of findTagsOutsideComments(html, "link")) {
    const rel = (readAttribute(tag, "rel") ?? "").toLowerCase().split(/\s+/);
    const href = readAttribute(tag, "href");
    if (!href || /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//")) {
      continue;
    }
    if (rel.some((value) => ["manifest", "icon", "apple-touch-icon"].includes(value))) {
      files.push(toUrlPath(href));
    }
  }
  return files;
}

/** Every file the deploy needs besides the bundle, as URL paths. */
export function listRequiredFiles(html, manifest, basePath = "") {
  const files = new Set([basePath + "/index.html", basePath + "/_headers", ...findLinkedFiles(html)]);
  for (const icon of manifest?.icons ?? []) {
    files.add(toUrlPath(icon.src));
  }
  return [...files];
}

function normalizeSha(value) {
  const sha = typeof value === "string" ? value.trim().toLowerCase() : "";
  return GIT_SHA_PATTERN.test(sha) ? sha : null;
}

/**
 * The commit for version.json. WEB_BUILD_COMMIT comes first because GitHub
 * sets GITHUB_SHA to the latest master commit in workflow_run jobs, not the
 * commit being deployed (.github/workflows/deploy-web.yml sets it). Then the
 * CI-provided SHAs (GitHub Actions, Workers Builds), then the local checkout.
 */
export function resolveCommit(env, readGitHead) {
  for (const candidate of [
    env.WEB_BUILD_COMMIT,
    env.GITHUB_SHA,
    env.WORKERS_CI_COMMIT_SHA,
  ]) {
    const sha = normalizeSha(candidate);
    if (sha) return sha;
  }
  return normalizeSha(readGitHead());
}

/**
 * dist-web/version.json. Other code depends on this exact shape:
 * { entry, version, commit, builtAt }, with entry as a URL path.
 */
export function createBuildInfo({ entry, version, commit, builtAt }) {
  if (!ENTRY_PATH_PATTERN.test(entry)) {
    throw new Error(`Not an entry bundle path: ${entry}`);
  }
  if (typeof version !== "string" || !version) {
    throw new Error("The package.json version is missing.");
  }
  if (commit !== null && !GIT_SHA_PATTERN.test(commit)) {
    throw new Error(`Not a git commit SHA: ${commit}`);
  }
  if (Number.isNaN(Date.parse(builtAt))) {
    throw new Error(`Not an ISO 8601 time: ${builtAt}`);
  }
  return { entry, version, commit, builtAt };
}

function readGitHead() {
  const result = spawnSync("git", ["rev-parse", "HEAD"], {
    cwd: projectRoot,
    encoding: "utf8",
  });
  return result.status === 0 ? result.stdout : null;
}

function fail(message) {
  process.stderr.write(`\nbuild-web: ${message}\n`);
  process.exit(1);
}

// Expo prefixes generated bundle and asset URLs. The install links and cache
// rules in public/ are copied verbatim and must use the same public path.
export function mountWebsiteFiles(outputDir) {
  const read = (name) => fs.readFileSync(path.join(outputDir, name), "utf8");
  const write = (name, contents) => fs.writeFileSync(path.join(outputDir, name), contents);
  const atMount = (value) => WEBSITE_BASE + value;
  const html = read("index.html").replace(
    /(<link\b[^>]*?\bhref=")(\/(?!\/|app\/)[^"]*)"/gi,
    (_match, attribute, href) => attribute + atMount(href) + '"',
  );
  write("index.html", html);
  const manifest = JSON.parse(read("manifest.webmanifest"));
  for (const field of ["id", "scope", "start_url"]) {
    manifest[field] = atMount(manifest[field]);
  }
  for (const icon of manifest.icons) icon.src = atMount(icon.src);
  write("manifest.webmanifest", JSON.stringify(manifest, null, 2) + "\n");
  write("_headers", read("_headers").replace(/^\/\S*/gm, atMount));
}

function main() {
  const require = createRequire(import.meta.url);
  const website = process.argv.includes("--website");
  const basePath = website ? WEBSITE_BASE : "";
  const outputName = website ? "dist-website-app" : OUTPUT_DIR;
  const outputDir = path.join(projectRoot, outputName);

  // Node plus the CLI's own JS file instead of `npx expo`: on Windows,
  // spawning the npx/expo .cmd shims without a shell fails.
  // --clear: Metro's transform cache is keyed on file contents, not on
  // EXPO_PUBLIC_* values or on asset resolution changes, so a warm cache can bundle a stale config or point at
  // an image file the export no longer writes. A deploy build starts clean.
  const exportResult = spawnSync(
    process.execPath,
    [
      require.resolve("expo/bin/cli"),
      "export",
      "--platform",
      "web",
      "--output-dir",
      outputName,
      "--clear",
    ],
    {
      cwd: projectRoot,
      stdio: "inherit",
      env: { ...process.env, MOONRAKERS_WEBSITE_BUILD: website ? "1" : "0" },
    },
  );
  if (exportResult.error) {
    fail(`could not start the Expo CLI: ${exportResult.error.message}`);
  }
  if (exportResult.status !== 0) {
    fail(
      `expo export failed (${exportResult.signal ?? `exit code ${exportResult.status}`}).`,
    );
  }

  if (website) mountWebsiteFiles(outputDir);
  const readOutput = (urlPath) =>
    fs.readFileSync(path.join(outputDir, ...urlPath.split("/")), "utf8");
  const outputHas = (urlPath) =>
    urlPath.startsWith(basePath + "/") &&
    fs.existsSync(path.join(outputDir, urlPath.slice(basePath.length + 1)));

  const html = readOutput("/index.html");
  const entry = findEntryScriptPath(html);
  if (!outputHas(entry)) {
    fail(`index.html loads ${entry}, which the export did not write.`);
  }

  if (!findLinkedFiles(html).includes(basePath + "/manifest.webmanifest")) {
    fail("index.html does not link the exported web manifest.");
  }
  if (!outputHas(basePath + "/manifest.webmanifest")) {
    fail("public/manifest.webmanifest was not copied into the export.");
  }
  const manifest = JSON.parse(readOutput("/manifest.webmanifest"));

  const missing = listRequiredFiles(html, manifest, basePath).filter(
    (urlPath) => !outputHas(urlPath),
  );
  if (missing.length) {
    fail(`missing from ${outputName}/: ${missing.join(", ")}`);
  }

  const pkg = JSON.parse(
    fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"),
  );
  const buildInfo = createBuildInfo({
    entry,
    version: pkg.version,
    commit: resolveCommit(process.env, readGitHead),
    builtAt: new Date().toISOString(),
  });
  fs.writeFileSync(
    path.join(outputDir, "version.json"),
    `${JSON.stringify(buildInfo, null, 2)}\n`,
  );

  process.stdout.write(
    `\nbuild-web: ${outputName}/ is ready.\n` +
      `  entry   ${buildInfo.entry}\n` +
      `  version ${buildInfo.version}\n` +
      `  commit  ${buildInfo.commit ?? "unknown"}\n`,
  );
}

function isDirectRun() {
  if (!process.argv[1]) return false;
  try {
    return (
      fs.realpathSync(process.argv[1]) ===
      fs.realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
}

if (isDirectRun()) {
  main();
}
