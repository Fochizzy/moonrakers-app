// Runs public.delete_my_profile against each writer it must not deadlock with,
// in two real PostgreSQL sessions started a few milliseconds apart.
//
// The deletion is the newest definition in supabase/migrations. Around it is a
// stub schema with production's foreign keys and their ON UPDATE / ON DELETE
// actions. Those actions matter: a guest claim's re-key and a group delete's
// set-null cascade into games in the order the rows are stored, and that order
// is what deadlocked in December 2026 (fixed by 20261212101500).
//
//   npm run lock-order                  every scenario, 12 trials, 1000 games
//   TRIALS=30 ONLY="group delete" npm run lock-order
//   UP_TO=20261212061817 npm run lock-order    the definition before the fix
//
// Fails on any deadlock, any error on either side, or anything of the deleted
// player left linked afterwards.
import { migration, migrationsFor, settle, startServer } from "./server.mjs";

const trials = Number(process.env.TRIALS ?? 12);
const defaultGames = Number(process.env.GAMES ?? 1000);

const migrations = migrationsFor(
  ["20261212052815_moonrakers_delete_my_profile_cleanup.sql", "20261212061817_moonrakers_deleted_account_write_guard.sql"],
  /create\s+or\s+replace\s+function\s+public\.delete_my_profile\s*\(/i,
);

const { connect, stop } = await startServer();
let failed = false;
let setup;
try {
  setup = await connect("setup");
  await setup.query(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema private;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table auth.users (id uuid primary key, email text);
    create table public.profiles (
      id uuid primary key, player_name text, display_name text, favorite_color text, assigned_card_art_index int,
      is_guest boolean not null default false, created_by uuid references public.profiles(id) on update cascade on delete set null,
      deleted_at timestamptz, updated_at timestamptz, claimed_at timestamptz);
    alter table public.profiles enable row level security;
    create policy profiles_update_self on public.profiles for update to authenticated using (true);
    create table public.groups (id uuid primary key, created_by uuid references public.profiles(id) on update cascade on delete cascade, name text);
    create table public.group_members (group_id uuid references public.groups(id) on delete cascade, profile_id uuid references public.profiles(id) on update cascade on delete cascade, primary key (group_id, profile_id));
    create table public.games (id uuid primary key, status text not null default 'finished', finished_at timestamptz default now(), corrected_at timestamptz,
      group_id uuid references public.groups(id) on delete set null,
      host_profile_id uuid references public.profiles(id) on update cascade on delete set null,
      winner_profile_id uuid references public.profiles(id) on update cascade on delete set null);
    create index on public.games (winner_profile_id); create index on public.games (host_profile_id); create index on public.games (group_id);
    create table public.game_participants (id bigserial primary key, game_id uuid references public.games(id) on delete cascade,
      profile_id uuid references public.profiles(id) on update cascade on delete set null, is_unlinked_snapshot boolean default false,
      player_name_snapshot text, display_name_snapshot text, color_snapshot text, assigned_card_art_index_snapshot int, start_order int);
    create index on public.game_participants (profile_id); create index on public.game_participants (game_id);
    create table public.game_rounds (id bigserial primary key, game_id uuid references public.games(id) on delete cascade,
      assist_recipients jsonb default '{}', assist_prestige_recipients jsonb default '{}');
    create index on public.game_rounds (game_id);
    create table public.personal_stats_rollups (profile_id uuid primary key references public.profiles(id) on update cascade on delete cascade, payload jsonb, updated_at timestamptz);
    create table public.group_stats_rollups (group_id uuid primary key references public.groups(id) on delete cascade, payload jsonb, updated_at timestamptz);
    create table public.global_stats_rollups (key text primary key, payload jsonb, updated_at timestamptz);
    create table public.user_game_drafts (profile_id uuid primary key references public.profiles(id) on update cascade on delete cascade, payload jsonb);
    create table public.profile_migrations (id serial primary key, profile_id uuid references public.profiles(id) on update cascade on delete cascade);
    create table public.bug_reports (id serial primary key, profile_id uuid references public.profiles(id) on update cascade on delete set null, reporter_name text);
    create table public.client_error_reports (id serial primary key, profile_id uuid references public.profiles(id) on update cascade on delete set null);
    create table public.beta_access_requests (id serial primary key, email text);
    create table private.player_passcodes (profile_id uuid primary key references public.profiles(id) on update cascade on delete cascade, passcode_hash text);
    create table private.player_passcode_failures (host_profile_id uuid references public.profiles(id) on update cascade on delete cascade, subject_profile_id uuid references public.profiles(id) on update cascade on delete cascade);
    create table private.player_add_authorizations (id serial primary key, host_profile_id uuid references public.profiles(id) on update cascade on delete cascade, subject_profile_id uuid references public.profiles(id) on update cascade on delete cascade);
    create table private.group_member_authorizations (group_id uuid references public.groups(id) on update cascade on delete cascade, profile_id uuid references public.profiles(id) on update cascade on delete cascade);
    create table private.guest_passcode_failures (guest_profile_id uuid references public.profiles(id) on update cascade on delete cascade);
  `);
  for (const name of migrations) await setup.query(migration(name));
  console.log(`PostgreSQL ${(await setup.query("show server_version")).rows[0].server_version}; migrations: ${migrations.join(", ")}`);
  console.log(`${trials} trials per scenario, ${defaultGames} games unless a scenario sets fewer\n`);

  // refresh_all_elo_snapshots: every active player's rollup, then the rating board.
  await setup.query(`
    create function test_refresh_all_elo(pause_s float8 default 0) returns void language plpgsql as $$
    declare r record;
    begin
      for r in select id from public.profiles where deleted_at is null order by id loop
        update public.personal_stats_rollups set updated_at = now() where profile_id = r.id;
        perform pg_sleep(pause_s);
      end loop;
      insert into public.global_stats_rollups (key, payload, updated_at) values ('elo_leaderboard', '{}', now())
        on conflict (key) do update set payload = excluded.payload, updated_at = now();
    end $$;
    -- claim_guest_profile's statements in its order; the analytics block swallows errors as the real one does.
    create function test_claim(guest uuid, claimer uuid) returns void language plpgsql as $$
    begin
      perform 1 from public.profiles where id = guest for update;
      update public.game_rounds set assist_recipients = (assist_recipients - guest::text) || jsonb_build_object(claimer::text, assist_recipients->guest::text)
        where assist_recipients ? guest::text;
      update public.profiles set id = claimer, is_guest = false, claimed_at = now(), updated_at = now() where id = guest;
      begin
        delete from public.personal_stats_rollups where profile_id = claimer;
        insert into public.personal_stats_rollups values (claimer, '{}', now());
        perform test_refresh_all_elo();
      exception when others then null;
      end;
    end $$;
  `);

  // ids sort P < others, so the order tests below are deterministic where they need to be.
  const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const P = id(1), Q = id(2), H = id(3), G = id(4), C = id(5), O = id(6);
  const X = "10000000-0000-4000-8000-000000000001"; // a group
  const gameId = (i) => `20000000-0000-4000-8000-${String(i).padStart(12, "0")}`;

  const reset = async ({ games = defaultGames, reverse = true, groupOfGames = null, pInGroup = false, guestCreatedBy = H, addAuthPG = false }) => {
    await setup.query(`truncate auth.users, public.profiles, public.groups, public.games, public.global_stats_rollups, public.beta_access_requests cascade`);
    await setup.query(`insert into auth.users values ($1, 'p@example.test'), ($2, 'q@example.test'), ($3, 'h@example.test'), ($4, null), ($5, 'o@example.test')`, [P, Q, H, C, O]);
    await setup.query(`insert into public.profiles (id, player_name) values ($1, 'p'), ($2, 'q'), ($3, 'h'), ($4, 'o')`, [P, Q, H, O]);
    await setup.query(`insert into public.profiles (id, player_name, is_guest, created_by) values ($1, 'g', true, $2)`, [G, guestCreatedBy]);
    if (addAuthPG) await setup.query(`insert into private.player_add_authorizations (host_profile_id, subject_profile_id) values ($1, $2)`, [P, G]);
    await setup.query(`insert into public.groups values ($1, $2, 'x')`, [X, O]);
    await setup.query(`insert into public.group_members values ($1, $2)` + (pInGroup ? `, ($1, $3)` : ""), pInGroup ? [X, O, P] : [X, O]);
    await setup.query(`insert into public.group_stats_rollups values ($1, '{}', now())`, [X]);
    // Physical order is the reverse of id order when reverse is set: rows saved
    // over time need not follow uuid order, and the cascades follow storage order.
    await setup.query(`insert into public.games (id, host_profile_id, winner_profile_id, group_id)
      select ('20000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, $1::uuid, $2::uuid, $3::uuid
      from generate_series(${reverse ? "$4::int, 1, -1" : "1, $4::int"}) as i`, [H, G, groupOfGames, games]);
    await setup.query(`insert into public.game_participants (game_id, profile_id, start_order)
      select g.id, p.id, p.n from public.games g cross join (values ($1::uuid, 1), ($2::uuid, 2), ($3::uuid, 3), ($4::uuid, 4)) as p(id, n)`, [H, G, P, Q]);
    await setup.query(`insert into public.game_rounds (game_id, assist_recipients) select id, jsonb_build_object($1::text, 1) from public.games`, [G]);
    await setup.query(`insert into public.personal_stats_rollups select id, '{}', now() from public.profiles`);
    await setup.query(`insert into public.global_stats_rollups values ('elo_leaderboard', '{"rows": []}', now())`);
    await setup.query(`vacuum analyze`);
  };

  const deletion = async (client, who) => {
    await client.query(`select set_config('test.uid', $1, false)`, [who]);
    await client.query(`set statement_timeout = '8s'`);
    return (await client.query(`select public.delete_my_profile() as r`)).rows[0].r;
  };

  const scenarios = {
    "guest claim: the guest won every game the deleted player played (no link between them)": {
      data: {},
      other: (c) => c.query(`select test_claim($1, $2)`, [G, C]),
    },
    "guest claim: same, but the deleted player created the guest": {
      data: { guestCreatedBy: P },
      other: (c) => c.query(`select test_claim($1, $2)`, [G, C]),
    },
    "guest claim: same, but an add authorization links them": {
      data: { addAuthPG: true },
      other: (c) => c.query(`select test_claim($1, $2)`, [G, C]),
    },
    "group delete: the deleted player is a member, all games in the group": {
      data: { groupOfGames: X, pInGroup: true },
      other: (c) => c.query(`delete from public.groups where id = $1`, [X]),
    },
    "group delete: the deleted player left the group, but played its games": {
      data: { groupOfGames: X, pInGroup: false },
      other: (c) => c.query(`delete from public.groups where id = $1`, [X]),
    },
    "game correction of a shared game, then a full rating refresh": {
      data: { games: Math.min(40, defaultGames) },
      other: (c) => c.query(`do $$ begin
          perform 1 from public.games where id = '${gameId(20)}' for update;
          update public.game_participants set start_order = start_order where game_id = '${gameId(20)}';
          update public.game_rounds set assist_recipients = assist_recipients where game_id = '${gameId(20)}';
          perform test_refresh_all_elo(0.01);
        end $$`),
    },
    "analytics refresh of a co-player holding rollups for a while": {
      data: { games: Math.min(40, defaultGames) },
      other: (c) => c.query(`do $$ begin
          insert into public.personal_stats_rollups values ('${Q}', '{}', now()) on conflict (profile_id) do update set updated_at = now();
          insert into public.group_stats_rollups values ('${X}', '{}', now()) on conflict (group_id) do update set updated_at = now();
          perform test_refresh_all_elo(0.05);
        end $$`),
    },
    "two co-players deleting their accounts at once": {
      data: {},
      other: (c) => deletion(c, Q),
    },
  };

  const chosen = Object.entries(scenarios).filter(([name]) => !process.env.ONLY || name.includes(process.env.ONLY));
  if (chosen.length === 0) throw new Error(`ONLY=${process.env.ONLY} matches no scenario`);
  for (const [name, scenario] of chosen) {
    const tally = { deadlock: 0, deletionOk: 0, otherOk: 0, otherErrors: {}, deletionErrors: {}, skipped: 0 };
    for (let trial = 0; trial < trials; trial++) {
      await reset(scenario.data);
      const a = await connect("deletion"), b = await connect("other");
      // Alternate who starts a hair earlier, and by how much, so both
      // interleavings are covered.
      const first = trial % 2 === 0, gap = Math.floor(trial / 2) % 10;
      const pa = settle((async () => { if (!first) await new Promise((r) => setTimeout(r, gap)); return deletion(a, P); })());
      const pb = settle((async () => { if (first) await new Promise((r) => setTimeout(r, gap)); return scenario.other(b); })());
      const [ra, rb] = await Promise.all([pa, pb]);
      if (ra.code === "40P01" || rb.code === "40P01") tally.deadlock++;
      if (ra.ok) { tally.deletionOk++; if (ra.value.analytics_cleaned === false) tally.skipped++; }
      else tally.deletionErrors[ra.code] = (tally.deletionErrors[ra.code] ?? 0) + 1;
      if (rb.ok) tally.otherOk++; else tally.otherErrors[rb.code] = (tally.otherErrors[rb.code] ?? 0) + 1;
      await a.end(); await b.end();
    }
    // After the scenario's last trial nothing of P may be left linked.
    const left = (await setup.query(`select (select count(*) from public.game_participants where profile_id = $1)::int as seats,
        (select count(*) from public.profiles where id = $1 and deleted_at is null)::int as active`, [P])).rows[0];
    const bad = tally.deadlock > 0 || tally.deletionOk < trials || tally.otherOk < trials || left.seats > 0 || left.active > 0;
    failed ||= bad;
    console.log(`${bad ? "FAIL" : "ok  "} ${name}\n     deletion ok ${tally.deletionOk}/${trials}${tally.skipped ? ` (analytics skipped ${tally.skipped})` : ""} ${JSON.stringify(tally.deletionErrors)}; `
      + `other ok ${tally.otherOk}/${trials} ${JSON.stringify(tally.otherErrors)}; deadlocks ${tally.deadlock}; after the last trial: P seats ${left.seats}, P active ${left.active}`);
  }
} finally {
  await setup?.end();
  await stop();
}
console.log(failed ? "\nrace test FAILED" : "\nall scenarios clean");
process.exitCode = failed ? 1 : 0;
