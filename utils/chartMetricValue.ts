import { getAssistEfficiency, getDirectEfficiency } from "@/engine/gameEngine";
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
    // Per assist and per contract, as the game engine defines them. Computed
    // from the components, not read from the entry: server snapshots from
    // before migration 20261210084301 store a per-turn value under the same key.
    case 'assistEfficiency':
      return getAssistEfficiency(assistPrestigeReceived, assists);
    case 'directEfficiency':
      return getDirectEfficiency(directPrestige, contracts);
    case 'contractSuccessRate': {
      const attempts = contracts + failures;
      return attempts > 0 ? (contracts / attempts) * 100 : 0;
    }
    // These two match the server's get_chart_dataset snapshot (migration
    // 20261204141330), as do the bar chart and heatmap readers:
    // net = total prestige; balance = prestige from help minus own direct.
    case 'netPrestige':
      return totalPrestige;
    case 'supportBalance':
      return assistPrestigeReceived - directPrestige;
    default:
      return toChartNumber(source[statKey]);
  }
}
