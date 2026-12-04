const fs = require("node:fs");
const assert = require("node:assert/strict");
const path = require("node:path");

// Guards must resolve files relative to the repo, not this machine.
const projectRoot = path.resolve(__dirname, "..");

const migrationPath =
  path.join(projectRoot, "supabase/migrations/20260525164000_moonrakers_user_game_drafts.sql");
const v2MigrationPath =
  path.join(projectRoot, "supabase/migrations/20261204141328_moonrakers_safe_game_corrections_and_drafts.sql");
const saveHelperPath =
  path.join(projectRoot, "lib/cloud/game-drafts/saveUserGameDraft.ts");

assert.ok(fs.existsSync(migrationPath), "expected the draft migration file to exist");
assert.ok(fs.existsSync(saveHelperPath), "expected the save helper to exist");

const migration = fs.readFileSync(migrationPath, "utf8");
assert.match(migration, /create table public\.user_game_drafts/i);
assert.match(migration, /profile_id uuid primary key/i);
assert.match(migration, /phase text not null/i);
assert.match(migration, /payload jsonb not null/i);
assert.match(migration, /alter table public\.user_game_drafts enable row level security/i);

const saveSource = fs.readFileSync(saveHelperPath, "utf8");
assert.match(saveSource, /supabase\.rpc\("write_game_draft_v2"/);
assert.match(saveSource, /expected_draft_id:\s*expected\?\.draftId \?\? null/);
assert.match(saveSource, /expected_revision:\s*expected\?\.revision \?\? null/);

const v2Migration = fs.readFileSync(v2MigrationPath, "utf8");
assert.match(v2Migration, /if expected_draft_id is null then[\s\S]*on conflict \(profile_id\) do nothing/i);
assert.match(v2Migration, /where d\.profile_id = target_profile_id and d\.draft_id = expected_draft_id\s+and d\.revision = expected_revision/i);
assert.match(v2Migration, /alter policy user_game_drafts_select_self[\s\S]*and not \(payload \? 'draftFormat'\)/i);

console.log("game-draft-cloud-contract.test.cjs passed");
