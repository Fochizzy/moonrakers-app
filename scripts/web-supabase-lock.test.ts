import assert from "node:assert/strict";

import { processLock } from "@supabase/supabase-js";

import { createSupabaseClient } from "../lib/supabase.ts";

// Which auth lock the client gets. In a browser it must be no lock at all:
// supabase-js 2.107+ then coordinates refreshes across tabs itself (lockless
// path with a commit guard), so two open tabs cannot race to spend one refresh
// token. Elsewhere it stays processLock.

type AuthInternals = {
  lock: unknown;
  broadcastChannel?: { close(): void } | null;
  stopAutoRefresh(): Promise<void>;
};

async function authOf(url: string) {
  const client = createSupabaseClient({
    EXPO_PUBLIC_SUPABASE_URL: url,
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_demo",
  });
  const auth = client.auth as unknown as AuthInternals;
  // Let the client finish initializing, then release its timers and channel.
  await client.auth.getSession();
  await auth.stopAutoRefresh();
  auth.broadcastChannel?.close();
  return auth;
}

// Node (scripts, tests): unchanged.
assert.equal((await authOf("https://node.supabase.co")).lock, processLock);

const globals = globalThis as Record<string, unknown>;
const nodeNavigator = globalThis.navigator;
const fakeLocks = {
  request: async (_name: string, _options: unknown, callback: (lock: unknown) => unknown) =>
    callback({ name: _name }),
};

try {
  globals.window = {};
  globals.document = {};

  // A browser without the Web Locks API keeps processLock rather than none.
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { userAgent: "test-browser" },
  });
  assert.equal((await authOf("https://nolocks.supabase.co")).lock, processLock);

  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { userAgent: "test-browser", locks: fakeLocks },
  });
  const browserAuth = await authOf("https://browser.supabase.co");
  assert.notEqual(browserAuth.lock, processLock, "a browser must not use processLock");
  assert.equal(browserAuth.lock, null, "a browser leaves the lock unset and gets supabase-js's lockless cross-tab coordination");
} finally {
  delete globals.window;
  delete globals.document;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: nodeNavigator,
  });
}

console.log("web-supabase-lock.test.ts passed");
