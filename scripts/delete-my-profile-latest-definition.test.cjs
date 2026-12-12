const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// Account deletion broke silently once already: a later migration added
// profiles_username_only_check, and the older delete_my_profile body kept
// writing a display_name that the check rejects. Guards that read one fixed
// migration file cannot see that, so this one always reads whichever
// migration defines each object last, which is the definition the database runs.

const projectRoot = path.resolve(__dirname, "..");
const migrationsDir = path.join(projectRoot, "supabase", "migrations");
const migrationFiles = fs.readdirSync(migrationsDir).filter((name) => name.endsWith(".sql")).sort();

function latestMigrationMatching(pattern, what) {
  const matching = migrationFiles.filter((name) => pattern.test(fs.readFileSync(path.join(migrationsDir, name), "utf8")));
  assert.ok(matching.length > 0, `expected a migration that defines ${what}`);
  const file = matching[matching.length - 1];
  const source = fs.readFileSync(path.join(migrationsDir, file), "utf8");
  return { file, source, start: source.search(pattern) };
}

// Matches CREATE [OR REPLACE] FUNCTION schema.name( with or without quotes,
// as hand-written migrations, pg_dump and `supabase migration squash` write it.
function functionDefinition(schema, name) {
  return new RegExp(`create\\s+(?:or\\s+replace\\s+)?function\\s+"?${schema}"?\\."?${name}"?\\s*\\(`, "i");
}

// The function's body, ended by the same dollar tag that opened it.
function functionBody(found, what) {
  const rest = found.source.slice(found.start);
  const opening = rest.match(/\bas\s+(\$[A-Za-z_]*\$)/i);
  assert.ok(opening, `expected a dollar-quoted body for ${what} in ${found.file}`);
  const bodyStart = opening.index + opening[0].length;
  const bodyEnd = rest.indexOf(opening[1], bodyStart);
  assert.ok(bodyEnd > bodyStart, `expected a complete body for ${what} in ${found.file}`);
  return { header: rest.slice(0, bodyStart), body: rest.slice(bodyStart, bodyEnd), after: rest.slice(bodyEnd + opening[1].length) };
}

function laterMigrations(file) {
  return migrationFiles.filter((name) => name > file).map((name) => ({ name, source: fs.readFileSync(path.join(migrationsDir, name), "utf8") }));
}

function statement(body, pattern, what, file) {
  const match = body.match(pattern);
  assert.ok(match, `expected ${file} to ${what}`);
  return match[0];
}

// --- delete_my_profile ------------------------------------------------------

const deletion = latestMigrationMatching(functionDefinition("public", "delete_my_profile"), "public.delete_my_profile()");
const latestFile = deletion.file;
const deletionParts = functionBody(deletion, "delete_my_profile");
const body = deletionParts.body;
const grants = deletionParts.after;
assert.ok(
  !laterMigrations(latestFile).some((later) => /drop\s+function\s+(?:if\s+exists\s+)?"?public"?\."?delete_my_profile"?/i.test(later.source)),
  `a migration after ${latestFile} drops delete_my_profile: extend this guard to follow it`,
);

const profileUpdate = statement(
  body,
  /update\s+public\.profiles\s+set\s+player_name[\s\S]*?;/i,
  "anonymise the profile row",
  latestFile,
);
const playerNameValue = profileUpdate.match(/player_name\s*=\s*([^,\n]+?)\s*,/i);
const displayNameValue = profileUpdate.match(/display_name\s*=\s*([^,\n]+?)\s*,/i);
assert.ok(playerNameValue, `expected ${latestFile} to give the tombstone a player_name`);
assert.ok(displayNameValue, `expected ${latestFile} to set the tombstone's display_name explicitly`);
assert.ok(
  /^null$/i.test(displayNameValue[1]) || displayNameValue[1] === playerNameValue[1],
  `expected ${latestFile} to write display_name as null or the same value as player_name: profiles_username_only_check allows nothing else (found ${displayNameValue[1]} vs ${playerNameValue[1]})`,
);
assert.match(profileUpdate, /deleted_at\s*=\s*now\(\)/i, `expected ${latestFile} to mark the profile deleted`);

assert.match(body, /'Mx\. Doe #'/, `expected ${latestFile} to give the tombstone a readable 'Mx. Doe #...' name`);
assert.match(
  body,
  /while\s+exists[\s\S]*?player_name\s*=\s*tombstone_name[\s\S]*?lower\(btrim\(public\.profiles\.display_name\)\)\s*=\s*lower\(tombstone_name\)[\s\S]*?end\s+loop/i,
  `expected ${latestFile} to keep looking for a free tombstone name, checking exact player names and active display names`,
);

assert.match(deletionParts.header, /set\s+search_path\s*(?:=|to)\s*''/i, `expected ${latestFile} to pin an empty search_path`);
assert.match(body, /delete\s+from\s+auth\.users/i, `expected ${latestFile} to remove the auth user`);

const seatUpdate = statement(
  body,
  /update\s+public\.game_participants\s+set[\s\S]*?;/i,
  "detach the player's game seats",
  latestFile,
);
assert.match(seatUpdate, /profile_id\s*=\s*null/i, `expected ${latestFile} to detach the player's game seats`);
assert.match(
  seatUpdate,
  /is_unlinked_snapshot\s*=\s*true/i,
  `expected ${latestFile} to mark detached seats as unlinked snapshots in the same statement (unlinked_snapshot_has_no_profile), so clients give each its own id`,
);
assert.ok(
  body.search(/other_seat\.profile_id/i) < body.search(/update\s+public\.game_participants/i),
  `expected ${latestFile} to find co-players before the seats lose their profile link`,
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
  "public.beta_access_requests",
]) {
  assert.match(
    body,
    new RegExp(`delete\\s+from\\s+${table.replace(".", "\\.")}\\b`, "i"),
    `expected ${latestFile} to remove the deleted player's rows from ${table}`,
  );
}

const bugReportUpdate = statement(
  body,
  /update\s+public\.bug_reports\s+set[\s\S]*?;/i,
  "detach bug reports",
  latestFile,
);
assert.match(bugReportUpdate, /reporter_name\s*=/i, `expected ${latestFile} to remove the reporter's name from bug reports`);

assert.match(body, /update\s+public\.global_stats_rollups/i, `expected ${latestFile} to remove the player from the cached rating board`);
for (const key of ["playerId", "opponentId", "winnerName"]) {
  assert.match(body, new RegExp(`'${key}'`), `expected ${latestFile} to scrub ${key} entries from cached analytics`);
}

// Lock order. Local PostgreSQL runs showed deadlocks with game corrections,
// guest claims, group deletes and analytics refreshes whenever this function
// did otherwise. Those writers lock a guest before its games, a group before
// its games, and a games row before its seats; refreshes lock rollups in
// orders no fixed order matches, so the analytics rows are taken with a short
// lock_timeout and retried.
const at = (pattern) => body.search(pattern);
assert.doesNotMatch(body, /\bskip\s+locked\b|\bnowait\b/i, `expected ${latestFile} to wait for its rows, not skip them or fail at once`);
const guestLock = body.match(/perform\s+1\s+from\s+public\.profiles\s+where\s+public\.profiles\.created_by\s*=\s*current_profile_id\s+order\s+by\s+public\.profiles\.id\s+for\s+no\s+key\s+update\s*;/i);
const groupLock = body.match(/perform\s+1\s+from\s+public\.groups\s+where\s+public\.groups\.created_by\s*=\s*current_profile_id\s+order\s+by\s+public\.groups\.id\s+for\s+no\s+key\s+update\s*;/i);
const gamesLock = body.match(/perform\s+1\s+from\s+public\.games\b[^;]*order\s+by\s+public\.games\.id\s+for\s+no\s+key\s+update\s*;/i);
assert.ok(guestLock, `expected ${latestFile} to lock the guests it created in id order (for no key update), as a guest claim locks the guest first`);
assert.ok(groupLock, `expected ${latestFile} to lock the groups it owns in id order (for no key update), as a group delete locks the group first`);
assert.ok(gamesLock, `expected ${latestFile} to lock the games it writes in id order (for no key update)`);
for (const [pattern, what] of [
  [/host_profile_id\s*=\s*current_profile_id/i, "games it hosted"],
  [/public\.game_participants\.profile_id\s*=\s*current_profile_id/i, "games it played"],
  [/public\.groups\.created_by\s*=\s*current_profile_id/i, "games in its groups"],
]) {
  assert.match(gamesLock[0], pattern, `expected ${latestFile}'s games lock to cover the ${what}`);
}
assert.ok(
  guestLock.index < groupLock.index && groupLock.index < gamesLock.index,
  `expected ${latestFile} to lock its guests, then its groups, then its games`,
);
// Every profile foreign key is ON UPDATE CASCADE (a guest claim re-keys the
// guest), and a group delete cascades into its members and member
// authorizations. Either could lock a row this deletion removes and then wait
// on a game it holds, so the other side of each such row is locked FOR KEY
// SHARE before the games: the claim or group delete then waits there instead.
const otherProfilesLock = body.match(/perform\s+1\s+from\s+public\.profiles\s+where\s+public\.profiles\.id\s*<>\s*current_profile_id\b[^;]*?order\s+by\s+public\.profiles\.id\s+for\s+key\s+share\s*;/i);
const otherGroupsLock = body.match(/perform\s+1\s+from\s+public\.groups\s+where\s+public\.groups\.created_by\s+is\s+distinct\s+from\s+current_profile_id\b[^;]*?order\s+by\s+public\.groups\.id\s+for\s+key\s+share\s*;/i);
assert.ok(otherProfilesLock, `expected ${latestFile} to lock, for key share and in id order, the other profiles its removed rows point at`);
assert.ok(otherGroupsLock, `expected ${latestFile} to lock, for key share and in id order, the other groups its removed rows point at`);
for (const [pattern, what] of [
  [/player_add_authorizations\.subject_profile_id\s+from\s+private\.player_add_authorizations\s+where\s+private\.player_add_authorizations\.host_profile_id\s*=\s*current_profile_id/i, "add authorizations it hosts"],
  [/player_add_authorizations\.host_profile_id\s+from\s+private\.player_add_authorizations\s+where\s+private\.player_add_authorizations\.subject_profile_id\s*=\s*current_profile_id/i, "add authorizations naming it"],
  [/player_passcode_failures\.subject_profile_id\s+from\s+private\.player_passcode_failures\s+where\s+private\.player_passcode_failures\.host_profile_id\s*=\s*current_profile_id/i, "passcode failures it hosts"],
  [/player_passcode_failures\.host_profile_id\s+from\s+private\.player_passcode_failures\s+where\s+private\.player_passcode_failures\.subject_profile_id\s*=\s*current_profile_id/i, "passcode failures naming it"],
]) {
  assert.match(otherProfilesLock[0], pattern, `expected ${latestFile}'s other-profiles lock to cover the ${what}`);
}
for (const [pattern, what] of [
  [/public\.group_members\.profile_id\s*=\s*current_profile_id/i, "groups it is a member of"],
  [/private\.group_member_authorizations\.profile_id\s*=\s*current_profile_id/i, "groups it is authorized for"],
]) {
  assert.match(otherGroupsLock[0], pattern, `expected ${latestFile}'s other-groups lock to cover the ${what}`);
}
// A claim re-keys its guest and a group delete clears group_id, and each
// cascades into every game of that profile or group in storage order, not id
// order. In two-session PostgreSQL runs with 1000 shared games that deadlocked
// with this deletion in 8 of 30 claims and 6 of 30 group deletes, until the
// deletion also locked the hosts, winners and groups of the games it writes:
// the only three ways a cascade reaches a games row.
const writtenGamesRead = body.match(/select\s+coalesce\s*\(\s*array_agg\s*\(\s*public\.games\.id\s*\)[^;]*?into\s+written_game_ids\b[^;]*;/i);
assert.ok(writtenGamesRead, `expected ${latestFile} to read the games it writes into written_game_ids`);
for (const [pattern, what] of [
  [/host_profile_id\s*=\s*current_profile_id/i, "games it hosted"],
  [/public\.game_participants\.profile_id\s*=\s*current_profile_id/i, "games it played"],
  [/public\.groups\.created_by\s*=\s*current_profile_id/i, "games in its groups"],
]) {
  assert.match(writtenGamesRead[0], pattern, `expected ${latestFile}'s written_game_ids to cover the ${what}, as the games lock does`);
}
const writtenGames = (column) =>
  new RegExp(`written_game\\.${column}\\s+from\\s+public\\.games\\s+as\\s+written_game\\s+where\\s+written_game\\.id\\s*=\\s*any\\s*\\(\\s*written_game_ids\\s*\\)`, "i");
assert.match(otherProfilesLock[0], writtenGames("host_profile_id"), `expected ${latestFile}'s other-profiles lock to cover the hosts of the games it writes`);
assert.match(otherProfilesLock[0], writtenGames("winner_profile_id"), `expected ${latestFile}'s other-profiles lock to cover the winners of the games it writes`);
assert.match(otherGroupsLock[0], writtenGames("group_id"), `expected ${latestFile}'s other-groups lock to cover the groups of the games it writes`);
assert.ok(writtenGamesRead.index < otherProfilesLock.index, `expected ${latestFile} to read written_game_ids before locking the profiles they point at`);
assert.ok(
  guestLock.index < otherProfilesLock.index &&
    otherProfilesLock.index < groupLock.index &&
    groupLock.index < otherGroupsLock.index &&
    otherGroupsLock.index < gamesLock.index,
  `expected ${latestFile} to lock its guests, the other profiles, its groups, the other groups, then its games`,
);
const firstWrite = Math.min(
  ...[/\bupdate\s+public\./gi, /\bdelete\s+from\s+(?:public|private|auth)\./gi]
    .flatMap((pattern) => [...body.matchAll(pattern)].map((match) => match.index)),
);
const profileUpdateAt = at(/update\s+public\.profiles\s+set\s+player_name/i);
assert.ok(gamesLock.index < firstWrite, `expected ${latestFile} to take every step-1 lock before writing anything`);
assert.equal(
  profileUpdateAt,
  firstWrite,
  `expected ${latestFile}'s first write to be the tombstone update: whatever references the player locks that row before writing rows the deletion also writes`,
);
assert.ok(
  gamesLock.index < at(/other_seat\.profile_id/i),
  `expected ${latestFile} to find co-players after locking the games, so a correction cannot change the seats in between`,
);

const lockTimeout = body.match(/set_config\(\s*'lock_timeout'\s*,\s*'(\d+)ms'\s*,\s*true\s*\)/i);
assert.ok(lockTimeout, `expected ${latestFile} to take the analytics rows with a short lock_timeout`);
assert.ok(
  Number(lockTimeout[1]) <= 500,
  `expected ${latestFile}'s lock_timeout to be at most 500ms, well below deadlock_timeout (1 s), so this side always gives way first`,
);
// Steps 1 and 2 are not retried, so they must wait as long as the caller's
// own lock_timeout allows: a game correction can hold a games row for seconds.
for (const [pattern, what] of [
  [/update\s+public\.profiles\s+set\s+player_name/i, "the tombstone update"],
  [/update\s+public\.game_participants/i, "the seat update"],
  [/delete\s+from\s+public\.beta_access_requests/i, "the beta request delete"],
  [/delete\s+from\s+public\.group_members/i, "the membership delete"],
]) {
  const index = at(pattern);
  assert.ok(index > gamesLock.index && index < lockTimeout.index, `expected ${latestFile} to shorten lock_timeout only after ${what}, which is not retried`);
}
const ownRollupDelete = at(/delete\s+from\s+public\.personal_stats_rollups/i);
const groupDelete = at(/delete\s+from\s+public\.groups\b/i);
const retryLoop = body.slice(lockTimeout.index).match(/\bloop\b([\s\S]*?)\bend\s+loop\s*;/i);
assert.ok(retryLoop, `expected ${latestFile} to retry taking the analytics rows`);
const retryStart = lockTimeout.index + retryLoop.index;
const retryEnd = retryStart + retryLoop[0].length;
assert.ok(
  retryStart < ownRollupDelete && ownRollupDelete < groupDelete && groupDelete < retryEnd,
  `expected ${latestFile} to delete the player's own rollup and groups inside the retry loop`,
);
assert.match(retryLoop[1], /when\s+lock_not_available\b/i, `expected ${latestFile} to retry when the analytics rows are busy`);
assert.doesNotMatch(retryLoop[1], /when\s+others\b/i, `expected ${latestFile} to retry only lock failures, not every error`);
assert.match(retryLoop[1], /lock_attempt\s*>=\s*\d+/i, `expected ${latestFile} to bound the number of attempts`);
assert.match(retryLoop[1], /pg_sleep\(/i, `expected ${latestFile} to pause between attempts so the refresh can finish`);
const timeBound = retryLoop[1].match(/clock_timestamp\(\)\s*>\s*statement_timestamp\(\)\s*\+\s*interval\s*'(\d+(?:\.\d+)?)\s*seconds?'/i);
assert.ok(timeBound, `expected ${latestFile} to stop retrying a set time after the call started`);
assert.ok(
  Number(timeBound[1]) <= 6,
  `expected ${latestFile} to stop retrying within 6 seconds, leaving room under the 8 s statement_timeout for signed-in users (a timeout cannot be caught and would roll back with a generic error)`,
);

// Then the best-effort clean-up: one protected block that locks every
// co-player's rollup, then the board, before any update fires the slow chart
// trigger, and that never fails the deletion.
const authDelete = at(/delete\s+from\s+auth\.users/i);
const restore = body.search(/perform\s+set_config\(\s*'lock_timeout'\s*,\s*previous_lock_timeout\s*,\s*true\s*\)/i);
const cleanup = body.slice(retryEnd, restore);
const blockBegin = cleanup.search(/\bbegin\b/i);
const coPlayerLock = cleanup.search(/perform\s+1\s+from\s+public\.personal_stats_rollups\s+where\s+public\.personal_stats_rollups\.profile_id\s*=\s*any\(co_player_ids\)\s*order\s+by\s+public\.personal_stats_rollups\.profile_id\s+for\s+update/i);
const boardLock = cleanup.search(/key\s*=\s*'elo_leaderboard'\s*for\s+update/i);
const firstRollupUpdate = cleanup.search(/update\s+public\.personal_stats_rollups/i);
assert.ok(blockBegin >= 0 && coPlayerLock > blockBegin, `expected ${latestFile} to lock co-players' rollups, in profile_id order, inside the protected block`);
assert.ok(boardLock > coPlayerLock && boardLock < firstRollupUpdate, `expected ${latestFile} to lock the rating board after co-players' rollups and before updating any of them`);
const handler = cleanup.match(/\bexception\b[\s\S]*?\bwhen\s+others\s+then([\s\S]*?)\bend\s*;\s*$/i);
assert.ok(handler, `expected ${latestFile} to end the protected block with a WHEN OTHERS handler`);
assert.doesNotMatch(handler[1], /\braise\b/i, `expected ${latestFile}'s clean-up handler to let the deletion finish, not re-raise`);
assert.match(handler[1], /analytics_cleaned\s*:=\s*false/i, `expected ${latestFile} to report a skipped clean-up`);
// The whole deletion must finish inside the 8 s statement_timeout for
// signed-in users, and a timeout cannot be caught: it would undo the deletion.
// Every co-player update fires the slow chart trigger, so the clean-up has its
// own deadline, after step 3's retry limit, and checks it before each update.
const deadline = body.match(/analytics_deadline\s*:=\s*statement_timestamp\(\)\s*\+\s*interval\s*'(\d+(?:\.\d+)?)\s*seconds?'\s*;/i);
assert.ok(deadline, `expected ${latestFile} to give the analytics clean-up a deadline measured from the start of the call`);
assert.ok(
  Number(deadline[1]) > Number(timeBound[1]) && Number(deadline[1]) <= 6.5,
  `expected ${latestFile}'s clean-up deadline to fall after step 3's retry limit and leave at least 1.5 s of the 8 s statement_timeout`,
);
const coPlayerLoop = cleanup.match(/for\s+rollup\s+in[\s\S]*?\bloop\b([\s\S]*?)\bend\s+loop\s*;/i);
assert.ok(coPlayerLoop, `expected ${latestFile} to update co-players' rollups in a loop`);
const loopDeadlineCheck = coPlayerLoop[1].search(/if\s+clock_timestamp\(\)\s*\+\s*slowest_update\s*>=\s*analytics_deadline\s+then[\s\S]*?\bexit\s*;/i);
const loopUpdate = coPlayerLoop[1].search(/update\s+public\.personal_stats_rollups/i);
assert.ok(
  loopDeadlineCheck >= 0 && loopDeadlineCheck < loopUpdate,
  `expected ${latestFile} to stop before a co-player update that would end after the deadline`,
);
assert.match(
  coPlayerLoop[1].slice(loopUpdate),
  /slowest_update\s*:=\s*greatest\(\s*slowest_update\s*,/i,
  `expected ${latestFile} to track how long the slowest co-player update took`,
);
assert.ok(
  cleanup.search(/update\s+public\.global_stats_rollups/i) < coPlayerLoop.index,
  `expected ${latestFile} to clean the rating board, which everyone sees, before the co-player updates the deadline can cut short`,
);
assert.match(
  cleanup,
  /analytics_cleaned\s*:=\s*analytics_skip_reason\s+is\s+null/i,
  `expected ${latestFile} to report a clean-up cut short by the deadline as not done`,
);
assert.ok(restore > 0 && restore < authDelete, `expected ${latestFile} to restore lock_timeout after the clean-up and before removing the auth user`);
// Other sessions see the deletion only when it commits, so deleted_at says
// when the deletion finished, not when its transaction began.
const finalStamp = body.match(/update\s+public\.profiles\s+set\s+deleted_at\s*=\s*clock_timestamp\(\)\s+where\s+public\.profiles\.id\s*=\s*current_profile_id\s*;/i);
assert.ok(finalStamp, `expected ${latestFile} to record when the deletion finished (deleted_at = clock_timestamp())`);
assert.ok(finalStamp.index > authDelete, `expected ${latestFile} to record deleted_at after removing the auth user, which can wait on sign-in rows`);
assert.match(
  body.slice(finalStamp.index + finalStamp[0].length),
  /^\s*(?:--[^\n]*\n\s*)*return\b/i,
  `expected ${latestFile} to record deleted_at as its last statement before returning`,
);
assert.doesNotMatch(
  cleanup,
  /update\s+public\.personal_stats_rollups\s+set[^;]*updated_at/i,
  `expected ${latestFile} to leave co-players' updated_at alone so a pending staleness check still runs`,
);

// Signed-out callers must not reach account deletion. CREATE OR REPLACE keeps
// the grants, so only a fresh CREATE (which starts with PUBLIC execute) needs
// its own revoke; and the last grant or revoke naming anon or PUBLIC, in any
// migration, must be a revoke.
if (!/create\s+or\s+replace/i.test(deletionParts.header)) {
  for (const role of ["public", "anon"]) {
    assert.match(
      grants,
      new RegExp(`revoke\\s+all\\s+on\\s+function\\s+"?public"?\\."?delete_my_profile"?\\(\\)\\s+from\\s+${role}\\b`, "i"),
      `expected ${latestFile}, which creates delete_my_profile afresh, to revoke it from ${role}`,
    );
  }
}
const signedOutGrants = migrationFiles.flatMap((name) =>
  [...fs.readFileSync(path.join(migrationsDir, name), "utf8").matchAll(
    /\b(grant|revoke)\b[^;]*?function\s+"?public"?\."?delete_my_profile"?\(\s*\)[^;]*?\b(?:to|from)\b[^;]*?\b(anon|public)\b/gi,
  )].map((match) => ({ name, verb: match[1].toLowerCase() })),
);
assert.ok(
  signedOutGrants.length > 0 && signedOutGrants[signedOutGrants.length - 1].verb === "revoke",
  `expected the last grant or revoke of delete_my_profile for anon or PUBLIC to be a revoke (last: ${JSON.stringify(signedOutGrants[signedOutGrants.length - 1])})`,
);

// --- profiles_update_self -----------------------------------------------------

// The last statement naming the policy, in any migration, quoted or not, is
// the one the database runs (a DROP here fails the checks below on purpose).
const policyStatements = migrationFiles.flatMap((name) => {
  const source = fs.readFileSync(path.join(migrationsDir, name), "utf8");
  return [...source.matchAll(/policy\s+"?profiles_update_self"?\s+on\s+"?public"?\."?profiles"?/gi)].map((match) => ({ file: name, source, start: match.index }));
});
assert.ok(policyStatements.length > 0, "expected a migration that defines profiles_update_self");
const policy = policyStatements[policyStatements.length - 1];
const policyStatement = policy.source.slice(policy.start, policy.source.indexOf(";", policy.start));
const usingAt = policyStatement.search(/\busing\s*\(/i);
const checkAt = policyStatement.search(/\bwith\s+check\s*\(/i);
assert.ok(usingAt >= 0 && checkAt > usingAt, `expected the latest profiles_update_self policy (${policy.file}) to have USING then WITH CHECK`);
for (const [clause, text] of [
  ["USING", policyStatement.slice(usingAt, checkAt)],
  ["WITH CHECK", policyStatement.slice(checkAt)],
]) {
  assert.match(
    text,
    /deleted_at\s+is\s+null/i,
    `expected the latest profiles_update_self policy (${policy.file}) to require deleted_at is null in its ${clause} clause`,
  );
}
// Another permissive UPDATE policy on profiles would let a leftover token
// around this one; a later one must be checked here too.
for (const later of laterMigrations(policy.file)) {
  assert.doesNotMatch(
    later.source,
    /create\s+policy\s+"?\w+"?\s+on\s+"?public"?\."?profiles"?(?:(?!;)[\s\S])*?\bfor\s+(?:update|all)\b/i,
    `${later.name} adds an UPDATE policy on profiles after ${policy.file}: make sure it refuses deleted profiles and extend this guard`,
  );
}

// --- set_my_player_name ---------------------------------------------------------

// SECURITY DEFINER, so the policy above does not reach it: it needs its own test.
const rename = latestMigrationMatching(functionDefinition("public", "set_my_player_name"), "public.set_my_player_name");
const renameBody = functionBody(rename, "set_my_player_name").body;
const renameUpdate = statement(renameBody, /update\s+public\.profiles\s+set[\s\S]*?;/i, "rename the caller's profile", rename.file);
assert.match(
  renameUpdate,
  /deleted_at\s+is\s+null/i,
  `expected the latest set_my_player_name (${rename.file}) to refuse deleted profiles, so a leftover token cannot rename a tombstone`,
);

// --- get_chart_setup ------------------------------------------------------------

const chart = latestMigrationMatching(functionDefinition("public", "get_chart_setup"), "public.get_chart_setup");
const chartBody = functionBody(chart, "get_chart_setup").body;
const profileReads = [...chartBody.matchAll(/(?:from|join)\s+public\.profiles\b/gi)];
assert.ok(profileReads.length > 0, `expected get_chart_setup in ${chart.file} to read profiles`);
for (const read of profileReads) {
  const rest = chartBody.slice(read.index);
  const segment = rest.slice(0, rest.indexOf(";"));
  assert.match(
    segment,
    /deleted_at\s+is\s+null/i,
    `expected every profiles read in get_chart_setup (${chart.file}) to skip deleted accounts: ${segment.slice(0, 80).replace(/\s+/g, " ")}...`,
  );
}

// --- reconcile_stale_rollup -----------------------------------------------------

// The deletion's clean-up is best effort, so the staleness check must rebuild
// caches that still name a deleted account, and must not rebuild a deleted
// account's. It judges by names, not by age: a rebuild never lists a deleted
// account, so this stops after one rebuild, and a deletion does not rebuild
// every player's cache.
const reconcile = latestMigrationMatching(functionDefinition("private", "reconcile_stale_rollup"), "private.reconcile_stale_rollup");
const reconcileBody = functionBody(reconcile, "reconcile_stale_rollup").body;
const personalRebuild = reconcileBody.search(/perform\s+private\.admin_refresh_analytics/i);
const deletedTarget = reconcileBody.search(/profile\.id\s*=\s*target_profile_id\s+and\s+profile\.deleted_at\s+is\s+not\s+null/i);
assert.ok(
  deletedTarget >= 0 && deletedTarget < personalRebuild,
  `expected the latest reconcile_stale_rollup (${reconcile.file}) to return before rebuilding a deleted account`,
);
const deletedRollups = reconcileBody.search(/delete\s+from\s+public\.personal_stats_rollups[^;]*profile\.deleted_at\s+is\s+not\s+null\s*;/i);
assert.ok(
  deletedRollups > deletedTarget && deletedRollups < personalRebuild,
  `expected ${reconcile.file} to remove rollups of deleted accounts, which a refresh that started before the deletion can recreate`,
);
assert.doesNotMatch(
  reconcileBody,
  /deleted_at\s*\)\s+into|deletion_cutoff|generatedAt/i,
  `expected ${reconcile.file} to judge deletions by the names a cache holds, not by when it was built (that rebuilt every cache after any deletion)`,
);
// Head-to-head lists every linked co-player with a shared finished game, so a
// cache built from rows read before a deletion always names the player there.
const namesPersonal = statement(
  reconcileBody,
  /private\.deleted_profiles_named_at\(\s*rollup\.payload\s*,[^;]*?into\s+rollup_games\s*,\s*personal_rollup_at\s*,\s*personal_names_deleted/i,
  "look for deleted accounts in the player's own cache",
  reconcile.file,
);
for (const idPath of ["statsScreen.headToHead[*].opponentId", "insightsScreen.rivalries[*].opponentId"]) {
  assert.ok(namesPersonal.includes(`'lax $.${idPath}'`), `expected ${reconcile.file} to look for deleted accounts at ${idPath}`);
}
assert.match(
  reconcileBody,
  /or\s+coalesce\(\s*personal_names_deleted\s*,\s*false\s*\)\s+then\s+perform\s+private\.admin_refresh_analytics\(\s*target_profile_id\s*\)/i,
  `expected ${reconcile.file} to rebuild the player's own stats when they name a deleted account`,
);
const namesBoard = statement(
  reconcileBody,
  /private\.deleted_profiles_named_at\(\s*rollup\.payload\s*,[^;]*?into\s+elo_rollup_at\s*,\s*board_names_deleted/i,
  "look for deleted accounts on the rating board",
  reconcile.file,
);
for (const idPath of ["rows[*].playerId", "quarters[*].rows[*].playerId"]) {
  assert.ok(namesBoard.includes(`'lax $.${idPath}'`), `expected ${reconcile.file} to look for deleted accounts at the board's ${idPath}`);
}
assert.match(
  reconcileBody,
  /or\s+coalesce\(\s*board_names_deleted\s*,\s*false\s*\)\s+then\s+perform\s+private\.refresh_elo_rollups\(\)/i,
  `expected ${reconcile.file} to rebuild a rating board that names a deleted account`,
);
const namedAt = latestMigrationMatching(functionDefinition("private", "deleted_profiles_named_at"), "private.deleted_profiles_named_at");
const namedAtBody = functionBody(namedAt, "deleted_profiles_named_at").body;
assert.match(namedAtBody, /named_profile\.deleted_at\s+is\s+not\s+null/i, `expected private.deleted_profiles_named_at (${namedAt.file}) to return deleted accounts only`);
assert.match(namedAtBody, /pg_input_is_valid\(/i, `expected private.deleted_profiles_named_at (${namedAt.file}) to skip ids that are not uuids instead of failing every stats load`);
// The mobile app and the dashboard call it with no argument, and a caller must
// only ever be able to rebuild their own stats.
assert.ok(
  !migrationFiles.some((name) =>
    /create\s+(?:or\s+replace\s+)?function\s+"?public"?\."?reconcile_stale_rollup"?\s*\(\s*[^)\s]/i.test(fs.readFileSync(path.join(migrationsDir, name), "utf8")),
  ),
  "expected public.reconcile_stale_rollup to keep taking no profile argument",
);

// --- reconcile_viewed_rollup ----------------------------------------------------

// The dashboard shows other players' caches. A viewer may only remove deleted
// accounts from them, in place: never rebuild them, never wait on a refresh.
const scrub = latestMigrationMatching(functionDefinition("private", "scrub_deleted_profiles_from_stats"), "private.scrub_deleted_profiles_from_stats");
const scrubBody = functionBody(scrub, "scrub_deleted_profiles_from_stats").body;
assert.match(scrubBody, /for\s+update\s+skip\s+locked/i, `expected ${scrub.file} to skip a cache that a refresh or deletion is writing`);
assert.doesNotMatch(scrubBody, /admin_refresh_analytics|refresh_elo_rollups/i, `expected ${scrub.file} never to rebuild another player's stats`);
assert.doesNotMatch(
  scrubBody,
  /update\s+public\.personal_stats_rollups\s+set[^;]*updated_at/i,
  `expected ${scrub.file} to leave updated_at alone so a pending staleness check still runs`,
);
for (const key of ["headToHead", "rivalries", "winnerName"]) {
  assert.ok(scrubBody.includes(key), `expected ${scrub.file} to clean ${key}, as the deletion does`);
}
const viewed = latestMigrationMatching(functionDefinition("public", "reconcile_viewed_rollup"), "public.reconcile_viewed_rollup");
const viewedParts = functionBody(viewed, "reconcile_viewed_rollup");
assert.match(viewedParts.header, /security\s+definer/i, `expected public.reconcile_viewed_rollup (${viewed.file}) to be security definer`);
assert.match(viewedParts.body, /raise\s+exception\s+'authenticated profile is required'/i, `expected ${viewed.file} to refuse signed-out callers`);
assert.match(viewedParts.body, /perform\s+private\.scrub_deleted_profiles_from_stats\(\s*viewed_profile_id\s*\)/i, `expected ${viewed.file} to scrub the viewed player's cache`);
assert.doesNotMatch(viewedParts.body, /reconcile_stale_rollup|admin_refresh_analytics/i, `expected ${viewed.file} to do nothing but scrub`);
const viewedSignedOut = migrationFiles.flatMap((name) =>
  [...fs.readFileSync(path.join(migrationsDir, name), "utf8").matchAll(
    /\b(grant|revoke)\b[^;]*?function\s+"?public"?\."?reconcile_viewed_rollup"?\([^)]*\)[^;]*?\b(?:to|from)\b[^;]*?\b(anon|public)\b/gi,
  )].map((match) => ({ name, verb: match[1].toLowerCase(), role: match[2].toLowerCase() })),
);
for (const role of ["anon", "public"]) {
  const last = viewedSignedOut.filter((entry) => entry.role === role).at(-1);
  assert.ok(last && last.verb === "revoke", `expected the last grant or revoke of reconcile_viewed_rollup for ${role} to be a revoke`);
}

// --- leftover-token write guard -------------------------------------------------

// A token issued before the deletion stays valid for up to an hour, and many
// SECURITY DEFINER RPCs and RLS policies trust it. Every row such a token could
// create names its owner in one column, and a trigger on that column refuses a
// deleted profile. A table that a signed-in player can write and that names an
// owner needs the same trigger: add it to this list and to the migration.
const guard = latestMigrationMatching(functionDefinition("private", "refuse_deleted_profile"), "private.refuse_deleted_profile");
const guardBody = functionBody(guard, "refuse_deleted_profile").body;
assert.match(guardBody, /public\.profiles\.deleted_at\s+is\s+not\s+null/i, `expected private.refuse_deleted_profile (${guard.file}) to look for a deleted profile`);
assert.match(guardBody, /\braise\s+exception\b/i, `expected private.refuse_deleted_profile (${guard.file}) to refuse it`);

// A write must not slip past a deletion that is still running. The deletion
// holds an advisory lock on the profile from its first statement to its
// commit; the guard takes it shared, never waiting (a writer that waited
// while holding rows the deletion writes later would deadlock with it), and
// only then reads deleted_at, in a statement of its own.
const deletionLockKey = /pg_advisory_xact_lock\(\s*hashtext\('public\.delete_my_profile'\)\s*,\s*hashtext\(\s*current_profile_id::text\s*\)\s*\)/i;
const deletionLock = body.search(deletionLockKey);
assert.ok(deletionLock >= 0, `expected delete_my_profile (${latestFile}) to take the deletion's advisory lock`);
const firstRowLock = body.search(/\bfor\s+(?:no\s+key\s+update|update|key\s+share|share)\b/i);
assert.ok(
  deletionLock < body.search(/raise\s+exception\s+'active profile not found'/i) && deletionLock < firstRowLock,
  `expected delete_my_profile (${latestFile}) to take its advisory lock first, holding nothing else, so waiting for writers cannot deadlock`,
);
assert.match(
  guardBody,
  /if\s+not\s+pg_try_advisory_xact_lock_shared\(\s*hashtext\('public\.delete_my_profile'\)\s*,\s*hashtext\(\s*target_profile_id::text\s*\)\s*\)\s+then\s+raise\s+exception\b[^;]*;\s*end\s+if\s*;/i,
  `expected private.refuse_deleted_profile (${guard.file}) to refuse at once, not wait, while a deletion of the profile is running`,
);
assert.ok(
  guardBody.search(/pg_try_advisory_xact_lock_shared/i) < guardBody.search(/public\.profiles\.deleted_at\s+is\s+not\s+null/i),
  `expected private.refuse_deleted_profile (${guard.file}) to read deleted_at only once it holds the lock`,
);
assert.doesNotMatch(
  functionBody(guard, "refuse_deleted_profile").header,
  /\b(?:stable|immutable)\b/i,
  `expected private.refuse_deleted_profile (${guard.file}) to be VOLATILE: a STABLE function reads with its caller's snapshot, from before the lock`,
);
const allMigrations = migrationFiles.map((name) => ({ name, source: fs.readFileSync(path.join(migrationsDir, name), "utf8") }));
for (const column of ["profile_id", "created_by", "host_profile_id"]) {
  const columnGuard = latestMigrationMatching(functionDefinition("private", `refuse_deleted_${column}`), `private.refuse_deleted_${column}`);
  const columnBody = functionBody(columnGuard, `refuse_deleted_${column}`).body;
  assert.match(
    columnBody,
    new RegExp(`perform\\s+private\\.refuse_deleted_profile\\(\\s*new\\.${column}\\s*\\)`, "i"),
    `expected private.refuse_deleted_${column} (${columnGuard.file}) to check new.${column}`,
  );
  assert.match(
    columnBody,
    new RegExp(`if\\s+new\\.${column}\\s+is\\s+not\\s+distinct\\s+from\\s+old\\.${column}\\s+then\\s+return\\s+new`, "i"),
    `expected private.refuse_deleted_${column} (${columnGuard.file}) to leave updates that keep the owner alone`,
  );
}
for (const [table, column] of [
  ["public.user_game_drafts", "profile_id"],
  ["public.bug_reports", "profile_id"],
  ["public.client_error_reports", "profile_id"],
  ["public.profile_migrations", "profile_id"],
  ["private.player_passcodes", "profile_id"],
  ["public.profiles", "created_by"],
  ["public.groups", "created_by"],
  ["public.games", "host_profile_id"],
  ["private.player_add_authorizations", "host_profile_id"],
]) {
  const tablePattern = table.replace(".", "\\.");
  const created = allMigrations.filter(({ source }) =>
    new RegExp(
      `create\\s+trigger\\s+refuse_deleted_owner\\s+before\\s+insert\\s+or\\s+update\\s+of\\s+${column}\\s+on\\s+${tablePattern}\\s+for\\s+each\\s+row\\s+execute\\s+function\\s+private\\.refuse_deleted_${column}\\(\\)`,
      "i",
    ).test(source),
  );
  assert.equal(created.length, 1, `expected one migration to guard ${table}.${column} with refuse_deleted_owner`);
  const dropped = allMigrations.find(({ source }) =>
    new RegExp(`drop\\s+trigger\\s+(?:if\\s+exists\\s+)?"?refuse_deleted_owner"?\\s+on\\s+${tablePattern}\\b`, "i").test(source),
  );
  assert.ok(!dropped, `${dropped && dropped.name} drops the deleted-account guard on ${table}: keep it, or extend this check`);
}

// --- SQL test -------------------------------------------------------------------

const sqlTest = fs.readFileSync(path.join(projectRoot, "supabase", "tests", "delete_my_profile.test.sql"), "utf8");
for (const [pattern, what] of [
  [/select\s+public\.delete_my_profile\(\)/i, "call delete_my_profile"],
  [/'Mx\. Doe #1000000A'/, "assert the readable, upper-case tombstone name"],
  [/reconcile_stale_rollup\(\)/i, "assert caches that still name a deleted account are rebuilt, once"],
  [/reconcile_viewed_rollup\(/i, "assert the focused player's cache is cleaned in place"],
  [/before_first_delete/i, "assert deleted_at records when the deletion finished"],
  [/pg_sleep\(0\.25\)/, "make simulated busy rows wait out the lock_timeout, so the time bound is exercised"],
  [/errcode\s*=\s*'lock_not_available'/i, "simulate busy analytics rows"],
  [/Your stats are being updated right now/, "assert a deletion that cannot get its rows gives up cleanly"],
  [/is_unlinked_snapshot/i, "assert seats become unlinked snapshots"],
  [/beta_access_requests/i, "assert the beta access request is removed"],
  [/elo_leaderboard/i, "assert the rating board is scrubbed"],
  [/get_chart_setup/i, "assert chart setup skips deleted accounts"],
  [/deleted_at\s*=\s*null/i, "assert a leftover token cannot revive the profile"],
  [/set_my_player_name\(/i, "assert a leftover token cannot rename the tombstone"],
  [/analytics_cleaned/i, "assert the deletion reports whether the cache clean-up ran"],
  [/This profile has been deleted\./, "assert a leftover token cannot create rows for the deleted account"],
]) {
  assert.match(sqlTest, pattern, `expected the SQL test to ${what}`);
}

console.log("delete-my-profile-latest-definition.test.cjs passed");
