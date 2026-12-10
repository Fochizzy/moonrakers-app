const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// The get_chart_dataset replay snapshot publishes Direct Efficiency per contract
// and Assist Efficiency per assist, the game engine's definitions
// (engine/gameEngine.ts getDirectEfficiency / getAssistEfficiency).
// 20261204141330 installed the replay dividing both by turns; 20261210085409
// patches the installed function by text. A text patch only works if its
// expressions are exactly the ones the installer wrote, so this guard applies
// the patch to the installer's own replay text instead of trusting a copy.
// supabase/tests/replay_efficiency_per_action.test.sql checks the values on a
// migrated database.

const projectRoot = path.resolve(__dirname, "..");
const migrationsDir = path.join(projectRoot, "supabase", "migrations");
const INSTALLER = "20261204141330_moonrakers_replay_prestige_losses.sql";
const PATCH = "20261210085409_moonrakers_replay_efficiency_per_action.sql";

const read = (name) => fs.readFileSync(path.join(migrationsDir, name), "utf8");
const count = (haystack, needle) => haystack.split(needle).length - 1;
const withoutComments = (sql) => sql.replace(/--.*$/gm, "");

const installer = read(INSTALLER);
const patch = read(PATCH);
const patchCode = withoutComments(patch);

const replayMatch = installer.match(/replay_logic text := \$replay\$([\s\S]*?)\$replay\$;/);
assert.ok(replayMatch, `expected ${INSTALLER} to define the replay text it installs`);
const installedReplay = replayMatch[1];

// --- The patch's expressions ---------------------------------------------------

const pairs = [...patchCode.matchAll(/array\[\s*\$f\$([\s\S]*?)\$f\$,\s*\$f\$([\s\S]*?)\$f\$\s*\]/g)].map(
  (match) => ({ perTurn: match[1], perAction: match[2] }),
);
assert.deepEqual(
  pairs,
  [
    {
      perTurn: "'assistEfficiency', coalesce(received / nullif(turns, 0), 0)",
      perAction: "'assistEfficiency', coalesce(received / nullif(assists, 0), 0)",
    },
    {
      perTurn: "'directEfficiency', coalesce(direct / nullif(turns, 0), 0)",
      perAction: "'directEfficiency', coalesce(direct / nullif(contracts, 0), 0)",
    },
  ],
  `expected ${PATCH} to replace exactly the two per-turn efficiency expressions with per assist and per contract`,
);

// --- Applied to the installer's replay text -------------------------------------

let patchedReplay = installedReplay;
for (const { perTurn, perAction } of pairs) {
  assert.equal(
    count(installedReplay, perTurn),
    1,
    `expected ${INSTALLER} to write ${perTurn} exactly once, or ${PATCH} cannot find it in the installed function`,
  );
  assert.equal(count(installedReplay, perAction), 0, `expected ${INSTALLER} not to write ${perAction} already`);
  patchedReplay = patchedReplay.replace(perTurn, perAction);
}

assert.doesNotMatch(
  patchedReplay,
  /'(assist|direct)Efficiency',[^\n]*nullif\(turns/,
  "expected no per-turn Direct or Assist Efficiency left in the patched replay snapshot",
);
// The divisors are the running totals the same snapshot publishes, so a
// reader recomputing from the components gets the stored value.
for (const key of ["contracts", "assists"]) {
  assert.match(
    patchedReplay,
    new RegExp(`'${key}', ${key},`),
    `expected the replay snapshot to publish the ${key} total its efficiency divides by`,
  );
}
// Everything else in the snapshot is untouched, net prestige and support
// balance above all: the app matches the server's definitions of those.
assert.equal(
  patchedReplay.replace(/nullif\((assists|contracts), 0\)/g, "nullif(turns, 0)"),
  installedReplay,
  "expected the patch to change only the two efficiency divisors",
);
assert.match(patchedReplay, /'netPrestige', prestige,/, "expected netPrestige to stay total prestige");
assert.match(
  patchedReplay,
  /'supportBalance', received - direct/,
  "expected supportBalance to stay assist prestige received minus direct prestige",
);
assert.doesNotMatch(patchCode, /netPrestige|supportBalance/, `expected ${PATCH} not to touch netPrestige or supportBalance`);

// --- How the patch is applied ---------------------------------------------------

assert.match(
  patchCode,
  /pg_get_functiondef\(\s*'public\.get_chart_dataset\(text,uuid,uuid,uuid,uuid\[\],uuid,text,text,text,uuid\)'::regprocedure\s*\)/,
  `expected ${PATCH} to read the installed definition of the deployed get_chart_dataset signature`,
);
assert.match(
  patchCode,
  /if old_count <> 1 or new_count <> 0 then\s+raise exception/,
  `expected ${PATCH} to stop unless each per-turn expression appears exactly once`,
);
assert.match(
  patchCode,
  /if old_count = 0 and new_count = 1 then\s+continue;/,
  `expected ${PATCH} to leave an already per-action expression alone so a re-run changes nothing`,
);
assert.match(patchCode, /if changed then\s+execute definition;/, `expected ${PATCH} to install only a changed definition`);
assert.doesNotMatch(
  patchCode,
  /create\s+or\s+replace\s+function/i,
  `expected ${PATCH} to patch the installed function rather than restate it, which would drop later patches`,
);

// --- Ordering and later migrations ----------------------------------------------

const migrationFiles = fs.readdirSync(migrationsDir).filter((name) => name.endsWith(".sql")).sort();
assert.ok(
  migrationFiles.indexOf(PATCH) > migrationFiles.indexOf(INSTALLER),
  `expected ${PATCH} to run after ${INSTALLER}`,
);
for (const name of migrationFiles.filter((file) => file > PATCH)) {
  assert.doesNotMatch(
    withoutComments(read(name)),
    /'(assist|direct)Efficiency',[^\n]*(nullif\(\s*turns|turns_total)/,
    `expected ${name} not to bring back a per-turn Direct or Assist Efficiency`,
  );
}

// --- The database check exists and asserts per-action values --------------------

const sqlTest = fs.readFileSync(
  path.join(projectRoot, "supabase", "tests", "replay_efficiency_per_action.test.sql"),
  "utf8",
);
assert.match(sqlTest, /public\.get_chart_dataset\(\s*'replay_chart'/, "expected the SQL test to call the replay chart");
assert.match(sqlTest, /'directEfficiency'\)::numeric = 5\.5/, "expected the SQL test to check a fractional per-contract value");
assert.match(sqlTest, /'assistEfficiency'\)::numeric = 2\.5/, "expected the SQL test to check a fractional per-assist value");

console.log("replay-efficiency-per-action-migration.test.cjs passed");
