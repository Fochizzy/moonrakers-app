import { normalizeVisibleEloMetricTab } from "@/utils/elo/visibleMetricTabs";

export function getParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

export function getParamList(value?: string | string[]) {
  const raw = getParam(value);
  if (!raw) return [];
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function isTruthyParam(value?: string | string[]) {
  const normalized = String(getParam(value) ?? "")
    .trim()
    .toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes";
}

export type SetupOption = {
  key: string;
  label: string;
  badge?: string | null;
  kind?: "default" | "action";
};

type SetupDefaults = {
  focusPlayerId: string | null;
  comparePlayerId: string | null;
  scopedPlayerIds: string[];
  metricKey: string | null;
  lineMode: string | null;
  eloTab: string | null;
  opponentId: string | null;
};

export function titleCase(value: string) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function normalizeLineMode(value?: string | string[]) {
  const normalized = String(getParam(value) ?? "raw").trim().toLowerCase();
  if (normalized === "cumulative") return "cumulative";
  if (normalized === "average") return "average";
  return "raw";
}

export function normalizeEloTab(value?: string | string[]) {
  return normalizeVisibleEloMetricTab(
    String(getParam(value) ?? "Leaderboard"),
  );
}

export function toSetupOptions(value: unknown): SetupOption[] {
  if (!Array.isArray(value)) return [];

  return value
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object")
    .map((entry, index) => ({
      key: String(entry.key ?? entry.id ?? `option-${index}`),
      label: String(entry.label ?? entry.name ?? entry.title ?? `Option ${index + 1}`),
    }))
    .filter((entry) => entry.key.trim().length > 0);
}

function toStringOrNull(value: unknown): string | null {
  const normalized = String(value ?? "").trim();
  return normalized ? normalized : null;
}

function toStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value
        .map((entry) => String(entry ?? "").trim())
        .filter(Boolean)
    : [];
}

export function toSetupDefaults(value: unknown): SetupDefaults {
  const record =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};

  return {
    focusPlayerId: toStringOrNull(record.focusPlayerId),
    comparePlayerId: toStringOrNull(record.comparePlayerId),
    scopedPlayerIds: toStringArray(record.scopedPlayerIds),
    metricKey: toStringOrNull(record.metricKey),
    lineMode: toStringOrNull(record.lineMode),
    eloTab: toStringOrNull(record.eloTab),
    opponentId: toStringOrNull(record.opponentId),
  };
}

export function findOption(options: readonly SetupOption[], key?: string | null) {
  const normalized = String(key ?? "").trim();
  if (!normalized) return null;
  return options.find((option) => String(option.key) === normalized) ?? null;
}

export function resolveOptionKey(
  options: readonly SetupOption[],
  ...candidates: Array<string | null | undefined>
) {
  for (const candidate of candidates) {
    const match = findOption(options, candidate);
    if (match) {
      return String(match.key);
    }
  }

  return options[0] ? String(options[0].key) : null;
}

export function haveSameIds(left: readonly string[], right: readonly string[]) {
  if (left.length !== right.length) return false;
  return left.every((id, index) => String(id) === String(right[index]));
}

function dedupeIds(ids: readonly string[]) {
  return [...new Set(ids)];
}

export function sanitizeRadarCompareIds(
  options: readonly SetupOption[],
  ids: readonly string[],
  selectedPlayerId: string | null,
  limit = 4,
) {
  const validIds = new Set(options.map((option) => String(option.key)));
  const focusId = String(selectedPlayerId ?? "").trim();

  return dedupeIds(
    ids
      .map((id) => String(id).trim())
      .filter(Boolean)
      .filter((id) => validIds.has(id) && id !== focusId),
  ).slice(0, Math.max(0, limit));
}

export function sanitizeSelectedIds(
  options: readonly SetupOption[],
  ids: readonly string[],
  fallbackIds: readonly string[],
) {
  const validIds = new Set(options.map((option) => String(option.key)));
  const nextIds = ids.filter((id) => validIds.has(String(id)));
  if (nextIds.length) return nextIds;
  return fallbackIds.filter((id) => validIds.has(String(id)));
}

export function chunkSetupOptions(
  items: readonly SetupOption[],
  chunkSize = 4,
) {
  const chunks: SetupOption[][] = [];

  for (let index = 0; index < items.length; index += chunkSize) {
    chunks.push(items.slice(index, index + chunkSize));
  }

  return chunks;
}

export function buildPrimarySetupOptions(
  options: readonly SetupOption[],
  priorityKeys: readonly (string | null | undefined)[],
  limit = 4,
) {
  const maxOptions = Math.max(0, Math.trunc(limit));
  if (!maxOptions) return [];
  const next: SetupOption[] = [];
  const seen = new Set<string>();

  const push = (option?: SetupOption | null) => {
    const optionKey = String(option?.key ?? "").trim();
    if (!optionKey || seen.has(optionKey)) return;
    seen.add(optionKey);
    next.push({
      key: optionKey,
      label: String(option?.label ?? optionKey),
    });
  };

  for (const key of priorityKeys) {
    push(findOption(options, key));
    if (next.length >= maxOptions) return next;
  }
  for (const option of options) {
    push(option);
    if (next.length >= maxOptions) break;
  }

  return next;
}
