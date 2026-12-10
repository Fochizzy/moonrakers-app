import { getTotalPrestigeFromTotals } from "@/utils/gameTotals";
import { readFiniteNumber } from "@/utils/numbers";

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as UnknownRecord)
    : {};
}

export function toChartNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : Number(value) || 0;
}

/**
 * Whether a snapshot holds an entry for a player. Per-game snapshots leave a
 * player out entirely for a game they did not play, so a missing entry means
 * "absent", which is different from a game they played and scored 0 in.
 */
export function hasChartMetricEntry(entry: unknown): boolean {
  if (typeof entry === "number") return Number.isFinite(entry);
  return Boolean(entry) && typeof entry === "object" && !Array.isArray(entry);
}

/**
 * Like getChartMetricValue, but returns null when the player has no entry in
 * the snapshot (they did not play that game) instead of reading it as 0.
 * Time-series charts (line, bump, consistency) must use this one.
 */
export function getChartMetricValueOrNull(
  entry: unknown,
  statKey: string,
): number | null {
  if (!hasChartMetricEntry(entry)) return null;
  return getChartMetricValue(entry, statKey);
}

/**
 * Reads one metric from a snapshot entry. A missing entry reads as 0; charts
 * that plot games over time should call getChartMetricValueOrNull instead.
 */
export function getChartMetricValue(entry: unknown, statKey: string): number {
  if (!entry) return 0;
  if (typeof entry === 'number') return toChartNumber(entry);

  const source = asRecord(entry);

  const directPrestige =
    toChartNumber(source.directPrestige) ||
    toChartNumber(source.selfPrestige) ||
    toChartNumber(source.prestigeFromSelf);

  const assistPrestigeReceived =
    toChartNumber(source.assistPrestigeReceived) ||
    toChartNumber(source.assistsReceived) ||
    toChartNumber(source.assistIn);

  // Assist prestige that went to the players who helped on this player's turns.
  const assistPrestigeSent =
    toChartNumber(source.assistPrestigeSent) ||
    toChartNumber(source.assistsSent);

  const objectivePrestige =
    toChartNumber(source.objectivePrestige) ||
    toChartNumber(source.objectiveCount);

  const contracts =
    toChartNumber(source.contracts) ||
    toChartNumber(source.successes) ||
    toChartNumber(source.contractSuccesses) ||
    toChartNumber(source.successfulContracts);

  const failures =
    toChartNumber(source.failures) ||
    toChartNumber(source.contractFailures) ||
    toChartNumber(source.failedContracts);

  const assists =
    toChartNumber(source.assists) ||
    toChartNumber(source.assistsGiven) ||
    toChartNumber(source.assistGiven);

  const turns =
    toChartNumber(source.turns) ||
    toChartNumber(source.turnCount) ||
    1;

  const totalPrestige = getTotalPrestigeFromTotals({
    ...source,
    directPrestige,
    assistPrestigeReceived,
    objectiveCount: objectivePrestige,
  });

  const score = readFiniteNumber(source.score) ?? totalPrestige;

  switch (statKey) {
    case 'score':
      return score;
    case 'totalPrestige':
      return totalPrestige;
    case 'prestige':
      return totalPrestige;
    case 'directPrestige':
      return directPrestige;
    case 'assistPrestigeReceived':
      return assistPrestigeReceived;
    case 'objectivePrestige':
      return objectivePrestige;
    case 'assists':
      return assists;
    case 'contracts':
      return contracts;
    case 'failures':
      return failures;
    case 'turns':
      return turns;
    case 'efficiency':
      return toChartNumber(source.efficiency) || (turns > 0 ? score / turns : 0);
    case 'assistEfficiency':
      return toChartNumber(source.assistEfficiency) || (turns > 0 ? assistPrestigeReceived / turns : 0);
    case 'directEfficiency':
      return toChartNumber(source.directEfficiency) || (turns > 0 ? directPrestige / turns : 0);
    case 'contractSuccessRate': {
      const attempts = contracts + failures;
      return attempts > 0 ? (contracts / attempts) * 100 : 0;
    }
    // Same definitions as the bar chart, heatmap and assist network:
    // net = total prestige minus assist prestige given to helpers;
    // balance = assist prestige received minus assist prestige given.
    case 'netPrestige':
      return totalPrestige - assistPrestigeSent;
    case 'supportBalance':
      return assistPrestigeReceived - assistPrestigeSent;
    default:
      return toChartNumber(source[statKey]);
  }
}
