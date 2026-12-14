// Shared contract for the text file helpers. textFiles.ts is the native
// implementation and textFiles.web.ts the browser one; Metro picks the right
// file per platform, while TypeScript checks every caller against textFiles.ts.

export type TextFileExport = {
  /** The name the user sees, extension included. */
  fileName: string;
  contents: string;
  mimeType: string;
  /** iOS share-sheet type identifier, e.g. "public.json". */
  uti: string;
  /** Android share-sheet title. */
  dialogTitle: string;
};

/**
 * How an exported file reached the user:
 * - "share-sheet": the native share sheet opened;
 * - "cache-only": native, but this device has no share sheet, so the file only
 *   sits in the app cache;
 * - "download": the browser downloaded it (on phones, to the Downloads folder).
 */
export type TextFileDelivery = "share-sheet" | "cache-only" | "download";

export type ExportedTextFile = {
  /** Native: the file's URI in the app cache. Web: the downloaded file's name. */
  uri: string;
  fileName: string;
  delivery: TextFileDelivery;
};

/** The parts of an expo-document-picker asset that the readers use. */
export type PickedTextFile = {
  uri: string;
  /** Web only: the picked File. Native pickers leave it unset. */
  file?: Blob | null;
};
