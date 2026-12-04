# SQL tests

`npm run test:sql` rebuilds the database from `supabase/migrations` and runs
every `*.test.sql` file in this folder against its own copy of it.

What one run does:

1. Starts a throwaway Postgres (local binaries, unix socket only), or uses the
   server in `SQL_TEST_DATABASE_URL` (CI uses a `postgres:16` service).
2. Loads `support/bootstrap.sql`, a small stand-in for the Supabase platform:
   the `anon`, `authenticated` and `service_role` roles, `auth.users`,
   `auth.uid()`/`auth.jwt()`, Supabase's default grants on `public`, and
   recording stubs for pg_net, pg_cron and Vault.
3. Replays every migration in filename order, one transaction per file. Any
   error fails the run: a database built from the repository must match the
   one the migrations produced in production.
4. Re-creates every SQL-language function with `check_function_bodies` on, so
   a function that names a missing column fails here rather than when called.
5. Loads `support/helpers.sql` (the `tests` schema) and runs each test file as
   one transaction with `ON_ERROR_STOP`. A file passes when it raises nothing.

```bash
npm run test:sql                     # everything
npm run test:sql -- access           # files whose name contains "access"
npm run test:sql -- --replay-only    # just the replay and the compile check
npm run test:sql -- --keep           # leave the server up and print psql details
npm run test:sql -- --dump-schema /tmp/schema   # function definitions + pg_dump
```

When running as root (some containers), the throwaway server is started inside
a user namespace mapped to the `postgres` user, because Postgres refuses to run
as root.

## Writing a test

```sql
do $$
declare
  v_alpha uuid := tests.create_player('Alpha');
  v_bravo uuid := tests.create_player('Bravo');
  v_game uuid;
begin
  v_game := tests.seed_finished_game(v_alpha, array[v_alpha, v_bravo], array[12, 9]);

  perform tests.as_user(v_bravo);              -- auth.uid() = Bravo, role authenticated
  perform tests.assert_count(
    format('select 1 from public.games where id = %L', v_game), 1, 'a participant sees the game');

  perform tests.as_anon();
  perform tests.assert_raises('select public.get_stats_screen()', 'anon is refused', '42501');
end
$$;
```

See the header of `support/helpers.sql` for every helper. Name files after
what they protect (`access-matrix.test.sql`, `save-completed-game.test.sql`).
