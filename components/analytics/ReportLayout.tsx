import React, { type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { desktopLayout } from "@/components/web/desktopLayout";

export default function ReportLayout({ controls, children }: { controls: ReactNode; children: ReactNode }) {
  return (
    <View {...desktopLayout("report")} style={styles.stack}>
      <View style={styles.stack}>{controls}</View>
      <View style={styles.stack}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({ stack: { gap: 12, minWidth: 0 } });
