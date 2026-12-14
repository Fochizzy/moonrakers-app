import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  reacquireWakeLockOnReturn,
  type VisibilityTarget,
} from "../lib/web/wakeLockOnReturn.ts";

// The game screen in a browser: the page loses its screen wake lock whenever
// it is hidden, so it takes the lock again on every return, and releases
// whatever it took when the screen closes, even mid-request.

function createPage(initial: "visible" | "hidden" = "visible") {
  const listeners = new Set<() => void>();
  const page = {
    visibilityState: initial as string,
    addEventListener(_type: "visibilitychange", listener: () => void) {
      listeners.add(listener);
    },
    removeEventListener(_type: "visibilitychange", listener: () => void) {
      listeners.delete(listener);
    },
    setVisibility(state: "visible" | "hidden") {
      page.visibilityState = state;
      for (const listener of [...listeners]) {
        listener();
      }
    },
    listenerCount: () => listeners.size,
  };
  return page;
}

function createLock(outcome: "grant" | "refuse" | "manual" = "grant") {
  const log: string[] = [];
  let pendingGrant: (() => void) | null = null;
  return {
    log,
    grantPending() {
      pendingGrant?.();
      pendingGrant = null;
    },
    controls: {
      activate: () => {
        log.push("activate");
        if (outcome === "refuse") {
          return Promise.reject(new DOMException("denied", "NotAllowedError"));
        }
        if (outcome === "manual") {
          return new Promise<void>((resolve) => {
            pendingGrant = resolve;
          });
        }
        return Promise.resolve();
      },
      release: () => {
        log.push("release");
        return Promise.reject(new Error("ERR_KEEP_AWAKE_TAG_INVALID"));
      },
    },
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

// --- nothing happens until the page comes back ----------------------------------------
{
  const page = createPage();
  const lock = createLock();
  const target: VisibilityTarget = page;
  const stop = reacquireWakeLockOnReturn(target, lock.controls);
  await flush();
  assert.deepEqual(lock.log, [], "useKeepAwake takes the first lock; this only handles returns");

  page.setVisibility("hidden");
  await flush();
  assert.deepEqual(lock.log, [], "hiding never requests a lock");

  page.setVisibility("visible");
  await flush();
  assert.deepEqual(lock.log, ["activate"], "coming back takes the lock again");

  page.setVisibility("hidden");
  page.setVisibility("visible");
  await flush();
  assert.deepEqual(lock.log, ["activate", "activate"], "every return takes it again");

  // A release that rejects (nothing to release) must not surface as unhandled.
  stop();
  await flush();
  assert.deepEqual(lock.log, ["activate", "activate", "release"]);
  assert.equal(page.listenerCount(), 0, "cleanup removes the listener");

  page.setVisibility("hidden");
  page.setVisibility("visible");
  await flush();
  assert.equal(lock.log.length, 3, "no requests after cleanup");
}

// --- cleanup without a lock taken releases nothing ---------------------------------------
{
  const page = createPage();
  const lock = createLock();
  const stop = reacquireWakeLockOnReturn(page, lock.controls);
  stop();
  await flush();
  assert.deepEqual(lock.log, [], "nothing to release when no return happened");
}

// --- a refused request is silent ------------------------------------------------------------
{
  const page = createPage("hidden");
  const lock = createLock("refuse");
  const stop = reacquireWakeLockOnReturn(page, lock.controls);
  page.setVisibility("visible");
  await flush();
  stop();
  await flush();
  assert.deepEqual(lock.log, ["activate"], "a refused lock is never released");
}

// --- the screen closes while the browser is still granting the lock -----------------------
{
  const page = createPage();
  const lock = createLock("manual");
  const stop = reacquireWakeLockOnReturn(page, lock.controls);
  page.setVisibility("hidden");
  page.setVisibility("visible");
  stop();
  await flush();
  assert.deepEqual(lock.log, ["activate"], "nothing is held yet at cleanup");

  lock.grantPending();
  await flush();
  assert.deepEqual(
    lock.log,
    ["activate", "release"],
    "a lock granted after the screen closed is released at once, so the screen can sleep again",
  );
}

// --- wiring: the game screen uses it, and only on web -----------------------------------------
{
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const gameSource = fs.readFileSync(path.join(root, "app/game.tsx"), "utf8");
  const hookSource = fs.readFileSync(
    path.join(root, "lib/web/useWebWakeLockOnReturn.ts"),
    "utf8",
  );

  assert.match(gameSource, /useKeepAwake\([\s\S]*?\);\s*(?:\/\/.*\n\s*)*useWebWakeLockOnReturn\(\);/);
  assert.match(hookSource, /if \(Platform\.OS !== "web" \|\| typeof document === "undefined"\) \{\s*return undefined;/);
  assert.match(hookSource, /activate: \(\) => activateKeepAwakeAsync\(tag\)/);
  assert.match(hookSource, /release: \(\) => deactivateKeepAwake\(tag\)/);
}

console.log("web-wake-lock.test.ts passed");
