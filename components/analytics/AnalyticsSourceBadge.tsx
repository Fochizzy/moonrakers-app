import React from "react";
import { StyleSheet, View } from "react-native";

import Text from "@/components/ui/Text";

import { palette as themePalette } from '@/theme/colors';
export type AnalyticsSourceKind =
  | "server"
  | "server-stale"
  | "supabase-fallback"
  | "device-fallback";

export function describeAnalyticsSource(
  kind: AnalyticsSourceKind,
  label?: string | null,
) {
  switch (kind) {
    case "server-stale":
      return {
        label: label?.trim() || "Out of date",
        body: "Showing the last numbers that loaded. The latest refresh didn't go through.",
        borderColor: "rgba(45, 212, 191, 0.34)",
        backgroundColor: "rgba(4, 47, 46, 0.24)",
        textColor: themePalette.teal[300],
      };
    case "supabase-fallback":
      return {
        label: label?.trim() || "Partial data",
        body: "Built from saved games while the full league numbers are unavailable.",
        borderColor: "rgba(94, 234, 212, 0.30)",
        backgroundColor: "rgba(17, 94, 89, 0.26)",
        textColor: themePalette.teal[200],
      };
    case "device-fallback":
      return {
        label: label?.trim() || "This device only",
        body: "Built from games saved on this device while league numbers are unavailable.",
        borderColor: "rgba(167, 139, 250, 0.34)",
        backgroundColor: "rgba(49, 46, 129, 0.22)",
        textColor: themePalette.violet[200],
      };
    case "server":
    default:
      return {
        label: label?.trim() || "Server data",
        body: "Up to date.",
        borderColor: "rgba(103, 232, 249, 0.30)",
        backgroundColor: "rgba(8, 47, 73, 0.24)",
        textColor: themePalette.cyan[300],
      };
  }
}

export default function AnalyticsSourceBadge({
  kind,
  label,
}: {
  kind: AnalyticsSourceKind;
  label?: string | null;
}) {
  // Fresh server data is the normal state; only call out the exceptions.
  if (kind === "server") {
    return null;
  }

  const tone = describeAnalyticsSource(kind, label);

  return (
    <View
      style={[
        styles.badge,
        {
          borderColor: tone.borderColor,
          backgroundColor: tone.backgroundColor,
        },
      ]}
    >
      <Text style={[styles.badgeText, { color: tone.textColor }]}>
        {tone.label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
});
