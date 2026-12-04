import React from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Text from "@/components/ui/Text";
import { useWebUpdateWatcher } from "@/lib/web/useWebUpdateWatcher";

// "A new version is ready" toast for the browser build. Mounted by the root
// layout on web only; renders nothing on native or while the tab is current.
// The layer passes touches through, so only the toast itself is tappable.

export default function WebUpdateBanner() {
  const insets = useSafeAreaInsets();
  const { availableUpdate, applyUpdate, dismissUpdate } = useWebUpdateWatcher();

  if (Platform.OS !== "web" || !availableUpdate) {
    return null;
  }

  return (
    <View
      style={[
        styles.layer,
        {
          top: insets.top + 8,
          left: insets.left + 12,
          right: insets.right + 12,
        },
      ]}
    >
      <View
        role="status"
        accessibilityLabel="A new version of the app is ready"
        style={styles.toast}
      >
        <Text style={styles.title}>A new version is ready</Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Update to the new version"
          onPress={applyUpdate}
          style={({ pressed }) => [
            styles.updateButton,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.updateText}>Update</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss the update notice"
          onPress={dismissUpdate}
          style={({ pressed }) => [
            styles.dismissButton,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.dismissText}>×</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: "absolute",
    alignItems: "center",
    pointerEvents: "box-none",
  },
  toast: {
    width: "100%",
    maxWidth: 480,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 6,
    paddingLeft: 16,
    paddingRight: 6,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(96,165,250,0.34)",
    backgroundColor: "rgba(6,10,22,0.96)",
    shadowColor: "#000000",
    shadowOpacity: 0.45,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  title: {
    flex: 1,
    color: "#F8FBFF",
    fontSize: 15,
    fontWeight: "800",
    lineHeight: 20,
    paddingVertical: 6,
  },
  updateButton: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(96,165,250,0.34)",
    backgroundColor: "rgba(168,85,247,0.28)",
    alignItems: "center",
    justifyContent: "center",
  },
  updateText: {
    color: "#F8FBFF",
    fontSize: 15,
    fontWeight: "900",
  },
  dismissButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  dismissText: {
    color: "#DCE8FF",
    fontSize: 24,
    lineHeight: 26,
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.78,
  },
});
