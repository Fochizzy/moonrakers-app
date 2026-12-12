# Race tests

Real PostgreSQL concurrency tests for account deletion (`public.delete_my_profile`)
and the deleted-account write guard. Each test starts a throwaway PostgreSQL 17
server, the major version production runs, with
[embedded-postgres](https://www.npmjs.com/package/embedded-postgres), so no Docker,
admin rights or local install is needed. Each test runs this repository's
migrations against a stub schema and drives two sessions at once.

They are not part of `npm test` or CI: the first run downloads PostgreSQL, and
the lock-order suite takes several minutes. Run them by hand after any change to
what `delete_my_profile`, a guest claim, a group delete, a correction or an
analytics refresh locks, and in what order.

```
cd scripts/race
npm install
npm run lock-order
npm run write-guard
```

`lock-order` exits non-zero on any deadlock, any error on either side, or
anything of the deleted player left linked afterwards. Options, as environment
variables:

| Variable | Default | Meaning |
|---|---|---|
| `TRIALS` | 12 | Trials per scenario; the start offset varies from trial to trial |
| `GAMES` | 1000 | Shared games per scenario |
| `ONLY` | all | Run only the scenarios whose name contains this text |
| `UP_TO` | none | Ignore migrations after this version, to test an older definition |
| `RACE_PG_PORT` | 54331 | Port for the throwaway server |
| `RACE_PG_LOG` | off | Print the server log |

Both tests load the newest definition from `supabase/migrations` automatically.
Their stub schemas copy only the tables and foreign keys the tests touch. Keep
the foreign keys' `ON UPDATE` and `ON DELETE` actions the same as production's,
because the cascades take the locks. To check production's actions, read
`confupdtype` and `confdeltype` in `pg_constraint`.

Size matters. The deadlock fixed by `20261212101500` showed up in 1 of 8 trials
with 300 games, and in 8 of 30 with 1000 games. To see it, run:

```
UP_TO=20261212061817 TRIALS=30 ONLY="guest claim: the guest won" npm run lock-order
```
