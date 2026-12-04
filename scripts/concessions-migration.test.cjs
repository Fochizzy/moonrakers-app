// Guards the target-prestige and concessions migration: the columns, the save
// validation that keeps older clients working, the ELO ranking change, and
// that the stats RPC stays closed to anonymous callers. The migration was
// exercised against a full local replay of supabase/migrations when written;
// this pins the parts a later edit could quietly undo.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const migrationsDir = path.join(__dirname, "..", "supabase", "migrations");
const migrationName = fs
  .readdirSync(migrationsDir)
  .find((entry) => entry.endsWith("_moonrakers_target_prestige_and_concessions.sql"));

assert.ok(migrationName, "expected the target prestige and concessions migration to exist");

const source = fs
  .readFileSync(path.join(migrationsDir, migrationName), "utf8")
  .replace(/\r\n/g, "\n");

// Columns, with defaults that leave existing rows valid.
assert.match(source, /add column if not exists target_prestige int/);
assert.match(source, /add column if not exists end_reason text not null default 'played_out'/);
assert.match(source, /check \(end_reason in \('played_out', 'called', 'last_standing'\)\)/);
assert.match(source, /add column if not exists conceded_after_round int/);
assert.match(source, /add column if not exists concession_order int/);
assert.match(source, /add column if not exists concession_reason text/);
assert.match(
  source,
  /check \(not \(is_winner and concession_order is not null\)\)/,
  "expected the table itself to refuse a conceded winner",
);

// Every existing status = 'finished' filter must keep counting these games.
assert.doesNotMatch(source, /status\s*=\s*'(called|conceded|last_standing)'/);

// Save: older clients send no end reason and must save as before.
assert.match(
  source,
  /requested_end_reason\s*:= coalesce\(nullif\(payload->>'end_reason', ''\), 'played_out'\);/,
);
assert.match(
  source,
  /requested_end_reason = 'played_out'\s*and payload \? 'end_reason'/,
  "expected the at-the-target check to apply only to clients that send an end reason",
);
for (const message of [
  "a player who conceded cannot be the winner",
  "at least one participant must not have conceded",
  "concession_order must run 1..k without gaps",
  "last_standing needs exactly one player who did not concede",
  "a called game cannot have a player at the target",
]) {
  assert.ok(source.includes(message), `expected save validation: ${message}`);
}
assert.match(
  source,
  /revoke all on function private\.save_completed_game_unverified\(jsonb\)\s*from public, anon, authenticated;/,
  "expected the unverified save to stay behind the authorized public wrapper",
);

// ELO: conceders rank below everyone who stayed, and the patch refuses to
// apply to a drifted definition rather than guessing.
assert.match(source, /\(t\.conc = 0\) desc,\s*t\.conc desc,/);
assert.match(source, /partition by ranked\.is_winner, ranked\.conc, ranked\.prestige, ranked\.end_score/);
assert.match(source, /game_rec\.end_reason = 'called' then spread_decisive/);
assert.match(source, /greatest\(0\.25::numeric, coalesce\(leader_prestige, 0\) \/ game_rec\.target_prestige\)/);
assert.match(source, /ELO fragment % did not match - live definition drifted/);

// Stats RPC: signed-in players only.
assert.match(source, /create or replace function public\.get_concession_stats\(focus_player_id uuid default null\)/);
assert.match(source, /revoke all on function public\.get_concession_stats\(uuid\) from public, anon;/);
assert.match(source, /grant execute on function public\.get_concession_stats\(uuid\) to authenticated;/);

console.log("concessions-migration.test.cjs passed");
