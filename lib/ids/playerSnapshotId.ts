const UNLINKED_SNAPSHOT_PREFIX = "unlinked-snapshot:";

export function toUnlinkedSnapshotId(participantRowId: string) {
  return `${UNLINKED_SNAPSHOT_PREFIX}${participantRowId}`;
}

export function isUnlinkedSnapshotId(id: unknown) {
  return typeof id === "string" && id.startsWith(UNLINKED_SNAPSHOT_PREFIX);
}
