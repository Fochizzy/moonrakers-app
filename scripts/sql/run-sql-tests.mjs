#!/usr/bin/env node
// Replays every migration in supabase/migrations into a clean Postgres, in
// strict filename order, then runs each supabase/tests/*.test.sql file against
// its own copy of that database.
//
//   npm run test:sql                      all tests
//   npm run test:sql -- access            only files whose name contains "access"
//   npm run test:sql -- --keep            leave the server running and print how to connect
//   npm run test:sql -- --replay-only     stop after the replay (and the compile check)
//   npm run test:sql -- --dump-schema DIR write every function definition and a schema dump to DIR
//
// Where the database comes from:
//   * SQL_TEST_DATABASE_URL (or DATABASE_URL) pointing at a server where the
//     user may create databases, e.g. the postgres service container in CI.
//     Every database this script creates is prefixed "mrtest_" and dropped again.
//   * Otherwise a throwaway cluster is created with the local Postgres binaries
//     (PG_BIN, `pg_config --bindir`, or /usr/lib/postgresql/<version>/bin). It
//     listens only on a unix socket in a temp directory and is removed at exit.
//
// Test files run as one transaction with ON_ERROR_STOP, as the postgres
// superuser, with the helpers in supabase/tests/support/helpers.sql loaded
// (tests.as_user, tests.assert_eq, ...). A file passes when psql exits 0.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const migrationsDir = path.join(repoRoot, "supabase", "migrations");
const testsDir = path.join(repoRoot, "supabase", "tests");
const supportDir = path.join(testsDir, "support");

const argv = process.argv.slice(2);
const flags = new Set(argv.filter((arg) => arg.startsWith("--")));
const dumpIndex = argv.indexOf("--dump-schema");
const dumpDir = dumpIndex >= 0 ? path.resolve(argv[dumpIndex + 1] ?? "") : null;
const jobsIndex = argv.indexOf("--jobs");
const jobs = Math.max(1, Number(jobsIndex >= 0 ? argv[jobsIndex + 1] : 0) || Math.min(4, os.cpus().length));
const filters = argv.filter(
  (arg, index) =>
    !arg.startsWith("--") && argv[index - 1] !== "--dump-schema" && argv[index - 1] !== "--jobs",
);
const keep = flags.has("--keep");
const replayOnly = flags.has("--replay-only");
const verbose = flags.has("--verbose");

if (flags.has("--help")) {
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\nimport ")[0]);
  process.exit(0);
}

const runId = `${process.pid}_${Date.now().toString(36)}`;
const templateDb = `mrtest_${runId}_template`;
const createdDbs = new Set();
const scratchDirs = new Set();
let server = null;

function fail(message) {
  console.error(message);
  cleanup();
  process.exit(1);
}

function findPgBin() {
  const candidates = [];
  if (process.env.PG_BIN) candidates.push(process.env.PG_BIN);
  const pgConfig = spawnSync("pg_config", ["--bindir"], { encoding: "utf8" });
  if (pgConfig.status === 0) candidates.push(pgConfig.stdout.trim());
  for (const base of ["/usr/lib/postgresql", "/usr/local/opt", "/opt/homebrew/opt"]) {
    if (!fs.existsSync(base)) continue;
    const versions = fs
      .readdirSync(base)
      .filter((name) => /^(postgresql@)?\d+$/.test(name))
      .sort((a, b) => Number(b.replace(/\D/g, "")) - Number(a.replace(/\D/g, "")));
    for (const version of versions) candidates.push(path.join(base, version, "bin"));
  }
  return candidates.find((dir) => fs.existsSync(path.join(dir, "initdb")) && fs.existsSync(path.join(dir, "pg_ctl")));
}

// initdb and postgres refuse to run as root. When this script runs as root
// (containers, CI sandboxes) the server is started inside a user namespace
// that maps root to the postgres user's ids.
function wrapForRoot(command, args) {
  if (typeof process.getuid !== "function" || process.getuid() !== 0) return [command, args];
  const ids = spawnSync("id", ["-u", "postgres"], { encoding: "utf8" });
  const gids = spawnSync("id", ["-g", "postgres"], { encoding: "utf8" });
  const uid = ids.status === 0 ? ids.stdout.trim() : "65534";
  const gid = gids.status === 0 ? gids.stdout.trim() : "65534";
  return ["unshare", ["--user", `--map-user=${uid}`, `--map-group=${gid}`, command, ...args]];
}

function runChecked(command, args, options = {}) {
  const [cmd, finalArgs] = options.asServer ? wrapForRoot(command, args) : [command, args];
  const result = spawnSync(cmd, finalArgs, { encoding: "utf8", env: options.env ?? process.env });
  if (result.status !== 0) {
    fail(`${command} failed (exit ${result.status}):\n${result.stdout ?? ""}${result.stderr ?? ""}${result.error ?? ""}`);
  }
  return result.stdout;
}

function startLocalServer() {
  const bin = findPgBin();
  if (!bin) {
    fail(
      "No Postgres server binaries found. Install Postgres (initdb/pg_ctl), set PG_BIN, " +
        "or point SQL_TEST_DATABASE_URL at a server you can create databases on.",
    );
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mr-sqltest-"));
  const dataDir = path.join(dir, "data");
  const port = String(50000 + Math.floor(Math.random() * 10000));
  runChecked(path.join(bin, "initdb"), ["-D", dataDir, "-U", "postgres", "--auth=trust", "-E", "UTF8", "--no-sync"], {
    asServer: true,
  });
  const options = [
    `-p ${port}`,
    `-k ${dir}`,
    "-c listen_addresses=''",
    "-c fsync=off",
    "-c synchronous_commit=off",
    "-c full_page_writes=off",
    "-c max_connections=50",
  ].join(" ");
  runChecked(path.join(bin, "pg_ctl"), ["-D", dataDir, "-o", options, "-l", path.join(dir, "server.log"), "-w", "start"], {
    asServer: true,
  });
  server = { bin, dir, dataDir, port };
  return { host: dir, port, user: "postgres" };
}

function stopLocalServer() {
  if (!server) return;
  const [cmd, args] = wrapForRoot(path.join(server.bin, "pg_ctl"), ["-D", server.dataDir, "-m", "immediate", "stop"]);
  spawnSync(cmd, args, { encoding: "utf8" });
  fs.rmSync(server.dir, { recursive: true, force: true });
  server = null;
}

const externalUrl = process.env.SQL_TEST_DATABASE_URL || process.env.DATABASE_URL || null;
const connection = externalUrl ? null : startLocalServer();

function psqlArgs(database, extra = []) {
  if (externalUrl) {
    return ["-X", "-q", "-v", "ON_ERROR_STOP=1", "-d", withDatabase(externalUrl, database), ...extra];
  }
  return ["-X", "-q", "-v", "ON_ERROR_STOP=1", "-h", connection.host, "-p", connection.port, "-U", connection.user, "-d", database, ...extra];
}

// postgres://user:pass@host:port/dbname?params, where the host may be empty
// (a unix socket given as ?host=/dir), which WHATWG URL parsing rejects.
const URI_PATTERN = /^(postgres(?:ql)?:\/\/[^/?]*)(?:\/([^?]*))?(\?.*)?$/;
function withDatabase(uri, database) {
  const match = URI_PATTERN.exec(uri);
  if (!match) fail(`SQL_TEST_DATABASE_URL must be a postgres:// URI, got ${uri}`);
  return `${match[1]}/${database}${match[3] ?? ""}`;
}
const adminDb = externalUrl ? decodeURIComponent(URI_PATTERN.exec(externalUrl)?.[2] || "") || "postgres" : "postgres";

function psqlSync(database, extra, env = {}) {
  return spawnSync("psql", psqlArgs(database, extra), {
    encoding: "utf8",
    env: { ...process.env, PGOPTIONS: "-c check_function_bodies=off -c client_min_messages=warning", ...env },
    maxBuffer: 64 * 1024 * 1024,
  });
}

function psqlAsync(database, extra) {
  return new Promise((resolve) => {
    const child = spawn("psql", psqlArgs(database, extra), {
      env: { ...process.env, PGOPTIONS: "-c client_min_messages=warning" },
    });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("close", (status) => resolve({ status, output }));
  });
}

function adminCommand(sql) {
  const result = psqlSync(adminDb, ["-c", sql]);
  if (result.status !== 0) fail(`psql failed: ${sql}\n${result.stdout}${result.stderr}`);
}

function cleanup() {
  for (const dir of scratchDirs) fs.rmSync(dir, { recursive: true, force: true });
  scratchDirs.clear();
  if (keep) return;
  if (externalUrl) {
    for (const db of createdDbs) {
      psqlSync(adminDb, ["-c", `alter database ${db} is_template false`]);
      psqlSync(adminDb, ["-c", `drop database if exists ${db} with (force)`]);
    }
    createdDbs.clear();
  }
  stopLocalServer();
}

process.on("SIGINT", () => fail("interrupted"));

// pg_cron and pg_net are Supabase extensions; bootstrap.sql installs small
// stand-ins (cron.schedule records jobs, net.http_post records requests).
function preprocessMigration(sql) {
  return sql.replace(/^[ \t]*create extension if not exists pg_(cron|net)\b[^;\n]*;/gim, "-- stubbed for tests: $&");
}

function buildTemplate() {
  adminCommand(`create database ${templateDb}`);
  createdDbs.add(templateDb);
  const bootstrap = psqlSync(templateDb, ["-1", "-f", path.join(supportDir, "bootstrap.sql")]);
  if (bootstrap.status !== 0) fail(`bootstrap.sql failed:\n${bootstrap.stdout}${bootstrap.stderr}`);

  const migrations = fs.readdirSync(migrationsDir).filter((file) => file.endsWith(".sql")).sort();
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "mr-sqltest-migrations-"));
  scratchDirs.add(scratch);
  try {
    for (const file of migrations) {
      const copy = path.join(scratch, file);
      fs.writeFileSync(copy, preprocessMigration(fs.readFileSync(path.join(migrationsDir, file), "utf8")));
      const result = psqlSync(templateDb, ["-1", "-f", copy]);
      if (result.status !== 0) {
        fail(
          `Migration replay failed at ${file} (strict filename order, one transaction per file):\n` +
            `${result.stdout}${result.stderr}`.replaceAll(copy, file),
        );
      }
      if (verbose) process.stdout.write(`applied ${file}\n`);
    }
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
    scratchDirs.delete(scratch);
  }

  const helpers = psqlSync(templateDb, ["-1", "-f", path.join(supportDir, "helpers.sql")]);
  if (helpers.status !== 0) fail(`helpers.sql failed:\n${helpers.stdout}${helpers.stderr}`);
  return migrations.length;
}

// check_function_bodies is off during replay (as in pg_dump), so a SQL-language
// function that references a missing column or function would only fail when
// called. Re-create every SQL function with the check on, inside a rolled-back
// transaction, to catch that in the final schema.
function compileCheck() {
  const sql = `
do $check$
declare
  fn record;
  failures text := '';
begin
  for fn in
    select p.oid, n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join pg_language l on l.oid = p.prolang
    where n.nspname in ('public', 'private') and l.lanname = 'sql' and p.prokind = 'f'
    order by 2, 3
  loop
    begin
      execute pg_get_functiondef(fn.oid);
    exception when others then
      failures := failures || format(E'\\n  %s.%s(%s): %s', fn.nspname, fn.proname, fn.args, sqlerrm);
    end;
  end loop;
  if failures <> '' then
    raise exception 'SQL functions that do not compile against the final schema:%', failures;
  end if;
end
$check$;`;
  return psqlSync(templateDb, ["-c", `begin; set local check_function_bodies = on; ${sql} rollback;`], {
    PGOPTIONS: "-c client_min_messages=warning",
  });
}

function dumpSchema(dir) {
  fs.mkdirSync(path.join(dir, "functions"), { recursive: true });
  const list = psqlSync(templateDb, [
    "-A",
    "-t",
    "-F",
    "\t",
    "-c",
    `select n.nspname, p.proname, p.oid
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'private', 'tests') and p.prokind in ('f', 'p')
      order by 1, 2, 3`,
  ]);
  const counts = new Map();
  for (const line of list.stdout.trim().split("\n").filter(Boolean)) {
    const [schema, name, oid] = line.split("\t");
    const key = `${schema}.${name}`;
    const index = (counts.get(key) ?? 0) + 1;
    counts.set(key, index);
    const def = psqlSync(templateDb, ["-A", "-t", "-c", `select pg_get_functiondef(${oid})`]);
    fs.writeFileSync(path.join(dir, "functions", `${key}${index > 1 ? `.${index}` : ""}.sql`), def.stdout);
  }
  const pgDump = server ? path.join(server.bin, "pg_dump") : "pg_dump";
  const dumpArgs = externalUrl
    ? ["--schema-only", "--no-owner", "-d", withDatabase(externalUrl, templateDb)]
    : ["--schema-only", "--no-owner", "-h", connection.host, "-p", connection.port, "-U", connection.user, "-d", templateDb];
  const dump = spawnSync(pgDump, dumpArgs, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  fs.writeFileSync(path.join(dir, "schema.sql"), dump.stdout ?? "");
  console.log(`Schema written to ${dir} (${counts.size} functions)`);
}

async function runTests() {
  const testFiles = fs
    .readdirSync(testsDir)
    .filter((file) => file.endsWith(".test.sql"))
    .filter((file) => (filters.length ? filters.some((f) => file.toLowerCase().includes(f.toLowerCase())) : true))
    .sort();
  if (!testFiles.length) fail(filters.length ? `No SQL tests matched ${filters.join(", ")}.` : "No SQL tests found.");

  adminCommand(`alter database ${templateDb} is_template true`);
  const failures = [];
  let next = 0;
  async function worker() {
    while (next < testFiles.length) {
      const index = next++;
      const file = testFiles[index];
      const db = `mrtest_${runId}_${index}`;
      createdDbs.add(db);
      const created = psqlSync(adminDb, ["-c", `create database ${db} template ${templateDb}`]);
      if (created.status !== 0) {
        failures.push({ file, output: created.stdout + created.stderr });
        process.stdout.write("F");
        continue;
      }
      const result = await psqlAsync(db, ["-1", "-f", path.join(testsDir, file)]);
      if (result.status === 0) {
        process.stdout.write(".");
        if (verbose && result.output.trim()) console.log(`\n${file}:\n${result.output}`);
      } else {
        process.stdout.write("F");
        failures.push({ file, output: result.output });
      }
      if (!keep) {
        psqlSync(adminDb, ["-c", `drop database if exists ${db}`]);
        createdDbs.delete(db);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(jobs, testFiles.length) }, worker));
  process.stdout.write("\n\n");
  for (const failure of failures) {
    console.error(`FAIL ${failure.file}`);
    console.error(
      failure.output
        .trim()
        .split("\n")
        .slice(0, 40)
        .map((line) => `    ${line}`)
        .join("\n"),
    );
    console.error("");
  }
  return { total: testFiles.length, failed: failures.length };
}

const startedAt = Date.now();
const migrationCount = buildTemplate();
const compiled = compileCheck();
if (compiled.status !== 0) fail(`${compiled.stdout}${compiled.stderr}`);
console.log(`Replayed ${migrationCount} migrations in ${((Date.now() - startedAt) / 1000).toFixed(1)}s; SQL functions compile.`);
if (dumpDir) dumpSchema(dumpDir);

let exitCode = 0;
if (!replayOnly) {
  const { total, failed } = await runTests();
  console.log(`${total - failed}/${total} SQL test files passed in ${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
  exitCode = failed ? 1 : 0;
}

if (keep) {
  const target = externalUrl ? "(external server)" : `psql -h ${connection.host} -p ${connection.port} -U postgres -d ${templateDb}`;
  console.log(`Kept. Template database: ${templateDb}\n  ${target}`);
  if (server) console.log(`  stop: pg_ctl -D ${server.dataDir} stop (as the postgres user when you are root)`);
}
cleanup();
process.exit(exitCode);
