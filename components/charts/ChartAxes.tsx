import React from "react";
import { StyleSheet, View } from "react-native";

import Text from "@/components/ui/Text";
import { spacing } from "@/theme/spacing";

export default function ChartAxes({ horizontal, vertical }: { horizontal: string; vertical: string }) {
  return (
    <View style={styles.axes}>
      <Text variant="caption">Horizontal · {horizontal}</Text>
      <Text variant="caption">Vertical · {vertical}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  axes: { flexDirection: "row", flexWrap: "wrap", columnGap: spacing.md, rowGap: spacing.xs },
});
