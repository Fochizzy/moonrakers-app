import { OnlineGameError, type OnlineGameResult } from "@/lib/online-game/onlineGameResult";
import type { WaitingOnlineGame } from "@/lib/online-game/onlineProfile";

export type MatchablePlayer = { id: string; name?: string | null; displayName?: string | null };

type MatchInput = {
  seats: readonly { seat: number; name: string }[];
  /** The signed-in player. */
  me: MatchablePlayer;
  players: readonly MatchablePlayer[];
  /** Members of the groups the signed-in player belongs to. */
  groupMemberIds: ReadonlySet<string>;
  /** Earlier answers on this device: name key to player id. */
  remembered?: Readonly<Record<string, string>>;
  /** Account links from the signed-in player's private queue. */
  profileIdBySeat?: readonly (string | null)[];
  /** Answers on the manual import screen for unlinked seats. */
  picked?: Readonly<Record<number, string>>;
};

/** A table link can resolve to a rematch. Only the exact result owns these links. */
export function linkedProfilesForGame(
  games: readonly WaitingOnlineGame[],
  result: OnlineGameResult,
  profileId: string,
): (string | null)[] {
  const entry = games.find(({ code, gameId }) => code === result.code && gameId === result.gameId);
  if (!entry) return [];
  const ids = entry.profileIdBySeat;
  const linked = ids.filter((id) => id !== null);
  if (
    ids.length !== result.players.length ||
    !linked.includes(profileId) ||
    new Set(linked).size !== linked.length ||
    result.players.some(({ seat, ai }) => ai && ids[seat])
  ) {
    throw new OnlineGameError("wrong-shape");
  }
  return ids;
}

/**
 * Names can order the suggestions, but never decide who owns a result.
 * Reserve linked seats first, even if their profiles aren't in the directory.
 */
export function assignedOnlineSeats(
  result: OnlineGameResult,
  links: readonly (string | null)[],
  picked: Readonly<Record<number, string>> = {},
): (string | null)[] {
  const reserved = new Set(links);
  const used = new Set<string>();
  return result.players.map(({ seat, ai }) => {
    if (ai) return null;
    const verified = links[seat];
    if (verified) return verified;
    const choice = picked[seat];
    if (!choice || reserved.has(choice) || used.has(choice)) return null;
    used.add(choice);
    return choice;
  });
}

/** New links may fill gaps. A verified seat must never be dropped or moved. */
export function sameSeatLinks(
  previous: readonly (string | null)[],
  current: readonly (string | null)[],
) {
  return previous.length === current.length && previous.every((id, index) => id === current[index]);
}

/** Case and spaces never tell two people apart. */
export function toPlayerNameKey(name: string | null | undefined) {
  return String(name ?? "").toLowerCase().replace(/\s+/g, "");
}

function findSingle(key: string, players: readonly MatchablePlayer[]) {
  for (const read of [
    (player: MatchablePlayer) => player.name,
    (player: MatchablePlayer) => player.displayName,
  ]) {
    const ids = new Set(
      players.filter((player) => toPlayerNameKey(read(player)) === key).map((player) => player.id),
    );
    if (ids.size > 1) return null;
    const [only] = ids;
    if (only) return only;
  }
  return null;
}

/**
 * A suggestion for the picker only. Import ownership comes from verified
 * links or deliberate selection in assignedOnlineSeats.
 */
export function matchOnlinePlayers(input: MatchInput): (string | null)[] {
  const known = new Map(input.players.map((player) => [player.id, player]));
  known.set(input.me.id, input.me);
  const everyone = [...known.values()];
  const groupMembers = everyone.filter((player) => input.groupMemberIds.has(player.id));
  // Reserve accounts before trying nicknames. An alias or an earlier answer
  // can neither move a linked player nor claim their account a second time.
  const linked = input.profileIdBySeat ?? [];
  const fixed = input.seats.map(({ seat }) => {
    const picked = input.picked?.[seat];
    return linked[seat] ?? (picked && !linked.includes(picked) ? picked : null);
  });
  const keys = input.seats.map((seat, index) => fixed[index] ? "" : toPlayerNameKey(seat.name));

  const matches = keys.map((key) => {
    if (!key || keys.filter((other) => other === key).length > 1) return null;
    const remembered = input.remembered?.[key];
    if (remembered && known.has(remembered)) return remembered;
    return (
      findSingle(key, [input.me]) ??
      findSingle(key, groupMembers) ??
      findSingle(key, everyone)
    );
  });
  return matches.map((id, index) =>
    fixed[index] ?? (id && !fixed.includes(id) && matches.filter((other) => other === id).length === 1 ? id : null),
  );
}

/** A saved group with exactly these players, when there is just one. */
export function findRosterGroup<TGroup extends { id: string; playerIds?: string[] }>(
  playerIds: readonly string[],
  groups: readonly TGroup[],
): TGroup | null {
  const matches = groups.filter((group) => {
    const members = new Set(group.playerIds ?? []);
    return members.size === playerIds.length && playerIds.every((id) => members.has(id));
  });
  return matches.length === 1 ? (matches[0] ?? null) : null;
}
