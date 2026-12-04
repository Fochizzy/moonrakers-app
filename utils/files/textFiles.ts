import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

import type {
  ExportedTextFile,
  PickedTextFile,
  TextFileExport,
} from "@/utils/files/textFileTypes";

// Native text file export and import. The browser build uses textFiles.web.ts,
// which must export the same functions.

/**
 * Writes the file into the app cache, then opens the share sheet so the user
 * picks where it goes (Drive, email, Files...).
 */
export async function shareTextFile({
  fileName,
  contents,
  mimeType,
  uti,
  dialogTitle,
}: TextFileExport): Promise<ExportedTextFile> {
  const file = new File(Paths.cache, fileName);
  file.create({ intermediates: true, overwrite: true });
  file.write(contents);

  if (!(await Sharing.isAvailableAsync())) {
    return { uri: file.uri, fileName, delivery: "cache-only" };
  }

  await Sharing.shareAsync(file.uri, {
    mimeType,
    dialogTitle,
    UTI: uti,
  });

  return { uri: file.uri, fileName, delivery: "share-sheet" };
}

/** Reads a file picked with expo-document-picker as text. */
export async function readPickedTextFile(asset: PickedTextFile): Promise<string> {
  // copyToCacheDirectory gives us a plain file:// URI the File API can read.
  return new File(asset.uri).text();
}
