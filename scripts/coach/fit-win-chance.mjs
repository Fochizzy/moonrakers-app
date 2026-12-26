// Fits engine/winChanceParams.ts from exported games.
//
//   node scripts/coach/fit-win-chance.mjs <games.json> [--write] [--check]
//
// The export holds real games, so it stays outside this public repository.
// Only pooled turn odds are written here: no names, dates or single games.
import fs from "node:fs";
import { createWinChanceModel, MIN_GAIN, GAIN_SLOTS } from "../../engine/winChance.ts";

const [file, ...flags] = process.argv.slice(2);
const games = JSON.parse(fs.readFileSync(file, "utf8"))
  .filter((g) => g.rounds.some((r) => r.prestige));

export function readGame(game) {
  const ids = game.players.map((p) => p.id);
  const total = Object.fromEntries(ids.map((id) => [id, 0]));
  const gains = Object.fromEntries(ids.map((id) => [id, []]));
  const turns = [];
  const assistsLogged = game.rounds.some((r) => Object.keys(r.assistPrestigeRecipients).length);
  let expected = null;
  for (const r of game.rounds) {
    const before = { ...total };
    // Same rule as utils/gameCoach.ts: a bare objective out of turn is an award.
    if (expected && r.playerId !== expected && !r.metaType && r.objectiveCount > 0 && !r.prestige &&
        !r.contracts && !r.failures && !Object.keys(r.assistRecipients).length) {
      const turn = turns[turns.length - 1];
      total[r.playerId] += r.objectiveCount;
      if (turn.actor === r.playerId) { turn.gain += r.objectiveCount; gains[r.playerId][turn.n - 1] += r.objectiveCount; }
      else turn.received[ids.filter((id) => id !== turn.actor).indexOf(r.playerId)] += r.objectiveCount;
      turn.total = { ...total }; turn.gains = structuredClone(gains);
      continue;
    }
    expected = ids[(ids.indexOf(r.playerId) + 1) % ids.length];
    total[r.playerId] = Math.max(0, total[r.playerId] + r.prestige) + r.objectiveCount;
    for (const [id, v] of Object.entries(r.assistPrestigeRecipients)) total[id] += v;
    gains[r.playerId].push(total[r.playerId] - before[r.playerId]);
    turns.push({
      actor: r.playerId, n: gains[r.playerId].length, gain: total[r.playerId] - before[r.playerId],
      received: ids.filter((id) => id !== r.playerId).map((id) => total[id] - before[id]),
      total: { ...total }, gains: structuredClone(gains),
    });
  }
  return { ids, turns, target: game.target ?? 15, winner: game.players.find((p) => p.won)?.id, assistsLogged };
}

const STAGES = 4;
export function fit(parsed, { formTilt, blend = 12 }) {
  const count = Array.from({ length: STAGES }, () => new Array(GAIN_SLOTS).fill(0));
  const other = [0, 0, 0, 0];
  for (const g of parsed) for (const t of g.turns) {
    const slot = Math.min(GAIN_SLOTS - 1, Math.max(0, t.gain - MIN_GAIN));
    count[Math.min(STAGES - 1, Math.floor((t.n - 1) / 2))][slot] += 1;
    if (g.assistsLogged) for (const v of t.received) other[Math.min(3, Math.max(0, v))] += 1;
  }
  const pooled = count[0].map((_, i) => count.reduce((s, row) => s + row[i], 0.3));
  const pooledSum = pooled.reduce((a, b) => a + b, 0);
  const round = (row) => {
    const sum = row.reduce((a, b) => a + b, 0);
    return row.map((v) => Number((v / sum).toFixed(4)));
  };
  return {
    ownTurn: count.map((row) => round(row.map((v, i) => v + (blend * pooled[i]) / pooledSum))),
    otherTurn: round(other.map((v) => v + 0.1)),
    formTilt,
  };
}

/** Forecasts before each turn: [{ p: chances, won: index }]. */
export function forecasts(game, params) {
  const model = createWinChanceModel(params, game.target);
  const zero = Object.fromEntries(game.ids.map((id) => [id, 0]));
  const none = Object.fromEntries(game.ids.map((id) => [id, []]));
  const states = [{ total: zero, gains: none, next: game.ids.indexOf(game.turns[0].actor) }];
  for (const t of game.turns.slice(0, -1)) {
    states.push({ total: t.total, gains: t.gains, next: (game.ids.indexOf(t.actor) + 1) % game.ids.length });
  }
  return states.map((s) => ({
    p: model.chances(game.ids.map((id) => ({ id, prestige: s.total[id], gains: s.gains[id], active: true })), s.next),
    won: game.ids.indexOf(game.winner),
    total: game.ids.map((id) => s.total[id]),
  }));
}

export function score(rows) {
  let log = 0, brier = 0, weight = 0;
  const bands = Array.from({ length: 5 }, () => ({ p: 0, y: 0, w: 0 }));
  for (const game of rows) for (const f of game) {
    const w = 1 / game.length; weight += w;
    log -= w * Math.log(Math.max(1e-6, f.p[f.won]));
    f.p.forEach((p, i) => {
      const y = i === f.won ? 1 : 0;
      brier += w * (p - y) ** 2;
      const b = bands[Math.min(4, Math.floor(p * 5))];
      b.p += w * p; b.y += w * y; b.w += w;
    });
  }
  const all = bands.reduce((s, b) => s + b.w, 0);
  const pick = (at) => rows.filter((g) => {
    const f = g[Math.floor(at * (g.length - 1))];
    return f.p.indexOf(Math.max(...f.p)) === f.won;
  }).length;
  return {
    log: +(log / weight).toFixed(4), brier: +(brier / weight).toFixed(4),
    gap: +(100 * bands.reduce((s, b) => s + Math.abs(b.p - b.y), 0) / all).toFixed(1),
    half: pick(0.5), threeQuarters: pick(0.75), games: rows.length,
    bands: bands.map((b) => b.w ? `${(100 * b.p / b.w).toFixed(0)}->${(100 * b.y / b.w).toFixed(0)} (${(100 * b.w / all).toFixed(0)}%)` : "-"),
  };
}

const parsed = games.map(readGame);
if (flags.includes("--check")) {
  for (const formTilt of [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.7]) {
    const rows = parsed.map((g, i) => forecasts(g, fit(parsed.filter((_, j) => j !== i), { formTilt })));
    console.log("left-one-out tilt", formTilt, JSON.stringify(score(rows)));
  }
}
if (flags.includes("--write")) {
  const formTilt = Number(process.env.FORM_TILT ?? 0.4);
  // A fixed generator keeps the file reproducible.
  let seed = 20261225;
  const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const best = fit(parsed, { formTilt });
  const spread = Array.from({ length: 8 }, () =>
    fit(parsed.map(() => parsed[Math.floor(random() * parsed.length)]), { formTilt }));
  const body = `// Written by scripts/coach/fit-win-chance.mjs. Do not edit by hand.
//
// Pooled turn odds from ${parsed.length} real games and ${parsed.reduce((s, g) => s + g.turns.length, 0)} turns. Nothing here
// identifies a player or a single game.
import type { WinChanceParams } from "@/engine/winChance";

export const WIN_CHANCE_FIT_GAMES = ${parsed.length};

export const WIN_CHANCE_FIT: WinChanceParams = ${JSON.stringify(best)};

/** The same fit on ${spread.length} resamples of those games, for the uncertainty band. */
export const WIN_CHANCE_SPREAD: readonly WinChanceParams[] = [
${spread.map((s) => `  ${JSON.stringify(s)},`).join("\n")}
];
`;
  fs.writeFileSync(new URL("../../engine/winChanceParams.ts", import.meta.url), body);
  console.log("written");
}
