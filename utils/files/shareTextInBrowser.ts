// Sharing text from the browser build. React Native Web's Share.share only
// wraps navigator.share and rejects wherever that's missing (most desktop
// browsers), so this falls back to the clipboard, and reports when neither
// works so the caller can show the text for copying by hand. No React Native
// imports, so Node tests can load this file.

/**
 * - "shared": the browser's share sheet took the text;
 * - "dismissed": the user closed the share sheet (no feedback needed);
 * - "copied": the text is on the clipboard;
 * - "manual": nothing worked; show the text so the user can copy it.
 */
export type BrowserShareOutcome = "shared" | "dismissed" | "copied" | "manual";

/** The navigator APIs this uses; tests pass stand-ins. */
export type BrowserShareApis = {
  share?: (data: { text: string }) => Promise<unknown>;
  clipboard?: {
    writeText?: (text: string) => Promise<unknown>;
  } | null;
};

/**
 * True when navigator.share rejected because the user closed the sheet
 * (AbortError), or because a sheet is already open after a double tap
 * (InvalidStateError). Neither calls for a fallback.
 */
export function isShareDismissal(error: unknown) {
  const name = (error as { name?: unknown } | null)?.name;
  return name === "AbortError" || name === "InvalidStateError";
}

export async function shareTextInBrowser(
  text: string,
  apis: BrowserShareApis | undefined = globalThis.navigator,
): Promise<BrowserShareOutcome> {
  if (typeof apis?.share === "function") {
    try {
      await apis.share({ text });
      return "shared";
    } catch (error) {
      if (isShareDismissal(error)) {
        return "dismissed";
      }
      // Refused (no user activation, blocked by policy...): try the clipboard.
    }
  }

  if (typeof apis?.clipboard?.writeText === "function") {
    try {
      await apis.clipboard.writeText(text);
      return "copied";
    } catch {
      // Browsers refuse clipboard writes without permission or user activation.
    }
  }

  return "manual";
}
