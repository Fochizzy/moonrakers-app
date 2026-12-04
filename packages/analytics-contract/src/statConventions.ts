/**
 * Statistical conventions shared by the phone app, the web dashboard and the
 * SQL that builds analytics. One scale for correlation strength, one set of
 * minimum samples, one direction cutoff: the same number must get the same
 * words on every screen.
 *
 * The SQL functions that label correlations (public.correlation_card) use the
 * same thresholds; supabase/tests keeps the two in step.
 */

/** Minimum finished games before a correlation is shown as a number at all. */
export const CORRELATION_MIN_GAMES = 8;

/** Minimum games before a rate or average is shown without an "early read" flag. */
export const RATE_MIN_GAMES = 5;

/** A rating stays provisional (unranked, marked) until this many rated games. */
export const ELO_PROVISIONAL_GAMES = 5;

/** |r| below this is "no clear link" and gets no direction. */
export const CORRELATION_DIRECTION_CUTOFF = 0.1;

export type CorrelationStrength = "strong" | "moderate" | "weak" | "none";

/** Highest band first. Bands follow Cohen's conventional r = .1 / .3 / .5. */
export const CORRELATION_STRENGTH_BANDS: ReadonlyArray<{
  strength: CorrelationStrength;
  minAbsR: number;
  label: string;
}> = [
  { strength: "strong", minAbsR: 0.5, label: "Strong" },
  { strength: "moderate", minAbsR: 0.3, label: "Moderate" },
  { strength: "weak", minAbsR: CORRELATION_DIRECTION_CUTOFF, label: "Weak" },
  { strength: "none", minAbsR: 0, label: "No clear link" },
];

export type CorrelationRead =
  | {
      kind: "insufficient";
      sampleSize: number;
      minimum: number;
      label: string;
    }
  | {
      kind: "undefined";
      sampleSize: number;
      label: string;
    }
  | {
      kind: "value";
      r: number;
      sampleSize: number;
      strength: CorrelationStrength;
      direction: "positive" | "negative" | "none";
      label: string;
    };

/**
 * Classifies a correlation coefficient for display. `r` may be null or NaN
 * when the statistic is undefined (for example, one variable never varies);
 * that is reported as undefined rather than as 0.
 */
export function readCorrelation(
  r: number | null | undefined,
  sampleSize: number,
  minimum: number = CORRELATION_MIN_GAMES,
): CorrelationRead {
  const n = Number.isFinite(sampleSize) ? Math.max(0, Math.floor(sampleSize)) : 0;
  if (n < minimum) {
    return {
      kind: "insufficient",
      sampleSize: n,
      minimum,
      label: `Not enough games yet (${n} of ${minimum})`,
    };
  }
  if (r === null || r === undefined || !Number.isFinite(r)) {
    return { kind: "undefined", sampleSize: n, label: "No variation to compare" };
  }
  const clamped = Math.max(-1, Math.min(1, r));
  const magnitude = Math.abs(clamped);
  const band =
    CORRELATION_STRENGTH_BANDS.find((entry) => magnitude >= entry.minAbsR) ??
    CORRELATION_STRENGTH_BANDS[CORRELATION_STRENGTH_BANDS.length - 1]!;
  const direction =
    magnitude < CORRELATION_DIRECTION_CUTOFF ? "none" : clamped > 0 ? "positive" : "negative";
  return {
    kind: "value",
    r: clamped,
    sampleSize: n,
    strength: band.strength,
    direction,
    label: band.label,
  };
}

/** True when a rate over `games` games should carry an "early read" marker. */
export function isEarlyRead(games: number, minimum: number = RATE_MIN_GAMES): boolean {
  return !Number.isFinite(games) || games < minimum;
}

/** Expected win rate at a table of `players` seats when everyone is equal (1/n). */
export function parWinRate(players: number): number | null {
  return Number.isFinite(players) && players >= 2 ? 1 / players : null;
}
