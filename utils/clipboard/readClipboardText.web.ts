/** The browser asks the person first, and may refuse. */
export async function readClipboardText(): Promise<string> {
  return navigator.clipboard.readText();
}
