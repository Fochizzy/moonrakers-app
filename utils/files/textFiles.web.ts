import type {
  ExportedTextFile,
  PickedTextFile,
  TextFileExport,
} from "@/utils/files/textFileTypes";

// Browser text file export and import; Metro uses this file instead of
// textFiles.ts in the web build. expo-file-system and expo-sharing are stubs in
// a browser, so an export becomes a download (phones save it to the Downloads
// folder) and an import reads the picked File. No React Native imports, so
// Node tests can load this file.

/**
 * How long a download's object URL stays valid after the click. iOS Safari
 * asks before downloading and reads the blob only once the user confirms, and
 * Firefox starts downloads asynchronously, so revoking at once can cancel them.
 */
export const DOWNLOAD_URL_LIFETIME_MS = 60_000;

/** The browser APIs a download uses; tests pass stand-ins. */
export type BrowserDownloadApis = {
  document: {
    createElement: (tagName: "a") => HTMLAnchorElement;
    body: Pick<HTMLElement, "appendChild" | "removeChild">;
  };
  URL: {
    createObjectURL: (blob: Blob) => string;
    revokeObjectURL: (url: string) => void;
  };
  setTimeout: (callback: () => void, delayMs: number) => unknown;
};

function browserDownloadApis(): BrowserDownloadApis {
  return {
    document: globalThis.document,
    URL: globalThis.URL,
    // A bare reference would be called with the wrong `this` and throw.
    setTimeout: (callback, delayMs) => globalThis.setTimeout(callback, delayMs),
  };
}

/** Downloads `contents` as a file through a temporary <a download> link. */
export function downloadTextFile(
  {
    fileName,
    contents,
    mimeType,
  }: Pick<TextFileExport, "fileName" | "contents" | "mimeType">,
  apis: BrowserDownloadApis = browserDownloadApis(),
) {
  const url = apis.URL.createObjectURL(new Blob([contents], { type: mimeType }));
  const link = apis.document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.style.display = "none";
  apis.document.body.appendChild(link);

  try {
    link.click();
  } finally {
    apis.document.body.removeChild(link);
    apis.setTimeout(() => apis.URL.revokeObjectURL(url), DOWNLOAD_URL_LIFETIME_MS);
  }
}

type FetchText = (url: string) => Promise<{
  ok: boolean;
  status: number;
  text: () => Promise<string>;
}>;

/**
 * Reads a picked file's text. In a browser, expo-document-picker hands back the
 * File itself plus a blob: URI for it; there is no file:// path to open.
 */
export async function readBrowserPickedFile(
  asset: PickedTextFile,
  fetchText: FetchText = (url) => globalThis.fetch(url),
): Promise<string> {
  if (typeof asset.file?.text === "function") {
    return asset.file.text();
  }

  // Without Blob.text() (Safari before 14), the blob: URI still reads.
  const response = await fetchText(asset.uri);
  if (!response.ok) {
    throw new Error(`Could not read the selected file (HTTP ${response.status}).`);
  }

  return response.text();
}

/** Same contract as the native shareTextFile; in a browser it downloads. */
export async function shareTextFile(input: TextFileExport): Promise<ExportedTextFile> {
  downloadTextFile(input);
  return { uri: input.fileName, fileName: input.fileName, delivery: "download" };
}

export async function readPickedTextFile(asset: PickedTextFile): Promise<string> {
  return readBrowserPickedFile(asset);
}

// TypeScript checks every caller against the native textFiles.ts (it has no
// ".web" resolution), so this fails the type check if the exports drift.
const _sameExportsAsNative: typeof import("./textFiles") = {
  shareTextFile,
  readPickedTextFile,
};
