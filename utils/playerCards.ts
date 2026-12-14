import { CardColor, getCardsByColor } from "@/playerCardCatalog";

import { recognizePlayerColor } from "./playerColor.ts";

export function normalizeCardColor(color?: string): CardColor | null {
  return recognizePlayerColor(color) ?? null;
}

export function getCardArtIndicesForColor(color?: string): number[] {
  const normalized = normalizeCardColor(color);
  if (!normalized) return [];

  return getCardsByColor(normalized)
    .map((card) => card?.artIndex)
    .filter(
      (value): value is number =>
        typeof value === "number" &&
        Number.isInteger(value) &&
        value >= 0 &&
        value <= 29
    );
}

export function pickRandomCardArtIndexForColor(color?: string): number | null {
  const colorIndices = getCardArtIndicesForColor(color);
  if (!colorIndices.length) return null;

  const chosen =
    colorIndices[Math.floor(Math.random() * colorIndices.length)] ?? null;

  return typeof chosen === "number" ? chosen : null;
}

export function pickUniqueCardArtIndexForColor(
  color: string | undefined,
  usedArtIndices: Set<number>
): number | null {
  const colorIndices = getCardArtIndicesForColor(color);
  if (!colorIndices.length) return null;

  const unused = colorIndices.filter((index) => !usedArtIndices.has(index));
  const pool = unused.length > 0 ? unused : colorIndices;

  const chosen = pool[0] ?? null;
  if (typeof chosen === "number") {
    usedArtIndices.add(chosen);
    return chosen;
  }

  return null;
}

export function isValidPlayerCardArtIndex(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 29
  );
}
