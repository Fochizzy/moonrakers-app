import * as DocumentPicker from "expo-document-picker";

import { parseBackupPayload } from "@/utils/backup";
import { readPickedTextFile } from "@/utils/files/textFiles";
import { buildLegacyMigrationPayload } from "./buildLegacyMigrationPayload";
import { importLegacyPayload } from "./importLegacyPayload";

type ResolvedProfile = {
  id: string;
  player_name: string;
};

export async function importBackupFromPicker(input: {
  signedInProfileId: string;
  signedInPlayerName: string;
  resolvedProfilesByName: Record<string, ResolvedProfile>;
}) {
  const result = await DocumentPicker.getDocumentAsync({
    type: ["application/json", "text/json"],
    copyToCacheDirectory: true,
    multiple: false,
    // Web only (native pickers ignore it): hand back the picked File without
    // first reading the whole backup into a base64 data URL.
    base64: false,
  });

  if (result.canceled) {
    return { imported: false as const, reason: "cancelled" as const };
  }

  const asset = result.assets?.[0];
  if (!asset?.uri) {
    throw new Error("Selected backup did not include a readable file URI.");
  }

  const raw = await readPickedTextFile(asset);
  const backup = parseBackupPayload(JSON.parse(raw));
  const payload = buildLegacyMigrationPayload({
    signedInProfileId: input.signedInProfileId,
    signedInPlayerName: input.signedInPlayerName,
    localPlayers: backup.players,
    localGroups: backup.groups,
    localGames: backup.games,
    resolvedProfilesByName: input.resolvedProfilesByName,
  });

  const resultPayload = await importLegacyPayload({
    hostProfileId: input.signedInProfileId,
    payload,
  });

  return {
    imported: true as const,
    importedGroups: resultPayload.importedGroups,
    importedGames: resultPayload.importedGames,
  };
}
