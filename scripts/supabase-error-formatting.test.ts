import assert from "node:assert/strict";

import { formatSupabaseConfigError, NETWORK_FAILURE_MESSAGE } from "../lib/supabase.ts";

const stack = [
  "TypeError: Failed to fetch",
  "    at http://localhost:8081/node_modules/expo-router/entry.bundle:159535:25",
  "    at async fetchWithRetry (http://localhost:8081/entry.bundle:161721:15)",
].join("\n");

// supabase-js shape for a request that never reached the server.
assert.equal(
  formatSupabaseConfigError({ message: "TypeError: Failed to fetch", details: stack, hint: "" }),
  NETWORK_FAILURE_MESSAGE,
  "an offline request should read as a connection problem, not a stack trace",
);

assert.equal(
  formatSupabaseConfigError(new Error(`get_analytics_home failed: ${stack}`)),
  NETWORK_FAILURE_MESSAGE,
  "a wrapped RPC network failure should read as a connection problem",
);

assert.equal(
  formatSupabaseConfigError(new Error("Network request failed")),
  NETWORK_FAILURE_MESSAGE,
  "React Native's offline error should read as a connection problem",
);

const serverError = formatSupabaseConfigError({
  message: "Something broke on the server",
  details: "Error: boom\n    at handler (/app/server.js:10:5)",
  hint: "Try again later",
});
assert.equal(serverError, "Something broke on the server Try again later");
assert.doesNotMatch(serverError, /\bat .+:\d+:\d+/, "stack frames never reach the screen");

assert.equal(
  formatSupabaseConfigError({ message: "Row not found", details: "No rows for id 4", hint: "" }),
  "Row not found No rows for id 4",
  "plain server details are kept",
);

console.log("supabase-error-formatting.test.ts passed");
