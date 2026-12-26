import { load, save } from "@/utils/storage/storage";
import type { StoredOnlineGame } from "@/utils/storage/storageKeys";
import { toPlayerNameKey } from "@/lib/online-game/matchOnlinePlayers";

const PENDING_LINK_LIFETIME_MS = 60 * 60 * 1000;

async function update(change: (stored: StoredOnlineGame) => StoredOnlineGame) {
  await save("onlineGame", change((await load("onlineGame", null)) ?? {}));
}

/** Opening a link while signed out goes to the login screen, which drops it. */
export function savePendingGameLink(link: string, now = Date.now()) {
  return update((stored) => ({ ...stored, pendingLink: { link, savedAt: now } }));
}

/** Gives the waiting link once, unless it has waited too long. */
export async function takePendingGameLink(now = Date.now()): Promise<string | null> {
  const pending = (await load("onlineGame", null))?.pendingLink;
  if (!pending) return null;
  await update((stored) => ({ ...stored, pendingLink: null }));
  return now - pending.savedAt < PENDING_LINK_LIFETIME_MS ? pending.link : null;
}

export async function loadPlayerChoices(profileId: string): Promise<Record<string, string>> {
  return (await load("onlineGame", null))?.playerChoices?.[profileId] ?? {};
}

/** Remembers who a table name is, so the same name is only asked about once. */
export function rememberPlayerChoice(profileId: string, name: string, playerId: string) {
  return update((stored) => ({
    ...stored,
    playerChoices: {
      ...stored.playerChoices,
      [profileId]: {
        ...stored.playerChoices?.[profileId],
        [toPlayerNameKey(name)]: playerId,
      },
    },
  }));
}
