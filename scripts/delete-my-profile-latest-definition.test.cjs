const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// Account deletion broke silently once already: a later migration added
// profiles_username_only_check, and the older delete_my_profile body kept
// writing a display_name that the check rejects. Guards that read one fixed
// migration file cannot see that, so this one always reads whichever
// migration defines the function last, which is the definition the database runs.

const projectRoot = path.resolve(__dirname, "..");
const migrationsDir = path.join(projectRoot, "supabase", "migrations");
const definitionPattern = /create\s+or\s+replace\s+function\s+public\.delete_my_profile\(\s*\)/i;

const definingFiles = fs
  .readdirSync(migrationsDir)
  .filter((name) => name.endsWith(".sql"))
  .sort()
  .filter((name) => definitionPattern.test(fs.readFileSync(path.join(migrationsDir, name), "utf8")));

assert.ok(definingFiles.length > 0, "expected a migration that defines public.delete_my_profile()");

const latestFile = definingFiles[definingFiles.length - 1];
const latestSource = fs.readFileSync(path.join(migrationsDir, latestFile), "utf8");
const start = latestSource.search(definitionPattern);
const bodyEnd = latestSource.indexOf("$$;", start);
assert.ok(bodyEnd > start, `expected a complete function body in ${latestFile}`);
const body = latestSource.slice(start, bodyEnd);
const grants = latestSource.slice(bodyEnd);

const profileUpdate = body.match(/update\s+public\.profiles\s+set\s+player_name[\s\S]*?;/i);
assert.ok(profileUpdate, `expected ${latestFile} to anonymise the profile row`);

assert.match(
  profileUpdate[0],
  /display_name\s*=\s*null/i,
  `expected ${latestFile} to clear display_name: profiles_username_only_check allows only null or a copy of player_name`,
);
assert.doesNotMatch(
  profileUpdate[0],
  /display_name\s*=(?!\s*null\b)/i,
  `expected ${latestFile} not to write any other display_name into the tombstone row`,
);
assert.match(
  profileUpdate[0],
  /deleted_at\s*=\s*now\(\)/i,
  `expected ${latestFile} to mark the profile deleted`,
);

assert.match(body, /set\s+search_path\s*=\s*''/i, `expected ${latestFile} to pin an empty search_path`);
assert.match(body, /delete\s+from\s+auth\.users/i, `expected ${latestFile} to remove the auth user`);
assert.match(
  body,
  /update\s+public\.game_participants\s+set\s+profile_id\s*=\s*null/i,
  `expected ${latestFile} to detach the player's game seats`,
);

for (const table of [
  "public.user_game_drafts",
  "public.personal_stats_rollups",
  "public.profile_migrations",
  "private.player_passcodes",
  "private.player_passcode_failures",
  "private.player_add_authorizations",
  "private.group_member_authorizations",
  "private.guest_passcode_failures",
]) {
  assert.match(
    body,
    new RegExp(`delete\\s+from\\s+${table.replace(".", "\\.")}\\b`, "i"),
    `expected ${latestFile} to remove the deleted player's rows from ${table}`,
  );
}

assert.match(
  grants,
  /revoke\s+all\s+on\s+function\s+public\.delete_my_profile\(\)\s+from\s+anon/i,
  `expected ${latestFile} to keep signed-out callers away from account deletion`,
);

const sqlTest = fs.readFileSync(path.join(projectRoot, "supabase", "tests", "delete_my_profile.test.sql"), "utf8");
assert.match(sqlTest, /select\s+public\.delete_my_profile\(\)/i, "expected the SQL test to call delete_my_profile");
assert.match(sqlTest, /display_name\s+is\s+null/i, "expected the SQL test to assert the tombstone has no display name");

console.log("delete-my-profile-latest-definition.test.cjs passed");
