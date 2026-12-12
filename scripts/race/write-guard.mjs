// Two real PostgreSQL sessions against the deleted-account write guard
// (private.refuse_deleted_profile, 20261212061817): a write for an account being
// deleted is refused at once, a write already in flight makes the deletion wait
// and is then cleaned up, and verify_player_passcode's statement order cannot
// deadlock with the deletion. The deletion's advisory lock is taken directly.
//
//   npm run write-guard
import { migration, migrationsFor, settle, sleep, startServer } from "./server.mjs";

const migrations = migrationsFor(
  ["20261212052815_moonrakers_delete_my_profile_cleanup.sql", "20261212061817_moonrakers_deleted_account_write_guard.sql"],
  /create\s+or\s+replace\s+function\s+private\.refuse_deleted_profile\s*\(/i,
);
const { connect, stop } = await startServer();

const P = "d0000000-0000-4000-8000-000000000001"; // the account being deleted
const S = "a0000000-0000-4000-8000-000000000002"; // someone P has an add authorization with
const lockSql = `select pg_advisory_xact_lock(hashtext('public.delete_my_profile'), hashtext('${P}'::text))`;

const failures = [];
const check = (condition, what) => {
  console.log(`${condition ? "PASS" : "FAIL"}: ${what}`);
  if (!condition) failures.push(what);
};

let setup;
try {
  setup = await connect("setup");
  await setup.query(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema private;
    create function auth.uid() returns uuid language sql stable as 'select null::uuid';
    create table public.profiles (
      id uuid primary key, player_name text, display_name text, is_guest boolean not null default false,
      created_by uuid, deleted_at timestamptz, updated_at timestamptz
    );
    alter table public.profiles enable row level security;
    create policy profiles_update_self on public.profiles for update to authenticated using (true);
    create table public.user_game_drafts (profile_id uuid primary key, payload jsonb);
    create table public.bug_reports (id serial primary key, profile_id uuid, reporter_name text);
    create table public.client_error_reports (id serial primary key, profile_id uuid);
    create table public.profile_migrations (id serial primary key, profile_id uuid);
    create table private.player_passcodes (profile_id uuid primary key, passcode_hash text);
    create table public.groups (id serial primary key, created_by uuid, name text);
    create table public.games (id serial primary key, host_profile_id uuid, winner_profile_id uuid);
    create table private.player_add_authorizations (id serial primary key, host_profile_id uuid, subject_profile_id uuid);
    create table private.player_passcode_failures (host_profile_id uuid, subject_profile_id uuid);
    create table public.personal_stats_rollups (profile_id uuid primary key, payload jsonb, updated_at timestamptz);
    create table public.global_stats_rollups (key text primary key, payload jsonb, updated_at timestamptz);
  `);
  for (const name of migrations) await setup.query(migration(name));
  const guardSource = (await setup.query(
    "select pg_get_functiondef('private.refuse_deleted_profile(uuid)'::regprocedure) as def",
  )).rows[0].def;
  console.log(`PostgreSQL ${(await setup.query("show server_version")).rows[0].server_version}; migrations: ${migrations.join(", ")}`);

  const reset = () => setup.query(`
    truncate public.profiles, public.user_game_drafts, private.player_add_authorizations, private.player_passcode_failures;
    insert into public.profiles (id, player_name) values ('${P}', 'Deleting'), ('${S}', 'Subject');
    insert into private.player_passcode_failures values ('${P}', '${S}');
  `);

  // 1. A deletion is running: a write for that account is refused at once, not queued.
  await reset();
  const deletion = await connect("deletion");
  const writer = await connect("writer");
  await deletion.query("begin");
  await deletion.query(lockSql);
  let started = Date.now();
  let outcome = await settle(writer.query(`insert into public.user_game_drafts values ('${P}', '{}')`));
  check(!outcome.ok && /This profile is being deleted\./.test(outcome.error.message) && Date.now() - started < 500,
    `a write during a running deletion is refused at once (${Date.now() - started} ms: ${outcome.ok ? "accepted" : outcome.error.message})`);
  outcome = await settle(writer.query(`insert into public.user_game_drafts values ('${S}', '{}')`));
  check(outcome.ok, "another account's write is unaffected");
  await deletion.query("rollback");

  // 2. A write already in flight: the deletion waits for it, then sees and removes its row.
  await reset();
  await writer.query("begin");
  await writer.query(`insert into public.user_game_drafts values ('${P}', '{"from": "in flight"}') on conflict (profile_id) do update set payload = excluded.payload`);
  await deletion.query("begin");
  const deletionWaits = settle(deletion.query(lockSql));
  await sleep(300);
  const waiting = (await setup.query("select wait_event_type, wait_event from pg_stat_activity where application_name = 'deletion'")).rows[0];
  check(waiting.wait_event === "advisory", `the deletion waits for the in-flight write (${waiting.wait_event_type}/${waiting.wait_event})`);

  // 3. While the deletion waits, a new write is refused rather than let in ahead of it.
  const third = await connect("third");
  outcome = await settle(third.query(`insert into public.bug_reports (profile_id) values ('${P}')`));
  check(!outcome.ok && /being deleted/.test(outcome.error.message), "a new write is refused while the deletion is queued");
  await third.end();

  await writer.query("commit");
  check((await deletionWaits).ok, "the deletion gets its lock once the write commits");
  const removed = await deletion.query(`delete from public.user_game_drafts where profile_id = '${P}'`);
  check(removed.rowCount === 1, "the deletion sees and removes the row written while it waited");
  await deletion.query(`update public.profiles set deleted_at = clock_timestamp() where id = '${P}'`);
  await deletion.query("commit");

  // 4. After the deletion: refused as deleted.
  outcome = await settle(writer.query(`insert into public.games (host_profile_id) values ('${P}')`));
  check(!outcome.ok && /This profile has been deleted\./.test(outcome.error.message), "a write after the deletion is refused as deleted");

  // 5. verify_player_passcode's order: it removes the host's passcode failures,
  //    then adds an authorization (the guard). The deletion locks the profile,
  //    then removes those failures. With the guard as shipped:
  const interleave = async () => {
    await reset();
    await writer.query("begin");
    await writer.query(`delete from private.player_passcode_failures where host_profile_id = '${P}' and subject_profile_id = '${S}'`);
    await deletion.query("begin");
    await deletion.query(lockSql);
    await deletion.query(`select 1 from public.profiles where id = '${P}' for no key update`);
    const deletionDelete = settle(deletion.query(`delete from private.player_passcode_failures where host_profile_id = '${P}' or subject_profile_id = '${P}'`));
    await sleep(300);
    const writerInsert = await settle(writer.query(`insert into private.player_add_authorizations (host_profile_id, subject_profile_id) values ('${P}', '${S}')`));
    await writer.query(writerInsert.ok ? "commit" : "rollback");
    const deletionResult = await deletionDelete;
    await deletion.query(deletionResult.ok ? "commit" : "rollback");
    return { writerInsert, deletionResult };
  };
  let result = await interleave();
  check(!result.writerInsert.ok && /being deleted/.test(result.writerInsert.error.message) && result.deletionResult.ok,
    `verify_player_passcode's order: the write is refused and the deletion completes (deletion: ${result.deletionResult.ok ? "ok" : result.deletionResult.error.message})`);

  //    The same interleaving with the guard waiting on the profile row (FOR SHARE), as first planned:
  await setup.query(`
    create or replace function private.refuse_deleted_profile(target_profile_id uuid) returns void
    language plpgsql volatile security definer set search_path = '' as $$
    begin
      if target_profile_id is not null and exists (
        select 1 from public.profiles where public.profiles.id = target_profile_id for share
      ) and exists (
        select 1 from public.profiles where public.profiles.id = target_profile_id and public.profiles.deleted_at is not null
      ) then
        raise exception 'This profile has been deleted.';
      end if;
    end $$;`);
  result = await interleave();
  const deadlocked = [result.writerInsert, result.deletionResult].some((r) => !r.ok && /deadlock detected/.test(r.error.message));
  console.log(`INFO: with a FOR SHARE guard, the same interleaving ${deadlocked ? "deadlocks" : "does not deadlock"}`
    + ` (writer: ${result.writerInsert.ok ? "ok" : result.writerInsert.error.message}; deletion: ${result.deletionResult.ok ? "ok" : result.deletionResult.error.message})`);
  await setup.query(guardSource);

  await writer.end();
  await deletion.end();
} finally {
  await setup?.end();
  await stop();
}
console.log(failures.length ? `\n${failures.length} FAILED` : "\nall race checks passed");
process.exitCode = failures.length ? 1 : 0;
