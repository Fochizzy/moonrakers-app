// Shared by the online game tests: a made-up finished game, and stand-ins for
// the modules that reach a network, a device or React Native.
const Module = require("node:module");
const path = require("node:path");

const { projectRoot } = require("./ts-require.cjs");

const GAME_ID = "7d3c1f0e-5a4b-4c8d-9e2f-1a2b3c4d5e6f";
const COLORS = ["green", "purple", "blue", "orange", "yellow"];

/**
 * Builds a valid result from turns; every total is worked out here. A turn is
 * { seat, action, prestige, helpers: [[seat, prestige]], objectives, losses }.
 */
function buildResult({ names = ["Iris", "Theo"], ai = {}, aiTurns = {}, firstSeat = 0, target = 10, winner, turns, ...rest }) {
  const totals = names.map(() => 0);
  const fullTurns = turns.map((turn, index) => {
    const full = {
      n: index + 1,
      seat: turn.seat,
      at: new Date(Date.UTC(2026, 11, 20, 18, index)).toISOString(),
      action: turn.action ?? "success",
      helpers: (turn.helpers ?? []).map(([seat, prestige]) => ({ seat, prestige })),
      prestige: turn.prestige ?? 0,
      objectives: turn.objectives ?? {},
      losses: turn.losses ?? {},
    };
    totals[full.seat] += full.prestige;
    for (const helper of full.helpers) totals[helper.seat] += helper.prestige;
    for (const [seat, amount] of Object.entries(full.losses)) totals[seat] -= amount;
    for (const [seat, amount] of Object.entries(full.objectives)) totals[seat] += amount;
    return full;
  });
  return {
    kind: "moonrakers-table-result",
    v: 1,
    gameId: GAME_ID,
    code: "ABCD2345",
    startedAt: "2026-12-20T18:00:00.000Z",
    finishedAt: "2026-12-20T19:30:00.000Z",
    target,
    winner: winner ?? totals.indexOf(Math.max(...totals)),
    firstSeat,
    players: names.map((name, seat) => ({
      seat,
      name,
      color: COLORS[seat],
      ai: Boolean(ai[seat]),
      aiTurns: aiTurns[seat] ?? 0,
      // The table sends Legendary crew as "hard" with a mark beside it.
      aiLevel: ai[seat] === "legend" ? "hard" : ai[seat] ?? null,
      ...(ai[seat] === "legend" ? { aiStrength: "legend" } : {}),
      finalPrestige: totals[seat],
      credits: 3,
      netWorth: 10 + seat,
    })),
    turns: fullTurns,
    ...rest,
  };
}

const profileId = (seat) => `10000000-0000-4000-8000-00000000000${seat}`;

/** Replaces modules by "@/..." path or package name for as long as `run` runs. */
async function withModules(mocks, run) {
  const byPath = new Map(
    Object.entries(mocks).map(([name, value]) => [
      name.startsWith("@/") ? path.join(projectRoot, name.slice(2)) : name,
      value,
    ]),
  );
  const originalLoad = Module._load;
  Module._load = function load(request, parent, ...args) {
    const resolved = request.startsWith("@/")
      ? path.join(projectRoot, request.slice(2))
      : request.startsWith(".") && parent?.filename
        ? path.resolve(path.dirname(parent.filename), request)
        : request;
    const key = resolved.replace(/\.tsx?$/, "");
    return byPath.has(key) ? byPath.get(key) : originalLoad.call(this, request, parent, ...args);
  };
  try {
    return await run();
  } finally {
    Module._load = originalLoad;
  }
}

/** The device's storage, in memory. */
function createStorage() {
  const values = new Map();
  return {
    values,
    load: async (key, fallback = null) => (values.has(key) ? values.get(key) : fallback),
    save: async (key, value) => { values.set(key, structuredClone(value)); return true; },
    remove: async (key) => { values.delete(key); return true; },
  };
}

module.exports = { GAME_ID, buildResult, createStorage, profileId, projectRoot, withModules };
