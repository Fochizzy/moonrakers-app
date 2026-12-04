/**
 * ELO starts at 0 and reads as points above or below an average player.
 *
 * Bands:
 *   -50 and below  red
 *   -49 to 49      grey
 *    50 to 99      green
 *   100 and above  gold
 */
export const STARTING_ELO = 0;

export type EloBand = "red" | "grey" | "green" | "gold";

export const ELO_BAND_COLORS: Record<EloBand, { text: string; bg: string; border: string }> = {
  red: { text: "#F87171", bg: "rgba(239,68,68,0.14)", border: "rgba(239,68,68,0.5)" },
  grey: { text: "#CBD5E1", bg: "rgba(148,163,184,0.12)", border: "rgba(148,163,184,0.45)" },
  green: { text: "#4ADE80", bg: "rgba(34,197,94,0.14)", border: "rgba(34,197,94,0.5)" },
  gold: { text: "#FACC15", bg: "rgba(250,204,21,0.14)", border: "rgba(250,204,21,0.55)" },
};

export function getEloBand(elo: number): EloBand {
  const rating = Math.round(Number.isFinite(elo) ? elo : STARTING_ELO);
  if (rating >= 100) return "gold";
  if (rating >= 50) return "green";
  if (rating <= -50) return "red";
  return "grey";
}

export function getEloColor(elo: number): string {
  return ELO_BAND_COLORS[getEloBand(elo)].text;
}

/** "+60", "-30", "0". */
export function formatElo(elo: number): string {
  const rating = Math.round(Number.isFinite(elo) ? elo : STARTING_ELO);
  return rating > 0 ? `+${rating}` : `${rating}`;
}

export type EloPeriod = { key: string; label: string; isCurrent?: boolean };

export const ALL_TIME_PERIOD_KEY = "all";

/** "All Time" first, then each quarter newest first, as the server sends them. */
export function buildEloPeriods(
  quarters: ReadonlyArray<{ key?: unknown; label?: unknown; isCurrent?: unknown }> | null | undefined,
): EloPeriod[] {
  const periods: EloPeriod[] = [{ key: ALL_TIME_PERIOD_KEY, label: "All Time" }];
  for (const quarter of Array.isArray(quarters) ? quarters : []) {
    const key = typeof quarter?.key === "string" ? quarter.key : "";
    if (!key) continue;
    const label = typeof quarter.label === "string" && quarter.label ? quarter.label : key;
    periods.push({
      key,
      label: quarter.isCurrent === true ? `${label} (Now)` : label,
      isCurrent: quarter.isCurrent === true,
    });
  }
  return periods;
}
