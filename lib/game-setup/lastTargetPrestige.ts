import { normalizeTargetPrestige } from "@/engine/concessions";
import { load, save } from "@/utils/storage/storage";
import type { StoredSettings } from "@/utils/storage/storageKeys";

/** The target this device last started a game with, or null the first time. */
export async function loadLastTargetPrestige(): Promise<number | null> {
  try {
    const settings = ((await load("settings", null)) ?? {}) as StoredSettings;
    return normalizeTargetPrestige(settings.lastTargetPrestige);
  } catch {
    return null;
  }
}

export async function saveLastTargetPrestige(targetPrestige: number): Promise<void> {
  const normalized = normalizeTargetPrestige(targetPrestige);
  if (normalized === null) return;

  try {
    const settings = ((await load("settings", null)) ?? {}) as StoredSettings;
    await save("settings", { ...settings, lastTargetPrestige: normalized });
  } catch (error) {
    console.error("Saving the last target prestige failed:", error);
  }
}
