import { Platform } from "react-native";

type Layout = "page" | "scroll-panels" | "panel" | "account" | "report" | "gallery" | "cards" | "tiles" | "hub-rows" | "plot";

/** React Native Web forwards dataSet to HTML data attributes. */
export function desktopLayout(layout: Layout) {
  return Platform?.OS === "web" ? { dataSet: { desktopLayout: layout } } : {};
}
