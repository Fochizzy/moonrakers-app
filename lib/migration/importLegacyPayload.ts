import type { buildLegacyMigrationPayload } from "./buildLegacyMigrationPayload";

type BackupImportResult = {
  importedGroups: number;
  importedGames: number;
  historicalPlayerEntries: number;
};

type ImportLegacyPayloadInput = {
  hostProfileId: string;
  payload: ReturnType<typeof buildLegacyMigrationPayload>;
};

export async function importLegacyPayload(input: ImportLegacyPayloadInput) {
  const { supabase } = await import("../supabase");
  const { data, error } = await supabase.rpc("restore_game_backup", {
    expected_host_profile_id: input.hostProfileId,
    backup: input.payload,
  });

  if (error) {
    throw new Error(error.message, { cause: error });
  }

  const result = data as BackupImportResult | null;
  if (!result || !Number.isInteger(result.importedGames) ||
      !Number.isInteger(result.importedGroups) || !Number.isInteger(result.historicalPlayerEntries)) {
    throw new Error("The backup restore returned an invalid result.");
  }

  if (result.importedGames > 0) {
    const { markRollupPossiblyStale, reconcileStaleRollupOnce } =
      await import("../cloud/analytics/reconcileStaleRollup");
    markRollupPossiblyStale();
    await reconcileStaleRollupOnce();
  }

  return result;
}
