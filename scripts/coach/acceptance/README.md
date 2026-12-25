# Game coach acceptance tests

Written by a separate checker that never saw the engine, and frozen before the
engine was scored. No real games are stored here: this repository is public.

Build the engine first:

```bash
npx esbuild utils/gameCoach.ts --bundle --format=esm --alias:@=. --outfile=/tmp/coach.mjs
```

| Script | Measures |
| --- | --- |
| `node run_planted.mjs /tmp/coach.mjs` | One planted mistake in each of 1,200 simulated games. Pass: in that player's top three turns at least 80% of the time. |
| `node run_edge.mjs /tmp/coach.mjs` | 31 checks: targets, concessions, corrections, side rows, no peeking ahead. |
| `node make_oracle.mjs` then `node run_real.mjs /tmp/coach.mjs --games games.json` | Average gap between stated and actual win rate over five chance bands, each game weighted equally. Pass: 5 points or less. |

`games.json` is `[{ "input": { players, rounds, targetPrestige, winnerId, endReason } }]`,
the input of `analyzeGame`. Use seats (`p0`, `p1`) in place of names.

## Results on 2026-12-25

- Planted mistakes: 94.8% (weakest kind 89.0%, three random turns 42%). Pass.
- Edge checks: 31 of 31. Pass.
- Ten newest real games, opened once: 6.8 points on the nine with consistent
  logs, 8.9 on all ten. **Miss.** A perfect forecaster lands within 5 points only
  about 42% of the time on nine games, so the test could not separate the two.
- Build games, each predicted by a fit that left it out: 4.2 points on 16 games.

Those ten games are used up. The next fair test is games finished after
2026-12-25, scored without changing `engine/winChance*.ts` first. About 34 new
games give a perfect forecaster an 84% chance of passing.
