import assert from "node:assert/strict";

import {
  AUTO_APPLY_MIN_HIDDEN_MS,
  AUTO_APPLY_RETURN_WINDOW_MS,
  AUTO_APPLY_ROUTES,
  DISMISSED_BUILD_KEY,
  RETURN_CHECK_MIN_GAP_MS,
  WEB_VERSION_PATH,
  canAutoApplyOnRoute,
  fetchDeployedBuild,
  findRunningEntry,
  hasNewerBuild,
  isTextEntryElement,
  normalizeEntryPath,
  parseWebBuildInfo,
  readStoredEntry,
  shouldAutoApplyUpdate,
  shouldCheckOnReturn,
  writeStoredEntry,
} from "../lib/web/webUpdates.ts";
import { createBuildInfo } from "./build-web.mjs";

const ENTRY_A = "/_expo/static/js/web/entry-af4c7cf5c08110d1af4b4dbdd875fabe.js";
const ENTRY_B = "/_expo/static/js/web/entry-0123456789abcdef0123456789abcdef.js";

function buildJson(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    entry: ENTRY_B,
    version: "1.0.4",
    commit: "abc1234",
    builtAt: "2026-12-04T08:00:00.000Z",
    ...overrides,
  });
}

// --- entry parsing ----------------------------------------------------------
assert.equal(normalizeEntryPath(ENTRY_A), ENTRY_A);
assert.equal(normalizeEntryPath("/app" + ENTRY_A), "/app" + ENTRY_A);
assert.equal(canAutoApplyOnRoute("/app/quarterly-trends"), canAutoApplyOnRoute("/quarterly-trends"));
assert.equal(canAutoApplyOnRoute("/app/stats"), true);
assert.equal(canAutoApplyOnRoute("/app/game"), false);
assert.equal(
  normalizeEntryPath(`https://app.moonrakersapp.org${ENTRY_A}`),
  ENTRY_A,
  "a script tag's absolute src reduces to its path",
);
assert.equal(normalizeEntryPath(`${ENTRY_A}?v=2#x`), ENTRY_A, "query and hash are ignored");
assert.equal(normalizeEntryPath(ENTRY_A.slice(1)), ENTRY_A, "a root-relative path without the slash still matches");
assert.equal(
  normalizeEntryPath("/node_modules/expo-router/entry.bundle?platform=web&dev=true"),
  null,
  "the dev server's unhashed bundle is not a build entry",
);
assert.equal(normalizeEntryPath("/_expo/static/js/web/index-abc.js"), null);
assert.equal(normalizeEntryPath("/_expo/static/js/web/entry-.js"), null);
assert.equal(normalizeEntryPath("/assets/_expo/static/js/web/entry-abc.js"), null);
assert.equal(normalizeEntryPath(""), null);
assert.equal(normalizeEntryPath(null), null);
assert.equal(normalizeEntryPath(42), null);

assert.equal(
  findRunningEntry(["", "https://example.com/analytics.js", `https://app.example${ENTRY_A}`]),
  ENTRY_A,
  "inline scripts (empty src) and other scripts are skipped",
);
assert.equal(
  findRunningEntry(["", "http://localhost:8081/node_modules/expo-router/entry.bundle?platform=web"]),
  null,
  "no hashed entry means the dev server: the watcher stays off",
);
assert.equal(findRunningEntry([]), null);

// --- version.json validation -------------------------------------------------
assert.deepEqual(parseWebBuildInfo(buildJson()), {
  entry: ENTRY_B,
  version: "1.0.4",
  commit: "abc1234",
  builtAt: "2026-12-04T08:00:00.000Z",
});
assert.equal(
  parseWebBuildInfo(buildJson({ entry: `https://app.example${ENTRY_B}` }))?.entry,
  ENTRY_B,
  "an absolute entry URL is normalized to its path",
);
assert.equal(parseWebBuildInfo(buildJson({ commit: null }))?.commit, null);
assert.equal(
  parseWebBuildInfo(JSON.stringify({ entry: ENTRY_B, version: "1.0.4", builtAt: "2026-12-04T08:00:00Z" }))?.commit,
  null,
  "JSON.stringify drops an undefined commit; that reads as null",
);
assert.equal(parseWebBuildInfo(buildJson({ commit: "  " }))?.commit, null);
assert.ok(parseWebBuildInfo(JSON.parse(buildJson())), "an already-parsed object is accepted");

// The SPA fallback answers a missing version.json with index.html.
assert.equal(
  parseWebBuildInfo('<!DOCTYPE html>\n<html lang="en"><head><title>App</title></head><body><div id="root"></div></body></html>'),
  null,
);
assert.equal(parseWebBuildInfo(""), null);
assert.equal(parseWebBuildInfo("{not json"), null);
assert.equal(parseWebBuildInfo("null"), null);
assert.equal(parseWebBuildInfo("[]"), null);
assert.equal(parseWebBuildInfo(`"${ENTRY_B}"`), null);
assert.equal(parseWebBuildInfo(null), null);
assert.equal(parseWebBuildInfo([buildJson()]), null);
assert.equal(parseWebBuildInfo(buildJson({ entry: "/index.html" })), null);
assert.equal(parseWebBuildInfo(buildJson({ entry: 7 })), null);
assert.equal(parseWebBuildInfo(buildJson({ version: "" })), null);
assert.equal(parseWebBuildInfo(buildJson({ version: 104 })), null);
assert.equal(parseWebBuildInfo(buildJson({ commit: 1234 })), null);
assert.equal(parseWebBuildInfo(buildJson({ builtAt: "yesterday" })), null);
assert.equal(parseWebBuildInfo(buildJson({ builtAt: undefined })), null);

// --- newer-build detection ---------------------------------------------------
const deployedB = parseWebBuildInfo(buildJson());
const deployedA = parseWebBuildInfo(buildJson({ entry: ENTRY_A }));
assert.equal(hasNewerBuild(ENTRY_A, deployedB), true);
assert.equal(hasNewerBuild(`https://app.example${ENTRY_A}?x=1`, deployedB), true);
assert.equal(hasNewerBuild(ENTRY_A, deployedA), false, "the same build is not an update");
assert.equal(hasNewerBuild(`https://app.example${ENTRY_A}`, deployedA), false);
assert.equal(hasNewerBuild(null, deployedB), false, "an unknown running build never reports an update");
assert.equal(hasNewerBuild(ENTRY_A, null), false, "an unknown deployed build never reports an update");
assert.equal(
  hasNewerBuild(ENTRY_A, { entry: "/index.html", version: "1", commit: null, builtAt: "2026-12-04T08:00:00Z" }),
  false,
);

// --- read-only route allowlist ----------------------------------------------
for (const route of AUTO_APPLY_ROUTES) {
  assert.equal(canAutoApplyOnRoute(route), true, `${route} is read-only`);
  assert.equal(canAutoApplyOnRoute(`${route}/`), true, `${route}/ is read-only`);
}
for (const route of [
  "/charts/compare",
  "/charts/win-rate",
  "/player-profile/0f8fad5b-d9cb-469f-a165-70867728950e",
  "/stats?player=abc",
  "/history#top",
]) {
  assert.equal(canAutoApplyOnRoute(route), true, `${route} is read-only`);
}
for (const route of [
  "/",
  "/game",
  "/game/",
  "/game-setup",
  "/head-to-head-mission",
  "/auth/callback",
  "/login",
  "/register",
  "/reset-password",
  "/add-players",
  "/data-backup",
  "/online-game",
  "/connect-online",
  "/manage-players-groups",
  "/playersx",
  "/stats-old",
  "/summaryx/1",
  "stats",
  "",
  null,
  undefined,
]) {
  assert.equal(canAutoApplyOnRoute(route), false, `${String(route)} must never auto-reload`);
}

// --- text-field focus ---------------------------------------------------------
assert.equal(isTextEntryElement({ tagName: "INPUT", type: "text" }), true);
assert.equal(isTextEntryElement({ tagName: "input", type: "search" }), true);
assert.equal(isTextEntryElement({ tagName: "INPUT", type: "password" }), true);
assert.equal(isTextEntryElement({ tagName: "INPUT" }), true, "an input without a type is a text input");
assert.equal(isTextEntryElement({ tagName: "TEXTAREA" }), true);
assert.equal(isTextEntryElement({ tagName: "DIV", isContentEditable: true }), true);
assert.equal(isTextEntryElement({ tagName: "INPUT", type: "checkbox" }), false);
assert.equal(isTextEntryElement({ tagName: "INPUT", type: "button" }), false);
assert.equal(isTextEntryElement({ tagName: "DIV", isContentEditable: false }), false);
assert.equal(isTextEntryElement({ tagName: "BODY" }), false);
assert.equal(isTextEntryElement(null), false);

// --- auto-apply rule ------------------------------------------------------------
const safeReturn = {
  updateAvailable: true,
  hiddenForMs: AUTO_APPLY_MIN_HIDDEN_MS,
  sinceVisibleMs: 500,
  pathname: "/stats",
  editingText: false,
  modalOpen: false,
  alreadyAttempted: false,
};
assert.equal(shouldAutoApplyUpdate(safeReturn), true);
assert.equal(
  shouldAutoApplyUpdate({ updateAvailable: true, hiddenForMs: 60 * 60_000, pathname: "/player-profile/abc" }),
  true,
  "the optional guards default to safe",
);
assert.equal(shouldAutoApplyUpdate({ ...safeReturn, updateAvailable: false }), false);
assert.equal(
  shouldAutoApplyUpdate({ ...safeReturn, hiddenForMs: AUTO_APPLY_MIN_HIDDEN_MS - 1 }),
  false,
  "a tab hidden for less than 10 minutes asks first",
);
assert.equal(shouldAutoApplyUpdate({ ...safeReturn, hiddenForMs: Number.NaN }), false);
assert.equal(shouldAutoApplyUpdate({ ...safeReturn, pathname: "/game" }), false);
assert.equal(shouldAutoApplyUpdate({ ...safeReturn, pathname: "/game-setup" }), false);
assert.equal(shouldAutoApplyUpdate({ ...safeReturn, pathname: "/auth/callback" }), false);
assert.equal(shouldAutoApplyUpdate({ ...safeReturn, pathname: "/" }), false);
assert.equal(
  shouldAutoApplyUpdate({ ...safeReturn, editingText: true }),
  false,
  "never reload while a text field has focus",
);
assert.equal(shouldAutoApplyUpdate({ ...safeReturn, modalOpen: true }), false);
assert.equal(
  shouldAutoApplyUpdate({ ...safeReturn, alreadyAttempted: true }),
  false,
  "a reload that did not land the build is not repeated",
);
assert.equal(
  shouldAutoApplyUpdate({ ...safeReturn, sinceVisibleMs: AUTO_APPLY_RETURN_WINDOW_MS + 1 }),
  false,
  "a late answer does not reload under someone already using the page",
);

assert.equal(shouldCheckOnReturn(null, 1_000), true, "never checked yet");
assert.equal(shouldCheckOnReturn(1_000, 1_000 + RETURN_CHECK_MIN_GAP_MS), true);
assert.equal(shouldCheckOnReturn(1_000, 1_000 + RETURN_CHECK_MIN_GAP_MS - 1), false);

// --- fetching version.json --------------------------------------------------------
type FakeResponse = { ok: boolean; headers?: { get(name: string): string | null }; text(): Promise<string> };

function respond(body: string, init: { ok?: boolean; contentType?: string } = {}): FakeResponse {
  return {
    ok: init.ok ?? true,
    headers: { get: (name) => (name.toLowerCase() === "content-type" ? init.contentType ?? null : null) },
    text: async () => body,
  };
}

const requests: Array<{ url: string; init: Record<string, unknown> }> = [];
const fetched = await fetchDeployedBuild(
  async (url, init) => {
    requests.push({ url, init: init as Record<string, unknown> });
    return respond(buildJson(), { contentType: "application/json" });
  },
  { now: 1733300000000 },
);
assert.equal(fetched?.entry, ENTRY_B);
assert.equal(requests.length, 1);
assert.equal(requests[0]?.url, `${WEB_VERSION_PATH}?t=1733300000000`, "a unique query defeats caches");
assert.equal(requests[0]?.init.cache, "no-store");

assert.equal(
  await fetchDeployedBuild(async () => respond("<!DOCTYPE html><html></html>", { contentType: "text/html; charset=utf-8" })),
  null,
  "the SPA fallback's index.html is unknown, never an update",
);
assert.equal(
  await fetchDeployedBuild(async () => respond(buildJson(), { contentType: "text/html" })),
  null,
  "an HTML response is rejected even if its body parses",
);
assert.equal(
  await fetchDeployedBuild(async () => respond("<!DOCTYPE html>")),
  null,
  "an HTML body without a content type is still rejected",
);
assert.equal(await fetchDeployedBuild(async () => respond(buildJson(), { ok: false })), null);
assert.equal(
  await fetchDeployedBuild(async () => {
    throw new TypeError("Failed to fetch");
  }),
  null,
  "offline is silent",
);
assert.equal(
  await fetchDeployedBuild(async () => ({
    ok: true,
    text: async () => {
      throw new Error("body stream broke");
    },
  })),
  null,
);

// A hung request gives up at the timeout instead of blocking later checks.
const hung = await fetchDeployedBuild(
  (_url, init) =>
    new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
    }),
  { timeoutMs: 20 },
);
assert.equal(hung, null);

// Unmounting aborts an in-flight check.
const unmount = new AbortController();
const pending = fetchDeployedBuild(
  (_url, init) =>
    new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
    }),
  { signal: unmount.signal, timeoutMs: 60_000 },
);
unmount.abort();
assert.equal(await pending, null);

// --- dismissal storage ------------------------------------------------------------
const memory = new Map<string, string>();
const storage = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => {
    memory.set(key, value);
  },
};
assert.equal(readStoredEntry(storage, DISMISSED_BUILD_KEY), null);
writeStoredEntry(storage, DISMISSED_BUILD_KEY, ENTRY_B);
assert.equal(readStoredEntry(storage, DISMISSED_BUILD_KEY), ENTRY_B);
memory.set(DISMISSED_BUILD_KEY, "garbage");
assert.equal(readStoredEntry(storage, DISMISSED_BUILD_KEY), null, "a corrupted value reads as nothing dismissed");

const blocked = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
};
assert.equal(readStoredEntry(blocked, DISMISSED_BUILD_KEY), null, "blocked storage never throws");
writeStoredEntry(blocked, DISMISSED_BUILD_KEY, ENTRY_B);
assert.equal(readStoredEntry(null, DISMISSED_BUILD_KEY), null);

// --- contract with scripts/build-web.mjs ------------------------------------------
// Whatever the build writes to version.json must read back as the same build.
for (const commit of ["0123456789abcdef0123456789abcdef01234567", null]) {
  const written = createBuildInfo({
    entry: ENTRY_A,
    version: "1.0.4",
    commit,
    builtAt: "2026-12-04T08:00:00.000Z",
  });
  assert.deepEqual(
    parseWebBuildInfo(`${JSON.stringify(written, null, 2)}\n`),
    written,
    "build-web.mjs and the update checker agree on version.json",
  );
}

console.log("web-updates.test.ts passed");
