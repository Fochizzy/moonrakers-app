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
};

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
 * The app player in each seat, or null where someone has to be asked: no single
 * match, or a match that two seats would share.
 */
export function matchOnlinePlayers(input: MatchInput): (string | null)[] {
  const known = new Map(input.players.map((player) => [player.id, player]));
  known.set(input.me.id, input.me);
  const everyone = [...known.values()];
  const groupMembers = everyone.filter((player) => input.groupMemberIds.has(player.id));
  const keys = input.seats.map((seat) => toPlayerNameKey(seat.name));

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
  return matches.map((id) =>
    id && matches.filter((other) => other === id).length === 1 ? id : null,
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
