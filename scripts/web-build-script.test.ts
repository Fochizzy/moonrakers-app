import assert from "node:assert/strict";

import {
  OUTPUT_DIR,
  createBuildInfo,
  findEntryScriptPath,
  findLinkedFiles,
  listRequiredFiles,
  resolveCommit,
  toUrlPath,
} from "./build-web.mjs";

// scripts/build-web.mjs turns `expo export` output into the deployable
// dist-web/ and writes version.json, which open tabs poll to notice a deploy.
// Importing it must not start a build: this file would hang or fail if it did.

const ENTRY = "/_expo/static/js/web/entry-af4c7cf5c08110d1af4b4dbdd875fabe.js";
const SHA = "0a2013d476f1b32619602861ee2f6c426eb7db62";

assert.equal(OUTPUT_DIR, "dist-web", "wrangler.jsonc serves ./dist-web");
assert.equal(findEntryScriptPath(`<script src="/app${ENTRY}"></script>`), "/app" + ENTRY);

// --- toUrlPath ------------------------------------------------------------------
assert.equal(toUrlPath(ENTRY), ENTRY);
assert.equal(toUrlPath(`https://app.moonrakersapp.org${ENTRY}?v=2#top`), ENTRY);
assert.equal(toUrlPath("icons/icon-192.png"), "/icons/icon-192.png");

// --- findEntryScriptPath ----------------------------------------------------------
// The shape Expo SDK 57 writes into index.html.
const exportedHtml = `<!DOCTYPE html>
<html lang="en">
  <head>
    <script>
      (function () { var src = "/_expo/static/js/web/entry-old.js"; })();
    </script>
    <link rel="manifest" href="/manifest.webmanifest" />
    <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
  <meta name="theme-color" content="#02030A">
<link rel="icon" href="/favicon.ico"/></head>
  <body>
    <!-- <script src="/_expo/static/js/web/entry-commented.js"></script> -->
    <div id="root"></div>
  <script src="${ENTRY}" defer></script>
</body>
</html>
`;
assert.equal(findEntryScriptPath(exportedHtml), ENTRY);
assert.equal(
  findEntryScriptPath(`<script defer src='https://app.moonrakersapp.org${ENTRY}?v=1'></script>`),
  ENTRY,
  "single quotes, an absolute URL and a query still give the path",
);
assert.equal(findEntryScriptPath(`<script src=${ENTRY} defer></script>`), ENTRY);
assert.equal(
  findEntryScriptPath(
    `<script data-src="/_expo/static/js/web/entry-lazy.js" src="/other.js"></script><SCRIPT SRC="${ENTRY}"></SCRIPT>`,
  ),
  ENTRY,
  "data-src is not src, and tag case doesn't matter",
);
assert.throws(
  () => findEntryScriptPath("<script src=\"/_expo/static/js/web/index-abc.js\"></script>"),
  /found 0/,
);
assert.throws(
  () => findEntryScriptPath("<!-- <script src=\"/_expo/static/js/web/entry-abc.js\"></script> -->"),
  /found 0/,
  "a commented-out script is not loaded",
);
assert.throws(
  () => findEntryScriptPath("<!-- left open <script src=\"/_expo/static/js/web/entry-abc.js\"></script>"),
  /found 0/,
  "an unclosed comment runs to the end of the document",
);
assert.equal(
  findEntryScriptPath(`<!-- <script src="/_expo/static/js/web/entry-old.js"> --><SCRIPT SRC="${ENTRY}"></SCRIPT>`),
  ENTRY,
  "a script after a comment counts, whatever the tag's case",
);
assert.throws(
  () =>
    findEntryScriptPath(
      `<script src="${ENTRY}"></script><script src="/_expo/static/js/web/entry-0123.js"></script>`,
    ),
  /found 2/,
);

// --- findLinkedFiles and listRequiredFiles ----------------------------------------
assert.deepEqual(findLinkedFiles(exportedHtml), [
  "/manifest.webmanifest",
  "/icons/apple-touch-icon.png",
  "/favicon.ico",
]);
assert.deepEqual(
  findLinkedFiles(
    [
      '<link rel="shortcut icon" href="/favicon.ico?v=2">',
      '<link rel="stylesheet" href="/styles.css">',
      '<link rel="preconnect" href="https://znpzawotdmkcdjpwjkds.supabase.co">',
      '<link rel="icon" href="https://cdn.example.com/icon.png">',
      '<link rel="icon" href="//cdn.example.com/icon.png">',
      '<link rel="icon" href="data:image/png;base64,AAAA">',
      "<!-- <link rel=\"manifest\" href=\"/old.webmanifest\"> -->",
    ].join("\n"),
  ),
  ["/favicon.ico"],
  "only same-origin icons and manifests are deploy files",
);

const manifest = {
  icons: [
    { src: "/icons/icon-192.png" },
    { src: "/icons/icon-512.png" },
    { src: "icons/icon-512.png" },
  ],
};
assert.deepEqual(listRequiredFiles(exportedHtml, manifest), [
  "/index.html",
  "/_headers",
  "/manifest.webmanifest",
  "/icons/apple-touch-icon.png",
  "/favicon.ico",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
]);
assert.deepEqual(listRequiredFiles("", undefined), ["/index.html", "/_headers"]);

// --- resolveCommit ----------------------------------------------------------------
function gitHead(value: string | null) {
  const calls = { count: 0 };
  return {
    calls,
    read: () => {
      calls.count += 1;
      return value;
    },
  };
}

const unusedGit = gitHead(`${"f".repeat(40)}\n`);
assert.equal(
  resolveCommit(
    { WEB_BUILD_COMMIT: SHA, GITHUB_SHA: "1".repeat(40), WORKERS_CI_COMMIT_SHA: "2".repeat(40) },
    unusedGit.read,
  ),
  SHA,
  "the deploy workflow's tested commit beats GitHub's newest-master GITHUB_SHA",
);
assert.equal(
  resolveCommit({ GITHUB_SHA: "1".repeat(40), WORKERS_CI_COMMIT_SHA: "2".repeat(40) }, unusedGit.read),
  "1".repeat(40),
);
assert.equal(resolveCommit({ WORKERS_CI_COMMIT_SHA: "2".repeat(40) }, unusedGit.read), "2".repeat(40));
assert.equal(unusedGit.calls.count, 0, "git is only asked when CI gives no commit");

assert.equal(
  resolveCommit({ WEB_BUILD_COMMIT: "", GITHUB_SHA: `  ${SHA.toUpperCase()}\n` }, unusedGit.read),
  SHA,
  "empty values are skipped; SHAs are trimmed and lowercased",
);
assert.equal(resolveCommit({ GITHUB_SHA: "not-a-sha" }, gitHead(`${SHA}\n`).read), SHA);
assert.equal(resolveCommit({}, gitHead(`${SHA}\n`).read), SHA);
assert.equal(resolveCommit({}, gitHead(null).read), null, "no git checkout: commit is null");
assert.equal(resolveCommit({}, gitHead("fatal: not a git repository").read), null);

// --- createBuildInfo: the version.json contract -----------------------------------
const builtAt = "2026-12-04T08:32:44.343Z";
const info = createBuildInfo({ entry: ENTRY, version: "1.0.4", commit: SHA, builtAt });
assert.deepEqual(Object.keys(info), ["entry", "version", "commit", "builtAt"]);
assert.equal(
  JSON.stringify(info),
  `{"entry":"${ENTRY}","version":"1.0.4","commit":"${SHA}","builtAt":"${builtAt}"}`,
);
assert.equal(
  createBuildInfo({ entry: ENTRY, version: "1.0.4", commit: null, builtAt }).commit,
  null,
);
assert.throws(
  () => createBuildInfo({ entry: `https://app.moonrakersapp.org${ENTRY}`, version: "1.0.4", commit: SHA, builtAt }),
  /Not an entry bundle path/,
  "version.json carries a path, never an origin",
);
assert.throws(
  () => createBuildInfo({ entry: "/_expo/static/js/web/index-abc.js", version: "1.0.4", commit: SHA, builtAt }),
  /Not an entry bundle path/,
);
assert.throws(() => createBuildInfo({ entry: ENTRY, version: "", commit: SHA, builtAt }), /version/);
assert.throws(
  () => createBuildInfo({ entry: ENTRY, version: "1.0.4", commit: "HEAD", builtAt }),
  /Not a git commit SHA/,
);
assert.throws(
  () => createBuildInfo({ entry: ENTRY, version: "1.0.4", commit: SHA, builtAt: "yesterday" }),
  /Not an ISO 8601 time/,
);

console.log("web-build-script.test.ts passed");
