// Win chance from the scoreboard alone.
//
// The game is a race to a prestige target, so each player is modeled as a
// process that gains a random amount on every turn. From a player's prestige,
// how many turns they have taken and how those turns went, this works out when
// they are likely to reach the target, then who is likely to get there first.
// It is exact arithmetic, not random simulation, so the same game always gives
// the same answer. No cards, credits or ship parts are involved.

/** Smallest and largest net prestige one turn can add in the model. */
export const MIN_GAIN = -4;
export const MAX_GAIN = 7;
const GAIN_COUNT = MAX_GAIN - MIN_GAIN + 1;

export type WinChanceParams = {
  /** Gain odds from MIN_GAIN to MAX_GAIN for own turns 1-2, 3-4, 5-6 and 7+. */
  ownTurn: readonly (readonly number[])[];
  /** Odds of receiving 0, 1, 2, 3 prestige on one opponent's turn. */
  otherTurn: readonly number[];
  /** How far a weak or strong game tilts the gain odds. 0 turns form off. */
  formTilt: number;
};

export type RacePlayer = {
  id: string;
  prestige: number;
  /** Net prestige gained on each of their own turns so far, oldest first. */
  gains: readonly number[];
  /** False once they concede or leave. */
  active: boolean;
};

const FORMS = [-1, 0, 1] as const;
const FORM_PRIOR = [0.25, 0.5, 0.25] as const;
const HORIZON_ROUNDS = 24;
/** Stop following a race once this little of it is undecided. */
const SETTLED = 1e-4;

function stageOf(turnNumber: number, stages: number): number {
  return Math.min(stages - 1, Math.floor((turnNumber - 1) / 2));
}

function clampGain(gain: number): number {
  return Math.min(MAX_GAIN, Math.max(MIN_GAIN, Math.round(gain)));
}

/** A reusable calculator for one target, with every repeated race cached. */
export function createWinChanceModel(params: WinChanceParams, targetPrestige: number) {
  const target = Math.max(1, Math.round(targetPrestige));
  const stages = params.ownTurn.length;

  // odds[form][stage][gain]
  const odds = FORMS.map((form) =>
    params.ownTurn.map((base) => {
      const tilted = base.map(
        (p, index) => p * Math.exp(form * params.formTilt * (index + MIN_GAIN)),
      );
      const sum = tilted.reduce((total, p) => total + p, 0);
      return Float64Array.from(tilted, (p) => p / sum);
    }),
  );

  const raceCache = new Map<string, Float64Array>();

  /** Chance of first reaching the target on each coming turn, for one form. */
  function arrival(form: number, prestige: number, taken: number, wait: number, cycle: number) {
    const key = `${form}|${prestige}|${Math.min(taken, stages * 2)}|${wait}|${cycle}`;
    const cached = raceCache.get(key);
    if (cached) return cached;

    const length = HORIZON_ROUNDS * cycle;
    const result = new Float64Array(length);
    let current = new Float64Array(target);
    current[Math.min(target - 1, Math.max(0, prestige))] = 1;
    let turnNumber = taken;
    let left = 1;

    for (let k = 0; k < length; k += 1) {
      const own = k % cycle === wait;
      if (own) turnNumber += 1;
      const pmf = own ? odds[form]![stageOf(turnNumber, stages)]! : params.otherTurn;
      const offset = own ? MIN_GAIN : 0;
      const next = new Float64Array(target);
      let reached = 0;
      for (let s = 0; s < target; s += 1) {
        const mass = current[s]!;
        if (mass < 1e-12) continue;
        for (let g = 0; g < pmf.length; g += 1) {
          const p = mass * pmf[g]!;
          const landed = s + g + offset;
          if (landed >= target) reached += p;
          else {
            const floor = landed < 0 ? 0 : landed;
            next[floor] = next[floor]! + p;
          }
        }
      }
      result[k] = reached;
      current = next;
      left -= reached;
      if (left < SETTLED) break;
    }

    raceCache.set(key, result);
    return result;
  }

  /** How likely each form is, given how this player's turns have gone. */
  function formWeights(gains: readonly number[]): number[] {
    const logs = FORMS.map((_, form) =>
      gains.reduce(
        (sum, gain, index) =>
          sum + Math.log(odds[form]![stageOf(index + 1, stages)]![clampGain(gain) - MIN_GAIN]! + 1e-9),
        Math.log(FORM_PRIOR[form]!),
      ),
    );
    const top = Math.max(...logs);
    const weights = logs.map((value) => Math.exp(value - top));
    const sum = weights.reduce((total, value) => total + value, 0);
    return weights.map((value) => value / sum);
  }

  /**
   * Each player's chance of winning, in the order given (seat order).
   * `nextIndex` is the seat about to play.
   */
  function chances(players: readonly RacePlayer[], nextIndex: number): number[] {
    const seats = players.map((_, index) => index).filter((index) => players[index]!.active);
    const result = players.map(() => 0);
    if (!seats.length) return result;
    if (seats.length === 1) {
      result[seats[0]!] = 1;
      return result;
    }

    const cycle = seats.length;
    const count = players.length;
    // Turn order from the next active seat onward.
    const order: number[] = [];
    for (let step = 0; step < count; step += 1) {
      const index = (nextIndex + step) % count;
      if (players[index]!.active) order.push(index);
    }

    const arrivals = order.map((index, wait) => {
      const player = players[index]!;
      const mixed = new Float64Array(HORIZON_ROUNDS * cycle);
      formWeights(player.gains).forEach((weight, form) => {
        const part = arrival(form, Math.round(player.prestige), player.gains.length, wait, cycle);
        for (let k = 0; k < part.length; k += 1) mixed[k] = mixed[k]! + weight * part[k]!;
      });
      return mixed;
    });

    const alive = order.map(() => 1);
    const won = order.map(() => 0);
    for (let k = 0; k < HORIZON_ROUNDS * cycle; k += 1) {
      const actor = k % cycle;
      const after = alive.map((value, seat) => Math.max(0, value - arrivals[seat]![k]!));
      for (let seat = 0; seat < cycle; seat += 1) {
        let chance = arrivals[seat]![k]!;
        for (let other = 0; other < cycle; other += 1) {
          if (other === seat) continue;
          // The player whose turn it is wins when two arrive together.
          chance *= other === actor ? after[other]! : alive[other]!;
        }
        won[seat] = won[seat]! + chance;
      }
      let undecided = 1;
      for (let seat = 0; seat < cycle; seat += 1) {
        alive[seat] = after[seat]!;
        undecided *= after[seat]!;
      }
      if (undecided < SETTLED) break;
    }

    // A race still open at the horizon goes by prestige, which hardly ever counts.
    const open = Math.max(0, 1 - won.reduce((sum, value) => sum + value, 0));
    const held = order.map((index) => players[index]!.prestige + 1);
    const heldSum = held.reduce((sum, value) => sum + value, 0);
    order.forEach((index, seat) => {
      result[index] = won[seat]! + (open * held[seat]!) / heldSum;
    });
    const total = result.reduce((sum, value) => sum + value, 0);
    return result.map((value) => value / total);
  }

  return { target, chances };
}

export type WinChanceModel = ReturnType<typeof createWinChanceModel>;
export const GAIN_SLOTS = GAIN_COUNT;
