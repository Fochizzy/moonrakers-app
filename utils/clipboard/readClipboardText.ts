import { Clipboard } from "react-native";

/**
 * React Native's own clipboard is deprecated but built into every installed
 * version of the app, so this works in an over-the-air update.
 */
export async function readClipboardText(): Promise<string> {
  return Clipboard.getString();
}
