const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// list_passcode_protected_profiles is granted to authenticated, not anon. The
// app loads the profile list signed out too, and used to call the directory
// anyway: every such call came back 401 and filled the API log (Dec 2026).
// loadRegisteredProfiles must check for a session first and skip the call
// without one, while still tolerating a session that lapses mid-call (42501).

const source = fs.readFileSync(
  path.join(__dirname, "..", "lib", "cloud", "loadRegisteredProfiles.ts"),
  "utf8",
);

const rpcPattern = /supabase\.rpc\(\s*["']list_passcode_protected_profiles["']/g;
const calls = [...source.matchAll(rpcPattern)];
assert.equal(calls.length, 1, "expected exactly one list_passcode_protected_profiles call in loadRegisteredProfiles.ts");

const rpcAt = calls[0].index;
const sessionAt = source.search(/await\s+supabase\.auth\.getSession\(\)/);
assert.ok(sessionAt !== -1 && sessionAt < rpcAt, "expected a supabase.auth.getSession() check before the passcode directory call");

assert.match(
  source.slice(sessionAt, rpcAt),
  /if\s*\(\s*!\s*[\w.]+\.session\s*\)\s*\{?\s*return\b/,
  "expected the passcode lookup to return before the call when there is no session",
);

assert.match(source, /code === "42501"/, "expected a permission-denied (42501) answer to stay tolerated");

console.log("ok: the passcode directory is only called with a session");
